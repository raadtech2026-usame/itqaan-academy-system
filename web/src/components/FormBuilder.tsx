import { ArrowDown, ArrowUp, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { FIELD_MODES, FIELD_SECTIONS, fieldModes, FIXED_FIELDS, FORM_FIELDS, NEVER_REQUIRED, type FieldMode, type FieldSection, type FormFieldKey, type FormSectionKey } from '@shared/constants'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useApi } from '../lib/hooks'
import { useT, type TKey } from '../lib/i18n'
import { useToast } from '../lib/toast'
import type { EnrollmentField } from './CustomFields'
import { Alert, Badge, Button, Card, Field, Modal, Spinner, Switch } from './ui'

interface FormSettings { hidden: FormSectionKey[]; fields: Partial<Record<FormFieldKey, FieldMode>> }
const TYPES = ['text', 'textarea', 'number', 'date', 'select', 'checkbox', 'phone'] as const
const sectionLabel = (s: FieldSection) => `form.s${FIELD_SECTIONS.indexOf(s) + 1}` as TKey

function ModePicker({ value, onChange, label, noRequire }: { value: FieldMode; onChange: (m: FieldMode) => void; label: string; noRequire?: boolean }) {
  const { t } = useT()
  const on = { required: 'bg-burgundy-800 text-white', optional: 'bg-sage-600 text-white', off: 'bg-slate-500 text-white' }
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5">
      {FIELD_MODES.map((m) => (
        <button key={m} type="button" aria-pressed={value === m} disabled={m === 'required' && noRequire} onClick={() => value !== m && onChange(m)} className={`rounded-[10px] px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-30 ${value === m ? on[m] : 'text-slate-500 hover:text-charcoal-900'}`}>
          {t(`builder.${m}`)}
        </button>
      ))}
    </div>
  )
}

/** The whole enrollment form in one place: what is asked, what must be answered, and the school's own questions. */
export function FormBuilder({ value, onSaved }: { value: FormSettings; onSaved: () => void }) {
  const { t, lang } = useT()
  const toast = useToast()
  const { refreshApp } = useAuth()
  const custom = useApi<EnrollmentField[]>('/settings/enrollment-fields')
  const [form, setForm] = useState(value)
  const [editing, setEditing] = useState<EnrollmentField | FieldSection | null>(null)
  /** Changes are saved one after the other, in the order they were made. */
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const pending = useRef(0)
  useEffect(() => { if (!pending.current) setForm(value) }, [value])

  function save(next: FormSettings) {
    setForm(next)
    pending.current++
    queue.current = queue.current
      .then(() => api.put('/settings/enrollment', next))
      .then(() => { if (pending.current === 1) toast(t('settings.saved')) })
      .catch((e) => toast((e as ApiError).message, 'error'))
      .finally(() => {
        pending.current--
        if (!pending.current) { onSaved(); refreshApp() }
      })
  }
  async function change(run: () => Promise<unknown>) {
    try {
      await run()
      toast(t('settings.saved'))
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
    custom.reload()
    refreshApp()
  }
  const body = (f: EnrollmentField, p: Partial<{ isRequired: boolean; isActive: boolean; sortOrder: number }>) => ({ labelSo: f.label_so, labelEn: f.label_en, fieldType: f.field_type, options: f.options, isRequired: f.is_required, isActive: f.is_active, sortOrder: f.sort_order, section: f.section, ...p })
  const put = (f: EnrollmentField, p: Parameters<typeof body>[1]) => api.put(`/settings/enrollment-fields/${f.id}`, body(f, p))
  /** Swaps places with the neighbour in the same part. */
  const moveField = (list: EnrollmentField[], i: number, by: number) => {
    const order = [...list]
    order.splice(i + by, 0, ...order.splice(i, 1))
    return change(async () => {
      for (const [n, f] of order.entries()) if (f.sort_order !== n + 1) await put(f, { sortOrder: n + 1 })
    })
  }

  const modes = fieldModes({ hidden: [], fields: form.fields })
  const row = 'flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3'
  if (!custom.data) return <Spinner />
  return (
    <div className="space-y-5">
      <Alert tone="blue">{t('builder.help')}</Alert>
      {FIELD_SECTIONS.map((s) => {
        const shown = s === 'child' || !form.hidden.includes(s)
        const mine = custom.data!.filter((f) => f.section === s)
        return (
          <Card
            key={s}
            padded={false}
            title={t(sectionLabel(s))}
            actions={s === 'child' ? <Badge>{t('settings.sectionAlways')}</Badge> : (
              <Switch checked={shown} label={t(shown ? 'builder.partOn' : 'builder.partOff')} onChange={(on) => save({ ...form, hidden: on ? form.hidden.filter((x) => x !== s) : [...form.hidden, s] })} />
            )}
          >
            {shown && (
              <ul className="divide-y divide-slate-100">
                {s === 'child' && FIXED_FIELDS.map(([k, label]) => (
                  <li key={k} className={row}>
                    <span className="min-w-[10rem] flex-1 text-sm font-semibold text-charcoal-900">{t(label)}</span>
                    <Badge tone="burgundy" icon={<Lock className="h-3 w-3" />}>{t('builder.fixed')}</Badge>
                  </li>
                ))}
                {FORM_FIELDS.filter((f) => f[1] === s).map(([k, , label]) => (
                  <li key={k} className={row}>
                    <span className={`min-w-[10rem] flex-1 text-sm font-semibold ${modes[k] === 'off' ? 'text-slate-400 line-through' : 'text-charcoal-900'}`}>{t(label)}</span>
                    <ModePicker label={t(label)} value={modes[k]} noRequire={NEVER_REQUIRED.includes(k)} onChange={(m) => save({ ...form, fields: { ...form.fields, [k]: m } })} />
                  </li>
                ))}
                {mine.map((f, i) => {
                  const label = lang === 'so' ? f.label_so : f.label_en
                  const mode: FieldMode = !f.is_active ? 'off' : f.is_required ? 'required' : 'optional'
                  return (
                    <li key={f.id} className={`${row} bg-amberGold-50/40`}>
                      <span className="min-w-[10rem] flex-1">
                        <span className={`block text-sm font-semibold ${mode === 'off' ? 'text-slate-400 line-through' : 'text-charcoal-900'}`}>{label}</span>
                        <span className="block text-[11px] text-slate-500">{t('builder.own')} · {t(`builder.type.${f.field_type}`)}{f.options.length > 0 && `: ${f.options.join(', ')}`}</span>
                      </span>
                      <span className="flex items-center">
                        <Button size="sm" variant="ghost" disabled={i === 0} icon={<ArrowUp className="h-3.5 w-3.5" />} onClick={() => moveField(mine, i, -1)} aria-label={`${t('builder.up')}: ${label}`} />
                        <Button size="sm" variant="ghost" disabled={i === mine.length - 1} icon={<ArrowDown className="h-3.5 w-3.5" />} onClick={() => moveField(mine, i, 1)} aria-label={`${t('builder.down')}: ${label}`} />
                        <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(f)} aria-label={`${t('common.edit')}: ${label}`} />
                        <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Trash2 className="h-3.5 w-3.5" />} aria-label={`${t('common.delete')}: ${label}`} onClick={() => window.confirm(t('builder.deleteConfirm', { name: label })) && change(() => api.del(`/settings/enrollment-fields/${f.id}`))} />
                      </span>
                      <ModePicker label={label} value={mode} onChange={(m) => change(() => put(f, { isActive: m !== 'off', isRequired: m === 'required' }))} />
                    </li>
                  )
                })}
                <li className="px-5 py-3">
                  <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing(s)}>{t('builder.add')}</Button>
                </li>
              </ul>
            )}
          </Card>
        )
      })}
      {editing && <QuestionModal field={typeof editing === 'string' ? null : editing} section={typeof editing === 'string' ? editing : editing.section} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); custom.reload(); refreshApp(); toast(t('settings.saved')) }} />}
    </div>
  )
}

function QuestionModal({ field, section, onClose, onSaved }: { field: EnrollmentField | null; section: FieldSection; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const [f, setF] = useState({
    labelSo: field?.label_so ?? '',
    labelEn: field && field.label_en !== field.label_so ? field.label_en : '',
    fieldType: field?.field_type ?? ('text' as EnrollmentField['field_type']),
    options: (field?.options ?? []).join('\n'),
    isRequired: field?.is_required ?? false,
    section,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    const body = { ...f, isActive: field?.is_active ?? true, options: f.fieldType === 'select' ? f.options.split('\n').map((s) => s.trim()).filter(Boolean) : [] }
    try {
      if (field) await api.put(`/settings/enrollment-fields/${field.id}`, body)
      else await api.post('/settings/enrollment-fields', body)
      onSaved()
    } catch (err) {
      setErrors({ ...(err as ApiError).fields, _: (err as ApiError).message })
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={field ? t('builder.edit') : t('builder.add')}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        {errors._ && <div className="sm:col-span-2"><Alert tone="red">{errors._}</Alert></div>}
        <Field label={t('builder.question')} required error={errors.labelSo} className="sm:col-span-2"><input className="input" autoFocus value={f.labelSo} maxLength={120} onChange={(e) => setF({ ...f, labelSo: e.target.value })} placeholder={t('builder.example')} /></Field>
        <Field label={t('builder.questionEn')} error={errors.labelEn} className="sm:col-span-2"><input className="input" value={f.labelEn} maxLength={120} onChange={(e) => setF({ ...f, labelEn: e.target.value })} /></Field>
        <Field label={t('builder.answer')}>
          <select className="input" value={f.fieldType} onChange={(e) => setF({ ...f, fieldType: e.target.value as typeof f.fieldType })}>
            {TYPES.map((x) => <option key={x} value={x}>{t(`builder.type.${x}`)}</option>)}
          </select>
        </Field>
        <Field label={t('builder.part')}>
          <select className="input" value={f.section} onChange={(e) => setF({ ...f, section: e.target.value as FieldSection })}>
            {FIELD_SECTIONS.map((x) => <option key={x} value={x}>{t(sectionLabel(x))}</option>)}
          </select>
        </Field>
        {f.fieldType === 'select' && (
          <Field label={t('settings.field.options')} required error={errors.options} className="sm:col-span-2">
            <textarea rows={4} className="input" value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} />
          </Field>
        )}
        <div className="sm:col-span-2"><Switch checked={f.isRequired} onChange={(v) => setF({ ...f, isRequired: v })} label={t('builder.mustAnswer')} /></div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={busy} disabled={!f.labelSo.trim()}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
