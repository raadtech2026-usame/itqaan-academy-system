import { X } from 'lucide-react'
import { SURAHS } from '@shared/quran'
import { useT } from '../../lib/i18n'
import { RESULT_COLORS, RESULTS, type Result } from '../../lib/hifdh'

/** One sabaq / murajaca being edited on the daily sheet. */
export interface Draft {
  surahFrom: number | ''
  ayahFrom: string
  surahTo: number | ''
  ayahTo: string
  lines: string
  result: Result | null
  note: string
  /** Quick tick: done as assigned, no surah/ayah range. */
  quick?: boolean
}

export const emptyDraft = (from?: { surah: number; ayah: number } | null): Draft => ({
  surahFrom: from?.surah ?? '',
  ayahFrom: from ? String(from.ayah) : '',
  surahTo: from?.surah ?? '',
  ayahTo: '',
  lines: '',
  result: null,
  note: '',
})

export function SurahSelect({ value, onChange, disabled, label }: { value: number | ''; onChange: (n: number | '') => void; disabled?: boolean; label: string }) {
  return (
    <select
      className="input min-w-0 flex-1 py-2 text-sm"
      value={value}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')}
    >
      <option value="">—</option>
      {SURAHS.map((s) => (
        <option key={s.n} value={s.n}>
          {s.n}. {s.name} · {s.ar}
        </option>
      ))}
    </select>
  )
}

export function ResultChips({ value, onChange, disabled }: { value: Result | null; onChange: (r: Result) => void; disabled?: boolean }) {
  const { t } = useT()
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup">
      {RESULTS.map((r) => {
        const on = value === r
        return (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(r)}
            className={`h-9 rounded-xl border px-3 text-xs font-bold transition disabled:cursor-not-allowed ${
              on ? 'border-transparent text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-charcoal-900'
            }`}
            style={on ? { background: RESULT_COLORS[r] } : undefined}
          >
            {t(`hif.result.${r}` as never)}
          </button>
        )
      })}
    </div>
  )
}

export function EntryEditor({
  kind,
  draft,
  onChange,
  onClear,
  disabled,
  targetHint,
}: {
  kind: 'sabaq' | 'murajaca'
  draft: Draft
  onChange: (d: Draft) => void
  onClear?: () => void
  disabled?: boolean
  targetHint?: string
}) {
  const { t } = useT()
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch })
  const notDone = draft.result === 'not_done'

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-burgundy-800">{t(kind === 'sabaq' ? 'hif.sabaq' : 'hif.murajaca')}</div>
        {onClear && !disabled && (
          <button type="button" onClick={onClear} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-charcoal-900" aria-label={t('common.delete')}>
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {!notDone && (
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_5.5rem]">
            <div>
              <div className="mb-1 text-[11px] font-semibold text-slate-500">{t('hif.from')}</div>
              <div className="flex gap-1.5">
                <SurahSelect
                  label={`${t('hif.from')} ${t('hif.surah')}`}
                  value={draft.surahFrom}
                  disabled={disabled}
                  onChange={(n) => set({ surahFrom: n, surahTo: draft.surahTo === '' || draft.surahTo === draft.surahFrom ? n : draft.surahTo })}
                />
                <input
                  className="input w-16 shrink-0 px-2 py-2 text-center text-sm"
                  inputMode="numeric"
                  placeholder={t('hif.ayah')}
                  aria-label={`${t('hif.from')} ${t('hif.ayah')}`}
                  value={draft.ayahFrom}
                  disabled={disabled}
                  onChange={(e) => set({ ayahFrom: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold text-slate-500">{t('hif.to')}</div>
              <div className="flex gap-1.5">
                <SurahSelect label={`${t('hif.to')} ${t('hif.surah')}`} value={draft.surahTo} disabled={disabled} onChange={(n) => set({ surahTo: n })} />
                <input
                  className="input w-16 shrink-0 px-2 py-2 text-center text-sm"
                  inputMode="numeric"
                  placeholder={t('hif.ayah')}
                  aria-label={`${t('hif.to')} ${t('hif.ayah')}`}
                  value={draft.ayahTo}
                  disabled={disabled}
                  onChange={(e) => set({ ayahTo: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold text-slate-500">{t('hif.lines')}</div>
              <input
                className="input w-full px-2 py-2 text-center text-sm"
                inputMode="numeric"
                placeholder={targetHint ?? '0'}
                aria-label={t('hif.lines')}
                value={draft.lines}
                disabled={disabled}
                onChange={(e) => set({ lines: e.target.value.replace(/\D/g, '').slice(0, 3) })}
              />
            </div>
          </div>
        )}

      <ResultChips value={draft.result} disabled={disabled} onChange={(r) => set({ result: r })} />

      {draft.result && (
        <input
          className="input py-2 text-sm"
          placeholder={t('hif.noteHint')}
          value={draft.note}
          disabled={disabled}
          maxLength={255}
          onChange={(e) => set({ note: e.target.value })}
        />
      )}
    </div>
  )
}
