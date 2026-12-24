import { Router } from 'express'
import { many, one, pool } from '../../db.js'
import { profitSummary } from '../expenses/service.js'
import { addDays, shiftMonth, todayISO, weekday } from '../../lib/dates.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { can, seesAllClasses } from '../auth/permissions.js'
import { classScope } from '../auth/scope.js'
import { forbidden } from '../../lib/errors.js'
import { getSetting } from '../settings/service.js'

export const dashboardRouter = Router()
dashboardRouter.use(requireAuth)

/** Last `n` school (working) days up to and including `today`. */
function recentSchoolDays(today: string, workingDays: number[], n: number): string[] {
  const out: string[] = []
  for (let d = today, guard = 0; out.length < n && guard < n * 3; d = addDays(d, -1), guard++) {
    if (workingDays.includes(weekday(d))) out.unshift(d)
  }
  return out
}

async function attendanceTrend(days: string[], scope: number[] | null) {
  if (!days.length) return []
  const rows = await many(
    `SELECT a.attendance_date AS date,
            count(*)::int AS marked,
            count(*) FILTER (WHERE a.status = 'present')::int AS present,
            count(*) FILTER (WHERE a.status = 'late')::int AS late,
            count(*) FILTER (WHERE a.status = 'absent')::int AS absent,
            count(*) FILTER (WHERE a.status = 'excused')::int AS excused
       FROM attendance_records a
       JOIN students s ON s.id = a.student_id
      WHERE a.attendance_date = ANY($1::date[]) AND ($2::int[] IS NULL OR a.class_id = ANY($2::int[]))
      GROUP BY a.attendance_date`,
    [days, scope],
  )
  return days.map((date) => {
    const r = rows.find((x) => x.date === date) ?? { marked: 0, present: 0, late: 0, absent: 0, excused: 0 }
    return { date, ...r, rate: r.marked ? Math.round(((r.present + r.late) / r.marked) * 1000) / 10 : null }
  })
}

/** School home for administrators and managers. */
dashboardRouter.get('/summary', async (req, res) => {
  const user = req.user!
  if (!seesAllClasses(user)) throw forbidden()
  // Each part belongs to an area; a closed area is not queried and comes back as null.
  const show = {
    students: can(user, 'students.read'),
    attendance: can(user, 'attendance.read'),
    fees: can(user, 'fees.read'),
    profit: can(user, 'expenses.read'),
    staff: can(user, 'staff.manage'),
    activity: user.role === 'admin',
  }
  const today = todayISO()
  const period = today.slice(0, 7)
  const monthStart = `${period}-01`
  const { workingDays } = await getSetting('school')
  const days = recentSchoolDays(today, workingDays, 14)
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(period, i - 5))

  const [students, byClass, attToday, classesToday, trend, feesNow, feeMonths, components, overdue, teachers, recentPayments, activity] =
    await Promise.all([
      show.students && one(
        `SELECT count(*) FILTER (WHERE status = 'active')::int AS active,
                count(*) FILTER (WHERE status = 'active' AND gender = 'male')::int AS boys,
                count(*) FILTER (WHERE status = 'active' AND gender = 'female')::int AS girls,
                count(*) FILTER (WHERE enrollment_date >= $1)::int AS new_this_month
           FROM students`,
        [monthStart],
      ),
      show.students && many(
        `SELECT c.id, c.name, c.capacity, count(s.id)::int AS students
           FROM classes c LEFT JOIN students s ON s.class_id = c.id AND s.status = 'active'
          WHERE c.is_active GROUP BY c.id ORDER BY c.sort_order, c.name`,
      ),
      show.attendance && one(
        `SELECT count(*)::int AS marked,
                count(*) FILTER (WHERE a.status = 'present')::int AS present,
                count(*) FILTER (WHERE a.status = 'late')::int AS late,
                count(*) FILTER (WHERE a.status = 'absent')::int AS absent,
                count(*) FILTER (WHERE a.status = 'excused')::int AS excused
           FROM attendance_records a JOIN students s ON s.id = a.student_id AND s.status = 'active'
          WHERE a.attendance_date = $1`,
        [today],
      ),
      show.attendance && many(
        `SELECT c.id, c.name, count(s.id)::int AS students, count(a.id)::int AS marked,
                COALESCE((SELECT string_agg(u.full_name, ', ') FROM class_teachers ct JOIN users u ON u.id = ct.teacher_id
                           WHERE ct.class_id = c.id), '') AS teachers
           FROM classes c
           LEFT JOIN students s ON s.class_id = c.id AND s.status = 'active'
           LEFT JOIN attendance_records a ON a.student_id = s.id AND a.attendance_date = $1
          WHERE c.is_active GROUP BY c.id ORDER BY c.sort_order, c.name`,
        [today],
      ),
      show.attendance && attendanceTrend(days, null),
      show.fees && one(
        `SELECT COALESCE(sum(total),0) AS expected, COALESCE(sum(amount_paid),0) AS collected, count(*)::int AS invoices,
                count(*) FILTER (WHERE status = 'paid')::int AS paid
           FROM invoices WHERE period = $1 AND status <> 'void'`,
        [period],
      ),
      show.fees && many(
        `SELECT period, COALESCE(sum(total),0) AS expected, COALESCE(sum(amount_paid),0) AS collected
           FROM invoices WHERE period = ANY($1::text[]) AND status <> 'void' GROUP BY period`,
        [months],
      ),
      show.fees && many(
        `SELECT ii.item_type, COALESCE(sum(ii.amount),0) AS amount
           FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
          WHERE i.period = $1 AND i.status <> 'void' GROUP BY ii.item_type`,
        [period],
      ),
      show.fees && one(
        `SELECT count(*)::int AS invoices, COALESCE(sum(total - amount_paid),0) AS amount,
                count(DISTINCT student_id)::int AS students
           FROM invoices WHERE status IN ('unpaid','partial') AND due_date < $1`,
        [today],
      ),
      show.staff && one(
        `SELECT count(*) FILTER (WHERE role = 'teacher' AND is_active)::int AS active,
                count(*) FILTER (WHERE role = 'teacher' AND is_active AND id IN (SELECT teacher_id FROM class_teachers))::int AS assigned,
                count(*) FILTER (WHERE role = 'teacher' AND is_active AND last_login_at >= now() - interval '7 days')::int AS active_week
           FROM users`,
      ),
      show.fees && many(
        `SELECT p.id, p.receipt_no, p.amount, p.method, p.paid_on, s.full_name AS student_name, s.id AS student_id
           FROM payments p JOIN students s ON s.id = p.student_id ORDER BY p.paid_on DESC, p.id DESC LIMIT 6`,
      ),
      show.activity && many(
        `SELECT l.id, l.action, l.summary, l.created_at, u.full_name AS user_name
           FROM activity_log l LEFT JOIN users u ON u.id = l.user_id
          WHERE l.action <> 'auth.login' ORDER BY l.created_at DESC LIMIT 8`,
      ),
    ])

  const inClasses = classesToday ? classesToday.reduce((s, c) => s + c.students, 0) : 0
  res.json({
    today,
    period,
    isWorkingDay: workingDays.includes(weekday(today)),
    students: students && byClass ? { ...students, byClass } : null,
    attendance:
      attToday && classesToday && trend
        ? {
            today: {
              ...attToday,
              expected: inClasses,
              rate: attToday.marked ? Math.round(((attToday.present + attToday.late) / attToday.marked) * 1000) / 10 : null,
              classesMarked: classesToday.filter((c) => c.students > 0 && c.marked >= c.students).length,
              classesTotal: classesToday.filter((c) => c.students > 0).length,
            },
            classes: classesToday,
            trend,
          }
        : null,
    fees:
      feesNow && feeMonths && components && overdue
        ? {
            period,
            ...feesNow,
            outstanding: feesNow.expected - feesNow.collected,
            rate: feesNow.expected ? Math.round((feesNow.collected / feesNow.expected) * 1000) / 10 : null,
            months: months.map((m) => ({ period: m, expected: 0, collected: 0, ...feeMonths.find((r) => r.period === m) })),
            components,
            overdue,
          }
        : null,
    // This month's cash profit: payments received − expenses (incl. salaries).
    profit: show.profit ? await profitSummary(monthStart, today, pool) : null,
    teachers: teachers || null,
    recentPayments: recentPayments || null,
    activity: activity || null,
  })
})

/** Teacher home: only their classes. Admins may call it too (sees all). */
dashboardRouter.get('/teacher', requirePermission('dashboard.teacher'), async (req, res) => {
  const today = todayISO()
  const scope = await classScope(req.user!)
  const { workingDays } = await getSetting('school')
  const classes = await many(
    `SELECT c.id, c.name, c.level, c.room, c.hifdh_enabled, count(s.id)::int AS students, count(a.id)::int AS marked,
            count(a.id) FILTER (WHERE a.status = 'present')::int AS present,
            count(a.id) FILTER (WHERE a.status = 'absent')::int AS absent,
            count(a.id) FILTER (WHERE a.status = 'late')::int AS late,
            count(a.id) FILTER (WHERE a.status = 'excused')::int AS excused
       FROM classes c
       LEFT JOIN students s ON s.class_id = c.id AND s.status = 'active'
       LEFT JOIN attendance_records a ON a.student_id = s.id AND a.attendance_date = $2
      WHERE c.is_active AND ($1::int[] IS NULL OR c.id = ANY($1::int[]))
      GROUP BY c.id ORDER BY c.sort_order, c.name`,
    [scope, today],
  )
  const attendance = can(req.user!, 'attendance.read')
  if (!attendance) for (const c of classes) Object.assign(c, { marked: 0, present: 0, absent: 0, late: 0, excused: 0 })
  const trend = !attendance ? [] : await attendanceTrend(recentSchoolDays(today, workingDays, 10), scope)
  const frequentAbsence = !attendance ? [] : await many(
    `SELECT s.id, s.full_name, c.name AS class_name, count(*)::int AS absences
       FROM attendance_records a JOIN students s ON s.id = a.student_id JOIN classes c ON c.id = s.class_id
      WHERE a.status = 'absent' AND a.attendance_date >= $2 AND s.status = 'active'
        AND ($1::int[] IS NULL OR s.class_id = ANY($1::int[]))
      GROUP BY s.id, c.name HAVING count(*) >= 3 ORDER BY absences DESC LIMIT 8`,
    [scope, addDays(today, -30)],
  )
  res.json({ today, isWorkingDay: workingDays.includes(weekday(today)), classes, trend, frequentAbsence })
})
