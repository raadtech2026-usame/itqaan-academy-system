import {
  assess,
  daysToFinish,
  expectedSeries,
  levelDuration,
  levelProgress,
  buildCoverage,
  juzCoverage,
  positionFromCoverage,
  seqLayout,
  nextLesson,
  statusOfAverage,
  type LineRange,
  type CoverageEntry,
  type LevelDuration,
  type LevelProgress,
  paceForJuz,
  positionOf,
  seqJuzOf,
  TOTAL_LINES,
  type HifdhStatus,
  type Position,
} from '../../../../shared/hifdh.js'
import { many, one, pool, type Queryable } from '../../db.js'
import { addDays, todayISO, weekday } from '../../lib/dates.js'
import { badRequest, forbidden, notFound } from '../../lib/errors.js'
import { getSetting, type Settings } from '../settings/service.js'
import { assertClassAccess } from '../auth/scope.js'
import { seesAllClasses } from '../auth/permissions.js'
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

export interface LevelInfo extends LevelProgress {
  id: number
  name: string
  juzFrom: number
  juzTo: number
  /** What the whole level takes at the child's own quota and days (null when there is no quota). */
  duration: LevelDuration | null
  /** What is left of the level at that quota. */
  remaining: LevelDuration | null
}

export interface Progress {
  studentId: number
  hasPlan: boolean
  group: { id: number; name: string } | null
  level: LevelInfo | null
  /** Lines per memorisation day the child is held to (null = the academy pace table). */
  /** The child's own level / days (override the group's); null = follows the group. */
  ownLevelId: number | null
  ownDays: number[] | null
  quota: LineRange | null
  quotaSource: 'student' | 'group' | 'level' | 'pace'
  /** Weekdays (0 = Sunday) the child memorises on. */
  days: number[]
  /** Where "should be" is measured from (plan start, or the last level change). */
  baseDate: string | null
  baseLines: number
  startDate: string | null
  startLines: number
  dailyTarget: LineRange | null
  planNotes: string | null
  /** Cumulative lines memorised (start lines + new memorisation recorded). */
  lines: number
  position: Position & { juzDone: number; juzLen: number }
  /** Average lines per counted memorisation day (null before the first one). */
  average: number | null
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
  /** Lines memorised in each Qur'an juz (index 0 = juz 1), from the surahs/ayahs recited. */
  juzCover: number[]
  /** Estimated finish window (earliest at the top pace, latest at the bottom pace). */
  projection: { from: string; to: string } | null
}

interface PlanRow {
  student_id: number
  start_date: string
  start_lines: number
  daily_target: number | null
  daily_target_max: number | null
  notes: string | null
  group_id: number | null
  level_id: number | null
  days: number[] | null
  expect_from: string | null
  expect_lines: number | null
}

interface GroupRow {
  id: number
  name: string
  level_id: number | null
  daily_lines: number | null
  daily_lines_max: number | null
  days: number[] | null
}

interface LevelRow {
  id: number
  name: string
  juz_from: number
  juz_to: number
  daily_lines: number
  daily_lines_max: number | null
  days: number[]
}

/** Date of the n-th memorisation day after `from` (exclusive). */
function nthDayAfter(from: string, steps: number, newDays: readonly number[]): string {
  if (!newDays.length) return from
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

/** Memorisation-day flags between two dates (inclusive) for one student. */
export function dayFlags(start: string, end: string, days: readonly number[], absent: ReadonlySet<string>) {
  const dates: string[] = []
  const flags: boolean[] = []
  for (let d = start; d <= end && dates.length < 4000; d = addDays(d, 1)) {
    dates.push(d)
    flags.push(days.includes(weekday(d)) && !absent.has(d))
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

  const [plans, sums, lasts, absences, allEntries, classLevels] = await Promise.all([
    many<PlanRow>(
      `SELECT student_id, start_date, start_lines, daily_target, daily_target_max, notes, group_id, level_id, days, expect_from, expect_lines
         FROM student_hifdh_plans WHERE student_id = ANY($1::int[])`,
      [studentIds],
      db,
    ),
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
    many<{ student_id: number; entry_date: string; surah_from: number | null; ayah_from: number | null; surah_to: number | null; ayah_to: number | null; lines: number }>(
      `SELECT student_id, entry_date, surah_from, ayah_from, surah_to, ayah_to, lines
         FROM hifdh_entries
        WHERE student_id = ANY($1::int[]) AND kind = 'sabaq' AND result <> 'not_done'
        ORDER BY entry_date, id`,
      [studentIds],
      db,
    ),
    // The class's level reaches children who have not started yet too.
    many<{ id: number; hifdh_level_id: number }>(
      `SELECT s.id, c.hifdh_level_id FROM students s JOIN classes c ON c.id = s.class_id
        WHERE s.id = ANY($1::int[]) AND c.hifdh_level_id IS NOT NULL`,
      [studentIds],
      db,
    ),
  ])
  const classLevelBy = new Map(classLevels.map((r) => [r.id, r.hifdh_level_id]))
  const entriesBy = new Map<number, (CoverageEntry & { date: string })[]>()
  for (const e of allEntries) {
    if (!entriesBy.has(e.student_id)) entriesBy.set(e.student_id, [])
    entriesBy.get(e.student_id)!.push({ surahFrom: e.surah_from, ayahFrom: e.ayah_from, surahTo: e.surah_to, ayahTo: e.ayah_to, lines: e.lines, date: e.entry_date })
  }
  const layout = seqLayout(cfg.juzOrder)

  const groupIds = [...new Set(plans.map((p) => p.group_id).filter((x): x is number => x !== null))]
  const groups = groupIds.length ? await many<GroupRow>('SELECT id, name, level_id, daily_lines, daily_lines_max, days FROM hifdh_groups WHERE id = ANY($1::int[])', [groupIds], db) : []
  const groupBy = new Map(groups.map((g) => [g.id, g]))
  const levelIds = [...new Set([...plans.map((p) => p.level_id), ...groups.map((g) => g.level_id), ...classLevelBy.values()].filter((x): x is number => x !== null))]
  const levels = levelIds.length ? await many<LevelRow>('SELECT id, name, juz_from, juz_to, daily_lines, daily_lines_max, days FROM hifdh_levels WHERE id = ANY($1::int[])', [levelIds], db) : []
  const levelBy = new Map(levels.map((l) => [l.id, l]))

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
    const group = plan?.group_id ? groupBy.get(plan.group_id) ?? null : null
    const levelRow = levelBy.get(plan?.level_id ?? group?.level_id ?? classLevelBy.get(id) ?? -1) ?? null
    // Where the child really is comes from the surahs/ayahs recited (Nuh is juz 29 whatever the order);
    // the pace comparison below keeps using plain line counts.
    const firstJuz = levelRow ? layout.find((j) => j.juz >= Math.min(levelRow.juz_from, levelRow.juz_to) && j.juz <= Math.max(levelRow.juz_from, levelRow.juz_to))?.juz ?? null : null
    const cov = buildCoverage(cfg.juzOrder, startLines, entriesBy.get(id) ?? [], firstJuz)
    const where = positionFromCoverage(cov, cfg.juzOrder)
    const position = { ...positionOf(lines, cfg.juzOrder), ...where }
    // Quota and days: the child's own setting, else the group's, else the level's, else the academy pace.
    const range = (min: number | null | undefined, max: number | null | undefined): LineRange | null => (min ? { min, max: max ?? min } : null)
    const own = range(plan?.daily_target, plan?.daily_target_max)
    const override = own ?? range(group?.daily_lines, group?.daily_lines_max) ?? range(levelRow?.daily_lines, levelRow?.daily_lines_max)
    const perDay = override ? (override.min + override.max) / 2 : 0
    const quotaSource: Progress['quotaSource'] = plan?.daily_target ? 'student' : group?.daily_lines ? 'group' : levelRow ? 'level' : 'pace'
    const days = plan?.days ?? group?.days ?? levelRow?.days ?? cfg.newDays
    const paceNow = override ?? paceForJuz(cfg.pace, seqJuzOf(lines))
    let level: LevelInfo | null = null
    if (levelRow) {
      const lp = levelProgress(cov.merged, levelRow.juz_from, levelRow.juz_to, cfg.juzOrder)
      level = {
        ...lp,
        id: levelRow.id,
        name: levelRow.name,
        juzFrom: levelRow.juz_from,
        juzTo: levelRow.juz_to,
        duration: override ? levelDuration(lp.totalLines, perDay, days.length) : null,
        remaining: override ? levelDuration(lp.totalLines - lp.doneLines, perDay, days.length) : null,
      }
    }
    const baseDate = plan ? plan.expect_from ?? plan.start_date : null
    const baseLines = plan ? plan.expect_lines ?? plan.start_lines : 0

    const base: Progress = {
      studentId: id,
      hasPlan: !!plan,
      group: group ? { id: group.id, name: group.name } : null,
      level,
      ownLevelId: plan?.level_id ?? null,
      ownDays: plan?.days ?? null,
      quota: override,
      quotaSource,
      days: [...days],
      baseDate,
      baseLines,
      startDate: plan?.start_date ?? null,
      startLines,
      dailyTarget: own,
      planNotes: plan?.notes ?? null,
      lines,
      position,
      average: null,
      pace: paceNow,
      expected: null,
      status: !plan ? 'no_plan' : 'new',
      gapLines: 0,
      countedDays: 0,
      lastSabaq,
      nextFrom: nextLesson(cov, cfg.juzOrder, levelRow ? { juzFrom: levelRow.juz_from, juzTo: levelRow.juz_to } : null),
      weekLines: sum?.week_lines ?? 0,
      juzCover: juzCoverage(cov.merged, cfg.juzOrder).map((x) => Math.round(x)),
      projection: null,
    }

    if (plan) {
      const end = (sum?.today_count ?? 0) > 0 ? today : addDays(today, -1)
      const { flags } = dayFlags(baseDate!, end, days, absentBy.get(id) ?? new Set())
      const series = expectedSeries(cfg.pace, baseLines, flags, override)
      const expMin = series.min.at(-1) ?? baseLines
      const expMax = series.max.at(-1) ?? baseLines
      const countedDays = flags.filter(Boolean).length
      const a = assess(lines, expMin, expMax, countedDays)
      base.expected = { min: expMin, max: expMax }
      base.status = a.status
      base.gapLines = a.gapLines
      base.countedDays = countedDays
      if (countedDays > 0) {
        // Only lessons since the same date the days are counted from.
        const since = (entriesBy.get(id) ?? []).reduce((n, e) => n + (e.date >= baseDate! ? e.lines : 0), 0)
        base.average = Math.round((since / countedDays) * 10) / 10
        // With a range to hold the child to, the status is simply their average against it.
        if (override && a.status !== 'complete') {
          base.status = statusOfAverage(base.average, override)
          base.gapLines = base.status === 'behind' ? Math.min(0, lines - expMin) : base.status === 'ahead' ? Math.max(0, lines - expMax) : 0
        }
      }
      if (lines < TOTAL_LINES) {
        base.projection = {
          from: nthDayAfter(today, daysToFinish(cfg.pace, lines, override, 'max'), days),
          to: nthDayAfter(today, daysToFinish(cfg.pace, lines, override, 'min'), days),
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
    if (!seesAllClasses(user)) throw forbidden('This student has no class')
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

/** Records that a child started a level / group (history on the student page). */
export async function logLevel(db: Queryable, studentId: number, levelId: number | null, groupId: number | null, linesAtStart: number) {
  let levelName: string | null = null
  let lvl = levelId
  if (!lvl && groupId) lvl = (await one<{ level_id: number | null }>('SELECT level_id FROM hifdh_groups WHERE id = $1', [groupId], db))?.level_id ?? null
  if (!lvl) lvl = (await one<{ hifdh_level_id: number | null }>('SELECT c.hifdh_level_id FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = $1', [studentId], db))?.hifdh_level_id ?? null
  if (lvl) levelName = (await one<{ name: string }>('SELECT name FROM hifdh_levels WHERE id = $1', [lvl], db))?.name ?? null
  if (!lvl) return
  const last = await one<{ level_id: number | null }>('SELECT level_id FROM hifdh_level_log WHERE student_id = $1 ORDER BY started_on DESC, id DESC LIMIT 1', [studentId], db)
  if (last?.level_id === lvl) return
  await db.query('INSERT INTO hifdh_level_log (student_id, level_id, level_name, started_on, lines_at_start) VALUES ($1,$2,$3,$4,$5)', [studentId, lvl, levelName, todayISO(), linesAtStart])
}
