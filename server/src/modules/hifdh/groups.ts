import { Router } from 'express'
import { z } from 'zod'
import { levelDuration, levelLines } from '../../../../shared/hifdh.js'
import { many, one, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { todayISO } from '../../lib/dates.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { optionalText, parseId } from '../../lib/validate.js'
import { requirePermission } from '../auth/middleware.js'
import { assertClassAccess } from '../auth/scope.js'
import { getSetting } from '../settings/service.js'
import { assertHifdhClass, loadProgress, logLevel } from './service.js'
import type { Queryable } from '../../db.js'

/** Mounted inside hifdhRouter (already authenticated, needs hifdh.read). */
export const groupsRouter = Router()

const daysField = z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7)
const uniqueDays = (d: number[]) => [...new Set(d)].sort((a, b) => a - b)

// ───────────────────────── Levels (admin) ─────────────────────────

const levelSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    juzFrom: z.coerce.number().int().min(1).max(30),
    juzTo: z.coerce.number().int().min(1).max(30),
    dailyLines: z.coerce.number().int().min(1).max(300),
    dailyLinesMax: z.coerce.number().int().min(1).max(300).nullable().optional(),
    days: daysField,
    notes: optionalText(255),
  })
  .refine((d) => d.juzFrom <= d.juzTo, { message: 'The first juz must not come after the last', path: ['juzTo'] })
  .refine((d) => !d.dailyLinesMax || d.dailyLinesMax >= d.dailyLines, { message: 'The most lines must not be below the least', path: ['dailyLinesMax'] })

const mapLevel = (l: any) => {
  const juzCount = l.juz_to - l.juz_from + 1
  const totalLines = Math.round(levelLines(l.juz_from, l.juz_to))
  return {
    id: l.id,
    name: l.name,
    juzFrom: l.juz_from,
    juzTo: l.juz_to,
    dailyLines: l.daily_lines,
    dailyLinesMax: l.daily_lines_max ?? l.daily_lines,
    days: l.days,
    notes: l.notes,
    juzCount,
    totalLines,
    duration: levelDuration(totalLines, (l.daily_lines + (l.daily_lines_max ?? l.daily_lines)) / 2, l.days.length),
    classes: l.classes ?? 0,
    groups: l.groups ?? 0,
    students: l.students ?? 0,
  }
}

groupsRouter.get('/levels', async (_req, res) => {
  const rows = await many(
    `SELECT l.*,
            (SELECT count(*) FROM hifdh_groups g WHERE g.level_id = l.id)::int AS groups,
            (SELECT count(*) FROM classes c WHERE c.hifdh_level_id = l.id)::int AS classes,
            (SELECT count(*) FROM students s JOIN classes c ON c.id = s.class_id AND c.hifdh_enabled
               LEFT JOIN student_hifdh_plans p ON p.student_id = s.id LEFT JOIN hifdh_groups g2 ON g2.id = p.group_id
              WHERE s.status = 'active' AND COALESCE(p.level_id, g2.level_id, c.hifdh_level_id) = l.id)::int AS students
       FROM hifdh_levels l ORDER BY l.sort_order, l.juz_from DESC, l.id`,
  )
  res.json(rows.map(mapLevel))
})

groupsRouter.post('/levels', requirePermission('settings.manage'), async (req, res) => {
  const d = levelSchema.parse(req.body)
  const row = await one(
    `INSERT INTO hifdh_levels (name, juz_from, juz_to, daily_lines, days, notes, daily_lines_max, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7, COALESCE((SELECT max(sort_order) + 1 FROM hifdh_levels), 0)) RETURNING *`,
    [d.name, d.juzFrom, d.juzTo, d.dailyLines, uniqueDays(d.days), d.notes, d.dailyLinesMax ?? null],
  )
  await logActivity({ userId: req.user!.id, action: 'hifdh.level.create', entity: 'hifdh_level', entityId: row.id, summary: `Hifdh level ${d.name}` })
  res.status(201).json(mapLevel(row))
})

groupsRouter.put('/levels/:id', requirePermission('settings.manage'), async (req, res) => {
  const id = parseId(req.params.id)
  const d = levelSchema.parse(req.body)
  const row = await one(
    `UPDATE hifdh_levels SET name=$2, juz_from=$3, juz_to=$4, daily_lines=$5, days=$6, notes=$7, daily_lines_max=$8, updated_at=now() WHERE id=$1 RETURNING *`,
    [id, d.name, d.juzFrom, d.juzTo, d.dailyLines, uniqueDays(d.days), d.notes, d.dailyLinesMax ?? null],
  )
  if (!row) throw notFound('Level')
  await logActivity({ userId: req.user!.id, action: 'hifdh.level.update', entity: 'hifdh_level', entityId: id, summary: `Hifdh level ${d.name}` })
  res.json(mapLevel(row))
})

groupsRouter.delete('/levels/:id', requirePermission('settings.manage'), async (req, res) => {
  const id = parseId(req.params.id)
  const row = await one('DELETE FROM hifdh_levels WHERE id = $1 RETURNING name', [id])
  if (!row) throw notFound('Level')
  await logActivity({ userId: req.user!.id, action: 'hifdh.level.delete', entity: 'hifdh_level', entityId: id, summary: `Deleted hifdh level ${row.name}` })
  res.json({ ok: true })
})

// ───────────────────────── One level for a whole class ─────────────────────────

groupsRouter.get('/class-level', async (req, res) => {
  const { classId } = z.object({ classId: z.coerce.number().int().positive() }).parse(req.query)
  await assertClassAccess(req.user!, classId)
  await assertHifdhClass(classId)
  const c = await one<{ hifdh_level_id: number | null }>('SELECT hifdh_level_id FROM classes WHERE id = $1', [classId])
  res.json({ levelId: c?.hifdh_level_id ?? null })
})

/** Children in a group with a level, or with a level of their own, keep it; everyone else follows the class. */
groupsRouter.put('/class-level', requirePermission('hifdh.write'), async (req, res) => {
  const d = z.object({ classId: z.coerce.number().int().positive(), levelId: z.coerce.number().int().positive().nullable() }).parse(req.body)
  await assertClassAccess(req.user!, d.classId)
  await assertHifdhClass(d.classId)
  const level = d.levelId ? await one<{ name: string }>('SELECT name FROM hifdh_levels WHERE id = $1', [d.levelId]) : null
  if (d.levelId && !level) throw badRequest('That level does not exist')
  const today = todayISO()
  const cfg = await getSetting('hifdh')
  await tx(async (c) => {
    const cls = await one<{ name: string; hifdh_level_id: number | null }>('SELECT name, hifdh_level_id FROM classes WHERE id = $1 FOR UPDATE', [d.classId], c)
    if (!cls || cls.hifdh_level_id === d.levelId) return
    await c.query('UPDATE classes SET hifdh_level_id = $2, updated_at = now() WHERE id = $1', [d.classId, d.levelId])
    const followers = await many<{ student_id: number }>(
      `SELECT p.student_id FROM student_hifdh_plans p JOIN students s ON s.id = p.student_id LEFT JOIN hifdh_groups g ON g.id = p.group_id
        WHERE s.class_id = $1 AND s.status = 'active' AND p.level_id IS NULL AND g.level_id IS NULL`,
      [d.classId],
      c,
    )
    const ids = followers.map((f) => f.student_id)
    // Their quota changed: measured from today on, the past is not judged again.
    await rebase(c, ids, today)
    if (d.levelId) {
      const prog = await loadProgress(ids, cfg, today, c)
      for (const id of ids) await logLevel(c, id, d.levelId, null, prog.get(id)?.lines ?? 0)
    }
    await logActivity({ userId: req.user!.id, action: 'hifdh.class.level', entity: 'class', entityId: d.classId, summary: `Hifdh level of ${cls.name}: ${level?.name ?? 'none'}` }, c)
  })
  res.json({ levelId: d.levelId })
})

// ───────────────────────── Groups (class teacher or admin) ─────────────────────────

const groupMax = (d: { dailyLines?: number | null; dailyLinesMax?: number | null }) => {
  if (!d.dailyLines) return null
  if (d.dailyLinesMax && d.dailyLinesMax < d.dailyLines) throw badRequest('The most lines must not be below the least')
  return d.dailyLinesMax ?? null
}

const groupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  levelId: z.coerce.number().int().positive().nullable().optional(),
  dailyLines: z.coerce.number().int().min(1).max(300).nullable().optional(),
  dailyLinesMax: z.coerce.number().int().min(1).max(300).nullable().optional(),
  days: daysField.nullable().optional(),
})

async function loadGroup(user: Express.Request['user'], id: number) {
  const g = await one<{ id: number; class_id: number; name: string; level_id: number | null }>('SELECT id, class_id, name, level_id FROM hifdh_groups WHERE id = $1', [id])
  if (!g) throw notFound('Group')
  await assertClassAccess(user!, g.class_id)
  return g
}

/**
 * Moves the "where they should be" checkpoint to today for these children (their quota/level changed),
 * so the past is not judged against the new quota.
 */
async function rebase(c: Queryable, studentIds: number[], today: string) {
  if (!studentIds.length) return
  await c.query(
    `UPDATE student_hifdh_plans p SET expect_from = $1,
            expect_lines = LEAST(9000, p.start_lines + COALESCE((SELECT sum(e.lines) FROM hifdh_entries e
                             WHERE e.student_id = p.student_id AND e.kind = 'sabaq' AND e.result <> 'not_done' AND e.entry_date < $1), 0))
      WHERE p.student_id = ANY($2::int[])`,
    [today, studentIds],
  )
}

groupsRouter.get('/groups', async (req, res) => {
  const { classId } = z.object({ classId: z.coerce.number().int().positive() }).parse(req.query)
  await assertClassAccess(req.user!, classId)
  await assertHifdhClass(classId)
  const cfg = await getSetting('hifdh')
  const groups = await many(
    `SELECT g.*, l.id AS eff_level_id, l.name AS level_name, l.juz_from, l.juz_to, l.daily_lines AS level_lines, l.daily_lines_max AS level_lines_max, l.days AS level_days
       FROM hifdh_groups g JOIN classes c ON c.id = g.class_id LEFT JOIN hifdh_levels l ON l.id = COALESCE(g.level_id, c.hifdh_level_id)
      WHERE g.class_id = $1 ORDER BY g.name`,
    [classId],
  )
  const members = await many<{ student_id: number; group_id: number }>(
    `SELECT p.student_id, p.group_id FROM student_hifdh_plans p JOIN students s ON s.id = p.student_id
      WHERE p.group_id = ANY($1::int[]) AND s.status = 'active'`,
    [groups.map((g) => g.id)],
  )
  const progress = await loadProgress(members.map((m) => m.student_id), cfg, todayISO())
  res.json(
    groups.map((g) => {
      const mine = members.filter((m) => m.group_id === g.id).map((m) => progress.get(m.student_id)!).filter(Boolean)
      const count = (s: string) => mine.filter((p) => p.status === s).length
      const quota = g.daily_lines
        ? { min: g.daily_lines, max: g.daily_lines_max ?? g.daily_lines }
        : g.level_lines
          ? { min: g.level_lines, max: g.level_lines_max ?? g.level_lines }
          : null
      const days: number[] = g.days ?? g.level_days ?? cfg.newDays
      const lvlPct = mine.length ? Math.round(mine.reduce((a, p) => a + (p.level?.percent ?? 0), 0) / mine.length) : 0
      return {
        id: g.id,
        classId: g.class_id,
        name: g.name,
        levelId: g.level_id,
        // Without a level of its own a group follows the class's.
        level: g.eff_level_id ? { id: g.eff_level_id, name: g.level_name, juzFrom: g.juz_from, juzTo: g.juz_to } : null,
        dailyLines: g.daily_lines,
        dailyLinesMax: g.daily_lines ? g.daily_lines_max ?? g.daily_lines : null,
        days: g.days,
        quota,
        effectiveDays: days,
        members: mine.length,
        memberIds: members.filter((m) => m.group_id === g.id).map((m) => m.student_id),
        levelPercent: lvlPct,
        onTrack: count('on_track') + count('ahead'),
        behind: count('behind'),
      }
    }),
  )
})

groupsRouter.post('/groups', requirePermission('hifdh.write'), async (req, res) => {
  const d = groupSchema.extend({ classId: z.coerce.number().int().positive() }).parse(req.body)
  await assertClassAccess(req.user!, d.classId)
  await assertHifdhClass(d.classId)
  if (d.levelId && !(await one('SELECT 1 FROM hifdh_levels WHERE id = $1', [d.levelId]))) throw badRequest('That level does not exist')
  if (await one('SELECT 1 FROM hifdh_groups WHERE class_id = $1 AND lower(name) = lower($2)', [d.classId, d.name])) throw badRequest('This class already has a group with that name')
  const row = await one(
    'INSERT INTO hifdh_groups (class_id, name, level_id, daily_lines, days, created_by, daily_lines_max) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [d.classId, d.name, d.levelId ?? null, d.dailyLines ?? null, d.days ? uniqueDays(d.days) : null, req.user!.id, groupMax(d)],
  )
  await logActivity({ userId: req.user!.id, action: 'hifdh.group.create', entity: 'hifdh_group', entityId: row.id, summary: `Hifdh group ${d.name}` })
  res.status(201).json({ id: row.id })
})

groupsRouter.put('/groups/:id', requirePermission('hifdh.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const g = await loadGroup(req.user, id)
  const d = groupSchema.parse(req.body)
  if (d.levelId && !(await one('SELECT 1 FROM hifdh_levels WHERE id = $1', [d.levelId]))) throw badRequest('That level does not exist')
  if (await one('SELECT 1 FROM hifdh_groups WHERE class_id = $1 AND lower(name) = lower($2) AND id <> $3', [g.class_id, d.name, id])) throw badRequest('This class already has a group with that name')
  const today = todayISO()
  await tx(async (c) => {
    await c.query('UPDATE hifdh_groups SET name=$2, level_id=$3, daily_lines=$4, days=$5, daily_lines_max=$6, updated_at=now() WHERE id=$1', [
      id, d.name, d.levelId ?? null, d.dailyLines ?? null, d.days ? uniqueDays(d.days) : null, groupMax(d),
    ])
    const members = await many<{ student_id: number; level_id: number | null }>('SELECT student_id, level_id FROM student_hifdh_plans WHERE group_id = $1', [id], c)
    // The group's level/quota/days changed: members are measured from today on.
    await rebase(c, members.map((m) => m.student_id), today)
    if ((d.levelId ?? null) !== g.level_id) {
      const cfg = await getSetting('hifdh')
      const prog = await loadProgress(members.map((m) => m.student_id), cfg, today, c)
      for (const m of members) if (!m.level_id) await logLevel(c, m.student_id, null, id, prog.get(m.student_id)?.lines ?? 0)
    }
    await logActivity({ userId: req.user!.id, action: 'hifdh.group.update', entity: 'hifdh_group', entityId: id, summary: `Hifdh group ${d.name}` }, c)
  })
  res.json({ ok: true })
})

groupsRouter.delete('/groups/:id', requirePermission('hifdh.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const g = await loadGroup(req.user, id)
  await tx(async (c) => {
    const members = await many<{ student_id: number }>('SELECT student_id FROM student_hifdh_plans WHERE group_id = $1', [id], c)
    await c.query('DELETE FROM hifdh_groups WHERE id = $1', [id])
    await rebase(c, members.map((m) => m.student_id), todayISO())
    await logActivity({ userId: req.user!.id, action: 'hifdh.group.delete', entity: 'hifdh_group', entityId: id, summary: `Deleted hifdh group ${g.name}` }, c)
  })
  res.json({ ok: true })
})

groupsRouter.put('/groups/:id/members', requirePermission('hifdh.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const g = await loadGroup(req.user, id)
  const { studentIds } = z.object({ studentIds: z.array(z.coerce.number().int().positive()).max(300) }).parse(req.body)
  const ids = [...new Set(studentIds)]
  const valid = new Set(
    (await many<{ id: number }>(`SELECT id FROM students WHERE id = ANY($1::int[]) AND class_id = $2 AND status = 'active'`, [ids, g.class_id])).map((r) => r.id),
  )
  if (ids.some((x) => !valid.has(x))) throw badRequest('A student in the list is not in this class')
  const today = todayISO()
  const cfg = await getSetting('hifdh')
  await tx(async (c) => {
    const before = await many<{ student_id: number; group_id: number | null; level_id: number | null }>(
      'SELECT student_id, group_id, level_id FROM student_hifdh_plans WHERE student_id = ANY($1::int[]) OR group_id = $2',
      [ids, id],
      c,
    )
    const had = new Map(before.map((b) => [b.student_id, b]))
    const removed = before.filter((b) => b.group_id === id && !ids.includes(b.student_id)).map((b) => b.student_id)
    if (removed.length) await c.query('UPDATE student_hifdh_plans SET group_id = NULL, updated_at = now() WHERE student_id = ANY($1::int[])', [removed])
    const added = ids.filter((x) => had.get(x)?.group_id !== id)
    const prog = await loadProgress(added, cfg, today, c)
    for (const sid of added) {
      await c.query(
        `INSERT INTO student_hifdh_plans (student_id, start_date, start_lines, group_id, updated_by) VALUES ($1,$2,0,$3,$4)
         ON CONFLICT (student_id) DO UPDATE SET group_id = EXCLUDED.group_id, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [sid, today, id, req.user!.id],
      )
      if (!had.get(sid)?.level_id) await logLevel(c, sid, null, id, prog.get(sid)?.lines ?? 0)
    }
    await rebase(c, [...removed, ...added.filter((x) => had.has(x))], today)
    await logActivity({ userId: req.user!.id, action: 'hifdh.group.members', entity: 'hifdh_group', entityId: id, summary: `Hifdh group ${g.name}: ${ids.length} members` }, c)
  })
  res.json({ members: ids.length })
})
