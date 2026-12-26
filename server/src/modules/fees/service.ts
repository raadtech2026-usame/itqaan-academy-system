import type pg from 'pg'
import { z } from 'zod'
import { computeFees, type FeeBreakdown, invoiceStatus, periodCycle, toCents, fromCents } from '../../../../shared/fees.js'
import { many, one, type Queryable } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { addDays, todayISO } from '../../lib/dates.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { isoDate, money, optionalText } from '../../lib/validate.js'
import { getSetting } from '../settings/service.js'

// ───────────── Schemas ─────────────

export const feePlanSchema = z.object({
  billingCycle: z.enum(['monthly', 'term']).default('monthly'),
  /** 0 = free. A number only: an empty box must never turn into a free student. */
  tuitionAmount: z.number({ error: 'Enter the tuition; 0 if the student is free' }).finite().min(0).max(1_000_000),
  busEnabled: z.boolean().default(false),
  busAmount: money.default(0),
  foodEnabled: z.boolean().default(false),
  foodAmount: money.default(0),
  discountType: z.enum(['none', 'amount', 'percent']).default('none'),
  discountValue: money.default(0),
  discountReason: optionalText(200),
  overrideTotal: money.nullable().optional().transform((v) => (v === undefined ? null : v)),
  overrideReason: optionalText(200),
}).superRefine((p, ctx) => {
  // Report every fee-rule problem in one response (the engine re-checks authoritatively).
  const issue = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message })
  if (p.busEnabled && p.busAmount <= 0) issue('busAmount', 'Enter the bus fee amount')
  if (p.foodEnabled && p.foodAmount <= 0) issue('foodAmount', 'Enter the food fee amount')
  if (p.discountType === 'percent' && p.discountValue > 100) issue('discountValue', 'Percent must be between 0 and 100')
  if (p.discountType !== 'none' && p.discountValue > 0 && !p.discountReason) issue('discountReason', 'Required when a discount is applied')
  if (p.overrideTotal !== null && !p.overrideReason) issue('overrideReason', 'Required for a custom total')
})
export type FeePlanInput = z.infer<typeof feePlanSchema>

export const periodSchema = z
  .string()
  .trim()
  .refine((p) => periodCycle(p) !== null, 'Period must look like 2026-12 (monthly) or 2026-T1 (term)')

export const paymentSchema = z.object({
  invoiceId: z.coerce.number().int().positive(),
  amount: money.refine((n) => n > 0, 'Amount must be greater than 0'),
  method: z.enum(['cash', 'evc_plus', 'edahab', 'zaad', 'bank', 'other']).default('cash'),
  reference: optionalText(100),
  paidOn: isoDate.optional(),
  notes: optionalText(500),
})
export type PaymentInput = z.infer<typeof paymentSchema>

// ───────────── Fee plan ─────────────

export function breakdownFor(plan: FeePlanInput): FeeBreakdown {
  if (plan.discountType !== 'none' && plan.discountValue > 0 && !plan.discountReason) {
    throw badRequest('Please give a reason for the discount', { fields: { discountReason: 'Required when a discount is applied' } })
  }
  if (plan.overrideTotal !== null && !plan.overrideReason) {
    throw badRequest('Please give a reason for the custom total', { fields: { overrideReason: 'Required for a custom total' } })
  }
  return computeFees({
    tuition: plan.tuitionAmount,
    bus: { enabled: plan.busEnabled, amount: plan.busAmount },
    food: { enabled: plan.foodEnabled, amount: plan.foodAmount },
    discountType: plan.discountType,
    discountValue: plan.discountValue,
    overrideTotal: plan.overrideTotal,
  })
}

export async function upsertFeePlan(db: Queryable, studentId: number, plan: FeePlanInput, userId: number | null) {
  const b = breakdownFor(plan)
  await db.query(
    `INSERT INTO student_fee_plans (student_id, billing_cycle, tuition_amount, bus_enabled, bus_amount, food_enabled, food_amount,
                                    discount_type, discount_value, discount_reason, override_total, override_reason,
                                    total_amount, updated_by, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now())
     ON CONFLICT (student_id) DO UPDATE SET
       billing_cycle=EXCLUDED.billing_cycle, tuition_amount=EXCLUDED.tuition_amount,
       bus_enabled=EXCLUDED.bus_enabled, bus_amount=EXCLUDED.bus_amount,
       food_enabled=EXCLUDED.food_enabled, food_amount=EXCLUDED.food_amount,
       discount_type=EXCLUDED.discount_type, discount_value=EXCLUDED.discount_value, discount_reason=EXCLUDED.discount_reason,
       override_total=EXCLUDED.override_total, override_reason=EXCLUDED.override_reason,
       total_amount=EXCLUDED.total_amount, updated_by=EXCLUDED.updated_by, updated_at=now()`,
    [
      studentId,
      plan.billingCycle,
      plan.tuitionAmount,
      plan.busEnabled,
      plan.busEnabled ? plan.busAmount : 0,
      plan.foodEnabled,
      plan.foodEnabled ? plan.foodAmount : 0,
      plan.discountType,
      plan.discountType === 'none' ? 0 : plan.discountValue,
      plan.discountType === 'none' ? null : plan.discountReason,
      plan.overrideTotal,
      plan.overrideTotal === null && plan.tuitionAmount > 0 ? null : plan.overrideReason,
      b.total,
      userId,
    ],
  )
  return b
}

/** Load the stored plan back into engine input shape. */
export async function getFeePlan(db: Queryable, studentId: number): Promise<FeePlanInput | null> {
  const p = await one('SELECT * FROM student_fee_plans WHERE student_id = $1', [studentId], db)
  if (!p) return null
  return {
    billingCycle: p.billing_cycle,
    tuitionAmount: p.tuition_amount,
    busEnabled: p.bus_enabled,
    busAmount: p.bus_amount,
    foodEnabled: p.food_enabled,
    foodAmount: p.food_amount,
    discountType: p.discount_type,
    discountValue: p.discount_value,
    discountReason: p.discount_reason,
    overrideTotal: p.override_total,
    overrideReason: p.override_reason,
  }
}

// ───────────── Numbering ─────────────

async function nextNumber(db: Queryable, seq: 'invoice_no_seq' | 'receipt_no_seq', prefix: string) {
  const r = await one<{ n: number }>(`SELECT nextval('${seq}')::int AS n`, [], db)
  return `${prefix}-${todayISO().slice(0, 4)}-${String(r!.n).padStart(5, '0')}`
}

async function defaultDueDate(period: string, issueDate: string, db: Queryable) {
  if (periodCycle(period) === 'monthly') {
    const { dueDayOfMonth } = await getSetting('fees', db)
    const due = `${period}-${String(dueDayOfMonth).padStart(2, '0')}`
    return due < issueDate ? addDays(issueDate, 7) : due
  }
  return addDays(issueDate, 14)
}

const LINE_LABELS: Record<string, string> = {
  tuition: 'Lacagta Waxbarashada (Tuition)',
  bus: 'Lacagta Buska (Bus)',
  food: 'Lacagta Cuntada (Food)',
  registration: 'Lacagta Diiwaangelinta (Registration fee)',
  discount: 'Dhimis (Discount)',
  adjustment: 'Hagaajin (Adjustment)',
}

// ───────────── Invoices ─────────────

export async function createInvoiceForStudent(
  db: pg.PoolClient,
  studentId: number,
  period: string,
  opts: {
    userId: number | null
    issueDate?: string
    dueDate?: string | null
    notes?: string | null
    /** One-time charges added to this invoice only (e.g. the registration fee at enrollment). */
    oneTime?: { type: 'registration'; amount: number }[]
  },
) {
  const plan = await getFeePlan(db, studentId)
  if (!plan) throw badRequest('This student has no fee plan yet')
  const live = await one('SELECT invoice_no FROM invoices WHERE student_id = $1 AND period = $2 AND status <> $3', [studentId, period, 'void'], db)
  if (live) throw conflict(`An invoice (${live.invoice_no}) already exists for ${period}`)

  const b = breakdownFor(plan)
  if (b.total === 0 && !opts.oneTime?.some((x) => toCents(x.amount) > 0)) throw badRequest('This student is free: there is nothing to invoice')
  const extras = (opts.oneTime ?? []).filter((x) => toCents(x.amount) > 0)
  const extraC = extras.reduce((s, x) => s + toCents(x.amount), 0)
  const subtotal = fromCents(toCents(b.subtotal) + extraC)
  const total = fromCents(toCents(b.total) + extraC)
  const issueDate = opts.issueDate ?? todayISO()
  const dueDate = opts.dueDate ?? (await defaultDueDate(period, issueDate, db))
  const invoiceNo = await nextNumber(db, 'invoice_no_seq', 'INV')
  const discountTotal = fromCents(toCents(b.discount) - toCents(b.adjustment))
  const inv = await one(
    `INSERT INTO invoices (invoice_no, student_id, period, issue_date, due_date, subtotal, discount, total, status, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [invoiceNo, studentId, period, issueDate, dueDate, subtotal, discountTotal, total, total === 0 ? 'paid' : 'unpaid', opts.notes ?? null, opts.userId],
    db,
  )
  for (const x of extras) {
    await db.query('INSERT INTO invoice_items (invoice_id, item_type, description, amount) VALUES ($1,$2,$3,$4)', [
      inv.id, x.type, LINE_LABELS[x.type], fromCents(toCents(x.amount)),
    ])
  }
  await insertPlanLines(db, inv.id, plan, b)
  return inv
}

async function insertPlanLines(db: Queryable, invoiceId: number, plan: FeePlanInput, b: FeeBreakdown) {
  for (const line of b.lines.filter((l) => l.amount !== 0)) {
    await db.query('INSERT INTO invoice_items (invoice_id, item_type, description, amount) VALUES ($1,$2,$3,$4)', [
      invoiceId,
      line.type,
      line.type === 'discount' && plan.discountReason
        ? `${LINE_LABELS.discount} — ${plan.discountReason}`
        : line.type === 'adjustment' && plan.overrideReason
          ? `${LINE_LABELS.adjustment} — ${plan.overrideReason}`
          : LINE_LABELS[line.type],
      line.amount,
    ])
  }
}

/**
 * The student's newest invoice, if a change of fees can still go into it: money is still owed on it
 * (or it was for nothing). Older invoices and settled ones stay as they were.
 */
export const latestInvoice = (db: Queryable, studentId: number) =>
  one<{ id: number; invoice_no: string; period: string; total: number; amount_paid: number }>(
    `SELECT id, invoice_no, period, total, amount_paid FROM (
        SELECT * FROM invoices WHERE student_id = $1 AND status <> 'void' ORDER BY issue_date DESC, id DESC LIMIT 1) i
      WHERE amount_paid < total OR total = 0`,
    [studentId],
    db,
  )

const PLAN_LINES = ['tuition', 'bus', 'food', 'discount', 'adjustment']

/** Rewrites the newest open invoice with the new plan; one-time charges (registration) on it are kept. */
export async function applyPlanToInvoice(db: pg.PoolClient, studentId: number, plan: FeePlanInput, userId: number) {
  const latest = await latestInvoice(db, studentId)
  if (!latest) throw badRequest('There is no open invoice to change')
  const inv = await one('SELECT * FROM invoices WHERE id = $1 FOR UPDATE', [latest.id], db)
  if (periodCycle(inv.period) !== plan.billingCycle) throw badRequest('The open invoice is for another kind of period. Save without changing it.')
  const b = breakdownFor(plan)
  const extra = await one<{ n: number }>('SELECT COALESCE(sum(amount), 0) AS n FROM invoice_items WHERE invoice_id = $1 AND NOT (item_type = ANY($2))', [inv.id, PLAN_LINES], db)
  const total = fromCents(toCents(b.total) + toCents(extra!.n))
  if (toCents(total) < toCents(inv.amount_paid)) {
    throw badRequest(`${inv.amount_paid.toFixed(2)} is already paid on ${inv.invoice_no}, more than the new total`)
  }
  // The student became free: there is nothing left to pay on this invoice.
  if (total === 0) {
    await voidInvoice(db, inv.id, `Free${plan.overrideReason ? `: ${plan.overrideReason}` : ''}`.slice(0, 200), userId)
    return inv.invoice_no as string
  }
  await db.query('DELETE FROM invoice_items WHERE invoice_id = $1 AND item_type = ANY($2)', [inv.id, PLAN_LINES])
  await insertPlanLines(db, inv.id, plan, b)
  await db.query('UPDATE invoices SET subtotal=$1, discount=$2, total=$3, status=$4, updated_at=now() WHERE id=$5', [
    fromCents(toCents(b.subtotal) + toCents(extra!.n)), fromCents(toCents(b.discount) - toCents(b.adjustment)), total, invoiceStatus(total, inv.amount_paid), inv.id,
  ])
  await logActivity({ userId, action: 'invoice.update', entity: 'invoice', entityId: inv.id, summary: `${inv.invoice_no}: ${inv.total.toFixed(2)} → ${total.toFixed(2)}` }, db)
  return inv.invoice_no as string
}

/**
 * Bulk-generate invoices for every active student whose billing cycle matches
 * the period. Idempotent: students who already have a live invoice are skipped.
 */
export async function generateInvoices(db: pg.PoolClient, period: string, userId: number, dueDate?: string | null) {
  const cycle = periodCycle(period)
  if (!cycle) throw badRequest('Invalid period')
  const candidates = await many<{ id: number }>(
    `SELECT s.id FROM students s
       JOIN student_fee_plans p ON p.student_id = s.id
      WHERE s.status = 'active' AND p.billing_cycle = $1 AND p.total_amount > 0
        AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.student_id = s.id AND i.period = $2 AND i.status <> 'void')
      ORDER BY s.id`,
    [cycle, period],
    db,
  )
  let created = 0
  let amount = 0
  for (const c of candidates) {
    const inv = await createInvoiceForStudent(db, c.id, period, { userId, dueDate })
    created++
    amount += toCents(inv.total)
  }
  const skipped = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM invoices i JOIN students s ON s.id = i.student_id
      WHERE i.period = $1 AND i.status <> 'void' AND s.status = 'active'`,
    [period],
    db,
  )
  await logActivity(
    { userId, action: 'invoice.generate', entity: 'invoice', summary: `Generated ${created} invoices for ${period}`, details: { period, created } },
    db,
  )
  return { period, created, totalAmount: fromCents(amount), alreadyInvoiced: (skipped?.n ?? 0) - created }
}

export async function voidInvoice(db: pg.PoolClient, invoiceId: number, reason: string, userId: number) {
  const inv = await one('SELECT * FROM invoices WHERE id = $1 FOR UPDATE', [invoiceId], db)
  if (!inv) throw notFound('Invoice')
  if (inv.status === 'void') throw conflict('Invoice is already void')
  if (inv.amount_paid > 0) throw conflict('This invoice has payments. It cannot be voided.')
  await db.query(`UPDATE invoices SET status='void', void_reason=$1, updated_at=now() WHERE id=$2`, [reason, invoiceId])
  await logActivity({ userId, action: 'invoice.void', entity: 'invoice', entityId: invoiceId, summary: `Voided ${inv.invoice_no}: ${reason}` }, db)
}

// ───────────── Payments ─────────────

export async function recordPayment(db: pg.PoolClient, p: PaymentInput, userId: number) {
  const inv = await one(
    `SELECT i.*, s.full_name FROM invoices i JOIN students s ON s.id = i.student_id WHERE i.id = $1 FOR UPDATE OF i`,
    [p.invoiceId],
    db,
  )
  if (!inv) throw notFound('Invoice')
  if (inv.status === 'void') throw conflict('Cannot pay a void invoice')
  const balance = toCents(inv.total) - toCents(inv.amount_paid)
  if (balance <= 0) throw conflict('This invoice is already fully paid')
  if (toCents(p.amount) > balance) {
    throw badRequest(`Amount exceeds the outstanding balance (${fromCents(balance).toFixed(2)})`, {
      fields: { amount: 'More than the balance' },
    })
  }
  const receiptNo = await nextNumber(db, 'receipt_no_seq', 'RCT')
  const payment = await one(
    `INSERT INTO payments (receipt_no, invoice_id, student_id, amount, method, reference, paid_on, notes, received_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [receiptNo, inv.id, inv.student_id, p.amount, p.method, p.reference, p.paidOn ?? todayISO(), p.notes, userId],
    db,
  )
  const newPaid = fromCents(toCents(inv.amount_paid) + toCents(p.amount))
  await db.query('UPDATE invoices SET amount_paid=$1, status=$2, updated_at=now() WHERE id=$3', [
    newPaid,
    invoiceStatus(inv.total, newPaid),
    inv.id,
  ])
  await logActivity(
    {
      userId,
      action: 'payment.record',
      entity: 'payment',
      entityId: payment.id,
      summary: `${receiptNo}: ${p.amount.toFixed(2)} from ${inv.full_name} (${inv.invoice_no})`,
    },
    db,
  )
  return payment
}

/** The payment and its invoice, both locked. */
async function lockPayment(db: pg.PoolClient, id: number) {
  const ref = await one<{ invoice_id: number }>('SELECT invoice_id FROM payments WHERE id = $1', [id], db)
  const inv = ref && (await one('SELECT * FROM invoices WHERE id = $1 FOR UPDATE', [ref.invoice_id], db))
  const payment = inv && (await one('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [id], db))
  if (!payment) throw notFound('Payment')
  return { payment, inv }
}

async function setPaid(db: pg.PoolClient, inv: { id: number; total: number }, paidCents: number) {
  const paid = fromCents(paidCents)
  await db.query('UPDATE invoices SET amount_paid=$1, status=$2, updated_at=now() WHERE id=$3', [paid, invoiceStatus(inv.total, paid), inv.id])
}

/** Correct a payment that was written down wrong. The receipt number stays. */
export async function editPayment(db: pg.PoolClient, id: number, p: Omit<PaymentInput, 'invoiceId'> & { paidOn: string }, userId: number) {
  const { payment, inv } = await lockPayment(db, id)
  const others = toCents(inv.amount_paid) - toCents(payment.amount)
  if (others + toCents(p.amount) > toCents(inv.total)) {
    throw badRequest(`The most this payment can be is ${fromCents(toCents(inv.total) - others).toFixed(2)}`, { fields: { amount: 'More than the invoice' } })
  }
  const r = await one('UPDATE payments SET amount=$1, method=$2, reference=$3, paid_on=$4 WHERE id=$5 RETURNING *', [p.amount, p.method, p.reference, p.paidOn, id], db)
  await setPaid(db, inv, others + toCents(p.amount))
  await logActivity({ userId, action: 'payment.update', entity: 'payment', entityId: id, summary: `${payment.receipt_no}: ${payment.amount.toFixed(2)} → ${p.amount.toFixed(2)}`, details: { before: payment } }, db)
  return r
}

/** A payment that never happened. What it said stays in the activity log. */
export async function removePayment(db: pg.PoolClient, id: number, userId: number) {
  const { payment, inv } = await lockPayment(db, id)
  await db.query('DELETE FROM payments WHERE id = $1', [id])
  await setPaid(db, inv, toCents(inv.amount_paid) - toCents(payment.amount))
  await logActivity({ userId, action: 'payment.delete', entity: 'payment', entityId: id, summary: `Deleted ${payment.receipt_no}: ${payment.amount.toFixed(2)} (${inv.invoice_no})`, details: { before: payment } }, db)
}
