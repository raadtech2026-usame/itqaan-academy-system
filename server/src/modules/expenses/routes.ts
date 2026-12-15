import { Router } from 'express'
import { z } from 'zod'
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../../../../shared/constants.js'
import { fromCents, MONTHLY_PERIOD, toCents } from '../../../../shared/fees.js'
import { many, one, pool, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { addDays, todayISO } from '../../lib/dates.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { isoDate, money, optionalText, pagination, parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { nextExpenseNo, profitSummary } from './service.js'

/** Expenses (Qarashaadka), payroll (Mushaarka) and profit & loss (Faa'iidada). Admin only. */
export const expensesRouter = Router()
expensesRouter.use(requireAuth, requirePermission('expenses.read'))

const monthPeriod = z.string().regex(MONTHLY_PERIOD, 'Use YYYY-MM')

// ───────────── List ─────────────

expensesRouter.get('/', async (req, res) => {
  const f = pagination
    .extend({
      from: isoDate.default(`${todayISO().slice(0, 7)}-01`),
      to: isoDate.default(todayISO()),
      category: z.enum(EXPENSE_CATEGORIES).optional(),
      status: z.enum(['posted', 'void', 'all']).default('posted'),
      q: z.string().trim().max(100).optional(),
    })
    .parse(req.query)
  const params = [f.from, f.to, f.category ?? null, f.status === 'all' ? null : f.status, f.q ? `%${f.q}%` : null]
  const where = `WHERE e.expense_date BETWEEN $1 AND $2 AND ($3::text IS NULL OR e.category = $3)
                   AND ($4::text IS NULL OR e.status = $4)
                   AND ($5::text IS NULL OR e.description ILIKE $5 OR e.expense_no ILIKE $5 OR st.full_name ILIKE $5 OR e.reference ILIKE $5)`
  const totals = await one(
    `SELECT count(*)::int AS count, COALESCE(sum(e.amount) FILTER (WHERE e.status = 'posted'),0) AS amount
       FROM expenses e LEFT JOIN staff st ON st.id = e.staff_id ${where}`,
    params,
  )
  const byCategory = await many(
    `SELECT e.category, COALESCE(sum(e.amount),0) AS amount, count(*)::int AS n
       FROM expenses e LEFT JOIN staff st ON st.id = e.staff_id ${where} AND e.status = 'posted'
      GROUP BY e.category ORDER BY amount DESC`,
    params,
  )
  const rows = await many(
    `SELECT e.*, st.full_name AS staff_name, st.position AS staff_position, u.full_name AS created_by_name
       FROM expenses e LEFT JOIN staff st ON st.id = e.staff_id LEFT JOIN users u ON u.id = e.created_by
       ${where}
      ORDER BY e.expense_date DESC, e.id DESC
      LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    params,
  )
  res.json({ rows, total: totals.count, amount: totals.amount, byCategory, page: f.page, pageSize: f.pageSize })
})

// ───────────── Create / edit / void (non-salary; salaries go through payroll) ─────────────

const expenseSchema = z.object({
  expenseDate: isoDate.refine((d) => d <= addDays(todayISO(), 1), 'Date cannot be in the future'),
  category: z.enum(EXPENSE_CATEGORIES).refine((c) => c !== 'salary', 'Record salaries from the Payroll tab'),
  description: z.string().trim().min(2, 'Describe the expense').max(255),
  amount: money.refine((n) => n > 0, 'Amount must be greater than 0'),
  method: z.enum(PAYMENT_METHODS).default('cash'),
  reference: optionalText(100),
})

expensesRouter.post('/', requirePermission('expenses.write'), async (req, res) => {
  const d = expenseSchema.parse(req.body)
  const row = await tx(async (c) => {
    const e = await one(
      `INSERT INTO expenses (expense_no, expense_date, category, description, amount, method, reference, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [await nextExpenseNo(c), d.expenseDate, d.category, d.description, d.amount, d.method, d.reference, req.user!.id],
      c,
    )
    await logActivity({ userId: req.user!.id, action: 'expense.create', entity: 'expense', entityId: e.id, summary: `${e.expense_no}: ${d.amount.toFixed(2)} — ${d.description}` }, c)
    return e
  })
  res.status(201).json(row)
})

expensesRouter.put('/:id', requirePermission('expenses.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const d = expenseSchema.parse(req.body)
  const before = await one('SELECT category, status FROM expenses WHERE id = $1', [id])
  if (!before) throw notFound('Expense')
  if (before.status === 'void') throw conflict('A void expense cannot be edited')
  if (before.category === 'salary') throw badRequest('Salary payments are changed by voiding and paying again in Payroll')
  const row = await one(
    `UPDATE expenses SET expense_date=$1, category=$2, description=$3, amount=$4, method=$5, reference=$6, updated_at=now()
      WHERE id=$7 RETURNING *`,
    [d.expenseDate, d.category, d.description, d.amount, d.method, d.reference, id],
  )
  await logActivity({ userId: req.user!.id, action: 'expense.update', entity: 'expense', entityId: id, summary: `Updated ${row.expense_no}` })
  res.json(row)
})

expensesRouter.post('/:id/void', requirePermission('expenses.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const { reason } = z.object({ reason: z.string().trim().min(3).max(200) }).parse(req.body)
  const row = await one(
    `UPDATE expenses SET status='void', void_reason=$1, updated_at=now() WHERE id=$2 AND status='posted' RETURNING expense_no`,
    [reason, id],
  )
  if (!row) throw conflict('Expense not found or already void')
  await logActivity({ userId: req.user!.id, action: 'expense.void', entity: 'expense', entityId: id, summary: `Voided ${row.expense_no}: ${reason}` })
  res.json({ ok: true })
})

// ───────────── Payroll (Mushaarka) ─────────────

/** Every active staff member with their salary and whether this month is already paid. */
expensesRouter.get('/payroll', async (req, res) => {
  const { period } = z.object({ period: monthPeriod.default(todayISO().slice(0, 7)) }).parse(req.query)
  const rows = await many(
    `SELECT st.id AS staff_id, st.full_name, st.position, st.phone, st.monthly_salary, st.is_active,
            e.id AS expense_id, e.expense_no, e.amount AS paid_amount, e.bonus, e.deduction, e.expense_date AS paid_on, e.method
       FROM staff st
       LEFT JOIN expenses e ON e.staff_id = st.id AND e.category = 'salary' AND e.status = 'posted' AND e.salary_period = $1
      WHERE st.is_active OR e.id IS NOT NULL
      ORDER BY (e.id IS NULL) DESC, st.full_name`,
    [period],
  )
  const paid = rows.filter((r) => r.expense_id)
  const unpaid = rows.filter((r) => !r.expense_id && r.monthly_salary > 0)
  res.json({
    period,
    rows,
    totals: {
      staff: rows.length,
      paidCount: paid.length,
      paidAmount: fromCents(paid.reduce((s, r) => s + toCents(r.paid_amount), 0)),
      dueCount: unpaid.length,
      dueAmount: fromCents(unpaid.reduce((s, r) => s + toCents(r.monthly_salary), 0)),
    },
  })
})

const payrollSchema = z.object({
  period: monthPeriod,
  paidOn: isoDate.default(todayISO()),
  method: z.enum(PAYMENT_METHODS).default('cash'),
  items: z
    .array(
      z.object({
        staffId: z.coerce.number().int().positive(),
        bonus: money.default(0),
        deduction: money.default(0),
        note: optionalText(200),
      }),
    )
    .min(1, 'Select at least one staff member')
    .max(500),
})

/**
 * Pays salaries for the selected staff in one go. Each payment becomes a 'salary'
 * expense: amount = monthly salary + bonus − deduction. Already-paid staff are skipped.
 */
expensesRouter.post('/payroll', requirePermission('expenses.write'), async (req, res) => {
  const d = payrollSchema.parse(req.body)
  const result = await tx(async (c) => {
    const created: { staffId: number; amount: number; expenseNo: string }[] = []
    const skipped: { staffId: number; reason: string }[] = []
    for (const item of d.items) {
      const st = await one('SELECT id, full_name, monthly_salary, is_active FROM staff WHERE id = $1', [item.staffId], c)
      if (!st) {
        skipped.push({ staffId: item.staffId, reason: 'not found' })
        continue
      }
      const already = await one(
        `SELECT 1 FROM expenses WHERE staff_id=$1 AND salary_period=$2 AND category='salary' AND status='posted'`,
        [st.id, d.period],
        c,
      )
      if (already) {
        skipped.push({ staffId: st.id, reason: 'already paid' })
        continue
      }
      const amountC = toCents(st.monthly_salary) + toCents(item.bonus) - toCents(item.deduction)
      if (amountC <= 0) {
        skipped.push({ staffId: st.id, reason: 'zero amount' })
        continue
      }
      const no = await nextExpenseNo(c)
      await c.query(
        `INSERT INTO expenses (expense_no, expense_date, category, description, amount, method, staff_id, salary_period,
                               base_salary, bonus, deduction, created_by)
         VALUES ($1,$2,'salary',$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [no, d.paidOn, `Mushaar ${d.period} — ${st.full_name}${item.note ? ` (${item.note})` : ''}`, fromCents(amountC), d.method,
          st.id, d.period, st.monthly_salary, item.bonus, item.deduction, req.user!.id],
      )
      created.push({ staffId: st.id, amount: fromCents(amountC), expenseNo: no })
    }
    const total = fromCents(created.reduce((s, x) => s + toCents(x.amount), 0))
    await logActivity({ userId: req.user!.id, action: 'payroll.run', entity: 'expense', summary: `Payroll ${d.period}: ${created.length} paid, ${total.toFixed(2)}`, details: { created, skipped } }, c)
    return { period: d.period, created, skipped, total }
  })
  res.status(201).json(result)
})

// ───────────── Profit & loss (Faa'iidada) ─────────────

expensesRouter.get('/summary', async (req, res) => {
  const { from, to } = z
    .object({ from: isoDate.default(`${todayISO().slice(0, 7)}-01`), to: isoDate.default(todayISO()) })
    .parse(req.query)
  if (from > to) throw badRequest('"From" must be before "To"')
  res.json(await profitSummary(from, to, pool))
})
