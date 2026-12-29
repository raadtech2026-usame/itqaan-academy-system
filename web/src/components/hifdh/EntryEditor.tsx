import { Lock, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { exactLines, type AyahRun } from '@shared/mushaf'
import { SURAHS } from '@shared/quran'
import { useT } from '../../lib/i18n'
import { RESULT_COLORS, type Result } from '../../lib/hifdh'

/** One lesson / revision being filled in on the daily form. */
export interface Draft {
  surahFrom: number | ''
  ayahFrom: number | ''
  surahTo: number | ''
  ayahTo: number | ''
  /** What was saved, or 'not_done'; null = graded from the lines. */
  result: Result | null
  note: string
  /** Lines of a saved entry that has no surah/ayah (an old quick tick). */
  savedLines: number
}

export const emptyDraft = (from?: { surah: number; ayah: number } | null): Draft => ({
  surahFrom: from?.surah ?? '',
  ayahFrom: from?.ayah ?? '',
  surahTo: from?.surah ?? '',
  ayahTo: '',
  result: null,
  note: '',
  savedLines: 0,
})

export const hasRange = (d: Draft) => !!(d.surahFrom && d.ayahFrom && d.surahTo && d.ayahTo)

/** Whole lines of the chosen ayahs on the Madina mushaf (0 until the range is complete). */
export function draftLines(d: Draft): number {
  if (!d.surahFrom || !d.ayahFrom || !d.surahTo || !d.ayahTo) return d.savedLines
  const n = exactLines(d.surahFrom, d.ayahFrom, d.surahTo, d.ayahTo)
  return n > 0 ? Math.max(1, Math.round(n)) : 0
}

const numbers = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i)
const selectCls = 'input min-w-0 py-2 text-sm'

/**
 * Surah → from ayah → to ayah. Picking a surah lists its ayahs; the "to" list shows how many lines each choice
 * makes, so the teacher never counts. `choices` is in memorisation order (An-Naas first).
 */
export function RangePicker({ draft, choices, onChange, disabled, label }: { draft: Draft; choices: AyahRun[]; onChange: (d: Draft) => void; disabled?: boolean; label: string }) {
  const { t } = useT()
  const find = (n: number | ''): AyahRun | null => choices.find((c) => c.surah === n) ?? (n ? { surah: n, from: 1, to: SURAHS[n - 1].ayahs } : null)
  const from = find(draft.surahFrom)
  const to = find(draft.surahTo)
  const at = choices.findIndex((c) => c.surah === draft.surahFrom)
  // A saved value that is not in the list (e.g. from before the level) is kept visible.
  const withSaved = (list: AyahRun[], cur: AyahRun | null) => (cur && !list.some((c) => c.surah === cur.surah) ? [cur, ...list] : list)
  // A lesson carries on into the next surahs, never back.
  const toChoices = withSaved(at >= 0 ? choices.slice(at) : choices, to)
  const set = (p: Partial<Draft>) => onChange({ ...draft, savedLines: 0, ...p })
  const name = (n: number) => `${SURAHS[n - 1].name} · ${SURAHS[n - 1].ar}`
  const toStart = to ? (to.surah === draft.surahFrom ? Number(draft.ayahFrom) || to.from : to.from) : 1

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
        <span className="w-full shrink-0 text-[11px] font-semibold text-slate-500 sm:w-20">{t('hif.from')}</span>
        <select
          className={`${selectCls} flex-1`}
          aria-label={`${label}: ${t('hif.from')} ${t('hif.surah')}`}
          value={draft.surahFrom}
          disabled={disabled}
          onChange={(e) => {
            const n = e.target.value ? Number(e.target.value) : ''
            set({ surahFrom: n, ayahFrom: find(n)?.from ?? '', surahTo: n, ayahTo: '' })
          }}
        >
          <option value="">{t('hif.pickSurah')}</option>
          {withSaved(choices, from).map((c) => <option key={c.surah} value={c.surah}>{name(c.surah)}</option>)}
        </select>
        <select
          className={`${selectCls} w-24 shrink-0`}
          aria-label={`${label}: ${t('hif.from')} ${t('hif.ayah')}`}
          value={draft.ayahFrom}
          disabled={disabled || !from}
          onChange={(e) => {
            const n = Number(e.target.value)
            set({ ayahFrom: n, ayahTo: draft.surahTo === draft.surahFrom && draft.ayahTo && draft.ayahTo < n ? '' : draft.ayahTo })
          }}
        >
          {!draft.ayahFrom && <option value="">{t('hif.ayah')}</option>}
          {from && numbers(from.from, from.to).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
        <span className="w-full shrink-0 text-[11px] font-semibold text-slate-500 sm:w-8">{t('hif.to')}</span>
        <select
          className={`${selectCls} flex-1`}
          aria-label={`${label}: ${t('hif.to')} ${t('hif.surah')}`}
          value={draft.surahTo}
          disabled={disabled || !from}
          onChange={(e) => set({ surahTo: Number(e.target.value), ayahTo: '' })}
        >
          {!draft.surahTo && <option value="">—</option>}
          {toChoices.map((c) => <option key={c.surah} value={c.surah}>{name(c.surah)}</option>)}
        </select>
        <select
          className={`${selectCls} w-32 shrink-0`}
          aria-label={`${label}: ${t('hif.to')} ${t('hif.ayah')}`}
          value={draft.ayahTo}
          disabled={disabled || !to || !draft.ayahFrom}
          onChange={(e) => set({ ayahTo: e.target.value ? Number(e.target.value) : '' })}
        >
          <option value="">{t('hif.ayah')}</option>
          {to &&
            numbers(toStart, to.to).map((a) => (
              <option key={a} value={a}>{t('hif.ayahLines', { a, n: draftLines({ ...draft, ayahTo: a }) })}</option>
            ))}
        </select>
      </div>
    </div>
  )
}

/**
 * The grade follows from where the child stopped, so it is shown and not chosen.
 * The one thing the teacher can say is that nothing was recited (offered while no ayahs are chosen).
 */
export function AutoResult({ value, onNotDone, disabled }: { value: Result | null; onNotDone: (on: boolean) => void; disabled?: boolean }) {
  const { t } = useT()
  const graded = value && value !== 'not_done'
  return (
    <>
      {graded ? (
        <span className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-white" style={{ background: RESULT_COLORS[value] }} title={t('hif.autoResult')} aria-live="polite">
          <Lock className="h-3.5 w-3.5" aria-hidden /> {t(`hif.result.${value}` as never)}
        </span>
      ) : (
        <button
          type="button"
          aria-pressed={value === 'not_done'}
          disabled={disabled}
          onClick={() => onNotDone(value !== 'not_done')}
          className={`h-9 rounded-xl border px-3 text-xs font-bold transition disabled:cursor-not-allowed ${
            value === 'not_done' ? 'border-transparent text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-charcoal-900'
          }`}
          style={value === 'not_done' ? { background: RESULT_COLORS.not_done } : undefined}
        >
          {t('hif.result.not_done')}
        </button>
      )}
      {!value && !disabled && <span className="text-xs text-slate-500">{t('hif.autoResult')}</span>}
    </>
  )
}

/** A labelled line of the form (lesson / revision / subac). */
export function FormRow({ label, onClear, children }: { label: string; onClear?: () => void; children: ReactNode }) {
  const { t } = useT()
  return (
    <div className="relative grid gap-2 py-3 md:grid-cols-[6rem_1fr] md:gap-4 md:pr-10">
      <div className="pr-10 pt-1 text-[11px] font-bold uppercase tracking-wider text-burgundy-800 md:pr-0 md:pt-2.5">{label}</div>
      <div className="min-w-0 space-y-2.5">{children}</div>
      {onClear && (
        <button type="button" onClick={onClear} title={t('common.delete')} className="absolute right-0 top-2 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-charcoal-900" aria-label={`${label}: ${t('common.delete')}`}>
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
