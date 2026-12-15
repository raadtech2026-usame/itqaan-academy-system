/**
 * Fee engine — single source of truth shared by the API (authoritative) and the
 * web UI (live preview). All arithmetic is done in integer cents to avoid
 * floating-point drift.
 *
 *  - Tuition (Lacagta Waxbarashada) is mandatory (Qasab) for every student.
 *  - Bus (Lacagta Buska) and Food (Lacagta Cuntada) are optional (Ikhtiyaari).
 *  - A discount (fixed amount or percent) may be applied to the subtotal.
 *  - An explicit override total may replace the computed total (with a reason).
 */

export type DiscountType = 'none' | 'amount' | 'percent'
export type BillingCycle = 'monthly' | 'term'
export type FeeLineType = 'tuition' | 'bus' | 'food' | 'discount' | 'adjustment'

export interface OptionalFee {
  enabled: boolean
  amount: number
}

export interface FeeInput {
  tuition: number
  bus: OptionalFee
  food: OptionalFee
  discountType?: DiscountType
  discountValue?: number
  overrideTotal?: number | null
}

export interface FeeLine {
  type: FeeLineType
  amount: number
}

export interface FeeBreakdown {
  lines: FeeLine[]
  subtotal: number
  discount: number
  adjustment: number
  total: number
}

export class FeeError extends Error {
  constructor(
    message: string,
    public field: string,
  ) {
    super(message)
    this.name = 'FeeError'
  }
}

export const toCents = (n: number): number => Math.round(n * 100)
export const fromCents = (c: number): number => c / 100

function money(value: unknown, field: string): number {
  const n = typeof value === 'string' ? Number(value) : (value as number)
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new FeeError('Must be a number', field)
  if (n < 0) throw new FeeError('Cannot be negative', field)
  if (n > 1_000_000) throw new FeeError('Amount is too large', field)
  return toCents(n)
}

export function computeFees(input: FeeInput): FeeBreakdown {
  const tuition = money(input.tuition, 'tuition')
  if (tuition <= 0) throw new FeeError('Tuition is mandatory and must be greater than 0', 'tuition')

  const lines: FeeLine[] = [{ type: 'tuition', amount: tuition }]
  if (input.bus?.enabled) {
    const bus = money(input.bus.amount, 'bus')
    if (bus <= 0) throw new FeeError('Bus fee must be greater than 0 when enabled', 'bus')
    lines.push({ type: 'bus', amount: bus })
  }
  if (input.food?.enabled) {
    const food = money(input.food.amount, 'food')
    if (food <= 0) throw new FeeError('Food fee must be greater than 0 when enabled', 'food')
    lines.push({ type: 'food', amount: food })
  }

  const subtotal = lines.reduce((s, l) => s + l.amount, 0)

  let discount = 0
  const dType = input.discountType ?? 'none'
  if (dType === 'amount') {
    discount = Math.min(money(input.discountValue ?? 0, 'discountValue'), subtotal)
  } else if (dType === 'percent') {
    const pct = Number(input.discountValue ?? 0)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      throw new FeeError('Percent must be between 0 and 100', 'discountValue')
    }
    discount = Math.round((subtotal * pct) / 100)
  }
  if (discount > 0) lines.push({ type: 'discount', amount: -discount })

  let total = subtotal - discount
  let adjustment = 0
  if (input.overrideTotal !== undefined && input.overrideTotal !== null) {
    const override = money(input.overrideTotal, 'overrideTotal')
    adjustment = override - total
    total = override
    if (adjustment !== 0) lines.push({ type: 'adjustment', amount: adjustment })
  }

  return {
    lines: lines.map((l) => ({ type: l.type, amount: fromCents(l.amount) })),
    subtotal: fromCents(subtotal),
    discount: fromCents(discount),
    adjustment: fromCents(adjustment),
    total: fromCents(total),
  }
}

/** Safe variant for live UI previews: returns null + error instead of throwing. */
export function tryComputeFees(input: FeeInput): { result: FeeBreakdown | null; error: FeeError | null } {
  try {
    return { result: computeFees(input), error: null }
  } catch (e) {
    if (e instanceof FeeError) return { result: null, error: e }
    throw e
  }
}

/** Billing period helpers. Monthly: "2026-12". Term: "2026-T1". */
export const MONTHLY_PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/
export const TERM_PERIOD = /^\d{4}-T[1-4]$/

export function periodCycle(period: string): BillingCycle | null {
  if (MONTHLY_PERIOD.test(period)) return 'monthly'
  if (TERM_PERIOD.test(period)) return 'term'
  return null
}

export function currentMonthPeriod(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Invoice/payment status derived from total and amount paid (cents-safe). */
export function invoiceStatus(total: number, paid: number): 'unpaid' | 'partial' | 'paid' {
  const t = toCents(total)
  const p = toCents(paid)
  if (p <= 0) return t === 0 ? 'paid' : 'unpaid'
  return p >= t ? 'paid' : 'partial'
}
