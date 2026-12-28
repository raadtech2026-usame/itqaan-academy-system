import { Router } from 'express'
import { z } from 'zod'
import { gradeLines, seqLayout, expectedSeries, HIFDH_RESULTS, positionOf, subacJuz, TOTAL_LINES } from '../../../../shared/hifdh.js'
import { validAyah } from '../../../../shared/quran.js'
import { countLines, juzOfAyah, rangeRuns } from '../../../../shared/mushaf.js'
import { many, one, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { diffDays, todayISO, weekday } from '../../lib/dates.js'
import { groupsRouter } from './groups.js'
import { subacRouter } from './subac.js'
import { weeklyRouter } from './weekly.js'
import { badRequest, forbidden, notFound } from '../../lib/errors.js'
import { isoDate, optionalText, parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission, type SessionUser } from '../auth/middleware.js'
import { assertClassAccess } from '../auth/scope.js'
import { can, seesAllClasses } from '../auth/permissions.js'
import { getSetting } from '../settings/service.js'
import { assertHifdhClass, dayFlags, loadProgress, logLevel, studentWithAccess } from './service.js'

export const hifdhRouter = Router()
hifdhRouter.use(requireAuth, requirePermission('hifdh.read'))
hifdhRouter.use(groupsRouter)
hifdhRouter.use('/subac', subacRouter)
hifdhRouter.use(weeklyRouter)

const classQuery = z.object({
  classId: z.coerce.number().int().positive(),
  date: isoDate.optional(),
  /** A group id, 'none' (children without a group) or empty for the whole class. */
  groupId: z.string().regex(/^(none|\d+)$/).optional(),
})

/** SQL fragment + params for the optional group filter on a student query (alias `s`). */
function groupFilter(groupId: string | undefined, nextParam: number): { sql: string; params: unknown[] } {
  if (!groupId) return { sql: '', params: [] }
  if (groupId === 'none') return { sql: ` AND NOT EXISTS (SELECT 1 FROM student_hifdh_plans gp WHERE gp.student_id = s.id AND gp.group_id IS NOT NULL)`, params: [] }
  return { sql: ` AND EXISTS (SELECT 1 FROM student_hifdh_plans gp WHERE gp.student_id = s.id AND gp.group_id = $${nextParam})`, params: [Number(groupId)] }
}

/** Teachers may record/change a day within the same window as attendance; admins always. */
async function editableOn(user: SessionUser, date: string): Promise<boolean> {
  const today = todayISO()
  if (date > today) return false
  if (seesAllClasses(user)) return true
  const { teacherAttendanceEditDays } = await getSetting('permissions')
  return diffDays(today, date) <= teacherAttendanceEditDays
}

async function assertEditable(user: SessionUser, date: string) {
  if (date > todayISO()) throw badRequest('Cannot record a future date')
  if (!(await editableOn(user, date))) {
    const { teacherAttendanceEditDays } = await getSetting('permissions')
    throw forbidden(`Teachers can only record or change a day within ${teacherAttendanceEditDays} days`)
  }
}

// ───────────────────────── Config ─────────────────────────

hifdhRouter.get('/config', async (req, res) => {
  const [cfg, perms, scoring, subac] = await Promise.all([getSetting('hifdh'), getSetting('permissions'), getSetting('hifdhScoring'), getSetting('subac')])
  res.json({ ...cfg, canManage: can(req.user!, 'settings.manage'), teacherEditDays: perms.teacherAttendanceEditDays, scoring, subacMode: subac.mode })
})

// ───────────────────────── Daily sheet ─────────────────────────

const rangeFields = {
  surahFrom: z.coerce.number().int().min(1).max(114).nullable().optional(),
  ayahFrom: z.coerce.number().int().min(1).nullable().optional(),
  surahTo: z.coerce.number().int().min(1).max(114).nullable().optional(),
  ayahTo: z.coerce.number().int().min(1).nullable().optional(),
}

const entrySchema = z.object({
  ...rangeFields,
  lines: z.coerce.number().int().min(0).max(300).default(0),
  /** Left out = graded from the lines against the child's range (lessons only). */
  result: z.enum(HIFDH_RESULTS).optional(),
  note: optionalText(255),
  /** Quick tick (✓): done as assigned, no surah/ayah range recorded. */
  quick: z.boolean().optional(),
})
type EntryInput = z.infer<typeof entrySchema>

const subacInput = z.object({
  slot: z.enum(['am', 'pm']),
  /** Recited from this surah to that one (whole surahs). */
  surahFrom: z.coerce.number().int().min(1).max(114),
  surahTo: z.coerce.number().int().min(1).max(114),
  mistakes: z.coerce.number().int().min(0).max(100),
})

const sheetSchema = z.object({
  classId: z.coerce.number().int().positive(),
  date: isoDate,
  records: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        /** undefined = leave as is, null = remove, object = save. */
        sabaq: entrySchema.nullable().optional(),
        murajaca: entrySchema.nullable().optional(),
        /** A subac taken today, recorded with the lesson. */
        subac: subacInput.optional(),
        /** The morning and the afternoon subac together. */
        subacs: z.array(subacInput).max(2).optional(),
      }),
    )
    .min(1)
    .max(300),
})

const mapEntry = (e: any) =>
  e
    ? {
        surahFrom: e.surah_from,
        ayahFrom: e.ayah_from,
        surahTo: e.surah_to,
        ayahTo: e.ayah_to,
        lines: e.lines,
        result: e.result,
        note: e.note,
      }
    : null

hifdhRouter.get('/sheet', async (req, res) => {
  const { classId, date = todayISO(), groupId } = classQuery.parse(req.query)
  await assertClassAccess(req.user!, classId)
  await assertHifdhClass(classId)
  const cls = await one('SELECT id, name, level FROM classes WHERE id = $1', [classId])
  if (!cls) throw notFound('Class')
  const cfg = await getSetting('hifdh')

  const gf = groupFilter(groupId, 3)
  const students = await many(
    `SELECT s.id AS student_id, s.full_name, s.admission_no, s.gender, a.status AS attendance
       FROM students s
       LEFT JOIN attendance_records a ON a.student_id = s.id AND a.attendance_date = $2
      WHERE s.class_id = $1 AND s.status = 'active' AND s.enrollment_date <= $2${gf.sql}
      ORDER BY s.full_name`,
    [classId, date, ...gf.params],
  )
  const ids = students.map((s) => s.student_id as number)
  const [entries, progress, subacs] = await Promise.all([
    ids.length ? many('SELECT * FROM hifdh_entries WHERE student_id = ANY($1::int[]) AND entry_date = $2', [ids, date]) : [],
    loadProgress(ids, cfg, todayISO()),
    ids.length
      ? many(
          `SELECT r.student_id, r.mistakes, se.slot, se.juz_from, se.juz_to, se.surah_from, se.surah_to, se.base_points
             FROM hifdh_subac_results r JOIN hifdh_subac_sessions se ON se.id = r.session_id
            WHERE r.student_id = ANY($1::int[]) AND se.session_date = $2 ORDER BY se.id DESC`,
          [ids, date],
        )
      : [],
  ])
  const subacOf = (id: number, slot: 'am' | 'pm') => {
    const r = subacs.find((x: any) => x.student_id === id && x.slot === slot)
    return r ? { juzFrom: r.juz_from, juzTo: r.juz_to, surahFrom: r.surah_from, surahTo: r.surah_to, mistakes: r.mistakes, points: Math.max(0, r.base_points - r.mistakes), basePoints: r.base_points } : null
  }

  const wd = weekday(date)
  res.json({
    class: cls,
    date,
    dayType: cfg.newDays.includes(wd) ? 'new' : wd === cfg.examDay ? 'exam' : 'off',
    editable: await editableOn(req.user!, date),
    students: students.map((s) => ({
      studentId: s.student_id,
      fullName: s.full_name,
      admissionNo: s.admission_no,
      gender: s.gender,
      attendance: s.attendance,
      progress: progress.get(s.student_id),
      /** True when this child memorises on this weekday (their group/level/own timetable). */
      scheduled: (progress.get(s.student_id)?.days ?? cfg.newDays).includes(wd),
      sabaq: mapEntry(entries.find((e: any) => e.student_id === s.student_id && e.kind === 'sabaq')),
      murajaca: mapEntry(entries.find((e: any) => e.student_id === s.student_id && e.kind === 'murajaca')),
      subac: { am: subacOf(s.student_id, 'am'), pm: subacOf(s.student_id, 'pm') },
    })),
  })
})

/** Points a subac starts from; each mistake takes one off. */
const SUBAC_POINTS = 5

/** Checks an entry against the student's track and returns the DB values. */
function entryValues(e: EntryInput, kind: 'sabaq' | 'murajaca', who: string) {
  if (e.result === 'not_done') {
    return { surahFrom: null, ayahFrom: null, surahTo: null, ayahTo: null, lines: 0 }
  }
  const { surahFrom, ayahFrom, surahTo, ayahTo } = e
  if (e.quick && !surahFrom) {
    if (kind === 'sabaq' && e.lines < 1) throw badRequest(`${who}: enter the number of lines (sadar)`)
    return { surahFrom: null, ayahFrom: null, surahTo: null, ayahTo: null, lines: e.lines }
  }
  if (!surahFrom || !ayahFrom || !surahTo || !ayahTo) throw badRequest(`${who}: choose where the lesson starts and ends`)
  if (!validAyah(surahFrom, ayahFrom) || !validAyah(surahTo, ayahTo)) throw badRequest(`${who}: that ayah does not exist in the surah`)
  if (surahFrom === surahTo && ayahTo < ayahFrom) throw badRequest(`${who}: the end comes before the start`)
  // The lines come from the mushaf itself, never from the client.
  const lines = countLines(surahFrom, ayahFrom, surahTo, ayahTo)
  if (kind === 'sabaq' && lines > 300) throw badRequest(`${who}: a lesson cannot be longer than 300 lines`)
  return { surahFrom, ayahFrom, surahTo, ayahTo, lines: Math.min(300, lines) }
}

hifdhRouter.put('/sheet', requirePermission('hifdh.write'), async (req, res) => {
  const d = sheetSchema.parse(req.body)
  await assertClassAccess(req.user!, d.classId)
  await assertHifdhClass(d.classId)
  await assertEditable(req.user!, d.date)

  const ids = d.records.map((r) => r.studentId)
  const valid = await many<{ id: number; full_name: string; has_plan: boolean }>(
    `SELECT s.id, s.full_name, (p.student_id IS NOT NULL) AS has_plan
       FROM students s LEFT JOIN student_hifdh_plans p ON p.student_id = s.id
      WHERE s.id = ANY($1::int[]) AND s.class_id = $2 AND s.status = 'active'`,
    [ids, d.classId],
  )
  const by = new Map(valid.map((v) => [v.id, v]))
  // A new lesson must stay inside the child's level (e.g. a juz 30 child cannot be given Nuh).
  const levelOf = await loadProgress(ids, await getSetting('hifdh'), todayISO())
  for (const r of d.records) {
    const e = r.sabaq
    const lv = levelOf.get(r.studentId)?.level
    if (!e || !lv || e.result === 'not_done' || !e.surahFrom || !e.ayahFrom || !e.surahTo || !e.ayahTo) continue
    if (!validAyah(e.surahFrom, e.ayahFrom) || !validAyah(e.surahTo, e.ayahTo)) continue
    const lo = Math.min(lv.juzFrom, lv.juzTo)
    const hi = Math.max(lv.juzFrom, lv.juzTo)
    const juz = rangeRuns(e.surahFrom, e.ayahFrom, e.surahTo, e.ayahTo).flatMap((r) => [juzOfAyah(r.surah, r.from), juzOfAyah(r.surah, r.to)])
    if (!juz.length) continue
    const a = Math.min(...juz)
    const b = Math.max(...juz)
    if (a < lo || b > hi) {
      const name = by.get(r.studentId)?.full_name ?? ''
      throw badRequest(`${name}: this lesson is in juz ${a === b ? a : `${a}–${b}`}, but the level "${lv.name}" is juz ${lo === hi ? lo : `${lo}–${hi}`}. Change the child's level first, or choose a surah inside the level.`)
    }
  }
  let saved = 0
  await tx(async (c) => {
    for (const r of d.records) {
      const st = by.get(r.studentId)
      if (!st) throw badRequest('A student in the list is not in this class')
      for (const kind of ['sabaq', 'murajaca'] as const) {
        const e = r[kind]
        if (e === undefined) continue
        if (e === null) {
          await c.query('DELETE FROM hifdh_entries WHERE student_id = $1 AND entry_date = $2 AND kind = $3', [r.studentId, d.date, kind])
          continue
        }
        const v = entryValues(e, kind, st.full_name)
        const result = e.result ?? (kind === 'sabaq' ? gradeLines(v.lines, levelOf.get(r.studentId)!.pace) : null)
        if (!result) throw badRequest(`${st.full_name}: choose how the revision went`)
        if (!st.has_plan) {
          // Every child in a Qur'an class memorises: the plan starts with the first entry.
          await c.query('INSERT INTO student_hifdh_plans (student_id, start_date, start_lines, updated_by) VALUES ($1,$2,0,$3) ON CONFLICT DO NOTHING', [r.studentId, d.date, req.user!.id])
          st.has_plan = true
        }
        await c.query(
          `INSERT INTO hifdh_entries (student_id, entry_date, kind, surah_from, ayah_from, surah_to, ayah_to, lines, result, note, recorded_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           ON CONFLICT (student_id, entry_date, kind) DO UPDATE SET
             surah_from = EXCLUDED.surah_from, ayah_from = EXCLUDED.ayah_from, surah_to = EXCLUDED.surah_to,
             ayah_to = EXCLUDED.ayah_to, lines = EXCLUDED.lines,
             result = EXCLUDED.result, note = EXCLUDED.note, recorded_by = EXCLUDED.recorded_by, updated_at = now()`,
          [r.studentId, d.date, kind, v.surahFrom, v.ayahFrom, v.surahTo, v.ayahTo, v.lines, result, e.note, req.user!.id],
        )
        saved++
      }
      for (const { slot, surahFrom, surahTo, mistakes } of [...(r.subac ? [r.subac] : []), ...(r.subacs ?? [])]) {
        const { juzFrom, juzTo } = subacJuz(surahFrom, surahTo)
        const done = await one(
          `SELECT 1 FROM hifdh_subac_results r JOIN hifdh_subac_sessions se ON se.id = r.session_id
            WHERE r.student_id = $1 AND se.session_date = $2 AND se.slot = $3`,
          [r.studentId, d.date, slot],
          c,
        )
        if (done) throw badRequest(`${st.full_name}: this subac is already recorded`)
        // Children tested on the same surahs in the same slot share one session, so they are ranked together.
        const session =
          (await one<{ id: number }>(
            `SELECT id FROM hifdh_subac_sessions
              WHERE class_id = $1 AND session_date = $2 AND slot = $3 AND surah_from = $4 AND surah_to = $5 AND group_id IS NULL AND base_points = $6 ORDER BY id LIMIT 1`,
            [d.classId, d.date, slot, surahFrom, surahTo, SUBAC_POINTS],
            c,
          )) ??
          (await one<{ id: number }>(
            `INSERT INTO hifdh_subac_sessions (class_id, session_date, slot, juz_from, juz_to, surah_from, surah_to, base_points, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
            [d.classId, d.date, slot, juzFrom, juzTo, surahFrom, surahTo, SUBAC_POINTS, req.user!.id],
            c,
          ))
        await c.query('INSERT INTO hifdh_subac_results (session_id, student_id, mistakes) VALUES ($1,$2,$3)', [session!.id, r.studentId, mistakes])
        saved++
      }
    }
    await logActivity({ userId: req.user!.id, action: 'hifdh.record', entity: 'class', entityId: d.classId, summary: `Hifdh ${d.date}: ${saved} entries`, details: { students: ids.length } }, c)
  })
  res.json({ saved })
})

// ───────────────────────── Class progress board ─────────────────────────

hifdhRouter.get('/board', async (req, res) => {
  const { classId, groupId } = classQuery.parse(req.query)
  await assertClassAccess(req.user!, classId)
  await assertHifdhClass(classId)
  const cfg = await getSetting('hifdh')
  const gf = groupFilter(groupId, 2)
  const students = await many(
    `SELECT s.id, s.full_name, s.admission_no, s.gender FROM students s WHERE s.class_id = $1 AND s.status = 'active'${gf.sql} ORDER BY s.full_name`,
    [classId, ...gf.params],
  )
  const progress = await loadProgress(
    students.map((s) => s.id),
    cfg,
    todayISO(),
  )
  const latest = students.length
    ? await many<{ student_id: number; score: number; exam_date: string }>(
        `SELECT DISTINCT ON (student_id) student_id, score, exam_date FROM hifdh_exams
          WHERE student_id = ANY($1::int[]) ORDER BY student_id, exam_date DESC`,
        [students.map((s) => s.id)],
      )
    : []
  res.json({
    students: students.map((s) => ({
      studentId: s.id,
      fullName: s.full_name,
      admissionNo: s.admission_no,
      gender: s.gender,
      progress: progress.get(s.id),
      lastExam: latest.find((l) => l.student_id === s.id) ?? null,
    })),
  })
})

// ───────────────────────── Weekly exam & competition ─────────────────────────

const examSheetSchema = z.object({
  classId: z.coerce.number().int().positive(),
  date: isoDate,
  records: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        /** null = remove the result. */
        score: z.coerce.number().int().min(0).max(100).nullable(),
        /** Marks per exam part (key → marks). When given, the score is their sum. */
        parts: z.record(z.string(), z.coerce.number().min(0)).nullable().optional(),
        scope: optionalText(200),
        note: optionalText(255),
      }),
    )
    .min(1)
    .max(300),
})

hifdhRouter.get('/exams/sheet', async (req, res) => {
  const { classId, date = todayISO() } = classQuery.parse(req.query)
  await assertClassAccess(req.user!, classId)
  await assertHifdhClass(classId)
  const cls = await one('SELECT id, name, level FROM classes WHERE id = $1', [classId])
  if (!cls) throw notFound('Class')
  const cfg = await getSetting('hifdh')
  const rows = await many(
    `SELECT s.id AS student_id, s.full_name, s.admission_no, s.gender, a.status AS attendance,
            e.score, e.parts, e.scope, e.note,
            CASE WHEN e.score IS NULL THEN NULL
                 ELSE 1 + (SELECT count(*) FROM hifdh_exams e2 JOIN students s2 ON s2.id = e2.student_id
                            WHERE s2.class_id = $1 AND e2.exam_date = $2 AND e2.score > e.score)::int END AS rank
       FROM students s
       LEFT JOIN attendance_records a ON a.student_id = s.id AND a.attendance_date = $2
       LEFT JOIN hifdh_exams e ON e.student_id = s.id AND e.exam_date = $2
      WHERE s.class_id = $1 AND s.status = 'active' AND s.enrollment_date <= $2
      ORDER BY s.full_name`,
    [classId, date],
  )
  const progress = await loadProgress(
    rows.map((r) => r.student_id),
    cfg,
    todayISO(),
  )
  res.json({
    class: cls,
    date,
    isExamDay: weekday(date) === cfg.examDay,
    editable: await editableOn(req.user!, date),
    students: rows.map((r) => {
      const p = progress.get(r.student_id)
      return {
        studentId: r.student_id,
        fullName: r.full_name,
        admissionNo: r.admission_no,
        gender: r.gender,
        attendance: r.attendance,
        score: r.score,
        parts: r.parts ?? null,
        scope: r.scope,
        note: r.note,
        rank: r.rank,
        /** Hint for the "what was examined" box. */
        currentJuz: p?.hasPlan ? p.position.quranJuz : null,
      }
    }),
  })
})

hifdhRouter.put('/exams/sheet', requirePermission('hifdh.write'), async (req, res) => {
  const d = examSheetSchema.parse(req.body)
  await assertClassAccess(req.user!, d.classId)
  await assertHifdhClass(d.classId)
  await assertEditable(req.user!, d.date)
  const ids = d.records.map((r) => r.studentId)
  const valid = new Set(
    (await many<{ id: number }>(`SELECT id FROM students WHERE id = ANY($1::int[]) AND class_id = $2 AND status = 'active'`, [ids, d.classId])).map((r) => r.id),
  )
  const { examParts } = await getSetting('hifdhScoring')
  let saved = 0
  await tx(async (c) => {
    for (const r of d.records) {
      if (!valid.has(r.studentId)) throw badRequest('A student in the list is not in this class')
      let parts: Record<string, number> | null = null
      if (r.parts) {
        parts = {}
        for (const p of examParts) {
          const v = Math.round((r.parts[p.key] ?? 0) * 10) / 10
          if (v > p.max) throw badRequest(`${p.en}: the most is ${p.max}`)
          parts[p.key] = v
        }
        r.score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0))
      }
      if (r.score === null) {
        await c.query('DELETE FROM hifdh_exams WHERE student_id = $1 AND exam_date = $2', [r.studentId, d.date])
        continue
      }
      await c.query(
        `INSERT INTO hifdh_exams (student_id, exam_date, scope, score, parts, note, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (student_id, exam_date) DO UPDATE SET scope = EXCLUDED.scope, score = EXCLUDED.score, parts = EXCLUDED.parts,
           note = EXCLUDED.note, recorded_by = EXCLUDED.recorded_by, updated_at = now()`,
        [r.studentId, d.date, r.scope, r.score, parts ? JSON.stringify(parts) : null, r.note, req.user!.id],
      )
      saved++
    }
    await logActivity({ userId: req.user!.id, action: 'hifdh.exam', entity: 'class', entityId: d.classId, summary: `Hifdh exam ${d.date}: ${saved} results` }, c)
  })
  res.json({ saved })
})

// ───────────────────────── One student ─────────────────────────

const planSchema = z.object({
  startDate: isoDate,
  startLines: z.coerce.number().int().min(0).max(TOTAL_LINES).default(0),
  dailyTarget: z.coerce.number().int().min(1).max(300).nullable().optional().transform((v) => v ?? null),
  dailyTargetMax: z.coerce.number().int().min(1).max(300).nullable().optional().transform((v) => v ?? null),
  notes: optionalText(500),
  groupId: z.coerce.number().int().positive().nullable().optional(),
  levelId: z.coerce.number().int().positive().nullable().optional(),
  days: z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7).nullable().optional(),
})

hifdhRouter.put('/student/:id/plan', requirePermission('hifdh.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const s = await studentWithAccess(req.user!, id)
  const d = planSchema.parse(req.body)
  if (d.startDate > todayISO()) throw badRequest('The start date cannot be in the future')
  if (d.dailyTarget && d.dailyTargetMax && d.dailyTargetMax < d.dailyTarget) throw badRequest('The most lines must not be below the least')
  if (d.groupId) {
    const g = await one<{ class_id: number }>('SELECT class_id FROM hifdh_groups WHERE id = $1', [d.groupId])
    if (!g || g.class_id !== s.class_id) throw badRequest('That group belongs to another class')
  }
  if (d.levelId && !(await one('SELECT 1 FROM hifdh_levels WHERE id = $1', [d.levelId]))) throw badRequest('That level does not exist')
  const prev = await one<{ level_id: number | null; group_id: number | null }>('SELECT level_id, group_id FROM student_hifdh_plans WHERE student_id = $1', [id])
  await tx(async (c) => {
    await c.query(
      `INSERT INTO student_hifdh_plans (student_id, start_date, start_lines, daily_target, notes, group_id, level_id, days, updated_by, daily_target_max)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (student_id) DO UPDATE SET start_date = EXCLUDED.start_date,
         start_lines = EXCLUDED.start_lines, daily_target = EXCLUDED.daily_target, daily_target_max = EXCLUDED.daily_target_max, notes = EXCLUDED.notes,
         group_id = EXCLUDED.group_id, level_id = EXCLUDED.level_id, days = EXCLUDED.days,
         expect_from = NULL, expect_lines = NULL,
         updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [id, d.startDate, d.startLines, d.dailyTarget, d.notes, d.groupId ?? null, d.levelId ?? null, d.days ?? null, req.user!.id, d.dailyTarget ? d.dailyTargetMax : null],
    )
    if ((prev?.level_id ?? null) !== (d.levelId ?? null) || (prev?.group_id ?? null) !== (d.groupId ?? null)) {
      await logLevel(c, id, d.levelId ?? null, d.groupId ?? null, d.startLines)
    }
    await logActivity({ userId: req.user!.id, action: 'hifdh.plan', entity: 'student', entityId: id, summary: `Hifdh plan for ${s.full_name}` }, c)
  })
  const cfg = await getSetting('hifdh')
  res.json((await loadProgress([id], cfg, todayISO())).get(id))
})

hifdhRouter.get('/student/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const s = await studentWithAccess(req.user!, id)
  const cfg = await getSetting('hifdh')
  const today = todayISO()
  const progress = (await loadProgress([id], cfg, today)).get(id)!

  const [entries, exams, allSabaq, absences, levelLog, subac] = await Promise.all([
    many(
      `SELECT e.*, u.full_name AS recorded_by_name FROM hifdh_entries e LEFT JOIN users u ON u.id = e.recorded_by
        WHERE e.student_id = $1 ORDER BY e.entry_date DESC, e.kind LIMIT 120`,
      [id],
    ),
    many(
      `SELECT e.exam_date, e.score, e.scope, e.note,
              1 + (SELECT count(*) FROM hifdh_exams e2 JOIN students s2 ON s2.id = e2.student_id
                    WHERE s2.class_id = $2 AND e2.exam_date = e.exam_date AND e2.score > e.score)::int AS rank,
              (SELECT count(*) FROM hifdh_exams e2 JOIN students s2 ON s2.id = e2.student_id
                WHERE s2.class_id = $2 AND e2.exam_date = e.exam_date)::int AS participants
         FROM hifdh_exams e WHERE e.student_id = $1 ORDER BY e.exam_date DESC LIMIT 40`,
      [id, s.class_id],
    ),
    many<{ entry_date: string; lines: number }>(
      `SELECT entry_date, sum(lines)::int AS lines FROM hifdh_entries
        WHERE student_id = $1 AND kind = 'sabaq' AND result <> 'not_done' GROUP BY entry_date`,
      [id],
    ),
    many<{ attendance_date: string }>(`SELECT attendance_date FROM attendance_records WHERE student_id = $1 AND status IN ('absent','excused')`, [id]),
    many(`SELECT level_id, level_name, started_on, lines_at_start FROM hifdh_level_log WHERE student_id = $1 ORDER BY started_on DESC, id DESC LIMIT 20`, [id]),
    many(
      `SELECT se.id, se.slot, se.session_date, se.juz_from, se.juz_to, se.surah_from, se.surah_to, se.base_points, r.mistakes,
              1 + (SELECT count(*) FROM hifdh_subac_results r2 WHERE r2.session_id = se.id AND r2.mistakes < r.mistakes)::int AS rank,
              (SELECT count(*) FROM hifdh_subac_results r2 WHERE r2.session_id = se.id)::int AS participants
         FROM hifdh_subac_results r JOIN hifdh_subac_sessions se ON se.id = r.session_id
        WHERE r.student_id = $1 ORDER BY se.session_date DESC, se.id DESC LIMIT 20`,
      [id],
    ),
  ])

  // Weekly series: where the child is vs. where they should be.
  let series: { date: string; actual: number; expMin: number; expMax: number }[] = []
  if (progress.hasPlan && progress.baseDate) {
    const { dates, flags } = dayFlags(progress.baseDate!, today, progress.days, new Set(absences.map((a) => a.attendance_date)))
    const exp = expectedSeries(cfg.pace, progress.baseLines, flags, progress.quota)
    const perDay = new Map(allSabaq.map((r) => [r.entry_date, r.lines]))
    let actual = progress.baseLines
    dates.forEach((d, i) => {
      actual = Math.min(TOTAL_LINES, actual + (perDay.get(d) ?? 0))
      if (i % 7 === 6 || i === dates.length - 1) series.push({ date: d, actual, expMin: exp.min[i], expMax: exp.max[i] })
    })
    // Keep the chart light: at most ~60 points.
    if (series.length > 60) {
      const step = Math.ceil(series.length / 60)
      series = series.filter((_, i) => i % step === 0 || i === series.length - 1)
    }
  }

  // Per-juz completion for the map.
  const juzMap = seqLayout(cfg.juzOrder).map((j, i) => ({
    seq: i + 1,
    quranJuz: j.juz,
    lines: progress.juzCover[j.juz - 1],
    total: Math.round(j.len),
    current: j.juz === progress.position.quranJuz && progress.lines > 0 && progress.lines < TOTAL_LINES,
  }))

  res.json({
    student: { id: s.id, fullName: s.full_name, admissionNo: s.admission_no, gender: s.gender, dateOfBirth: s.date_of_birth, classId: s.class_id, className: s.class_name },
    progress,
    position: positionOf(progress.lines, cfg.juzOrder),
    juzMap,
    series,
    levelLog: levelLog.map((l: any) => ({ levelId: l.level_id, levelName: l.level_name, startedOn: l.started_on, linesAtStart: l.lines_at_start })),
    subac: subac.map((x: any) => ({ id: x.id, slot: x.slot, date: x.session_date, juzFrom: x.juz_from, juzTo: x.juz_to, surahFrom: x.surah_from, surahTo: x.surah_to, basePoints: x.base_points, mistakes: x.mistakes, rank: x.rank, participants: x.participants })),
    entries: entries.map((e: any) => ({ date: e.entry_date, kind: e.kind, ...mapEntry(e), recordedBy: e.recorded_by_name })),
    exams: exams.map((e: any) => ({ date: e.exam_date, score: e.score, scope: e.scope, note: e.note, rank: e.rank, participants: e.participants })),
    canWrite: can(req.user!, 'hifdh.write') && (seesAllClasses(req.user!) || (await one('SELECT 1 FROM class_teachers WHERE class_id = $1 AND teacher_id = $2', [s.class_id, req.user!.id])) !== null),
  })
})
