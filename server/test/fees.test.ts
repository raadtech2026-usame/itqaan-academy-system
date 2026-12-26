import { describe, expect, it } from 'vitest'
import { computeFees, FeeError, invoiceStatus, periodCycle } from '../../shared/fees.js'

const base = { tuition: 30, bus: { enabled: false, amount: 15 }, food: { enabled: false, amount: 20 } }

describe('fee engine', () => {
  it('charges tuition only when optional fees are off', () => {
    const r = computeFees(base)
    expect(r.total).toBe(30)
    expect(r.lines).toEqual([{ type: 'tuition', amount: 30 }])
  })

  it('adds bus and food when enabled', () => {
    const r = computeFees({ ...base, bus: { enabled: true, amount: 15 }, food: { enabled: true, amount: 20 } })
    expect(r.subtotal).toBe(65)
    expect(r.total).toBe(65)
    expect(r.lines.map((l) => l.type)).toEqual(['tuition', 'bus', 'food'])
  })

  it('ignores optional amounts when disabled (even if invalid)', () => {
    expect(computeFees({ ...base, bus: { enabled: false, amount: -5 } }).total).toBe(30)
  })

  it('accepts tuition 0 as free, but not a missing or negative amount', () => {
    expect(computeFees({ ...base, tuition: 0 }).total).toBe(0)
    expect(computeFees({ ...base, tuition: 0, bus: { enabled: true, amount: 15 } }).total).toBe(15)
    expect(() => computeFees({ ...base, tuition: NaN })).toThrow(FeeError)
    expect(() => computeFees({ ...base, tuition: -1 })).toThrow(FeeError)
  })

  it('requires an amount for enabled optional fees', () => {
    expect(() => computeFees({ ...base, food: { enabled: true, amount: 0 } })).toThrow(/Food/)
  })

  it('applies percent discounts with cent rounding', () => {
    const r = computeFees({ ...base, tuition: 33.33, discountType: 'percent', discountValue: 10 })
    expect(r.discount).toBe(3.33)
    expect(r.total).toBe(30)
  })

  it('caps fixed discounts at the subtotal', () => {
    const r = computeFees({ ...base, discountType: 'amount', discountValue: 500 })
    expect(r.total).toBe(0)
    expect(r.discount).toBe(30)
  })

  it('rejects percent outside 0-100', () => {
    expect(() => computeFees({ ...base, discountType: 'percent', discountValue: 120 })).toThrow(FeeError)
  })

  it('supports a custom override total with an adjustment line', () => {
    const r = computeFees({ ...base, bus: { enabled: true, amount: 15 }, overrideTotal: 40 })
    expect(r.total).toBe(40)
    expect(r.adjustment).toBe(-5)
    expect(r.lines.at(-1)).toEqual({ type: 'adjustment', amount: -5 })
  })

  it('avoids floating point drift', () => {
    const r = computeFees({ tuition: 0.1, bus: { enabled: true, amount: 0.2 }, food: { enabled: false, amount: 0 } })
    expect(r.total).toBe(0.3)
  })
})

describe('helpers', () => {
  it('derives invoice status', () => {
    expect(invoiceStatus(50, 0)).toBe('unpaid')
    expect(invoiceStatus(50, 20)).toBe('partial')
    expect(invoiceStatus(50, 50)).toBe('paid')
    expect(invoiceStatus(0, 0)).toBe('paid')
  })

  it('parses billing periods', () => {
    expect(periodCycle('2026-12')).toBe('monthly')
    expect(periodCycle('2026-T2')).toBe('term')
    expect(periodCycle('2026-13')).toBeNull()
  })
})
