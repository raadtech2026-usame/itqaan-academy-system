import { Router } from 'express'
import { z } from 'zod'
import { ATTENDANCE_STATUSES } from '../../../../shared/constants.js'
import { many, one, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { addDays, diffDays, todayISO } from '../../lib/dates.js'
import { badRequest, forbidden, notFound } from '../../lib/errors.js'
import { isoDate, parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { assertClassAccess, classScope } from '../auth/scope.js'
import { can, seesAllClasses } from '../auth/permissions.js'
import { getSetting } from '../settings/service.js'

export const attendanceRouter = Router()
attendanceRouter.use(requireAuth, requirePermission('attendance.read'))

/** Returns the roster for a class on a date, with any existing marks. */
attendanceRouter.get('/sheet', async (req, res) => {
  const { classId, date } = z
    .object({ classId: z.coerce.number().int().positive(), date: isoDate.default(todayISO()) })
    .parse(req.query)
  await assertClassAccess(req.user!, classId)
  const cls = await one('SELECT id, name, level FROM classes WHERE id = $1', [classId])
  if (!cls) throw notFound('Class')

  const rows = await many(
    `SELECT s.id AS student_id, s.full_name, s.admission_no, s.gender,
            a.status, a.note, a.updated_at, u.full_name AS marked_by_name
       FROM students s
       LEFT JOIN attendance_records a ON a.student_id = s.id AND a.attendance_date = $2
       LEFT JOIN users u ON u.id = a.marked_by
      WHERE s.class_id = $1 AND s.status = 'active' AND s.enrollment_date <= $2
      ORDER BY s.full_name`,
    [classId, date],
  )
  const { teacherAttendanceEditDays } = await getSetting('permissions')
  const { workingDays } = await getSetting('school')
  const today = todayISO()
  const age = diffDays(today, date)
  const editable = can(req.user!, 'attendance.write') && date <= today && (seesAllClasses(req.user!) || age <= teacherAttendanceEditDays)
  res.json({
    class: cls,
    date,
    isWorkingDay: workingDays.includes(new Date(`${date}T00:00:00Z`).getUTCDay()),
    editable,
    students: rows,
  })
})

const saveSchema = z.object({
  classId: z.coerce.number().int().positive(),
  date: isoDate,
  records: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        status: z.enum(ATTENDANCE_STATUSES),
        note: z.string().trim().max(255).optional().nullable(),
      }),
    )
    .min(1)
    .max(500),
})

/** Upserts attendance for many students at once (idempotent). */
attendanceRouter.put('/sheet', requirePermission('attendance.write'), async (req, res) => {
  const d = saveSchema.parse(req.body)
  await assertClassAccess(req.user!, d.classId)
  const today = todayISO()
  if (d.date > today) throw badRequest('Attendance cannot be recorded for a future date')
  if (!seesAllClasses(req.user!)) {
    const { teacherAttendanceEditDays } = await getSetting('permissions')
    if (diffDays(today, d.date) > teacherAttendanceEditDays) {
      throw forbidden(`Teachers can only record or change attendance within ${teacherAttendanceEditDays} days`)
    }
  }
  const saved = await tx(async (c) => {
    const ids = d.records.map((r) => r.studentId)
    const valid = await many<{ id: number }>(
      `SELECT id FROM students WHERE id = ANY($1::int[]) AND class_id = $2 AND status = 'active'`,
      [ids, d.classId],
      c,
    )
    if (valid.length !== new Set(ids).size) throw badRequest('Some students are not active members of this class')

    await c.query(
      `INSERT INTO attendance_records (student_id, class_id, attendance_date, status, note, marked_by)
       SELECT r.student_id, $1, $2, r.status, NULLIF(r.note, ''), $3
         FROM json_to_recordset($4::json) AS r(student_id int, status text, note text)
       ON CONFLICT (student_id, attendance_date) DO UPDATE SET
         status = EXCLUDED.status, note = EXCLUDED.note, class_id = EXCLUDED.class_id,
         marked_by = EXCLUDED.marked_by, updated_at = now()`,
      [d.classId, d.date, req.user!.id, JSON.stringify(d.records.map((r) => ({ student_id: r.studentId, status: r.status, note: r.note ?? null })))],
    )
    const counts = Object.fromEntries(ATTENDANCE_STATUSES.map((s) => [s, d.records.filter((r) => r.status === s).length]))
    const cls = await one('SELECT name FROM classes WHERE id = $1', [d.classId], c)
    await logActivity(
      {
        userId: req.user!.id,
        action: 'attendance.save',
        entity: 'class',
        entityId: d.classId,
        summary: `Attendance ${cls?.name} ${d.date}: ${counts.present}P ${counts.absent}A ${counts.late}L ${counts.excused}E`,
        details: counts,
      },
      c,
    )
    return counts
  })
  res.json({ ok: true, date: d.date, classId: d.classId, counts: saved })
})

/** Day overview across all (scoped) classes. */
attendanceRouter.get('/overview', async (req, res) => {
  const { date } = z.object({ date: isoDate.default(todayISO()) }).parse(req.query)
  const scope = await classScope(req.user!)
  const rows = await many(
    `SELECT c.id AS class_id, c.name,
            count(s.id)::int AS students,
            count(a.id)::int AS marked,
            count(a.id) FILTER (WHERE a.status = 'present')::int AS present,
            count(a.id) FILTER (WHERE a.status = 'absent')::int AS absent,
            count(a.id) FILTER (WHERE a.status = 'late')::int AS late,
            count(a.id) FILTER (WHERE a.status = 'excused')::int AS excused
       FROM classes c
       LEFT JOIN students s ON s.class_id = c.id AND s.status = 'active' AND s.enrollment_date <= $2
       LEFT JOIN attendance_records a ON a.student_id = s.id AND a.attendance_date = $2
      WHERE c.is_active AND ($1::int[] IS NULL OR c.id = ANY($1::int[]))
      GROUP BY c.id ORDER BY c.sort_order, c.name`,
    [scope, date],
  )
  res.json({ date, classes: rows })
})

/** One student's attendance history (scoped). */
attendanceRouter.get('/student/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const s = await one('SELECT class_id FROM students WHERE id = $1', [id])
  if (!s) throw notFound('Student')
  await assertClassAccess(req.user!, s.class_id)
  const { from, to } = z
    .object({ from: isoDate.default(addDays(todayISO(), -60)), to: isoDate.default(todayISO()) })
    .parse(req.query)
  res.json(
    await many(
      `SELECT attendance_date, status, note FROM attendance_records
        WHERE student_id = $1 AND attendance_date BETWEEN $2 AND $3 ORDER BY attendance_date DESC`,
      [id, from, to],
    ),
  )
})
