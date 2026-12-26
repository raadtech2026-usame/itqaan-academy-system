import { Router } from 'express'
import { z } from 'zod'
import { currentMonthPeriod } from '../../../../shared/fees.js'
import { many, one, pool, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { todayISO } from '../../lib/dates.js'
import { notFound } from '../../lib/errors.js'
import { isoDate, pagination, parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import {
  applyPlanToInvoice,
  breakdownFor,
  createInvoiceForStudent,
  feePlanSchema,
  editPayment,
  generateInvoices,
  getFeePlan,
  latestInvoice,
  paymentSchema,
  periodSchema,
  recordPayment,
  removePayment,
  upsertFeePlan,
  voidInvoice,
} from './service.js'

export const feesRouter = Router()
feesRouter.use(requireAuth, requirePermission('fees.read'))

/** Server-side quote (the UI also computes live with the same shared engine). */
feesRouter.post('/quote', async (req, res) => {
  res.json(breakdownFor(feePlanSchema.parse(req.body)))
})

// ───────────── Fee plans ─────────────

feesRouter.get('/plans/:studentId', async (req, res) => {
  res.json(await getFeePlan(pool, parseId(req.params.studentId)))
})

/** What the fee editor needs, from wherever it is opened. */
feesRouter.get('/plans/:studentId/editor', async (req, res) => {
  const id = parseId(req.params.studentId)
  const s = await one<{ full_name: string }>('SELECT full_name FROM students WHERE id = $1', [id])
  if (!s) throw notFound('Student')
  res.json({ studentName: s.full_name, plan: await getFeePlan(pool, id), invoice: await latestInvoice(pool, id) })
})

feesRouter.put('/plans/:studentId', requirePermission('fees.write'), async (req, res) => {
  const studentId = parseId(req.params.studentId)
  const plan = feePlanSchema.parse(req.body)
  const { updateInvoice } = z.object({ updateInvoice: z.boolean().default(false) }).parse(req.body)
  const result = await tx(async (c) => {
    const s = await one('SELECT full_name FROM students WHERE id = $1', [studentId], c)
    if (!s) throw notFound('Student')
    const b = await upsertFeePlan(c, studentId, plan, req.user!.id)
    await logActivity(
      { userId: req.user!.id, action: 'fee_plan.update', entity: 'student', entityId: studentId, summary: `Fee plan for ${s.full_name}: ${b.total.toFixed(2)}` },
      c,
    )
    const invoiceNo = updateInvoice ? await applyPlanToInvoice(c, studentId, plan, req.user!.id) : null
    return { ...b, invoiceNo }
  })
  res.json(result)
})

// ───────────── Invoices ─────────────

const invoiceFilter = pagination.extend({
  period: z.string().trim().optional(),
  status: z.enum(['unpaid', 'partial', 'paid', 'void', 'outstanding']).optional(),
  classId: z.coerce.number().int().positive().optional(),
  studentId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(100).optional(),
})

feesRouter.get('/invoices', async (req, res) => {
  const f = invoiceFilter.parse(req.query)
  const where: string[] = []
  const params: unknown[] = []
  const add = (sql: string, v: unknown) => {
    params.push(v)
    where.push(sql.replaceAll('?', `$${params.length}`))
  }
  if (f.period) add('i.period = ?', f.period)
  if (f.status === 'outstanding') where.push(`i.status IN ('unpaid','partial')`)
  else if (f.status) add('i.status = ?', f.status)
  if (f.classId) add('s.class_id = ?', f.classId)
  if (f.studentId) add('i.student_id = ?', f.studentId)
  if (f.q) add('(s.full_name ILIKE ? OR i.invoice_no ILIKE ? OR s.admission_no ILIKE ?)', `%${f.q}%`)
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const totals = await one(
    `SELECT count(*)::int AS count,
            COALESCE(sum(i.total) FILTER (WHERE i.status <> 'void'), 0) AS billed,
            COALESCE(sum(i.amount_paid) FILTER (WHERE i.status <> 'void'), 0) AS collected
       FROM invoices i JOIN students s ON s.id = i.student_id ${whereSql}`,
    params,
  )
  const rows = await many(
    `SELECT i.id, i.invoice_no, i.period, i.issue_date, i.due_date, i.subtotal, i.discount, i.total, i.amount_paid,
            (i.total - i.amount_paid) AS balance, i.status, s.id AS student_id, s.full_name AS student_name,
            s.admission_no, c.name AS class_name,
            (i.status IN ('unpaid','partial') AND i.due_date < $${params.length + 1}) AS overdue
       FROM invoices i
       JOIN students s ON s.id = i.student_id
       LEFT JOIN classes c ON c.id = s.class_id
       ${whereSql}
      ORDER BY i.issue_date DESC, i.id DESC
      LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    [...params, todayISO()],
  )
  res.json({ rows, total: totals.count, billed: totals.billed, collected: totals.collected, page: f.page, pageSize: f.pageSize })
})

feesRouter.get('/invoices/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const inv = await one(
    `SELECT i.*, (i.total - i.amount_paid) AS balance, s.full_name AS student_name, s.admission_no,
            s.guardian_name, s.guardian_phone, c.name AS class_name, u.full_name AS created_by_name
       FROM invoices i JOIN students s ON s.id = i.student_id
       LEFT JOIN classes c ON c.id = s.class_id LEFT JOIN users u ON u.id = i.created_by
      WHERE i.id = $1`,
    [id],
  )
  if (!inv) throw notFound('Invoice')
  const [items, payments] = await Promise.all([
    many('SELECT id, item_type, description, amount FROM invoice_items WHERE invoice_id = $1 ORDER BY id', [id]),
    many(
      `SELECT p.*, u.full_name AS received_by_name FROM payments p LEFT JOIN users u ON u.id = p.received_by
        WHERE p.invoice_id = $1 ORDER BY p.paid_on, p.id`,
      [id],
    ),
  ])
  res.json({ ...inv, items, payments })
})

const singleInvoiceSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  period: periodSchema.default(currentMonthPeriod()),
  dueDate: isoDate.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
})

feesRouter.post('/invoices', requirePermission('fees.write'), async (req, res) => {
  const d = singleInvoiceSchema.parse(req.body)
  const inv = await tx(async (c) => {
    const created = await createInvoiceForStudent(c, d.studentId, d.period, { userId: req.user!.id, dueDate: d.dueDate, notes: d.notes })
    await logActivity({ userId: req.user!.id, action: 'invoice.create', entity: 'invoice', entityId: created.id, summary: `Created ${created.invoice_no}` }, c)
    return created
  })
  res.status(201).json(inv)
})

const generateSchema = z.object({ period: periodSchema, dueDate: isoDate.nullable().optional() })

feesRouter.post('/invoices/generate', requirePermission('fees.write'), async (req, res) => {
  const d = generateSchema.parse(req.body)
  res.json(await tx((c) => generateInvoices(c, d.period, req.user!.id, d.dueDate)))
})

feesRouter.post('/invoices/:id/void', requirePermission('fees.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const { reason } = z.object({ reason: z.string().trim().min(3).max(200) }).parse(req.body)
  await tx((c) => voidInvoice(c, id, reason, req.user!.id))
  res.json({ ok: true })
})

// ───────────── Payments ─────────────

feesRouter.post('/payments', requirePermission('fees.write'), async (req, res) => {
  const p = paymentSchema.parse(req.body)
  res.status(201).json(await tx((c) => recordPayment(c, p, req.user!.id)))
})

feesRouter.put('/payments/:id', requirePermission('fees.write'), async (req, res) => {
  const p = paymentSchema.omit({ invoiceId: true }).extend({ paidOn: isoDate }).parse(req.body)
  res.json(await tx((c) => editPayment(c, parseId(req.params.id), p, req.user!.id)))
})

feesRouter.delete('/payments/:id', requirePermission('fees.write'), async (req, res) => {
  await tx((c) => removePayment(c, parseId(req.params.id), req.user!.id))
  res.json({ ok: true })
})

const paymentFilter = pagination.extend({
  from: isoDate.optional(),
  to: isoDate.optional(),
  studentId: z.coerce.number().int().positive().optional(),
})

feesRouter.get('/payments', async (req, res) => {
  const f = paymentFilter.parse(req.query)
  const rows = await many(
    `SELECT p.id, p.receipt_no, p.amount, p.method, p.reference, p.paid_on, p.created_at,
            i.invoice_no, i.period, s.id AS student_id, s.full_name AS student_name, u.full_name AS received_by_name
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       JOIN students s ON s.id = p.student_id
       LEFT JOIN users u ON u.id = p.received_by
      WHERE ($1::date IS NULL OR p.paid_on >= $1) AND ($2::date IS NULL OR p.paid_on <= $2)
        AND ($3::int IS NULL OR p.student_id = $3)
      ORDER BY p.paid_on DESC, p.id DESC
      LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    [f.from ?? null, f.to ?? null, f.studentId ?? null],
  )
  res.json(rows)
})

/** Period summary: expected vs collected, split by fee component. */
feesRouter.get('/summary', async (req, res) => {
  const period = periodSchema.parse(req.query.period ?? currentMonthPeriod())
  const totals = await one(
    `SELECT COALESCE(sum(total),0) AS expected, COALESCE(sum(amount_paid),0) AS collected,
            count(*)::int AS invoices,
            count(*) FILTER (WHERE status = 'paid')::int AS paid,
            count(*) FILTER (WHERE status = 'partial')::int AS partial,
            count(*) FILTER (WHERE status = 'unpaid')::int AS unpaid
       FROM invoices WHERE period = $1 AND status <> 'void'`,
    [period],
  )
  const components = await many(
    `SELECT ii.item_type, COALESCE(sum(ii.amount),0) AS amount
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE i.period = $1 AND i.status <> 'void' GROUP BY ii.item_type`,
    [period],
  )
  const uninvoiced = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM students s JOIN student_fee_plans p ON p.student_id = s.id
      WHERE s.status = 'active' AND p.billing_cycle = $2 AND p.total_amount > 0
        AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.student_id = s.id AND i.period = $1 AND i.status <> 'void')`,
    [period, /T/.test(period) ? 'term' : 'monthly'],
  )
  res.json({ period, ...totals, outstanding: totals.expected - totals.collected, components, uninvoicedStudents: uninvoiced?.n ?? 0 })
})
