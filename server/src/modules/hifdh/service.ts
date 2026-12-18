import {
  assess,
  daysToFinish,
  expectedSeries,
  paceForJuz,
  positionOf,
  seqJuzOf,
  TOTAL_LINES,
  type HifdhStatus,
  type Position,
} from '../../../../shared/hifdh.js'
import { surahOf } from '../../../../shared/quran.js'
import { many, one, pool, type Queryable } from '../../db.js'
import { addDays, weekday } from '../../lib/dates.js'
import { badRequest, forbidden, notFound } from '../../lib/errors.js'
import { getSetting, type Settings } from '../settings/service.js'
import { assertClassAccess } from '../auth/scope.js'
import type { SessionUser } from '../auth/middleware.js'

export type HifdhConfig = Settings['hifdh']

export interface LastSabaq {
  date: string
  surahFrom: number
  ayahFrom: number
  surahTo: number
  ayahTo: number
  lines: number
}

export interface Progress {
  studentId: number
  hasPlan: boolean
  startDate: string | null
  startLines: number
  dailyTarget: number | null
  planNotes: string | null
  /** Cumulative lines memorised (start lines + new memorisation recorded). */
  lines: number
  position: Position
  /** Today's target range for the juz the child is in (personal target collapses it). */
  pace: { min: number; max: number }
  /** Where the child should be by now. */
  expected: { min: number; max: number } | null
  status: HifdhStatus
  /** Negative when behind the minimum, positive when beyond the maximum, else 0. */
  gapLines: number
  countedDays: number
  lastSabaq: LastSabaq | null
  /** Suggested start of the next sabaq (the ayah after the last one). */
  nextFrom: { surah: number; ayah: number } | null
  /** New memorisation lines in the last 7 days. */
  weekLines: number
  /** Estimated finish window (earliest at the top pace, latest at the bottom pace). */
  projection: { from: string; to: string } | null
}

interface PlanRow {
  student_id: number
  start_date: string
  start_lines: number
  daily_target: number | null
  notes: string | null
}

/** Date of the n-th memorisation day after `from` (exclusive). */
function nthDayAfter(from: string, steps: number, newDays: readonly number[]): string {
  let d = from
  let n = 0
  for (let i = 0; i < 6000; i++) {
    d = addDays(d, 1)
    if (newDays.includes(weekday(d))) {
      n++
      if (n >= steps) return d
    }
  }
  return d
}

function nextPosition(last: { surahTo: number; ayahTo: number } | null): { surah: number; ayah: number } | null {
  if (!last) return null
  const s = surahOf(last.surahTo)
  if (!s) return null
  if (last.ayahTo < s.ayahs) return { surah: s.n, ayah: last.ayahTo + 1 }
  return s.n < 114 ? { surah: s.n + 1, ayah: 1 } : null
}

/** Memorisation-day flags between two dates (inclusive) for one student. */
export function dayFlags(start: string, end: string, cfg: HifdhConfig, absent: ReadonlySet<string>) {
  const dates: string[] = []
  const flags: boolean[] = []
  for (let d = start; d <= end && dates.length < 4000; d = addDays(d, 1)) {
    dates.push(d)
    flags.push(cfg.newDays.includes(weekday(d)) && !absent.has(d))
  }
  return { dates, flags }
}

/**
 * Computes progress for many students in a handful of queries.
 * "Where they should be" counts only scheduled memorisation days on which the child was not
 * marked absent/excused, so a sick week never counts against them.
 */
export async function loadProgress(studentIds: number[], cfg: HifdhConfig, today: string, db: Queryable = pool): Promise<Map<number, Progress>> {
  const out = new Map<number, Progress>()
  if (!studentIds.length) return out

  const [plans, sums, lasts, absences] = await Promise.all([
    many<PlanRow>('SELECT student_id, start_date, start_lines, daily_target, notes FROM student_hifdh_plans WHERE student_id = ANY($1::int[])', [studentIds], db),
    many<{ student_id: number; lines: number; today_count: number; week_lines: number }>(
      `SELECT student_id,
              COALESCE(sum(lines) FILTER (WHERE kind = 'sabaq' AND result <> 'not_done'), 0)::int AS lines,
              count(*) FILTER (WHERE kind = 'sabaq' AND entry_date = $2 AND result <> 'not_done')::int AS today_count,
              COALESCE(sum(lines) FILTER (WHERE kind = 'sabaq' AND result <> 'not_done' AND entry_date > $3), 0)::int AS week_lines
         FROM hifdh_entries WHERE student_id = ANY($1::int[]) GROUP BY student_id`,
      [studentIds, today, addDays(today, -7)],
      db,
    ),
    many<{ student_id: number; entry_date: string; surah_from: number; ayah_from: number; surah_to: number; ayah_to: number; lines: number }>(
      `SELECT DISTINCT ON (student_id) student_id, entry_date, surah_from, ayah_from, surah_to, ayah_to, lines
         FROM hifdh_entries
        WHERE student_id = ANY($1::int[]) AND kind = 'sabaq' AND result <> 'not_done' AND surah_to IS NOT NULL
        ORDER BY student_id, entry_date DESC, id DESC`,
      [studentIds],
      db,
    ),
    many<{ student_id: number; attendance_date: string }>(
      `SELECT student_id, attendance_date FROM attendance_records
        WHERE student_id = ANY($1::int[]) AND status IN ('absent', 'excused')`,
      [studentIds],
      db,
    ),
  ])

  const planBy = new Map(plans.map((p) => [p.student_id, p]))
  const sumBy = new Map(sums.map((s) => [s.student_id, s]))
  const lastBy = new Map(lasts.map((l) => [l.student_id, l]))
  const absentBy = new Map<number, Set<string>>()
  for (const a of absences) {
    if (!absentBy.has(a.student_id)) absentBy.set(a.student_id, new Set())
    absentBy.get(a.student_id)!.add(a.attendance_date)
  }

  for (const id of studentIds) {
    const plan = planBy.get(id)
    const sum = sumBy.get(id)
    const l = lastBy.get(id)
    const lastSabaq: LastSabaq | null = l
      ? { date: l.entry_date, surahFrom: l.surah_from, ayahFrom: l.ayah_from, surahTo: l.surah_to, ayahTo: l.ayah_to, lines: l.lines }
      : null
    const startLines = plan?.start_lines ?? 0
    const lines = Math.min(TOTAL_LINES, startLines + (sum?.lines ?? 0))
    const position = positionOf(lines, cfg.juzOrder)
    const override = plan?.daily_target ?? null
    const paceNow = override ? { min: override, max: override } : paceForJuz(cfg.pace, seqJuzOf(lines))

    const base: Progress = {
      studentId: id,
      hasPlan: !!plan,
      startDate: plan?.start_date ?? null,
      startLines,
      dailyTarget: override,
      planNotes: plan?.notes ?? null,
      lines,
      position,
      pace: paceNow,
      expected: null,
      status: !plan ? 'no_plan' : 'new',
      gapLines: 0,
      countedDays: 0,
      lastSabaq,
      nextFrom: nextPosition(lastSabaq),
      weekLines: sum?.week_lines ?? 0,
      projection: null,
    }

    if (plan) {
      const end = (sum?.today_count ?? 0) > 0 ? today : addDays(today, -1)
      const { flags } = dayFlags(plan.start_date, end, cfg, absentBy.get(id) ?? new Set())
      const series = expectedSeries(cfg.pace, startLines, flags, override)
      const expMin = series.min.at(-1) ?? startLines
      const expMax = series.max.at(-1) ?? startLines
      const countedDays = flags.filter(Boolean).length
      const a = assess(lines, expMin, expMax, countedDays)
      base.expected = { min: expMin, max: expMax }
      base.status = a.status
      base.gapLines = a.gapLines
      base.countedDays = countedDays
      if (lines < TOTAL_LINES) {
        base.projection = {
          from: nthDayAfter(today, daysToFinish(cfg.pace, lines, override, 'max'), cfg.newDays),
          to: nthDayAfter(today, daysToFinish(cfg.pace, lines, override, 'min'), cfg.newDays),
        }
      }
    }
    out.set(id, base)
  }
  return out
}

/** Loads a student's class and checks the caller may work with it. */
export async function studentWithAccess(user: SessionUser, studentId: number) {
  const s = await one<{ id: number; full_name: string; admission_no: string; gender: string; date_of_birth: string | null; class_id: number | null; class_name: string | null; status: string; hifdh_enabled: boolean | null }>(
    `SELECT s.id, s.full_name, s.admission_no, s.gender, s.date_of_birth, s.class_id, s.status, c.name AS class_name, c.hifdh_enabled
       FROM students s LEFT JOIN classes c ON c.id = s.class_id WHERE s.id = $1`,
    [studentId],
  )
  if (!s) throw notFound('Student')
  if (s.hifdh_enabled === false) throw badRequest('This class does not use the Qur\'an hifdh section')
  if (s.class_id === null) {
    if (user.role !== 'admin') throw forbidden('This student has no class')
  } else {
    await assertClassAccess(user, s.class_id)
  }
  return s
}

/** Throws unless the class uses the hifdh module (Qur'an classes only). */
export async function assertHifdhClass(classId: number) {
  const c = await one<{ hifdh_enabled: boolean }>('SELECT hifdh_enabled FROM classes WHERE id = $1', [classId])
  if (!c) throw notFound('Class')
  if (!c.hifdh_enabled) throw badRequest('This class does not use the Qur\'an hifdh section')
}

export { getSetting }
