import { Router } from 'express'
import { z } from 'zod'
import { SCHEDULE_KINDS, scheduleProblem, timeToMinutes } from '../../../../shared/schedule.js'
import { many, one, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { optionalText, parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { assertClassAccess } from '../auth/scope.js'
import { can } from '../auth/permissions.js'

export const scheduleRouter = Router()
scheduleRouter.use(requireAuth, requirePermission('schedule.read'))

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time HH:MM')

const slotSchema = z.object({
  startTime: hhmm,
  endTime: hhmm,
  title: z.string().trim().min(1, 'Enter a title').max(80),
  titleEn: optionalText(80),
  kind: z.enum(SCHEDULE_KINDS),
  note: optionalText(255),
})

const saveSchema = z.object({ slots: z.array(slotSchema).max(40) })

scheduleRouter.get('/class/:classId', async (req, res) => {
  const classId = parseId(req.params.classId, 'class id')
  await assertClassAccess(req.user!, classId)
  const cls = await one('SELECT id, name, level FROM classes WHERE id = $1', [classId])
  if (!cls) throw notFound('Class')
  const rows = await many<{
    id: number
    start_time: string
    end_time: string
    title: string
    title_en: string | null
    kind: string
    note: string | null
  }>(
    `SELECT id, to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time,
            title, title_en, kind, note
       FROM schedule_slots WHERE class_id = $1 ORDER BY start_time, id`,
    [classId],
  )
  res.json({
    class: cls,
    canEdit: can(req.user!.role, 'schedule.write'),
    slots: rows.map((r) => ({
      id: r.id,
      startTime: r.start_time,
      endTime: r.end_time,
      minutes: timeToMinutes(r.end_time) - timeToMinutes(r.start_time),
      title: r.title,
      titleEn: r.title_en,
      kind: r.kind,
      note: r.note,
    })),
  })
})

/** Replaces the class timetable. The class teacher (or an admin) may do this. */
scheduleRouter.put('/class/:classId', requirePermission('schedule.write'), async (req, res) => {
  const classId = parseId(req.params.classId, 'class id')
  await assertClassAccess(req.user!, classId)
  const { slots } = saveSchema.parse(req.body)
  const problem = scheduleProblem(slots)
  if (problem) {
    throw badRequest(
      problem.reason === 'range'
        ? `Row ${problem.index + 1}: the end time must be after the start time`
        : `Row ${problem.index + 1} overlaps with another period`,
    )
  }
  const cls = await one<{ name: string }>('SELECT name FROM classes WHERE id = $1', [classId])
  if (!cls) throw notFound('Class')

  await tx(async (c) => {
    await c.query('DELETE FROM schedule_slots WHERE class_id = $1', [classId])
    for (const s of slots) {
      await c.query(
        `INSERT INTO schedule_slots (class_id, start_time, end_time, title, title_en, kind, note, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [classId, s.startTime, s.endTime, s.title, s.titleEn, s.kind, s.note, req.user!.id],
      )
    }
    await logActivity(
      { userId: req.user!.id, action: 'schedule.update', entity: 'class', entityId: classId, summary: `Updated timetable of ${cls.name} (${slots.length} periods)` },
      c,
    )
  })
  res.json({ saved: slots.length })
})
