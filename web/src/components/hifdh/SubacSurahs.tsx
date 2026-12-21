import { SURAHS } from '@shared/quran'
import { useT } from '../../lib/i18n'
import { Field } from '../ui'

const name = (n: number) => `${SURAHS[n - 1].name} · ${SURAHS[n - 1].ar}`

/**
 * Subac range: the surah the child starts reciting from and the surah they end with. Surahs are listed in
 * memorisation order (An-Naas first), and the end can only be the start or a surah after it.
 */
export function SubacSurahs({
  order,
  from,
  to,
  onChange,
  disabled,
  compact,
  fieldClass,
}: {
  /** Surah numbers in memorisation order. */
  order: number[]
  from: number | ''
  to: number | ''
  onChange: (v: { from: number | ''; to: number | '' }) => void
  disabled?: boolean
  compact?: boolean
  /** Grid classes for each field (full layout only). */
  fieldClass?: string
}) {
  const { t } = useT()
  const at = from ? order.indexOf(from) : -1
  const toList = at >= 0 ? order.slice(at) : order
  const cls = compact ? 'input min-w-0 w-auto max-w-[13rem] py-2 text-sm' : 'input'
  const pickFrom = (v: number | '') => {
    // Keep the end if it still comes after the new start, otherwise end at the start.
    const keep = v && to && order.indexOf(to) >= order.indexOf(v)
    onChange({ from: v, to: v ? (keep ? to : v) : '' })
  }
  const fromSelect = (
    <select className={cls} aria-label={t('sb.surahFrom')} value={from} disabled={disabled} onChange={(e) => pickFrom(e.target.value ? Number(e.target.value) : '')}>
      <option value="">{t('sb.surahFrom')}</option>
      {order.map((n) => <option key={n} value={n}>{name(n)}</option>)}
    </select>
  )
  const toSelect = (
    <select className={cls} aria-label={t('sb.surahTo')} value={to} disabled={disabled || !from} onChange={(e) => onChange({ from, to: e.target.value ? Number(e.target.value) : '' })}>
      {!to && <option value="">{t('sb.surahTo')}</option>}
      {toList.map((n) => <option key={n} value={n}>{name(n)}</option>)}
    </select>
  )
  if (compact) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {fromSelect}
        <span className="text-xs font-semibold text-slate-400">→</span>
        {toSelect}
      </span>
    )
  }
  return (
    <>
      <Field label={t('sb.surahFrom')} className={fieldClass}>{fromSelect}</Field>
      <Field label={t('sb.surahTo')} className={fieldClass}>{toSelect}</Field>
    </>
  )
}
