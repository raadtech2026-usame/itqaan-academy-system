import { Router } from 'express'
import { z } from 'zod'
import { many, one, pool } from '../../db.js'
import { profitSummary } from '../expenses/service.js'
import { addDays, todayISO } from '../../lib/dates.js'
import { badRequest, forbidden } from '../../lib/errors.js'
import { isoDate } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { classScope } from '../auth/scope.js'
import { getSetting } from '../settings/service.js'

export const reportsRouter = Router()
reportsRouter.use(requireAuth)

/** Per-student attendance summary over a date range. Teachers: own classes only. */
reportsRouter.get('/attendance', requirePermission('attendance.read'), async (req, res) => {
  const f = z
    .object({
      from: isoDate.default(addDays(todayISO(), -30)),
      to: isoDate.default(todayISO()),
      classId: z.coerce.number().int().positive().optional(),
    })
    .parse(req.query)
  if (f.from > f.to) throw badRequest('"From" must be before "To"')
  const scope = await classScope(req.user!)
  const rows = await many(
    `SELECT s.id, s.admission_no, s.full_name, c.name AS class_name,
            count(a.id)::int AS days,
            count(a.id) FILTER (WHERE a.status = 'present')::int AS present,
            count(a.id) FILTER (WHERE a.status = 'absent')::int AS absent,
            count(a.id) FILTER (WHERE a.status = 'late')::int AS late,
            count(a.id) FILTER (WHERE a.status = 'excused')::int AS excused
       FROM students s
       LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN attendance_records a ON a.student_id = s.id AND a.attendance_date BETWEEN $1 AND $2
      WHERE s.status = 'active'
        AND ($3::int IS NULL OR s.class_id = $3)
        AND ($4::int[] IS NULL OR s.class_id = ANY($4::int[]))
      GROUP BY s.id, c.name, c.sort_order
      ORDER BY c.sort_order, s.full_name`,
    [f.from, f.to, f.classId ?? null, scope],
  )
  res.json({
    from: f.from,
    to: f.to,
    rows: rows.map((r) => ({ ...r, rate: r.days ? Math.round(((r.present + r.late) / r.days) * 1000) / 10 : null })),
  })
})

/** Outstanding balances per student (admin / finance). */
reportsRouter.get('/balances', requirePermission('reports.read', 'fees.read'), async (req, res) => {
  const f = z.object({ classId: z.coerce.number().int().positive().optional() }).parse(req.query)
  const rows = await many(
    `SELECT s.id, s.admission_no, s.full_name, c.name AS class_name, s.guardian_name, s.guardian_phone,
            count(i.id)::int AS open_invoices,
            COALESCE(sum(i.total - i.amount_paid),0) AS balance,
            min(i.due_date) AS oldest_due
       FROM students s
       JOIN invoices i ON i.student_id = s.id AND i.status IN ('unpaid','partial')
       LEFT JOIN classes c ON c.id = s.class_id
      WHERE ($1::int IS NULL OR s.class_id = $1)
      GROUP BY s.id, c.name
      HAVING sum(i.total - i.amount_paid) > 0
      ORDER BY balance DESC`,
    [f.classId ?? null],
  )
  res.json({ rows, total: rows.reduce((s, r) => s + r.balance, 0) })
})

// ───────────────────────── Deep reports ─────────────────────────

const rangeSchema = z.object({
  from: isoDate.default(addDays(todayISO(), -30)),
  to: isoDate.default(todayISO()),
  classId: z.coerce.number().int().positive().optional(),
})

function parseRange(q: unknown) {
  const r = rangeSchema.parse(q)
  if (r.from > r.to) throw badRequest('"From" must be before "To"')
  return r
}

const pct = (num: number, den: number) => (den ? Math.round((num / den) * 1000) / 10 : null)

/**
 * School-wide overview for a date range: enrollment, attendance, finance, staff.
 * Admin / finance only (contains financial data).
 */
reportsRouter.get('/overview', requirePermission('reports.read', 'fees.read'), async (req, res) => {
  const { from, to, classId } = parseRange(req.query)
  const cls = classId ?? null
  const today = todayISO()

  const [students, byClass, newByMonth, ages, attendance, attByClass, attTrend, absentees, finance, finByClass,
    components, methods, collectedByMonth, aging, staff] = await Promise.all([
    one(
      `SELECT count(*) FILTER (WHERE status='active')::int AS active,
              count(*) FILTER (WHERE status='inactive')::int AS inactive,
              count(*) FILTER (WHERE status='graduated')::int AS graduated,
              count(*) FILTER (WHERE status='withdrawn')::int AS withdrawn,
              count(*) FILTER (WHERE status='active' AND gender='male')::int AS boys,
              count(*) FILTER (WHERE status='active' AND gender='female')::int AS girls,
              count(*) FILTER (WHERE enrollment_date BETWEEN $1 AND $2)::int AS new_in_range,
              count(*) FILTER (WHERE status='active' AND p.bus_enabled)::int AS bus,
              count(*) FILTER (WHERE status='active' AND p.food_enabled)::int AS food,
              count(*) FILTER (WHERE status='active' AND consent_media)::int AS media_consent,
              count(*) FILTER (WHERE status='active' AND (coalesce(allergies,'') <> '' OR coalesce(medical_notes,'') <> ''
                                                         OR coalesce(regular_medication,'') <> ''))::int AS health_alerts,
              count(*) FILTER (WHERE status='active' AND can_read_quran)::int AS can_read_quran
         FROM students s LEFT JOIN student_fee_plans p ON p.student_id = s.id
        WHERE ($3::int IS NULL OR s.class_id = $3)`,
      [from, to, cls],
    ),
    many(
      `SELECT c.id, c.name, c.capacity,
              count(s.id)::int AS students,
              count(s.id) FILTER (WHERE s.gender='male')::int AS boys,
              count(s.id) FILTER (WHERE s.gender='female')::int AS girls,
              count(s.id) FILTER (WHERE p.bus_enabled)::int AS bus,
              count(s.id) FILTER (WHERE p.food_enabled)::int AS food,
              COALESCE(sum(p.total_amount),0) AS monthly_fees,
              COALESCE((SELECT string_agg(u.full_name, ', ') FROM class_teachers ct JOIN users u ON u.id = ct.teacher_id
                         WHERE ct.class_id = c.id AND u.is_active), '') AS teachers
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id AND s.status = 'active'
         LEFT JOIN student_fee_plans p ON p.student_id = s.id
        WHERE c.is_active AND ($1::int IS NULL OR c.id = $1)
        GROUP BY c.id ORDER BY c.sort_order, c.name`,
      [cls],
    ),
    many(
      `SELECT to_char(enrollment_date, 'YYYY-MM') AS month, count(*)::int AS n
         FROM students WHERE enrollment_date BETWEEN $1 AND $2 AND ($3::int IS NULL OR class_id = $3)
        GROUP BY 1 ORDER BY 1`,
      [from, to, cls],
    ),
    many(
      `SELECT CASE WHEN date_of_birth IS NULL THEN 'unknown'
                   ELSE extract(year FROM age($1::date, date_of_birth))::int::text END AS age,
              count(*)::int AS n
         FROM students WHERE status='active' AND ($2::int IS NULL OR class_id = $2)
        GROUP BY 1 ORDER BY (CASE WHEN min(date_of_birth) IS NULL THEN 999 ELSE min(extract(year FROM age($1::date, date_of_birth)))::int END)`,
      [today, cls],
    ),
    one(
      `SELECT count(*)::int AS marked,
              count(*) FILTER (WHERE status='present')::int AS present,
              count(*) FILTER (WHERE status='late')::int AS late,
              count(*) FILTER (WHERE status='absent')::int AS absent,
              count(*) FILTER (WHERE status='excused')::int AS excused,
              count(DISTINCT attendance_date)::int AS days
         FROM attendance_records WHERE attendance_date BETWEEN $1 AND $2 AND ($3::int IS NULL OR class_id = $3)`,
      [from, to, cls],
    ),
    many(
      `SELECT c.name, count(a.id)::int AS marked,
              count(a.id) FILTER (WHERE a.status='present')::int AS present,
              count(a.id) FILTER (WHERE a.status='late')::int AS late,
              count(a.id) FILTER (WHERE a.status='absent')::int AS absent,
              count(a.id) FILTER (WHERE a.status='excused')::int AS excused
         FROM classes c LEFT JOIN attendance_records a ON a.class_id = c.id AND a.attendance_date BETWEEN $1 AND $2
        WHERE c.is_active AND ($3::int IS NULL OR c.id = $3)
        GROUP BY c.id ORDER BY c.sort_order, c.name`,
      [from, to, cls],
    ),
    many(
      `SELECT attendance_date AS date, count(*)::int AS marked,
              count(*) FILTER (WHERE status IN ('present','late'))::int AS attended
         FROM attendance_records WHERE attendance_date BETWEEN $1 AND $2 AND ($3::int IS NULL OR class_id = $3)
        GROUP BY 1 ORDER BY 1`,
      [from, to, cls],
    ),
    many(
      `SELECT s.id, s.full_name, s.admission_no, c.name AS class_name, s.guardian_phone,
              count(*)::int AS absences
         FROM attendance_records a JOIN students s ON s.id = a.student_id LEFT JOIN classes c ON c.id = s.class_id
        WHERE a.status='absent' AND a.attendance_date BETWEEN $1 AND $2 AND s.status='active'
          AND ($3::int IS NULL OR s.class_id = $3)
        GROUP BY s.id, c.name HAVING count(*) >= 2 ORDER BY absences DESC, s.full_name LIMIT 25`,
      [from, to, cls],
    ),
    one(
      `SELECT count(*) FILTER (WHERE i.status <> 'void')::int AS invoices,
              count(*) FILTER (WHERE i.status = 'paid')::int AS paid,
              count(*) FILTER (WHERE i.status = 'partial')::int AS partial,
              count(*) FILTER (WHERE i.status = 'unpaid')::int AS unpaid,
              count(*) FILTER (WHERE i.status = 'void')::int AS void,
              COALESCE(sum(i.total) FILTER (WHERE i.status <> 'void'),0) AS billed,
              COALESCE(sum(i.amount_paid) FILTER (WHERE i.status <> 'void'),0) AS collected_on_invoices,
              (SELECT COALESCE(sum(p.amount),0) FROM payments p JOIN students s2 ON s2.id = p.student_id
                WHERE p.paid_on BETWEEN $1 AND $2 AND ($3::int IS NULL OR s2.class_id = $3)) AS received_in_range,
              (SELECT COALESCE(sum(i2.total - i2.amount_paid),0) FROM invoices i2 JOIN students s3 ON s3.id = i2.student_id
                WHERE i2.status IN ('unpaid','partial') AND ($3::int IS NULL OR s3.class_id = $3)) AS outstanding_all
         FROM invoices i JOIN students s ON s.id = i.student_id
        WHERE i.issue_date BETWEEN $1 AND $2 AND ($3::int IS NULL OR s.class_id = $3)`,
      [from, to, cls],
    ),
    many(
      `SELECT c.name, COALESCE(sum(i.total),0) AS billed, COALESCE(sum(i.amount_paid),0) AS collected,
              COALESCE(sum(i.total - i.amount_paid),0) AS outstanding
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id
         LEFT JOIN invoices i ON i.student_id = s.id AND i.status <> 'void' AND i.issue_date BETWEEN $1 AND $2
        WHERE c.is_active AND ($3::int IS NULL OR c.id = $3)
        GROUP BY c.id ORDER BY c.sort_order, c.name`,
      [from, to, cls],
    ),
    many(
      `SELECT ii.item_type, COALESCE(sum(ii.amount),0) AS amount
         FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id JOIN students s ON s.id = i.student_id
        WHERE i.status <> 'void' AND i.issue_date BETWEEN $1 AND $2 AND ($3::int IS NULL OR s.class_id = $3)
        GROUP BY ii.item_type`,
      [from, to, cls],
    ),
    many(
      `SELECT p.method, count(*)::int AS n, COALESCE(sum(p.amount),0) AS amount
         FROM payments p JOIN students s ON s.id = p.student_id
        WHERE p.paid_on BETWEEN $1 AND $2 AND ($3::int IS NULL OR s.class_id = $3)
        GROUP BY p.method ORDER BY amount DESC`,
      [from, to, cls],
    ),
    many(
      `SELECT to_char(p.paid_on, 'YYYY-MM') AS month, COALESCE(sum(p.amount),0) AS amount, count(*)::int AS n
         FROM payments p JOIN students s ON s.id = p.student_id
        WHERE p.paid_on BETWEEN $1 AND $2 AND ($3::int IS NULL OR s.class_id = $3)
        GROUP BY 1 ORDER BY 1`,
      [from, to, cls],
    ),
    one(
      `SELECT COALESCE(sum(i.total - i.amount_paid) FILTER (WHERE i.due_date >= $1 OR i.due_date IS NULL),0) AS not_due,
              COALESCE(sum(i.total - i.amount_paid) FILTER (WHERE i.due_date < $1 AND i.due_date >= $1::date - 30),0) AS d1_30,
              COALESCE(sum(i.total - i.amount_paid) FILTER (WHERE i.due_date < $1::date - 30 AND i.due_date >= $1::date - 60),0) AS d31_60,
              COALESCE(sum(i.total - i.amount_paid) FILTER (WHERE i.due_date < $1::date - 60),0) AS d60_plus
         FROM invoices i JOIN students s ON s.id = i.student_id
        WHERE i.status IN ('unpaid','partial') AND ($2::int IS NULL OR s.class_id = $2)`,
      [today, cls],
    ),
    many(
      `SELECT st.id, st.full_name, st.position, st.phone, st.monthly_salary, u.username,
              COALESCE((SELECT string_agg(c.name, ', ' ORDER BY c.sort_order) FROM class_teachers ct
                         JOIN classes c ON c.id = ct.class_id WHERE ct.teacher_id = st.user_id), '') AS classes,
              (SELECT count(*)::int FROM students s WHERE s.status='active' AND s.class_id IN
                 (SELECT class_id FROM class_teachers WHERE teacher_id = st.user_id)) AS students,
              (SELECT count(*)::int FROM attendance_records a WHERE a.marked_by = st.user_id AND a.attendance_date BETWEEN $1 AND $2) AS marks_recorded,
              (SELECT COALESCE(sum(e.amount),0) FROM expenses e WHERE e.staff_id = st.id AND e.category='salary'
                 AND e.status='posted' AND e.expense_date BETWEEN $1 AND $2) AS salary_paid
         FROM staff st LEFT JOIN users u ON u.id = st.user_id
        WHERE st.is_active
        ORDER BY st.position = 'admin' DESC, st.position = 'teacher' DESC, st.full_name`,
      [from, to],
    ),
  ])

  res.json({
    from, to, generatedAt: new Date().toISOString(),
    students: { ...students, byClass, newByMonth, ages },
    attendance: {
      ...attendance,
      rate: pct(attendance.present + attendance.late, attendance.marked),
      byClass: attByClass.map((r) => ({ ...r, rate: pct(r.present + r.late, r.marked) })),
      trend: attTrend.map((r) => ({ ...r, rate: pct(r.attended, r.marked) })),
      absentees,
    },
    finance: {
      ...finance,
      collectionRate: pct(finance.collected_on_invoices, finance.billed),
      byClass: finByClass,
      components,
      methods,
      collectedByMonth,
      aging,
    },
    // Profit & loss is school-wide (expenses are not tied to a class).
    profit: await profitSummary(from, to, pool),
    staff,
  })
})

/** Profit & loss (income vs expenses) for a date range. */
reportsRouter.get('/profit', requirePermission('reports.read', 'expenses.read'), async (req, res) => {
  const { from, to } = parseRange(req.query)
  const [summary, expenses] = await Promise.all([
    profitSummary(from, to, pool),
    many(
      `SELECT e.expense_no, e.expense_date, e.category, e.description, e.amount, e.method, e.reference,
              st.full_name AS staff_name, e.salary_period, e.base_salary, e.bonus, e.deduction
         FROM expenses e LEFT JOIN staff st ON st.id = e.staff_id
        WHERE e.status = 'posted' AND e.expense_date BETWEEN $1 AND $2
        ORDER BY e.expense_date, e.id`,
      [from, to],
    ),
  ])
  res.json({ ...summary, expensesList: expenses })
})

/** Payments received in a date range. */
reportsRouter.get('/payments', requirePermission('reports.read', 'fees.read'), async (req, res) => {
  const { from, to, classId } = parseRange(req.query)
  const rows = await many(
    `SELECT p.receipt_no, p.paid_on, p.amount, p.method, p.reference, i.invoice_no, i.period,
            s.full_name, s.admission_no, c.name AS class_name, u.full_name AS received_by
       FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN students s ON s.id = p.student_id
       LEFT JOIN classes c ON c.id = s.class_id LEFT JOIN users u ON u.id = p.received_by
      WHERE p.paid_on BETWEEN $1 AND $2 AND ($3::int IS NULL OR s.class_id = $3)
      ORDER BY p.paid_on, p.id`,
    [from, to, classId ?? null],
  )
  res.json({ from, to, rows, total: rows.reduce((s, r) => s + r.amount, 0) })
})

/** Class roster with the paper-form details. Teachers: own classes, contact per settings, no fees. */
reportsRouter.get('/roster', requirePermission('students.read'), async (req, res) => {
  const { classId } = z.object({ classId: z.coerce.number().int().positive().optional() }).parse(req.query)
  const scope = await classScope(req.user!)
  const perms = await getSetting('permissions')
  const admin = req.user!.role === 'admin'
  const contact = admin || perms.teacherCanViewGuardianContact
  const rows = await many(
    `SELECT s.admission_no, s.full_name, s.gender, s.date_of_birth, c.name AS class_name, s.enrollment_date,
            ${contact ? `s.guardian_name, s.guardian_relation, s.guardian_phone, s.pickup_name, s.pickup_relation, s.pickup_phone,
            s.emergency_contact_name, s.emergency_contact_phone, s.address,` : ''}
            s.quran_level, s.current_surahs, s.can_read_quran, s.temperament, s.consent_media
            ${admin ? ', p.bus_enabled, p.food_enabled, p.total_amount' : ''}
       FROM students s LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN student_fee_plans p ON p.student_id = s.id
      WHERE s.status = 'active' AND ($1::int IS NULL OR s.class_id = $1)
        AND ($2::int[] IS NULL OR s.class_id = ANY($2::int[]))
      ORDER BY c.sort_order, s.full_name`,
    [classId ?? null, scope],
  )
  res.json({ rows, contact, financial: admin })
})

/** Health & care alerts (paper form §5) — for staff who look after the children. */
reportsRouter.get('/health', requirePermission('students.read'), async (req, res) => {
  const { classId } = z.object({ classId: z.coerce.number().int().positive().optional() }).parse(req.query)
  const scope = await classScope(req.user!)
  if (req.user!.role !== 'admin' && !(await getSetting('permissions')).teacherCanViewMedicalNotes) {
    throw forbidden('Health information is not shared with teachers')
  }
  const rows = await many(
    `SELECT s.admission_no, s.full_name, c.name AS class_name, s.guardian_name, s.guardian_phone,
            s.medical_notes, s.regular_medication, s.things_to_avoid, s.allergies
       FROM students s LEFT JOIN classes c ON c.id = s.class_id
      WHERE s.status = 'active' AND ($1::int IS NULL OR s.class_id = $1)
        AND ($2::int[] IS NULL OR s.class_id = ANY($2::int[]))
        AND (coalesce(s.medical_notes,'') <> '' OR coalesce(s.regular_medication,'') <> ''
             OR coalesce(s.things_to_avoid,'') <> '' OR coalesce(s.allergies,'') <> '')
      ORDER BY c.sort_order, s.full_name`,
    [classId ?? null, scope],
  )
  res.json({ rows })
})
