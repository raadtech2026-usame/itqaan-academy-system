import { Plus, Save, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Alert, Button, Card, Field } from '../ui'
import { api, ApiError } from '../../lib/api'
import type { ExamPartCfg, HifdhConfig } from '../../lib/hifdh'
import { useT } from '../../lib/i18n'
import { useToast } from '../../lib/toast'

const MARK_KEYS = ['sabaq', 'murajaca', 'subacAm', 'subacPm'] as const

/** Marks per day and the parts of the Wednesday exam (admin). Everyone else sees them read-only. */
export function Scoring({ config, onSaved }: { config: HifdhConfig; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [marks, setMarks] = useState(config.scoring.marks)
  const [parts, setParts] = useState<ExamPartCfg[]>(config.scoring.examParts)
  const [saving, setSaving] = useState(false)
  const canEdit = config.canManage
  const total = parts.reduce((a, p) => a + (Number(p.max) || 0), 0)
  /** One subac a day has one mark. */
  const keys = MARK_KEYS.filter((k) => k !== 'subacPm' || config.subacMode !== 'one')
  const dayTotal = keys.reduce((a, k) => a + (Number(marks[k]) || 0), 0)

  const setPart = (i: number, p: Partial<ExamPartCfg>) => setParts((x) => x.map((r, j) => (j === i ? { ...r, ...p } : r)))

  async function save() {
    if (total > 100) return toast(t('sc.over'), 'error')
    setSaving(true)
    try {
      await api.put('/settings/hifdhScoring', {
        marks,
        examParts: parts.map((p, i) => ({ ...p, key: p.key || `part_${i + 1}`, so: p.so.trim(), en: p.en.trim() || p.so.trim() })),
      })
      toast(t('sc.saved'))
      onSaved()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title={t('sc.title')} subtitle={t('sc.hint')}>
      <div className="grid gap-4 sm:grid-cols-4">
        {keys.map((k) => (
          <Field key={k} label={t(k === 'subacAm' && config.subacMode === 'one' ? 'sb.title' : (`sc.${k}` as never))}>
            <input className="input" inputMode="numeric" disabled={!canEdit} value={marks[k]} onChange={(e) => setMarks((m) => ({ ...m, [k]: Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 0 }))} />
          </Field>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">= {dayTotal}</p>

      <h4 className="mb-2 mt-6 text-sm font-semibold text-charcoal-900">{t('sc.parts')}</h4>
      <div className="space-y-2">
        {parts.map((p, i) => (
          <div key={p.key + i} className="grid grid-cols-[1fr_1fr_5rem_auto] items-center gap-2">
            <input className="input py-2 text-sm" placeholder={t('sc.partSo')} disabled={!canEdit} value={p.so} onChange={(e) => setPart(i, { so: e.target.value })} />
            <input className="input py-2 text-sm" placeholder={t('sc.partEn')} disabled={!canEdit} value={p.en} onChange={(e) => setPart(i, { en: e.target.value })} />
            <input className="input py-2 text-center text-sm" inputMode="numeric" aria-label={t('sc.max')} disabled={!canEdit} value={p.max} onChange={(e) => setPart(i, { max: Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 0 })} />
            {canEdit && <Button variant="ghost" size="sm" aria-label={t('common.delete')} disabled={parts.length <= 1} icon={<Trash2 className="h-4 w-4" />} onClick={() => setParts((x) => x.filter((_, j) => j !== i))} />}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className={`text-sm font-semibold ${total > 100 ? 'text-red-600' : 'text-charcoal-900'}`}>{t('sc.total', { n: total })}</span>
        {canEdit && (
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" icon={<Plus className="h-4 w-4" />} disabled={parts.length >= 10} onClick={() => setParts((x) => [...x, { key: `part_${Date.now() % 100000}`, so: '', en: '', max: 10 }])}>{t('sc.addPart')}</Button>
            <Button size="sm" loading={saving} icon={<Save className="h-4 w-4" />} disabled={total > 100 || parts.some((p) => !p.so.trim() || !p.max)} onClick={save}>{t('common.save')}</Button>
          </div>
        )}
      </div>
      {total > 100 && <div className="mt-3"><Alert tone="red">{t('sc.over')}</Alert></div>}
    </Card>
  )
}
