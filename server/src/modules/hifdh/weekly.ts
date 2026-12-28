import { Router } from 'express'
import { z } from 'zod'
import { entryMark, subacMark, weekOffset, weekStartOf, type HifdhResult } from '../../../../shared/hifdh.js'
import { many, one } from '../../db.js'
import { addDays, todayISO } from '../../lib/dates.js'
import { isoDate, parseId } from '../../lib/validate.js'
import { assertClassAccess } from '../auth/scope.js'
import { getSetting } from '../settings/service.js'
import { assertHifdhClass, loadProgress, studentWithAccess } from './service.js'

/**
 * Weekly marks (the paper "weekly report card"): each memorisation day is worth lesson + revision + morning subac
 * + afternoon subac marks; Wednesday's competition is scored by parts. Mounted inside hifdhRouter (hifdh.read).
 */
export const weeklyRouter = Router()


interface DayOut {
  date: string
  weekday: number
  future: boolean
  sabaq: EntryOut | null
  murajaca: EntryOut | null
  subacAm: SubacOut | null
  subacPm: SubacOut | null
  marks: { sabaq: number; murajaca: number; subacAm: number; subacPm: number; total: number }
}
interface EntryOut {
  surahFrom: number | null
  ayahFrom: number | null
  surahTo: number | null
  ayahTo: number | null
  lines: number
  result: HifdhResult
}
interface SubacOut {
  mistakes: number
  mark: number
}

/** Everything the weekly card/ranking needs for a set of students. */
async function computeWeek(studentIds: number[], start: string) {
  const cfg = await getSetting('hifdh')
  const { marks, examParts } = await getSetting('hifdhScoring')
  const { mode: subacMode } = await getSetting('subac')
  const end = addDays(start, 6)
  const today = todayISO()
  const [entries, subacs, exams, progress] = await Promise.all([
    studentIds.length
      ? many(`SELECT * FROM hifdh_entries WHERE student_id = ANY($1::int[]) AND entry_date BETWEEN $2 AND $3`, [studentIds, start, end])
      : [],
    studentIds.length
      ? many(
          `SELECT r.student_id, se.session_date, se.slot, se.base_points, r.mistakes
             FROM hifdh_subac_results r JOIN hifdh_subac_sessions se ON se.id = r.session_id
            WHERE r.student_id = ANY($1::int[]) AND se.session_date BETWEEN $2 AND $3`,
          [studentIds, start, end],
        )
      : [],
    studentIds.length
      ? many(`SELECT student_id, exam_date, score, parts FROM hifdh_exams WHERE student_id = ANY($1::int[]) AND exam_date BETWEEN $2 AND $3`, [studentIds, start, end])
      : [],
    loadProgress(studentIds, cfg, today),
  ])
  const examMax = examParts.reduce((a, p) => a + p.max, 0)

  const students = new Map<number, { days: DayOut[]; daysTotal: number; dayMax: number; twoSubacs: boolean; exam: { date: string; score: number; parts: Record<string, number> | null } | null; examMax: number; grand: number }>()
  for (const id of studentIds) {
    const wds = [...(progress.get(id)?.days ?? cfg.newDays)].sort((a, b) => weekOffset(a) - weekOffset(b))
    const days: DayOut[] = wds.map((wd) => {
      const date = addDays(start, weekOffset(wd))
      const mine = (kind: string) => entries.find((e: any) => e.student_id === id && e.entry_date === date && e.kind === kind)
      const toEntry = (e: any): EntryOut | null =>
        e ? { surahFrom: e.surah_from, ayahFrom: e.ayah_from, surahTo: e.surah_to, ayahTo: e.ayah_to, lines: e.lines, result: e.result } : null
      const sabaq = toEntry(mine('sabaq'))
      const murajaca = toEntry(mine('murajaca'))
      const slotMark = (slot: 'am' | 'pm', max: number): SubacOut | null => {
        const rows = subacs.filter((s: any) => s.student_id === id && s.session_date === date && s.slot === slot)
        if (!rows.length) return null
        const best = rows.map((s: any) => ({ mistakes: s.mistakes, mark: subacMark(max, s.base_points, s.mistakes) })).sort((a, b) => b.mark - a.mark)[0]
        return best
      }
      const subacAm = slotMark('am', marks.subacAm)
      const subacPm = slotMark('pm', marks.subacPm)
      const m = {
        sabaq: entryMark('sabaq', marks.sabaq, sabaq?.result),
        murajaca: entryMark('murajaca', marks.murajaca, murajaca?.result),
        subacAm: subacAm?.mark ?? 0,
        subacPm: subacPm?.mark ?? 0,
        total: 0,
      }
      m.total = Math.round((m.sabaq + m.murajaca + m.subacAm + m.subacPm) * 10) / 10
      return { date, weekday: wd, future: date > today, sabaq, murajaca, subacAm, subacPm, marks: m }
    })
    const ex: any = exams.find((e: any) => e.student_id === id)
    // One subac a day: the afternoon counts only in weeks from before, when one was taken.
    const twoSubacs = subacMode !== 'one' || days.some((d) => d.subacPm)
    const dayMax = marks.sabaq + marks.murajaca + marks.subacAm + (twoSubacs ? marks.subacPm : 0)
    const daysTotal = Math.round(days.reduce((a, d) => a + d.marks.total, 0) * 10) / 10
    students.set(id, {
      days,
      daysTotal,
      dayMax: dayMax * days.length,
      twoSubacs,
      exam: ex ? { date: ex.exam_date, score: ex.score, parts: ex.parts } : null,
      examMax,
      grand: Math.round((daysTotal + (ex?.score ?? 0)) * 10) / 10,
    })
  }
  return { start, end, marks, examParts, examDate: addDays(start, weekOffset(cfg.examDay)), students }
}

/** Competition ranking: equal totals share a place. */
function rankOf(totals: number[], v: number) {
  return 1 + totals.filter((t) => t > v).length
}

const weekQuery = z.object({ date: isoDate.optional() })

/** One child's weekly card. */
weeklyRouter.get('/student/:id/week', async (req, res) => {
  const id = parseId(req.params.id)
  const s = await studentWithAccess(req.user!, id)
  const { date = todayISO() } = weekQuery.parse(req.query)
  const start = weekStartOf(date)
  const week = await computeWeek([id], start)
  const mine = week.students.get(id)!

  // Place among the class this week.
  let rank: { place: number; of: number } | null = null
  if (s.class_id) {
    const mates = await many<{ id: number }>(`SELECT id FROM students WHERE class_id = $1 AND status = 'active'`, [s.class_id])
    const all = await computeWeek(mates.map((m) => m.id), start)
    const totals = [...all.students.values()].map((x) => x.grand)
    rank = { place: rankOf(totals, mine.grand), of: totals.length }
  }
  const cls = s.class_id ? await one<{ name: string }>('SELECT name FROM classes WHERE id = $1', [s.class_id]) : null
  res.json({
    student: { id: s.id, fullName: s.full_name, admissionNo: s.admission_no, className: cls?.name ?? null },
    weekStart: week.start,
    weekEnd: week.end,
    examDate: week.examDate,
    marks: week.marks,
    examParts: week.examParts,
    ...mine,
    rank,
  })
})

/** The class (or one group) ranked by the week's marks. */
weeklyRouter.get('/week', async (req, res) => {
  const q = weekQuery.extend({ classId: z.coerce.number().int().positive(), groupId: z.string().regex(/^(none|\d+)$/).optional() }).parse(req.query)
  await assertClassAccess(req.user!, q.classId)
  await assertHifdhClass(q.classId)
  const start = weekStartOf(q.date ?? todayISO())
  const students = await many(
    `SELECT s.id, s.full_name, g.name AS group_name
       FROM students s
       LEFT JOIN student_hifdh_plans p ON p.student_id = s.id
       LEFT JOIN hifdh_groups g ON g.id = p.group_id
      WHERE s.class_id = $1 AND s.status = 'active'
        AND ($2::text IS NULL OR ($2 = 'none' AND p.group_id IS NULL) OR ($2 <> 'none' AND p.group_id = $2::int))
      ORDER BY s.full_name`,
    [q.classId, q.groupId ?? null],
  )
  const week = await computeWeek(students.map((s) => s.id), start)
  const rows = students.map((s) => {
    const w = week.students.get(s.id)!
    return {
      studentId: s.id,
      fullName: s.full_name,
      groupName: s.group_name,
      days: w.days.map((d) => ({ date: d.date, weekday: d.weekday, total: d.marks.total, filled: !!(d.sabaq || d.murajaca || d.subacAm || d.subacPm) })),
      daysTotal: w.daysTotal,
      dayMax: w.dayMax,
      exam: w.exam?.score ?? null,
      examMax: w.examMax,
      grand: w.grand,
    }
  })
  const totals = rows.map((r) => r.grand)
  res.json({
    weekStart: week.start,
    weekEnd: week.end,
    examDate: week.examDate,
    students: rows.map((r) => ({ ...r, rank: rankOf(totals, r.grand) })).sort((a, b) => a.rank - b.rank || a.fullName.localeCompare(b.fullName)),
  })
})

