import { useT } from '../../lib/i18n'

export interface RangeText {
  min: string
  max: string
}

export const toRangeText = (a?: number | null, b?: number | null): RangeText => ({ min: a ? String(a) : '', max: b ?? a ? String(b ?? a) : '' })
/** An empty maximum means the same as the minimum. */
export const rangeOk = (r: RangeText) => !r.max || (!!Number(r.min) && Number(r.max) >= Number(r.min))
export const rangeBody = (r: RangeText) => ({ min: Number(r.min) || null, max: Number(r.min) ? Number(r.max) || null : null })

/** "From 5 to 7 lines a day". */
export function RangeInput({ value, onChange }: { value: RangeText; onChange: (v: RangeText) => void }) {
  const { t } = useT()
  const clean = (s: string) => s.replace(/\D/g, '').slice(0, 3)
  return (
    <div className="flex items-center gap-2">
      <input className="input text-center" inputMode="numeric" placeholder={t('lv.least')} aria-label={t('lv.least')} value={value.min} onChange={(e) => onChange({ ...value, min: clean(e.target.value) })} />
      <span className="text-slate-400">–</span>
      <input className="input text-center" inputMode="numeric" placeholder={t('lv.most')} aria-label={t('lv.most')} value={value.max} onChange={(e) => onChange({ ...value, max: clean(e.target.value) })} />
    </div>
  )
}
