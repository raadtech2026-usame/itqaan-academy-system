import { Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { levelDuration, levelLines } from '@shared/hifdh'
import { JUZ_START_PAGE } from '@shared/mushaf'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Modal, Spinner } from '../ui'
import { api, ApiError } from '../../lib/api'
import { RangeInput, rangeBody, rangeOk, toRangeText } from './RangeInput'
import { DayChips, durationText, paceText, useDaysText, useJuzLabel, type Level } from '../../lib/hifdh'
import { useApi } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import { useToast } from '../../lib/toast'

const pagesOf = (a: number, b: number) => {
  const first = JUZ_START_PAGE[a - 1]
  const last = b >= 30 ? 604 : JUZ_START_PAGE[b] - 1
  return { first, last }
}

/** Levels (mustawayaal): a stretch of juz + a daily quota + days. The admin sets them up. */
export function Levels({ canManage }: { canManage: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const daysText = useDaysText()
  const juzLabel = useJuzLabel()
  const { data, error, loading, reload } = useApi<Level[]>('/hifdh/levels')
  const [editing, setEditing] = useState<Level | 'new' | null>(null)

  async function remove(l: Level) {
    if (!window.confirm(t('lv.deleteConfirm', { name: l.name }))) return
    try {
      await api.del(`/hifdh/levels/${l.id}`)
      reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  return (
    <Card
      title={<span className="inline-flex items-center gap-2"><Layers className="h-4 w-4 text-burgundy-700" />{t('lv.title')}</span>}
      subtitle={t('lv.hint')}
      actions={canManage ? <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>{t('lv.new')}</Button> : undefined}
    >
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <EmptyState title={t('lv.empty')} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((l) => {
            const pg = pagesOf(l.juzFrom, l.juzTo)
            return (
              <div key={l.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-heading text-base font-bold text-charcoal-900">{l.name}</div>
                    <div className="text-sm text-slate-600">
                      {l.juzFrom === l.juzTo ? juzLabel(l.juzFrom) : `${juzLabel(l.juzFrom)} → ${juzLabel(l.juzTo)}`}
                    </div>
                  </div>
                  <Badge tone="amber">{paceText(t, { min: l.dailyLines, max: l.dailyLinesMax })}</Badge>
                </div>
                <div className="mt-2 space-y-0.5 text-xs text-slate-500">
                  <div>{t('lv.total', { juz: l.juzCount, lines: l.totalLines, pages: pg.last - pg.first + 1 })}</div>
                  <div>{t('lv.mushaf', { a: pg.first, b: pg.last })}</div>
                  <div className="font-semibold text-charcoal-800">{durationText(t, l.duration)}</div>
                  <div>{daysText(l.days)}</div>
                  {(l.classes > 0 || l.groups > 0 || l.students > 0) && <div>{t('lv.usedBy', { c: l.classes, g: l.groups, s: l.students })}</div>}
                </div>
                {canManage && (
                  <div className="mt-3 flex gap-2">
                    <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(l)}>{t('common.edit')}</Button>
                    <Button variant="ghost" size="sm" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => remove(l)}>{t('common.delete')}</Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {editing && <LevelForm level={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
    </Card>
  )
}

function LevelForm({ level, onClose, onSaved }: { level: Level | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const juzLabel = useJuzLabel()
  const [name, setName] = useState(level?.name ?? '')
  const [juzFrom, setJuzFrom] = useState(level?.juzFrom ?? 30)
  const [juzTo, setJuzTo] = useState(level?.juzTo ?? 30)
  const [daily, setDaily] = useState(toRangeText(level?.dailyLines ?? 5, level?.dailyLinesMax ?? 7))
  const [days, setDays] = useState<number[]>(level?.days ?? [6, 0, 1, 2])
  const [busy, setBusy] = useState(false)

  const lo = Math.min(juzFrom, juzTo)
  const hi = Math.max(juzFrom, juzTo)
  const count = hi - lo + 1
  const lines = Math.round(levelLines(lo, hi))
  const quota = rangeBody(daily)
  const pg = pagesOf(lo, hi)
  const perWeek = days.length
  // Worked out at the middle of the range (5–7 → 6 lines a day).
  const preview = quota.min && perWeek ? levelDuration(lines, (quota.min + (quota.max ?? quota.min)) / 2, perWeek) : null

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const body = { name: name.trim(), juzFrom: lo, juzTo: hi, dailyLines: quota.min, dailyLinesMax: quota.max, days }
      if (level) await api.put(`/hifdh/levels/${level.id}`, body)
      else await api.post('/hifdh/levels', body)
      toast(t('lv.saved'))
      onSaved()
    } catch (err) {
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const juzOptions = Array.from({ length: 30 }, (_, i) => 30 - i)
  return (
    <Modal
      open
      onClose={onClose}
      title={level ? t('lv.edit') : t('lv.new')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form="level-form" loading={busy} disabled={!name.trim() || !quota.min || !rangeOk(daily) || !days.length}>{t('common.save')}</Button>
        </>
      }
    >
      <form id="level-form" onSubmit={submit} className="space-y-4">
        <Field label={t('lv.name')} required>
          <input className="input" value={name} maxLength={80} placeholder={t('lv.namePh')} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('lv.juzFrom')}>
            <select className="input" value={juzFrom} onChange={(e) => setJuzFrom(Number(e.target.value))}>
              {juzOptions.map((j) => <option key={j} value={j}>{juzLabel(j)}</option>)}
            </select>
          </Field>
          <Field label={t('lv.juzTo')}>
            <select className="input" value={juzTo} onChange={(e) => setJuzTo(Number(e.target.value))}>
              {juzOptions.map((j) => <option key={j} value={j}>{juzLabel(j)}</option>)}
            </select>
          </Field>
        </div>
        <Field label={t('lv.daily')} hint={t('lv.dailyHint')} required>
          <RangeInput value={daily} onChange={setDaily} />
        </Field>
        <Field label={t('lv.days')}>
          <DayChips value={days} onChange={setDays} />
        </Field>
        <div className="rounded-xl bg-cream-50 p-3 text-sm text-charcoal-800">
          <div>{t('lv.total', { juz: count, lines, pages: pg.last - pg.first + 1 })}</div>
          {preview && <div className="mt-0.5 font-semibold">{durationText(t, preview)}</div>}
        </div>
      </form>
    </Modal>
  )
}
