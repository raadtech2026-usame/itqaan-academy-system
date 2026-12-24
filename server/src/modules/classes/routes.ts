import { Router } from 'express'
import { z } from 'zod'
import { many, one, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { todayISO } from '../../lib/dates.js'
import { conflict, notFound } from '../../lib/errors.js'
import { money, optionalText, parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { classScope } from '../auth/scope.js'
import { can } from '../auth/permissions.js'
import type { Permission } from '../../../../shared/constants.js'

export const classesRouter = Router()
classesRouter.use(requireAuth)

const classSchema = z.object({
  name: z.string().trim().min(1).max(80),
  level: optionalText(120),
  ageRange: optionalText(40),
  room: optionalText(40),
  capacity: z.coerce.number().int().positive().max(500).nullable().optional().transform((v) => v ?? null),
  defaultTuition: money.nullable().optional().transform((v) => v ?? null),
  isActive: z.boolean().default(true),
  /** Uses the Qur'an hifdh module (Xanaano / Higgaad classes do not). */
  hifdhEnabled: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  teacherIds: z.array(z.coerce.number().int().positive()).max(20).default([]),
})

/** Lists classes with student counts, teachers and today's attendance completion. */
classesRouter.get('/', requirePermission('classes.read'), async (req, res) => {
  const scope = await classScope(req.user!)
  const includeInactive = req.query.all === '1' && can(req.user!, 'classes.write')
  const rows = await many(
    `SELECT c.id, c.name, c.level, c.age_range, c.room, c.capacity, c.default_tuition, c.is_active, c.hifdh_enabled, c.sort_order,
            (SELECT count(*)::int FROM students s WHERE s.class_id = c.id AND s.status = 'active') AS student_count,
            (SELECT count(*)::int FROM attendance_records a
               JOIN students s ON s.id = a.student_id AND s.status = 'active'
              WHERE a.class_id = c.id AND a.attendance_date = $2) AS marked_today,
            COALESCE((SELECT json_agg(json_build_object('id', u.id, 'fullName', u.full_name) ORDER BY u.full_name)
                        FROM class_teachers ct JOIN users u ON u.id = ct.teacher_id
                       WHERE ct.class_id = c.id AND u.is_active), '[]') AS teachers
       FROM classes c
      WHERE ($1::int[] IS NULL OR c.id = ANY($1::int[]))
        AND ($3::boolean OR c.is_active)
      ORDER BY c.sort_order, c.name`,
    [scope, todayISO(), includeInactive],
  )
  // Everyone gets the class list for filters; figures from a closed area stay out of it.
  const attendance = can(req.user!, 'attendance.read')
  const tuition = ['students.write', 'fees.read', 'classes.write'].some((p) => can(req.user!, p as Permission))
  res.json(rows.map((r) => ({ ...r, marked_today: attendance ? r.marked_today : 0, default_tuition: tuition ? r.default_tuition : null })))
})

async function saveTeachers(c: Parameters<Parameters<typeof tx>[0]>[0], classId: number, teacherIds: number[]) {
  await c.query('DELETE FROM class_teachers WHERE class_id = $1', [classId])
  if (teacherIds.length) {
    await c.query(
      `INSERT INTO class_teachers (class_id, teacher_id)
       SELECT $1, u.id FROM users u WHERE u.id = ANY($2::int[]) AND u.role = 'teacher' ON CONFLICT DO NOTHING`,
      [classId, teacherIds],
    )
  }
}

classesRouter.post('/', requirePermission('classes.write'), async (req, res) => {
  const d = classSchema.parse(req.body)
  const row = await tx(async (c) => {
    const r = await one(
      `INSERT INTO classes (name, level, age_range, room, capacity, default_tuition, is_active, sort_order, hifdh_enabled)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [d.name, d.level, d.ageRange, d.room, d.capacity, d.defaultTuition, d.isActive, d.sortOrder, d.hifdhEnabled],
      c,
    )
    await saveTeachers(c, r.id, d.teacherIds)
    await logActivity({ userId: req.user!.id, action: 'class.create', entity: 'class', entityId: r.id, summary: `Created class ${d.name}` }, c)
    return r
  })
  res.status(201).json(row)
})

classesRouter.put('/:id', requirePermission('classes.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const d = classSchema.parse(req.body)
  const row = await tx(async (c) => {
    const r = await one(
      `UPDATE classes SET name=$1, level=$2, age_range=$3, room=$4, capacity=$5, default_tuition=$6, is_active=$7,
              sort_order=$8, hifdh_enabled=$10, updated_at=now() WHERE id=$9 RETURNING *`,
      [d.name, d.level, d.ageRange, d.room, d.capacity, d.defaultTuition, d.isActive, d.sortOrder, id, d.hifdhEnabled],
      c,
    )
    if (!r) throw notFound('Class')
    await saveTeachers(c, id, d.teacherIds)
    await logActivity({ userId: req.user!.id, action: 'class.update', entity: 'class', entityId: id, summary: `Updated class ${d.name}` }, c)
    return r
  })
  res.json(row)
})

classesRouter.delete('/:id', requirePermission('classes.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const used = await one<{ n: number }>('SELECT count(*)::int AS n FROM students WHERE class_id = $1', [id])
  if (used && used.n > 0) throw conflict('This class has students. Move them or deactivate the class instead.')
  const r = await one('DELETE FROM classes WHERE id = $1 RETURNING name', [id])
  if (!r) throw notFound('Class')
  await logActivity({ userId: req.user!.id, action: 'class.delete', entity: 'class', entityId: id, summary: `Deleted class ${r.name}` })
  res.status(204).end()
})
