import { Router } from 'express'
import { z } from 'zod'
import { many, one, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { todayISO } from '../../lib/dates.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { isoDate, optionalText, parseId } from '../../lib/validate.js'
import { requirePermission } from '../auth/middleware.js'
import { assertClassAccess } from '../auth/scope.js'
import { subacJuz } from '../../../../shared/hifdh.js'
import { assertHifdhClass } from './service.js'

/**
 * Subac: the children take turns reciting ayahs of a juz; every mistake takes a point off.
 * The teacher picks the juz and the children, taps one button per mistake, then saves.
 * Mounted at /hifdh/subac (already authenticated, needs hifdh.read).
 */
export const subacRouter = Router()

const sessionSchema = z
  .object({
    classId: z.coerce.number().int().positive(),
    groupId: z.coerce.number().int().positive().nullable().optional(),
    date: isoDate,
    /** Recited from this surah to that one (whole surahs). Older sessions used juz only. */
    surahFrom: z.coerce.number().int().min(1).max(114).optional(),
    surahTo: z.coerce.number().int().min(1).max(114).optional(),
    juzFrom: z.coerce.number().int().min(1).max(30).optional(),
    juzTo: z.coerce.number().int().min(1).max(30).optional(),
    basePoints: z.coerce.number().int().min(1).max(100).default(5),
    /** 'am' = morning subac, 'pm' = afternoon subac. */
    slot: z.enum(['am', 'pm']).default('am'),
    note: optionalText(255),
    results: z
      .array(z.object({ studentId: z.coerce.number().int().positive(), mistakes: z.coerce.number().int().min(0).max(100) }))
      .min(1)
      .max(300),
  })
  .refine((d) => (d.surahFrom && d.surahTo) || (d.juzFrom && d.juzTo), { message: 'Choose the surahs of the subac', path: ['surahFrom'] })
  .transform((d) => {
    if (d.surahFrom && d.surahTo) return { ...d, ...subacJuz(d.surahFrom, d.surahTo), surahFrom: d.surahFrom, surahTo: d.surahTo }
    return { ...d, juzFrom: Math.min(d.juzFrom!, d.juzTo!), juzTo: Math.max(d.juzFrom!, d.juzTo!), surahFrom: null, surahTo: null }
  })

/** Ranked results of one session: fewest mistakes first, ties share a rank. */
async function loadSession(id: number) {
  const s = await one(
    `SELECT se.*, g.name AS group_name, u.full_name AS created_by_name
       FROM hifdh_subac_sessions se LEFT JOIN hifdh_groups g ON g.id = se.group_id LEFT JOIN users u ON u.id = se.created_by
      WHERE se.id = $1`,
    [id],
  )
  if (!s) throw notFound('Subac session')
  const rows = await many(
    `SELECT r.student_id, r.mistakes, st.full_name, st.admission_no,
            1 + (SELECT count(*) FROM hifdh_subac_results r2 WHERE r2.session_id = r.session_id AND r2.mistakes < r.mistakes)::int AS rank
       FROM hifdh_subac_results r JOIN students st ON st.id = r.student_id
      WHERE r.session_id = $1 ORDER BY r.mistakes, st.full_name`,
    [id],
  )
  const worst = rows.length ? Math.max(...rows.map((r) => r.mistakes)) : 0
  return {
    id: s.id,
    classId: s.class_id,
    groupId: s.group_id,
    groupName: s.group_name,
    date: s.session_date,
    juzFrom: s.juz_from,
    juzTo: s.juz_to,
    surahFrom: s.surah_from,
    surahTo: s.surah_to,
    basePoints: s.base_points,
    slot: s.slot as 'am' | 'pm',
    note: s.note,
    createdBy: s.created_by_name,
    results: rows.map((r) => ({
      studentId: r.student_id,
      fullName: r.full_name,
      admissionNo: r.admission_no,
      mistakes: r.mistakes,
      points: Math.max(0, s.base_points - r.mistakes),
      rank: r.rank,
      worst: worst > 0 && r.mistakes === worst,
    })),
  }
}

subacRouter.get('/', async (req, res) => {
  const { classId, groupId } = z
    .object({ classId: z.coerce.number().int().positive(), groupId: z.coerce.number().int().positive().optional() })
    .parse(req.query)
  await assertClassAccess(req.user!, classId)
  await assertHifdhClass(classId)
  const ids = await many<{ id: number }>(
    `SELECT id FROM hifdh_subac_sessions WHERE class_id = $1 AND ($2::int IS NULL OR group_id = $2) ORDER BY session_date DESC, id DESC LIMIT 30`,
    [classId, groupId ?? null],
  )
  const sessions = await Promise.all(ids.map((r) => loadSession(r.id)))
  res.json(sessions)
})

/** Everyone who can be put in a subac for a class (or one group). */
subacRouter.get('/students', async (req, res) => {
  const { classId, groupId } = z
    .object({ classId: z.coerce.number().int().positive(), groupId: z.coerce.number().int().positive().optional() })
    .parse(req.query)
  await assertClassAccess(req.user!, classId)
  await assertHifdhClass(classId)
  const rows = await many(
    `SELECT s.id, s.full_name, s.admission_no, p.group_id
       FROM students s LEFT JOIN student_hifdh_plans p ON p.student_id = s.id
      WHERE s.class_id = $1 AND s.status = 'active' AND ($2::int IS NULL OR p.group_id = $2)
      ORDER BY s.full_name`,
    [classId, groupId ?? null],
  )
  res.json(rows.map((r) => ({ id: r.id, fullName: r.full_name, admissionNo: r.admission_no, groupId: r.group_id })))
})

async function assertSessionStudents(classId: number, groupId: number | null | undefined, ids: number[]) {
  if (groupId) {
    const g = await one<{ class_id: number }>('SELECT class_id FROM hifdh_groups WHERE id = $1', [groupId])
    if (!g || g.class_id !== classId) throw badRequest('That group belongs to another class')
  }
  const valid = new Set(
    (await many<{ id: number }>(`SELECT id FROM students WHERE id = ANY($1::int[]) AND class_id = $2 AND status = 'active'`, [ids, classId])).map((r) => r.id),
  )
  if (ids.some((x) => !valid.has(x))) throw badRequest('A student in the list is not in this class')
}

subacRouter.post('/', requirePermission('hifdh.write'), async (req, res) => {
  const d = sessionSchema.parse(req.body)
  await assertClassAccess(req.user!, d.classId)
  await assertHifdhClass(d.classId)
  if (d.date > todayISO()) throw badRequest('Cannot record a future date')
  const ids = [...new Set(d.results.map((r) => r.studentId))]
  await assertSessionStudents(d.classId, d.groupId, ids)
  const id = await tx(async (c) => {
    const row = await one(
      `INSERT INTO hifdh_subac_sessions (class_id, group_id, session_date, juz_from, juz_to, base_points, slot, note, created_by, surah_from, surah_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [d.classId, d.groupId ?? null, d.date, d.juzFrom, d.juzTo, d.basePoints, d.slot, d.note, req.user!.id, d.surahFrom, d.surahTo],
      c,
    )
    for (const r of d.results) {
      await c.query('INSERT INTO hifdh_subac_results (session_id, student_id, mistakes) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [row.id, r.studentId, r.mistakes])
    }
    await logActivity({ userId: req.user!.id, action: 'hifdh.subac', entity: 'class', entityId: d.classId, summary: `Subac ${d.surahFrom ? `surah ${d.surahFrom}-${d.surahTo}` : `juz ${d.juzFrom}-${d.juzTo}`}: ${ids.length} students` }, c)
    return row.id as number
  })
  res.status(201).json(await loadSession(id))
})

subacRouter.put('/:id', requirePermission('hifdh.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const cur = await one<{ class_id: number }>('SELECT class_id FROM hifdh_subac_sessions WHERE id = $1', [id])
  if (!cur) throw notFound('Subac session')
  await assertClassAccess(req.user!, cur.class_id)
  const d = sessionSchema.parse({ ...req.body, classId: cur.class_id })
  const ids = [...new Set(d.results.map((r) => r.studentId))]
  await assertSessionStudents(cur.class_id, d.groupId, ids)
  await tx(async (c) => {
    await c.query(
      'UPDATE hifdh_subac_sessions SET group_id=$2, session_date=$3, juz_from=$4, juz_to=$5, base_points=$6, slot=$7, note=$8, surah_from=$9, surah_to=$10, updated_at=now() WHERE id=$1',
      [id, d.groupId ?? null, d.date, d.juzFrom, d.juzTo, d.basePoints, d.slot, d.note, d.surahFrom, d.surahTo],
    )
    await c.query('DELETE FROM hifdh_subac_results WHERE session_id = $1', [id])
    for (const r of d.results) {
      await c.query('INSERT INTO hifdh_subac_results (session_id, student_id, mistakes) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [id, r.studentId, r.mistakes])
    }
    await logActivity({ userId: req.user!.id, action: 'hifdh.subac.update', entity: 'class', entityId: cur.class_id, summary: `Subac #${id} updated` }, c)
  })
  res.json(await loadSession(id))
})

subacRouter.delete('/:id', requirePermission('hifdh.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const cur = await one<{ class_id: number }>('SELECT class_id FROM hifdh_subac_sessions WHERE id = $1', [id])
  if (!cur) throw notFound('Subac session')
  await assertClassAccess(req.user!, cur.class_id)
  await tx(async (c) => {
    await c.query('DELETE FROM hifdh_subac_sessions WHERE id = $1', [id])
    await logActivity({ userId: req.user!.id, action: 'hifdh.subac.delete', entity: 'class', entityId: cur.class_id, summary: `Subac #${id} deleted` }, c)
  })
  res.json({ ok: true })
})
