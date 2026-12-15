import { Bus, GraduationCap, Percent, Sparkles, Utensils } from 'lucide-react'
import type { ReactNode } from 'react'
import { tryComputeFees, type FeeBreakdown } from '@shared/fees'
import { money } from '../lib/format'
import { useT } from '../lib/i18n'
import { Badge, Segmented, Switch } from './ui'

export interface FeePlanState {
  billingCycle: 'monthly' | 'term'
  tuitionAmount: string
  busEnabled: boolean
  busAmount: string
  foodEnabled: boolean
  foodAmount: string
  discountType: 'none' | 'amount' | 'percent'
  discountValue: string
  discountReason: string
  overrideEnabled: boolean
  overrideTotal: string
  overrideReason: string
}

export function emptyFeePlan(d: { tuition: number; bus: number; food: number; cycle: 'monthly' | 'term' }): FeePlanState {
  return {
    billingCycle: d.cycle,
    tuitionAmount: String(d.tuition),
    busEnabled: false,
    busAmount: String(d.bus),
    foodEnabled: false,
    foodAmount: String(d.food),
    discountType: 'none',
    discountValue: '',
    discountReason: '',
    overrideEnabled: false,
    overrideTotal: '',
    overrideReason: '',
  }
}

export function feePlanFromServer(p: {
  billingCycle: 'monthly' | 'term'
  tuitionAmount: number
  busEnabled: boolean
  busAmount: number
  foodEnabled: boolean
  foodAmount: number
  discountType: 'none' | 'amount' | 'percent'
  discountValue: number
  discountReason: string | null
  overrideTotal: number | null
  overrideReason: string | null
}): FeePlanState {
  return {
    billingCycle: p.billingCycle,
    tuitionAmount: String(p.tuitionAmount),
    busEnabled: p.busEnabled,
    busAmount: String(p.busAmount || ''),
    foodEnabled: p.foodEnabled,
    foodAmount: String(p.foodAmount || ''),
    discountType: p.discountType,
    discountValue: p.discountType === 'none' ? '' : String(p.discountValue),
    discountReason: p.discountReason ?? '',
    overrideEnabled: p.overrideTotal !== null,
    overrideTotal: p.overrideTotal === null ? '' : String(p.overrideTotal),
    overrideReason: p.overrideReason ?? '',
  }
}

const num = (s: string) => (s.trim() === '' ? 0 : Number(s))

/** Converts UI state to the API payload (and engine input). */
export function feePlanPayload(s: FeePlanState) {
  return {
    billingCycle: s.billingCycle,
    tuitionAmount: num(s.tuitionAmount),
    busEnabled: s.busEnabled,
    busAmount: s.busEnabled ? num(s.busAmount) : 0,
    foodEnabled: s.foodEnabled,
    foodAmount: s.foodEnabled ? num(s.foodAmount) : 0,
    discountType: s.discountType,
    discountValue: s.discountType === 'none' ? 0 : num(s.discountValue),
    discountReason: s.discountType === 'none' ? null : s.discountReason.trim() || null,
    overrideTotal: s.overrideEnabled && s.overrideTotal.trim() !== '' ? num(s.overrideTotal) : null,
    overrideReason: s.overrideEnabled ? s.overrideReason.trim() || null : null,
  }
}

export function useFeeBreakdown(s: FeePlanState) {
  const p = feePlanPayload(s)
  return tryComputeFees({
    tuition: p.tuitionAmount,
    bus: { enabled: p.busEnabled, amount: p.busAmount },
    food: { enabled: p.foodEnabled, amount: p.foodAmount },
    discountType: p.discountType,
    discountValue: p.discountValue,
    overrideTotal: p.overrideTotal,
  })
}

/** Maps engine/server field names onto editor fields. */
export function feeFieldError(errors: Record<string, string>, key: keyof FeePlanState | string) {
  const aliases: Record<string, string[]> = {
    tuitionAmount: ['tuition', 'feePlan.tuitionAmount'],
    busAmount: ['bus', 'feePlan.busAmount'],
    foodAmount: ['food', 'feePlan.foodAmount'],
    discountValue: ['discountValue', 'feePlan.discountValue'],
    discountReason: ['discountReason', 'feePlan.discountReason'],
    overrideTotal: ['overrideTotal', 'feePlan.overrideTotal'],
    overrideReason: ['overrideReason', 'feePlan.overrideReason'],
  }
  for (const k of [key, ...(aliases[key] ?? [])]) if (errors[k]) return errors[k]
  return undefined
}

function MoneyInput({ value, onChange, currency, error, disabled, id }: {
  value: string
  onChange: (v: string) => void
  currency: string
  error?: string
  disabled?: boolean
  id?: string
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">{currency}</span>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step="0.01"
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`input tabular pl-12 ${error ? 'input-error' : ''}`}
      />
    </div>
  )
}

function FeeRow({ icon, title, badge, children, active = true }: { icon: ReactNode; title: string; badge: ReactNode; children: ReactNode; active?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 transition ${active ? 'border-slate-200 bg-white' : 'border-dashed border-slate-200 bg-slate-50/60'}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${active ? 'bg-burgundy-50 text-burgundy-800' : 'bg-slate-100 text-slate-400'}`}>{icon}</span>
        <span className="font-heading text-[15px] font-semibold text-charcoal-900">{title}</span>
        {badge}
      </div>
      {children}
    </div>
  )
}

export function FeePlanEditor({ value, onChange, currency, errors = {} }: {
  value: FeePlanState
  onChange: (v: FeePlanState) => void
  currency: string
  errors?: Record<string, string>
}) {
  const { t } = useT()
  const set = <K extends keyof FeePlanState>(k: K, v: FeePlanState[K]) => onChange({ ...value, [k]: v })
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-semibold text-slate-600">{t('enroll.cycle')}</span>
        <Segmented
          size="sm"
          value={value.billingCycle}
          onChange={(v) => set('billingCycle', v)}
          options={[
            { value: 'monthly', label: t('enroll.monthly') },
            { value: 'term', label: t('enroll.term') },
          ]}
        />
      </div>

      <FeeRow icon={<GraduationCap className="h-[18px] w-[18px]" />} title={t('enroll.tuition')} badge={<Badge tone="burgundy">{t('enroll.mandatory')}</Badge>}>
        <MoneyInput value={value.tuitionAmount} onChange={(v) => set('tuitionAmount', v)} currency={currency} error={feeFieldError(errors, 'tuitionAmount')} />
        {feeFieldError(errors, 'tuitionAmount') && <p className="mt-1 text-xs font-medium text-red-600">{feeFieldError(errors, 'tuitionAmount')}</p>}
      </FeeRow>

      <FeeRow
        active={value.busEnabled}
        icon={<Bus className="h-[18px] w-[18px]" />}
        title={t('enroll.bus')}
        badge={<Badge tone="gray">{t('common.optional')}</Badge>}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Switch checked={value.busEnabled} onChange={(v) => set('busEnabled', v)} label={value.busEnabled ? t('common.yes') : t('common.no')} description={t('enroll.optionalParent')} />
          {value.busEnabled && (
            <div className="sm:ml-auto sm:w-44">
              <MoneyInput value={value.busAmount} onChange={(v) => set('busAmount', v)} currency={currency} error={feeFieldError(errors, 'busAmount')} />
            </div>
          )}
        </div>
        {value.busEnabled && feeFieldError(errors, 'busAmount') && <p className="mt-1 text-xs font-medium text-red-600">{feeFieldError(errors, 'busAmount')}</p>}
      </FeeRow>

      <FeeRow
        active={value.foodEnabled}
        icon={<Utensils className="h-[18px] w-[18px]" />}
        title={t('enroll.food')}
        badge={<Badge tone="gray">{t('common.optional')}</Badge>}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Switch checked={value.foodEnabled} onChange={(v) => set('foodEnabled', v)} label={value.foodEnabled ? t('common.yes') : t('common.no')} description={t('enroll.optionalParent')} />
          {value.foodEnabled && (
            <div className="sm:ml-auto sm:w-44">
              <MoneyInput value={value.foodAmount} onChange={(v) => set('foodAmount', v)} currency={currency} error={feeFieldError(errors, 'foodAmount')} />
            </div>
          )}
        </div>
        {value.foodEnabled && feeFieldError(errors, 'foodAmount') && <p className="mt-1 text-xs font-medium text-red-600">{feeFieldError(errors, 'foodAmount')}</p>}
      </FeeRow>

      <FeeRow active={value.discountType !== 'none'} icon={<Percent className="h-[18px] w-[18px]" />} title={t('enroll.discount')} badge={<Badge tone="gray">{t('common.optional')}</Badge>}>
        <Segmented
          size="sm"
          value={value.discountType}
          onChange={(v) => set('discountType', v)}
          options={[
            { value: 'none', label: t('enroll.discount.none') },
            { value: 'amount', label: t('enroll.discount.amount') },
            { value: 'percent', label: t('enroll.discount.percent') },
          ]}
        />
        {value.discountType !== 'none' && (
          <div className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr]">
            {value.discountType === 'amount' ? (
              <MoneyInput value={value.discountValue} onChange={(v) => set('discountValue', v)} currency={currency} error={feeFieldError(errors, 'discountValue')} />
            ) : (
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={value.discountValue}
                  onChange={(e) => set('discountValue', e.target.value)}
                  className={`input tabular pr-9 ${feeFieldError(errors, 'discountValue') ? 'input-error' : ''}`}
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
              </div>
            )}
            <input
              className={`input ${feeFieldError(errors, 'discountReason') ? 'input-error' : ''}`}
              placeholder={t('enroll.discountReason')}
              value={value.discountReason}
              onChange={(e) => set('discountReason', e.target.value)}
            />
          </div>
        )}
        {value.discountType !== 'none' && (feeFieldError(errors, 'discountValue') || feeFieldError(errors, 'discountReason')) && (
          <p className="mt-1 text-xs font-medium text-red-600">{feeFieldError(errors, 'discountValue') ?? feeFieldError(errors, 'discountReason')}</p>
        )}
      </FeeRow>

      <FeeRow active={value.overrideEnabled} icon={<Sparkles className="h-[18px] w-[18px]" />} title={t('enroll.override')} badge={<Badge tone="gray">{t('common.optional')}</Badge>}>
        <Switch checked={value.overrideEnabled} onChange={(v) => set('overrideEnabled', v)} label={value.overrideEnabled ? t('common.yes') : t('common.no')} />
        {value.overrideEnabled && (
          <div className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr]">
            <MoneyInput value={value.overrideTotal} onChange={(v) => set('overrideTotal', v)} currency={currency} error={feeFieldError(errors, 'overrideTotal')} />
            <input
              className={`input ${feeFieldError(errors, 'overrideReason') ? 'input-error' : ''}`}
              placeholder={t('enroll.overrideReason')}
              value={value.overrideReason}
              onChange={(e) => set('overrideReason', e.target.value)}
            />
          </div>
        )}
        {value.overrideEnabled && (feeFieldError(errors, 'overrideTotal') || feeFieldError(errors, 'overrideReason')) && (
          <p className="mt-1 text-xs font-medium text-red-600">{feeFieldError(errors, 'overrideTotal') ?? feeFieldError(errors, 'overrideReason')}</p>
        )}
      </FeeRow>
    </div>
  )
}

/** Live receipt-style summary of the computed fees. */
export function FeeSummary({ result, error, currency, cycle, children }: {
  result: FeeBreakdown | null
  error: { message: string } | null
  currency: string
  cycle: 'monthly' | 'term'
  children?: ReactNode
}) {
  const { t } = useT()
  const label: Record<string, string> = {
    tuition: t('enroll.tuition'),
    bus: t('enroll.bus'),
    food: t('enroll.food'),
    discount: t('enroll.discount'),
    adjustment: t('enroll.adjustment'),
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-burgundy-900/10 bg-white shadow-card">
      <div className="bg-burgundy-950 px-5 py-4 text-cream-100">
        <div className="text-xs font-semibold uppercase tracking-wider text-amberGold-300">{t('enroll.summary')}</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="tabular font-heading text-4xl font-bold text-white" aria-live="polite">
            {result ? money(result.total, currency) : '—'}
          </span>
          <span className="text-sm text-cream-300/70">/ {cycle === 'monthly' ? t('enroll.monthly').toLowerCase() : t('enroll.term').toLowerCase()}</span>
        </div>
      </div>
      <div className="px-5 py-4">
        {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error.message}</p>}
        {result && (
          <dl className="space-y-2 text-sm">
            {result.lines.map((l) => (
              <div key={l.type} className="flex justify-between gap-3">
                <dt className={l.amount < 0 ? 'text-sage-700' : 'text-slate-600'}>{label[l.type]}</dt>
                <dd className={`tabular font-semibold ${l.amount < 0 ? 'text-sage-700' : 'text-charcoal-900'}`}>{money(l.amount, currency)}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-dashed border-slate-200 pt-2 text-xs text-slate-500">
              <dt>{t('enroll.subtotal')}</dt>
              <dd className="tabular">{money(result.subtotal, currency)}</dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2">
              <dt className="font-semibold text-charcoal-900">
                {t('enroll.totalPer', { cycle: cycle === 'monthly' ? t('enroll.monthly').toLowerCase() : t('enroll.term').toLowerCase() })}
              </dt>
              <dd className="tabular font-heading text-lg font-bold text-burgundy-800">{money(result.total, currency)}</dd>
            </div>
          </dl>
        )}
        {children}
      </div>
    </div>
  )
}
