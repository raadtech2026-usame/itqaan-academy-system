import { Lock, RotateCcw, Save } from 'lucide-react'
import { useState } from 'react'
import { DEFAULT_PACE, DEFAULT_NEW_DAYS, DEFAULT_EXAM_DAY, LINES_PER_JUZ, paceCoversAllJuz, quranJuzOf, type JuzOrder, type PaceRow } from '@shared/hifdh'
import { Alert, Button, Card, Field, TableWrap, td, th } from '../ui'
import { api, ApiError } from '../../lib/api'
import { useDayNames, type HifdhConfig } from '../../lib/hifdh'
import { useT } from '../../lib/i18n'
import { useToast } from '../../lib/toast'

const ORDER_OPTIONS: JuzOrder[] = ['desc', 'amma_first']
const WEEK = [6, 0, 1, 2, 3, 4, 5] // Saturday-first

/** "Jadwalka Xifdinta Qur'aanka" — the pace table the whole plan is measured against. */
export function PaceTable({ config, onSaved }: { config: HifdhConfig; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const dayNames = useDayNames()
  const [pace, setPace] = useState<PaceRow[]>(config.pace)
  const [newDays, setNewDays] = useState<number[]>(config.newDays)
  const [examDay, setExamDay] = useState(config.examDay)
  const [order, setOrder] = useState<JuzOrder>(config.juzOrder)
  const [saving, setSaving] = useState(false)
  const canEdit = config.canManage

  const perMonth = newDays.length * 4
  const days = (r: PaceRow) => ({ lo: Math.ceil(LINES_PER_JUZ / Math.max(1, r.maxLines)), hi: Math.ceil(LINES_PER_JUZ / Math.max(1, r.minLines)) })
  const totals = pace.reduce(
    (a, r) => {
      const d = days(r)
      const n = r.toJuz - r.fromJuz + 1
      return { lo: a.lo + d.lo * n, hi: a.hi + d.hi * n }
    },
    { lo: 0, hi: 0 },
  )
  const fmt = (n: number) => (Math.round(n * 100) / 100).toString()

  function setRow(i: number, patch: Partial<PaceRow>) {
    setPace((p) => p.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  }

  async function save() {
    if (!paceCoversAllJuz(pace) || pace.some((r) => r.maxLines < r.minLines)) {
      toast(t('hif.pace.bad'), 'error')
      return
    }
    setSaving(true)
    try {
      await api.put('/settings/hifdh', { pace, newDays: [...newDays].sort(), examDay, juzOrder: order })
      toast(t('hif.pace.saved'))
      onSaved()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  function reset() {
    setPace(DEFAULT_PACE)
    setNewDays(DEFAULT_NEW_DAYS)
    setExamDay(DEFAULT_EXAM_DAY)
    setOrder('desc')
  }

  return (
    <div className="space-y-5">
      {!canEdit && <Alert tone="blue" icon={<Lock className="mt-0.5 h-4 w-4 shrink-0" />}>{t('hif.pace.readonly')}</Alert>}

      <Card title={t('hif.week.title')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {WEEK.map((d) => {
            const kind = newDays.includes(d) ? 'new' : d === examDay ? 'exam' : 'off'
            const style = { new: 'border-sage-200 bg-sage-50 text-sage-800', exam: 'border-amberGold-200 bg-amberGold-50 text-amberGold-800', off: 'border-slate-200 bg-slate-50 text-slate-500' }[kind]
            return (
              <div key={d} className={`rounded-xl border p-3 text-center ${style}`}>
                <div className="text-sm font-bold">{dayNames[d]}</div>
                <div className="mt-1 text-[11px] leading-snug">{t(`hif.week.${kind}` as never)}</div>
              </div>
            )
          })}
        </div>
      </Card>

      <Card title={t('hif.pace.title')} subtitle={t('hif.pace.subtitle')} padded={false}
        actions={canEdit ? <Button size="sm" variant="secondary" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={reset}>{t('hif.pace.reset')}</Button> : undefined}>
        <TableWrap>
          <table className="w-full">
            <thead className="bg-slate-50/70">
              <tr>
                <th className={th}>{t('hif.pace.juz')}</th>
                <th className={th}>{t('hif.pace.quranJuz')}</th>
                <th className={th}>{t('hif.pace.min')}</th>
                <th className={th}>{t('hif.pace.max')}</th>
                <th className={th}>{t('hif.pace.days')}</th>
                <th className={th}>{t('hif.pace.months')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pace.map((r, i) => {
                const d = days(r)
                const range = (a: number, b: number, f: (n: number) => string = fmt) => (a === b ? f(a) : `${f(a)}–${f(b)}`)
                return (
                  <tr key={i}>
                    <td className={`${td} font-semibold`}>{r.fromJuz === r.toJuz ? r.fromJuz : `${r.fromJuz}–${r.toJuz}`}</td>
                    <td className={`${td} tabular text-slate-500`}>{r.fromJuz === r.toJuz ? quranJuzOf(r.fromJuz, order) : `${quranJuzOf(r.fromJuz, order)} → ${quranJuzOf(r.toJuz, order)}`}</td>
                    {(['minLines', 'maxLines'] as const).map((k) => (
                      <td key={k} className={td}>
                        {canEdit ? (
                          <input
                            className="input w-20 py-1.5 text-center text-sm"
                            inputMode="numeric"
                            value={r[k]}
                            onChange={(e) => setRow(i, { [k]: Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 0 })}
                          />
                        ) : (
                          r[k]
                        )}
                      </td>
                    ))}
                    <td className={`${td} tabular`}>{range(d.lo, d.hi, String)}</td>
                    <td className={`${td} tabular`}>{range(d.lo / perMonth, d.hi / perMonth)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="bg-cream-50">
                <td className={`${td} font-bold`} colSpan={4}>{t('hif.pace.total')}</td>
                <td className={`${td} tabular font-bold`} colSpan={2}>
                  {t('hif.pace.totalLine', { a: totals.lo, b: totals.hi, c: Math.round(totals.lo / perMonth), d: Math.round(totals.hi / perMonth), m: perMonth })}
                </td>
              </tr>
            </tfoot>
          </table>
        </TableWrap>
      </Card>

      <Card>
        <div className="grid gap-5 md:grid-cols-3">
          <Field label={t('hif.pace.newDays')}>
            <div className="flex flex-wrap gap-1.5">
              {WEEK.map((d) => {
                const on = newDays.includes(d)
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={!canEdit}
                    aria-pressed={on}
                    onClick={() => setNewDays((n) => (on ? n.filter((x) => x !== d) : [...n, d]))}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed ${on ? 'border-burgundy-800 bg-burgundy-800 text-white' : 'border-slate-200 bg-white text-slate-600'}`}
                  >
                    {dayNames[d]}
                  </button>
                )
              })}
            </div>
          </Field>
          <Field label={t('hif.pace.examDay')}>
            <select className="input" value={examDay} disabled={!canEdit} onChange={(e) => setExamDay(Number(e.target.value))}>
              {WEEK.map((d) => <option key={d} value={d}>{dayNames[d]}</option>)}
            </select>
          </Field>
          <Field label={t('hif.pace.order')}>
            <select className="input" value={order} disabled={!canEdit} onChange={(e) => setOrder(e.target.value as JuzOrder)}>
              {ORDER_OPTIONS.map((o) => <option key={o} value={o}>{t(`hif.pace.order.${o}` as never)}</option>)}
            </select>
          </Field>
        </div>
        <p className="mt-5 rounded-xl bg-cream-50 p-3 text-sm text-slate-600">{t('hif.pace.tip')}</p>
        {canEdit && (
          <div className="mt-4 flex justify-end">
            <Button onClick={save} loading={saving} icon={<Save className="h-4 w-4" />}>{t('common.save')}</Button>
          </div>
        )}
      </Card>
    </div>
  )
}
