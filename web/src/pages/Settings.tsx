import { BookOpenCheck, Building2, FormInput, Settings as SettingsIcon, ShieldCheck, Wallet } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { FormBuilder } from '../components/FormBuilder'
import { Alert, Badge, Button, Card, Field, PageHeader, Segmented, Spinner, Switch } from '../components/ui'
import type { FieldMode, FormFieldKey, FormSectionKey } from '@shared/constants'
import { SUBAC_MODES, type SubacMode } from '@shared/hifdh'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'

interface AllSettings {
  school: { name: string; nameAr: string; tagline: string; phone: string; phoneAlt: string; address: string; hours: string; workingDays: number[] }
  fees: { currency: string; tuitionDefault: number; busDefault: number; foodDefault: number; registrationDefault?: number; billingCycleDefault: 'monthly' | 'term'; dueDayOfMonth: number }
  permissions: { teacherCanViewGuardianContact: boolean; teacherCanViewMedicalNotes: boolean; teacherAttendanceEditDays: number }
  enrollment: { hidden: FormSectionKey[]; fields: Partial<Record<FormFieldKey, FieldMode>> }
  subac: { mode: SubacMode }
}

type Tab = 'school' | 'fees' | 'permissions' | 'fields' | 'subac'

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
    ...(app?.modules.includes('hifdh') === false ? [] : [{ key: 'subac' as const, label: t('settings.subac'), icon: <BookOpenCheck className="h-4 w-4" /> }]),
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
          ) : tab === 'subac' ? (
            <SubacForm value={data.subac} onSaved={reload} />
          ) : (
            <FormBuilder value={data.enrollment} onSaved={reload} />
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

/** One, two or a choice of subac times a day. */
function SubacForm({ value, onSaved }: { value: AllSettings['subac']; onSaved: () => void }) {
  const { t } = useT()
  const [mode, setMode] = useState(value.mode)
  const { save, busy } = useSaver<AllSettings['subac']>('subac', onSaved)
  useEffect(() => setMode(value.mode), [value])
  return (
    <Card title={t('settings.subac')} subtitle={t('settings.subacHelp')}>
      <form onSubmit={(e) => { e.preventDefault(); save({ mode }) }} className="space-y-3">
        {SUBAC_MODES.map((m) => (
          <label key={m} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition ${mode === m ? 'border-burgundy-800 bg-burgundy-50/50' : 'border-slate-200 hover:bg-cream-50'}`}>
            <input type="radio" name="subac" className="mt-1 h-4 w-4 accent-burgundy-800" checked={mode === m} onChange={() => setMode(m)} />
            <span>
              <span className="block text-sm font-semibold text-charcoal-900">{t(`settings.subac.${m}`)}</span>
              <span className="block text-xs text-slate-500">{t(`settings.subac.${m}Hint`)}</span>
            </span>
          </label>
        ))}
        <p className="text-xs text-slate-500">{t('settings.subacKept')}</p>
        <Button type="submit" loading={busy}>{t('common.save')}</Button>
      </form>
    </Card>
  )
}
