import { Router } from 'express'
import { z } from 'zod'
import { many, one, pool, query } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { forbidden, notFound } from '../../lib/errors.js'
import { parseId } from '../../lib/validate.js'
import { requireAnyPermission, requireAuth, requirePermission, type SessionUser } from '../auth/middleware.js'
import { classScope } from '../auth/scope.js'
import { photoSchema, savePhoto } from './service.js'

/** Pictures of the students. Only signed-in staff whose pages show students, and a teacher only for their own classes. */
export const photosRouter = Router()
photosRouter.use(requireAuth, requireAnyPermission('students.read', 'attendance.read', 'hifdh.read', 'fees.read'))

async function studentInScope(user: SessionUser, id: number) {
  const s = await one<{ full_name: string; class_id: number | null }>('SELECT full_name, class_id FROM students WHERE id = $1', [id])
  if (!s) throw notFound('Student')
  const scope = await classScope(user)
  if (scope && (s.class_id === null || !scope.includes(s.class_id))) throw forbidden('This student is not in your classes')
  return s
}

/** Who has a picture: student id → key. The pages look the picture up by the student they show. */
photosRouter.get('/', async (req, res) => {
  const rows = await many<{ id: number; key: string }>(
    `SELECT p.student_id AS id, p.photo_key AS key FROM student_photos p JOIN students s ON s.id = p.student_id
      WHERE $1::int[] IS NULL OR s.class_id = ANY($1::int[])`,
    [await classScope(req.user!)],
  )
  res.json(Object.fromEntries(rows.map((r) => [r.id, r.key])))
})

photosRouter.get('/:id/:key', async (req, res) => {
  const id = parseId(req.params.id)
  const { size } = z.object({ size: z.enum(['photo', 'thumb']).default('thumb') }).parse(req.query)
  await studentInScope(req.user!, id)
  const row = await one<{ mime: string; data: Buffer }>(`SELECT mime, ${size} AS data FROM student_photos WHERE student_id = $1 AND photo_key = $2`, [id, String(req.params.key)])
  if (!row) throw notFound('Picture')
  // Only in this person's own browser. The key in the address changes with the picture.
  res.set('Cache-Control', 'private, max-age=2592000, immutable').type(row.mime).send(row.data)
})

photosRouter.put('/:id', requirePermission('students.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const input = photoSchema.parse(req.body)
  const s = await studentInScope(req.user!, id)
  const key = await savePhoto(pool, id, input, req.user!.id)
  await logActivity({ userId: req.user!.id, action: 'student.photo', entity: 'student', entityId: id, summary: `Picture of ${s.full_name}` })
  res.json({ key })
})

photosRouter.delete('/:id', requirePermission('students.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const s = await studentInScope(req.user!, id)
  await query('DELETE FROM student_photos WHERE student_id = $1', [id])
  await logActivity({ userId: req.user!.id, action: 'student.photo.delete', entity: 'student', entityId: id, summary: `Removed the picture of ${s.full_name}` })
  res.status(204).end()
})
