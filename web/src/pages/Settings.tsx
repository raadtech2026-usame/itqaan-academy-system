import { Building2, FormInput, Pencil, Plus, Settings as SettingsIcon, ShieldCheck, Trash2, Wallet } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { EnrollmentField } from '../components/CustomFields'
import { Alert, Badge, Button, Card, Field, Modal, PageHeader, Segmented, Spinner, Switch } from '../components/ui'
import { FORM_SECTIONS, type FormSectionKey } from '@shared/constants'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useApi } from '../lib/hooks'
import { useT, type TKey } from '../lib/i18n'
import { useToast } from '../lib/toast'

interface AllSettings {
  school: { name: string; nameAr: string; tagline: string; phone: string; phoneAlt: string; address: string; hours: string; workingDays: number[] }
  fees: { currency: string; tuitionDefault: number; busDefault: number; foodDefault: number; registrationDefault?: number; billingCycleDefault: 'monthly' | 'term'; dueDayOfMonth: number }
  permissions: { teacherCanViewGuardianContact: boolean; teacherCanViewMedicalNotes: boolean; teacherAttendanceEditDays: number }
  enrollment: { hidden: FormSectionKey[] }
}

type Tab = 'school' | 'fees' | 'permissions' | 'fields'

export default function Settings() {
  const { t } = useT()
  const { app } = useAuth()
  const [tab, setTab] = useState<Tab>('school')
  const { data, reload } = useApi<AllSettings>('/settings')
  const tabs: { key: Tab; label: string; icon: ReactNode }[] = [
    { key: 'school', label: t('settings.school'), icon: <Building2 className="h-4 w-4" /> },
    ...(app?.modules.includes('finance') === false ? [] : [{ key: 'fees' as const, label: t('settings.fees'), icon: <Wallet className="h-4 w-4" /> }]),
    { key: 'permissions', label: t('settings.permissions'), icon: <ShieldCheck className="h-4 w-4" /> },
    { key: 'fields', label: t('settings.fields'), icon: <FormInput className="h-4 w-4" /> },
  ]
  return (
    <div>
      <PageHeader icon={<SettingsIcon className="h-5 w-5" />} title={t('settings.title')} subtitle={t('settings.subtitle')} />
      <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col">
          {tabs.map((x) => (
            <button
              key={x.key}
              type="button"
              onClick={() => setTab(x.key)}
              className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                tab === x.key ? 'bg-white text-burgundy-800 shadow-soft ring-1 ring-slate-200' : 'text-slate-600 hover:bg-white/60'
              }`}
            >
              {x.icon}
              {x.label}
            </button>
          ))}
        </nav>
        <div>
          {!data ? (
            <Spinner />
          ) : tab === 'school' ? (
            <SchoolForm value={data.school} onSaved={reload} />
          ) : tab === 'fees' ? (
            <FeesForm value={data.fees} onSaved={reload} />
          ) : tab === 'permissions' ? (
            <PermissionsForm value={data.permissions} onSaved={reload} />
          ) : (
            <div className="space-y-6">
              <SectionsForm value={data.enrollment} onSaved={reload} />
              <FieldsManager />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function useSaver<T>(key: string, onSaved: () => void) {
  const { t } = useT()
  const toast = useToast()
  const { refreshApp } = useAuth()
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = async (value: T) => {
    setBusy(true)
    setErrors({})
    try {
      await api.put(`/settings/${key}`, value)
      toast(t('settings.saved'))
      onSaved()
      refreshApp()
    } catch (e) {
      setErrors((e as ApiError).fields ?? {})
      toast((e as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return { save, busy, errors }
}

function SchoolForm({ value, onSaved }: { value: AllSettings['school']; onSaved: () => void }) {
  const { t } = useT()
  const [f, setF] = useState(value)
  const { save, busy, errors } = useSaver<AllSettings['school']>('school', onSaved)
  useEffect(() => setF(value), [value])
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }))
  return (
    <Card title={t('settings.school')}>
      <form onSubmit={(e) => { e.preventDefault(); save(f) }} className="grid gap-4 sm:grid-cols-2">
        <Field label={t('settings.schoolName')} required error={errors.name}><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label={t('settings.schoolNameAr')}><input dir="rtl" className="input font-arabic text-base" value={f.nameAr} onChange={(e) => set('nameAr', e.target.value)} /></Field>
        <Field label={t('settings.tagline')} className="sm:col-span-2"><input className="input" value={f.tagline} onChange={(e) => set('tagline', e.target.value)} /></Field>
        <Field label={t('common.phone')}><input className="input tabular" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label={t('enroll.phoneAlt')}><input className="input tabular" value={f.phoneAlt} onChange={(e) => set('phoneAlt', e.target.value)} /></Field>
        <Field label={t('enroll.address')} className="sm:col-span-2"><input className="input" value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label={t('settings.hours')} className="sm:col-span-2"><input className="input" value={f.hours} onChange={(e) => set('hours', e.target.value)} /></Field>
        <Field label={t('settings.workingDays')} className="sm:col-span-2" error={errors.workingDays}>
          <div className="flex flex-wrap gap-2">
            {[6, 0, 1, 2, 3, 4, 5].map((d) => {
              const on = f.workingDays.includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set('workingDays', on ? f.workingDays.filter((x) => x !== d) : [...f.workingDays, d])}
                  className={`rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${on ? 'border-burgundy-800 bg-burgundy-800 text-white' : 'border-slate-200 bg-white text-slate-600'}`}
                >
                  {t(`days.${d}` as never)}
                </button>
              )
            })}
          </div>
        </Field>
        <div className="sm:col-span-2"><Button type="submit" loading={busy}>{t('common.save')}</Button></div>
      </form>
    </Card>
  )
}

function FeesForm({ value, onSaved }: { value: AllSettings['fees']; onSaved: () => void }) {
  const { t } = useT()
  const [f, setF] = useState(value)
  const { save, busy, errors } = useSaver<AllSettings['fees']>('fees', onSaved)
  useEffect(() => setF(value), [value])
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }))
  return (
    <Card title={t('settings.fees')}>
      <form onSubmit={(e) => { e.preventDefault(); save(f) }} className="grid gap-4 sm:grid-cols-2">
        <Field label={t('settings.currency')} error={errors.currency}><input className="input uppercase" value={f.currency} maxLength={8} onChange={(e) => set('currency', e.target.value.toUpperCase())} /></Field>
        <Field label={t('settings.cycleDefault')}>
          <Segmented value={f.billingCycleDefault} onChange={(v) => set('billingCycleDefault', v)} options={[{ value: 'monthly', label: t('enroll.monthly') }, { value: 'term', label: t('enroll.term') }]} />
        </Field>
        <Field label={<>{t('enroll.tuition')} <Badge tone="burgundy">{t('enroll.mandatory')}</Badge></>} error={errors.tuitionDefault}>
          <input type="number" min={0} step="0.01" className="input tabular" value={f.tuitionDefault} onChange={(e) => set('tuitionDefault', e.target.value)} />
        </Field>
        <Field label={<>{t('enroll.bus')} <Badge>{t('common.optional')}</Badge></>} error={errors.busDefault}>
          <input type="number" min={0} step="0.01" className="input tabular" value={f.busDefault} onChange={(e) => set('busDefault', e.target.value)} />
        </Field>
        <Field label={<>{t('enroll.food')} <Badge>{t('common.optional')}</Badge></>} error={errors.foodDefault}>
          <input type="number" min={0} step="0.01" className="input tabular" value={f.foodDefault} onChange={(e) => set('foodDefault', e.target.value)} />
        </Field>
        <Field label={t('settings.registrationDefault')} error={errors.registrationDefault} hint={t('enroll.registrationHint')}>
          <input type="number" min={0} step="0.01" className="input tabular" value={f.registrationDefault ?? 0} onChange={(e) => set('registrationDefault', e.target.value)} />
        </Field>
        <Field label={t('settings.dueDay')} error={errors.dueDayOfMonth}>
          <input type="number" min={1} max={28} className="input tabular" value={f.dueDayOfMonth} onChange={(e) => set('dueDayOfMonth', e.target.value)} />
        </Field>
        <div className="sm:col-span-2"><Button type="submit" loading={busy}>{t('common.save')}</Button></div>
      </form>
    </Card>
  )
}

function PermissionsForm({ value, onSaved }: { value: AllSettings['permissions']; onSaved: () => void }) {
  const { t } = useT()
  const [f, setF] = useState(value)
  const { save, busy, errors } = useSaver<AllSettings['permissions']>('permissions', onSaved)
  useEffect(() => setF(value), [value])
  return (
    <Card title={t('settings.permissions')}>
      <form onSubmit={(e) => { e.preventDefault(); save(f) }} className="space-y-5">
        <Alert tone="blue">{t('teachers.teacherNote')}</Alert>
        <Switch checked={f.teacherCanViewGuardianContact} onChange={(v) => setF({ ...f, teacherCanViewGuardianContact: v })} label={t('settings.perm.contact')} />
        <Switch checked={f.teacherCanViewMedicalNotes} onChange={(v) => setF({ ...f, teacherCanViewMedicalNotes: v })} label={t('settings.perm.medical')} />
        <Field label={t('settings.perm.days')} error={errors.teacherAttendanceEditDays} className="max-w-xs">
          <input type="number" min={0} max={60} className="input tabular" value={f.teacherAttendanceEditDays} onChange={(e) => setF({ ...f, teacherAttendanceEditDays: Number(e.target.value) })} />
        </Field>
        <Button type="submit" loading={busy}>{t('common.save')}</Button>
      </form>
    </Card>
  )
}

/** Which parts of the enrollment form this school uses. */
function SectionsForm({ value, onSaved }: { value: AllSettings['enrollment']; onSaved: () => void }) {
  const { t } = useT()
  const [hidden, setHidden] = useState(value.hidden)
  const { save, busy } = useSaver<AllSettings['enrollment']>('enrollment', onSaved)
  useEffect(() => setHidden(value.hidden), [value])
  return (
    <Card title={t('settings.sections')} subtitle={t('settings.sectionsHelp')}>
      <form onSubmit={(e) => { e.preventDefault(); save({ hidden }) }} className="space-y-4">
        <Switch checked disabled onChange={() => {}} label={t('form.s1')} description={t('settings.sectionAlways')} />
        {FORM_SECTIONS.map((k, i) => (
          <Switch key={k} checked={!hidden.includes(k)} onChange={(on) => setHidden(on ? hidden.filter((x) => x !== k) : [...hidden, k])} label={t(`form.s${i + 2}` as TKey)} />
        ))}
        <Button type="submit" loading={busy}>{t('common.save')}</Button>
      </form>
    </Card>
  )
}

function FieldsManager() {
  const { t, lang } = useT()
  const toast = useToast()
  const { data, reload } = useApi<EnrollmentField[]>('/settings/enrollment-fields')
  const [editing, setEditing] = useState<EnrollmentField | 'new' | null>(null)

  async function remove(f: EnrollmentField) {
    if (!window.confirm(`${t('common.delete')}: ${lang === 'so' ? f.label_so : f.label_en}?`)) return
    try {
      await api.del(`/settings/enrollment-fields/${f.id}`)
      reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  return (
    <Card title={t('settings.fields')} subtitle={t('settings.fieldsHelp')} padded={false} actions={<Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing('new')}>{t('settings.field.new')}</Button>}>
      {!data ? (
        <Spinner />
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.map((f) => (
            <li key={f.id} className={`flex items-center gap-3 px-5 py-3.5 ${f.is_active ? '' : 'opacity-50'}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-charcoal-900">{lang === 'so' ? f.label_so : f.label_en}</span>
                  <Badge>{f.field_type}</Badge>
                  {f.is_required && <Badge tone="burgundy">{t('common.required')}</Badge>}
                  {!f.is_active && <Badge>{t('common.inactive')}</Badge>}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-400">{f.field_key}{f.options.length > 0 && ` · ${f.options.join(', ')}`}</div>
              </div>
              <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(f)} aria-label={t('common.edit')} />
              <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => remove(f)} aria-label={t('common.delete')} />
            </li>
          ))}
        </ul>
      )}
      {editing && <FieldModal field={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
    </Card>
  )
}

function FieldModal({ field, onClose, onSaved }: { field: EnrollmentField | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const [f, setF] = useState({
    fieldKey: field?.field_key ?? '',
    labelSo: field?.label_so ?? '',
    labelEn: field?.label_en ?? '',
    fieldType: field?.field_type ?? 'text',
    options: (field?.options ?? []).join('\n'),
    isRequired: field?.is_required ?? false,
    isActive: field?.is_active ?? true,
    sortOrder: field?.sort_order ?? 0,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    const body = { ...f, options: f.options.split('\n').map((s) => s.trim()).filter(Boolean) }
    try {
      if (field) await api.put(`/settings/enrollment-fields/${field.id}`, body)
      else await api.post('/settings/enrollment-fields', body)
      onSaved()
    } catch (err) {
      setErrors({ ...(err as ApiError).fields, _: (err as ApiError).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={field ? t('common.edit') : t('settings.field.new')}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        {errors._ && <div className="sm:col-span-2"><Alert tone="red">{errors._}</Alert></div>}
        <Field label={t('settings.field.labelSo')} required error={errors.labelSo}><input className="input" value={f.labelSo} onChange={(e) => setF({ ...f, labelSo: e.target.value })} /></Field>
        <Field label={t('settings.field.labelEn')} required error={errors.labelEn}><input className="input" value={f.labelEn} onChange={(e) => setF({ ...f, labelEn: e.target.value })} /></Field>
        <Field label={t('settings.field.key')} required error={errors.fieldKey} hint="e.g. previous_school">
          <input className="input font-mono" value={f.fieldKey} onChange={(e) => setF({ ...f, fieldKey: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} />
        </Field>
        <Field label={t('settings.field.type')}>
          <select className="input" value={f.fieldType} onChange={(e) => setF({ ...f, fieldType: e.target.value as typeof f.fieldType })}>
            {['text', 'textarea', 'number', 'date', 'select', 'checkbox', 'phone'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </Field>
        {f.fieldType === 'select' && (
          <Field label={t('settings.field.options')} error={errors.options} className="sm:col-span-2">
            <textarea rows={4} className="input" value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} />
          </Field>
        )}
        <Field label={t('classes.order')}><input type="number" className="input tabular" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
        <div className="flex flex-col justify-end gap-3 pb-1">
          <Switch checked={f.isRequired} onChange={(v) => setF({ ...f, isRequired: v })} label={t('common.required')} />
          <Switch checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label={t('common.active')} />
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={busy}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
