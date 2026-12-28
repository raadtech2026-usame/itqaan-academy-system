import { Baby, BookOpenText, Camera, ClipboardList, Copy, HeartPulse, ShieldCheck, Smile, UserRoundCheck, Users, Video } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import { fieldModes, formNumbers, TEMPERAMENTS, type FieldSection, type FormFieldKey, type Temperament } from '@shared/constants'
import { useAuth } from '../lib/auth'
import { todayISO } from '../lib/format'
import { useT } from '../lib/i18n'
import type { NewPhoto } from '../lib/photos'
import { CustomFieldInput, type EnrollmentField } from './CustomFields'
import { PhotoInput } from './PhotoEditor'
import { Field, Segmented } from './ui'

export const RELATIONS = ['Aabe', 'Hooyo', 'Awoowe', 'Ayeeyo', 'Adeer', 'Abti', 'Eedo', 'Habaryar', 'Walaal', 'Darawalka', 'Kale']

/** Mirrors the academy's paper enrollment form (sections 1–7). */
export interface StudentFormState {
  // §1 Xogta cunuga
  fullName: string
  gender: 'male' | 'female'
  dateOfBirth: string
  classId: string
  enrollmentDate: string
  /** Family link: set when this child is added under an existing parent (siblings). */
  guardianId: number | null
  guardianName: string
  guardianRelation: string
  guardianPhone: string
  guardianPhoneAlt: string
  address: string
  // §2 Qofka cunuga keena
  pickupName: string
  pickupRelation: string
  pickupPhone: string
  emergencyContactName: string
  emergencyContactPhone: string
  // §3 Xogta barashada
  quranLevel: string
  currentSurahs: string
  canReadQuran: boolean | null
  // §4 Dabeecadda
  temperament: Temperament[]
  likes: string
  dislikes: string
  // §5 Caafimaad
  medicalNotes: string
  regularMedication: string
  thingsToAvoid: string
  allergies: string
  // §6 Xog dheeraad ah
  notes: string
  customFields: Record<string, unknown>
  // §7 Xaqiijinta waalidka
  consentInfoAccurate: boolean
  consentNotifyChanges: boolean
  consentDataUse: boolean
  consentMedia: boolean
  signedBy: string
  signedOn: string
}

export const emptyStudent = (): StudentFormState => ({
  fullName: '', gender: 'male', dateOfBirth: '', classId: '', enrollmentDate: todayISO(), guardianId: null,
  guardianName: '', guardianRelation: 'Aabe', guardianPhone: '+252 ', guardianPhoneAlt: '', address: '',
  pickupName: '', pickupRelation: '', pickupPhone: '', emergencyContactName: '', emergencyContactPhone: '',
  quranLevel: '', currentSurahs: '', canReadQuran: null,
  temperament: [], likes: '', dislikes: '',
  medicalNotes: '', regularMedication: '', thingsToAvoid: '', allergies: '',
  notes: '', customFields: {},
  consentInfoAccurate: false, consentNotifyChanges: false, consentDataUse: false, consentMedia: false,
  signedBy: '', signedOn: todayISO(),
})

/** Builds form state from the API's student detail (snake_case). */
export function studentFromDetail(s: Record<string, unknown>): StudentFormState {
  const str = (k: string) => (s[k] == null ? '' : String(s[k]))
  return {
    fullName: str('full_name'), gender: (s.gender as 'male' | 'female') ?? 'male', dateOfBirth: str('date_of_birth'),
    classId: str('class_id'), enrollmentDate: str('enrollment_date'), guardianId: (s.guardian_id as number | null) ?? null,
    guardianName: str('guardian_name'), guardianRelation: str('guardian_relation') || 'Aabe', guardianPhone: str('guardian_phone'),
    guardianPhoneAlt: str('guardian_phone_alt'), address: str('address'),
    pickupName: str('pickup_name'), pickupRelation: str('pickup_relation'), pickupPhone: str('pickup_phone'),
    emergencyContactName: str('emergency_contact_name'), emergencyContactPhone: str('emergency_contact_phone'),
    quranLevel: str('quran_level'), currentSurahs: str('current_surahs'),
    canReadQuran: (s.can_read_quran as boolean | null) ?? null,
    temperament: (s.temperament as Temperament[]) ?? [], likes: str('likes'), dislikes: str('dislikes'),
    medicalNotes: str('medical_notes'), regularMedication: str('regular_medication'), thingsToAvoid: str('things_to_avoid'),
    allergies: str('allergies'), notes: str('notes'), customFields: (s.custom_fields as Record<string, unknown>) ?? {},
    consentInfoAccurate: Boolean(s.consent_info_accurate), consentNotifyChanges: Boolean(s.consent_notify_changes),
    consentDataUse: Boolean(s.consent_data_use), consentMedia: Boolean(s.consent_media),
    signedBy: str('signed_by'), signedOn: str('signed_on') || todayISO(),
  }
}

/** API payload (empty strings → null). */
export function studentPayload(f: StudentFormState) {
  const n = (v: string) => (v.trim() === '' ? null : v.trim())
  return {
    ...f,
    classId: Number(f.classId) || undefined,
    dateOfBirth: n(f.dateOfBirth),
    enrollmentDate: n(f.enrollmentDate) ?? undefined,
    guardianPhoneAlt: n(f.guardianPhoneAlt),
    pickupPhone: n(f.pickupPhone) && f.pickupPhone.trim() !== '+252' ? n(f.pickupPhone) : null,
    emergencyContactPhone: n(f.emergencyContactPhone),
    signedOn: n(f.signedOn),
  }
}

export function FormSection({ n, icon, title, children, id }: { n: number; icon: ReactNode; title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="card scroll-mt-24 overflow-hidden">
      <header className="flex items-center gap-3 bg-burgundy-800 px-5 py-3 text-white">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-bold">{n}</span>
        <span className="text-amberGold-300">{icon}</span>
        <h2 className="font-heading text-[15px] font-semibold uppercase tracking-wide">{title}</h2>
      </header>
      <div className="p-5">{children}</div>
    </section>
  )
}

function Check({ checked, onChange, children, error }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; error?: string }) {
  return (
    <div>
      <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-sm transition ${checked ? 'border-sage-300 bg-sage-50/60' : error ? 'border-red-300 bg-red-50/50' : 'border-slate-200 hover:bg-cream-50'}`}>
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-burgundy-800" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="text-charcoal-800">{children}</span>
      </label>
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  )
}

interface FoundGuardian {
  id: number
  full_name: string
  relation: string | null
  phone: string
  phone_alt: string | null
  address: string | null
  children: { id: number; full_name: string; class_name: string | null }[]
}

/**
 * Siblings: when the parent's phone matches a registered parent, offer to add this
 * child under that family (one parent record, many children — never duplicated).
 */
function FamilyLink({ value, onChange, mode }: { value: StudentFormState; onChange: (v: StudentFormState) => void; mode: 'enroll' | 'edit' }) {
  const { t } = useT()
  const [found, setFound] = useState<FoundGuardian | null>(null)
  const digits = value.guardianPhone.replace(/\D/g, '')

  useEffect(() => {
    if (mode !== 'enroll' || digits.length < 9) {
      setFound(null)
      return
    }
    const timer = setTimeout(() => {
      api.get<FoundGuardian | null>('/guardians/lookup', { phone: value.guardianPhone }).then(setFound).catch(() => setFound(null))
    }, 400)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digits, mode])

  // A linked family whose details were loaded (e.g. "add another child" from the family page).
  useEffect(() => {
    if (mode === 'enroll' && value.guardianId && !found) {
      api.get<FoundGuardian>(`/guardians/${value.guardianId}`).then(setFound).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.guardianId, mode])

  if (mode === 'edit') {
    return value.guardianId ? <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Users className="h-3.5 w-3.5" />{t('fam.editNote')}</p> : null
  }
  if (!found) return null
  const linked = value.guardianId === found.id
  const kids = found.children.map((c) => c.full_name).join(', ')
  return (
    <div className={`mt-4 flex flex-col gap-3 rounded-xl border p-3.5 text-sm sm:flex-row sm:items-center ${linked ? 'border-sage-300 bg-sage-50' : 'border-blue-200 bg-blue-50'}`}>
      <Users className={`h-5 w-5 shrink-0 ${linked ? 'text-sage-700' : 'text-blue-700'}`} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-charcoal-900">
          {linked ? t('fam.linked', { name: found.full_name }) : t('fam.found', { n: found.children.length })}
        </div>
        {kids && <div className="truncate text-xs text-slate-600">{t('fam.siblings')}: {kids}</div>}
        {linked && <div className="text-xs text-slate-500">{t('fam.editNote')}</div>}
      </div>
      {linked ? (
        <button type="button" onClick={() => onChange({ ...value, guardianId: null })} className="shrink-0 text-xs font-semibold text-slate-600 hover:text-charcoal-900">
          {t('fam.unlink')}
        </button>
      ) : (
        <button
          type="button"
          onClick={() =>
            onChange({
              ...value,
              guardianId: found.id,
              guardianName: found.full_name,
              guardianRelation: found.relation || value.guardianRelation,
              guardianPhone: found.phone,
              guardianPhoneAlt: found.phone_alt ?? '',
              address: found.address ?? value.address,
            })
          }
          className="shrink-0 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
        >
          {t('fam.link')}
        </button>
      )}
    </div>
  )
}

/** The paper-form sections 1–7, without those the school left out. `prefix` maps server error keys (e.g. "student."). */
export function StudentFormSections({ value, onChange, errors, classes, fields, mode, photo = null, onPhoto }: {
  value: StudentFormState
  onChange: (v: StudentFormState) => void
  errors: Record<string, string>
  classes: { id: number; name: string; age_range?: string | null; student_count?: number; capacity?: number | null }[]
  fields: EnrollmentField[]
  mode: 'enroll' | 'edit'
  /** Only while enrolling: a saved student's picture is changed on their page. */
  photo?: NewPhoto | null
  onPhoto?: (p: NewPhoto | null) => void
}) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const nums = formNumbers(app?.hiddenSections ?? [])
  const modes = app?.fieldModes ?? fieldModes({ hidden: app?.hiddenSections ?? [] })
  const asks = (k: FormFieldKey) => modes[k] !== 'off'
  const must = (k: FormFieldKey) => modes[k] === 'required'
  const set = <K extends keyof StudentFormState>(k: K, v: StudentFormState[K]) => onChange({ ...value, [k]: v })
  const err = (k: string) => {
    const m = errors[`student.${k}`] ?? errors[k]
    return m === 'This field is required' ? t('form.mustAnswer') : m
  }
  const cls = (k: string) => `input ${err(k) ? 'input-error' : ''}`
  /** The questions the school added to a part of the form. */
  const added = (section: FieldSection) =>
    fields.filter((f) => f.is_active && f.section === section).map((f) => (
      <Field key={f.id} label={lang === 'so' ? f.label_so : f.label_en} required={f.is_required} error={err(`customFields.${f.field_key}`)} className={f.field_type === 'textarea' ? 'sm:col-span-2' : ''}>
        <CustomFieldInput field={f} value={value.customFields[f.field_key]} error={Boolean(err(`customFields.${f.field_key}`))} onChange={(v) => set('customFields', { ...value.customFields, [f.field_key]: v })} />
      </Field>
    ))
  const quranOptions = t('form.quranOptions').split('|')

  return (
    <div className="space-y-5">
      {/* §1 */}
      <FormSection id="s1" n={1} icon={<Baby className="h-[18px] w-[18px]" />} title={t('form.s1')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {onPhoto && asks('photo') && (
            <Field label={t('photo.title')} required={must('photo')} error={err('photo')} className="sm:col-span-2">
              <PhotoInput value={photo} onChange={onPhoto} name={value.fullName} error={err('photo')} />
            </Field>
          )}
          <Field label={t('form.childName')} required error={err('fullName')} className="sm:col-span-2">
            <input className={cls('fullName')} value={value.fullName} onChange={(e) => set('fullName', e.target.value)} placeholder="Fadumo Ali Nur" autoFocus={mode === 'enroll'} />
          </Field>
          <Field label={t('enroll.gender')} required>
            <Segmented value={value.gender} onChange={(v) => set('gender', v)} options={[{ value: 'male', label: `♂ ${t('students.male')}` }, { value: 'female', label: `♀ ${t('students.female')}` }]} />
          </Field>
          {asks('dateOfBirth') && <Field label={t('form.dob')} error={err('dateOfBirth')} required={must('dateOfBirth')}>
            <input type="date" max={todayISO()} className={cls('dateOfBirth')} value={value.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} />
          </Field>}
          <Field label={t('common.class')} required error={err('classId')}>
            <select className={cls('classId')} value={value.classId} onChange={(e) => set('classId', e.target.value)}>
              <option value="">{t('enroll.chooseClass')}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.age_range ? ` · ${c.age_range} ${t('students.years')}` : ''}
                  {c.student_count !== undefined ? ` (${c.student_count}${c.capacity ? `/${c.capacity}` : ''})` : ''}
                </option>
              ))}
            </select>
          </Field>
          {asks('enrollmentDate') && <Field label={t('enroll.date')} error={err('enrollmentDate')} required={must('enrollmentDate')}>
            <input type="date" className="input" value={value.enrollmentDate} onChange={(e) => set('enrollmentDate', e.target.value)} />
          </Field>}
          <Field label={t('form.parentName')} required error={err('guardianName')}>
            <input className={cls('guardianName')} value={value.guardianName} onChange={(e) => set('guardianName', e.target.value)} />
          </Field>
          {asks('guardianRelation') && <Field label={t('enroll.relation')} error={err('guardianRelation')} required={must('guardianRelation')}>
            <select className="input" value={value.guardianRelation} onChange={(e) => set('guardianRelation', e.target.value)}>
              {RELATIONS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>}
          <Field label={t('form.parentPhone')} required error={err('guardianPhone')}>
            <input type="tel" inputMode="tel" className={`${cls('guardianPhone')} tabular`} value={value.guardianPhone} onChange={(e) => set('guardianPhone', e.target.value)} />
          </Field>
          {asks('guardianPhoneAlt') && <Field label={t('enroll.phoneAlt')} error={err('guardianPhoneAlt')} required={must('guardianPhoneAlt')}>
            <input type="tel" inputMode="tel" className={`${cls('guardianPhoneAlt')} tabular`} value={value.guardianPhoneAlt} onChange={(e) => set('guardianPhoneAlt', e.target.value)} />
          </Field>}
          {asks('address') && <Field label={t('enroll.address')} className="sm:col-span-2" error={err('address')} required={must('address')}>
            <input className="input" value={value.address} onChange={(e) => set('address', e.target.value)} placeholder="Suuq Liif, Madiino" />
          </Field>}
          {added('child')}
        </div>
        <FamilyLink value={value} onChange={onChange} mode={mode} />
      </FormSection>

      {/* §2 */}
      {nums.pickup && <FormSection id="s2" n={nums.pickup} icon={<UserRoundCheck className="h-[18px] w-[18px]" />} title={t('form.s2')}>
        {asks('pickupName') && <div className="mb-4 flex justify-end">
          <button
            type="button"
            onClick={() => onChange({ ...value, pickupName: value.guardianName, pickupRelation: value.guardianRelation, pickupPhone: value.guardianPhone })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-burgundy-300 hover:text-burgundy-800"
          >
            <Copy className="h-3.5 w-3.5" /> {t('form.sameAsParent')}
          </button>
        </div>}
        <div className="grid gap-4 sm:grid-cols-2">
          {asks('pickupName') && <Field label={t('form.pickupName')} error={err('pickupName')} required={must('pickupName')}>
            <input className={cls('pickupName')} value={value.pickupName} onChange={(e) => set('pickupName', e.target.value)} />
          </Field>}
          {asks('pickupRelation') && <Field label={t('form.pickupRelation')} error={err('pickupRelation')} required={must('pickupRelation')}>
            <input className="input" list="relations" value={value.pickupRelation} onChange={(e) => set('pickupRelation', e.target.value)} />
            <datalist id="relations">{RELATIONS.map((r) => <option key={r} value={r} />)}</datalist>
          </Field>}
          {asks('pickupPhone') && <Field label={t('form.pickupPhone')} error={err('pickupPhone')} required={must('pickupPhone')}>
            <input type="tel" inputMode="tel" className={`${cls('pickupPhone')} tabular`} value={value.pickupPhone} onChange={(e) => set('pickupPhone', e.target.value)} />
          </Field>}
          {asks('pickupName') && asks('pickupRelation') && asks('pickupPhone') && <div className="hidden sm:block" />}
          {asks('emergencyContactName') && <Field label={t('form.emergencyName')} error={err('emergencyContactName')} required={must('emergencyContactName')}>
            <input className="input" value={value.emergencyContactName} onChange={(e) => set('emergencyContactName', e.target.value)} />
          </Field>}
          {asks('emergencyContactPhone') && <Field label={t('form.emergencyPhone')} error={err('emergencyContactPhone')} required={must('emergencyContactPhone')}>
            <input type="tel" inputMode="tel" className={`${cls('emergencyContactPhone')} tabular`} value={value.emergencyContactPhone} onChange={(e) => set('emergencyContactPhone', e.target.value)} />
          </Field>}
          {added('pickup')}
        </div>
      </FormSection>}

      {/* §3 */}
      {nums.learning && <FormSection id="s3" n={nums.learning} icon={<BookOpenText className="h-[18px] w-[18px]" />} title={t('form.s3')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {asks('quranLevel') && <Field label={t('form.quranLevel')} error={err('quranLevel')} required={must('quranLevel')}>
            <input className="input" list="quran-levels" value={value.quranLevel} onChange={(e) => set('quranLevel', e.target.value)} />
            <datalist id="quran-levels">{quranOptions.map((o) => <option key={o} value={o} />)}</datalist>
          </Field>}
          {asks('currentSurahs') && <Field label={t('form.currentSurahs')} error={err('currentSurahs')} required={must('currentSurahs')}>
            <input className="input" value={value.currentSurahs} onChange={(e) => set('currentSurahs', e.target.value)} placeholder="Suuradda Al-Fiil…" />
          </Field>}
          {asks('canReadQuran') && <Field label={t('form.canReadQuran')} error={err('canReadQuran')} required={must('canReadQuran')}>
            <Segmented
              value={value.canReadQuran === null ? 'unknown' : value.canReadQuran ? 'yes' : 'no'}
              onChange={(v) => set('canReadQuran', v === 'unknown' ? null : v === 'yes')}
              options={[{ value: 'yes', label: t('common.yes') }, { value: 'no', label: t('common.no') }, { value: 'unknown', label: '—' }]}
            />
          </Field>}
          {added('learning')}
        </div>
      </FormSection>}

      {/* §4 */}
      {nums.character && <FormSection id="s4" n={nums.character} icon={<Smile className="h-[18px] w-[18px]" />} title={t('form.s4')}>
        {asks('temperament') && <Field label={t('form.temperament')} error={err('temperament')} required={must('temperament')}>
          <div className="flex flex-wrap gap-2">
            {TEMPERAMENTS.map((k) => {
              const on = value.temperament.includes(k)
              return (
                <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${on ? 'border-burgundy-800 bg-burgundy-50 text-burgundy-900' : 'border-slate-200 bg-white text-slate-600 hover:border-burgundy-300'}`}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-burgundy-800"
                    checked={on}
                    onChange={() => set('temperament', on ? value.temperament.filter((x) => x !== k) : [...value.temperament, k])}
                  />
                  {t(`form.temp.${k}`)}
                </label>
              )
            })}
          </div>
        </Field>}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {asks('likes') && <Field label={t('form.likes')} error={err('likes')} required={must('likes')}>
            <textarea rows={2} className="input" value={value.likes} onChange={(e) => set('likes', e.target.value)} />
          </Field>}
          {asks('dislikes') && <Field label={t('form.dislikes')} error={err('dislikes')} required={must('dislikes')}>
            <textarea rows={2} className="input" value={value.dislikes} onChange={(e) => set('dislikes', e.target.value)} />
          </Field>}
          {added('character')}
        </div>
      </FormSection>}

      {/* §5 */}
      {nums.health && <FormSection id="s5" n={nums.health} icon={<HeartPulse className="h-[18px] w-[18px]" />} title={t('form.s5')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {asks('medicalNotes') && <Field label={t('form.illness')} error={err('medicalNotes')} required={must('medicalNotes')}>
            <textarea rows={2} className="input" value={value.medicalNotes} onChange={(e) => set('medicalNotes', e.target.value)} />
          </Field>}
          {asks('regularMedication') && <Field label={t('form.medication')} error={err('regularMedication')} required={must('regularMedication')}>
            <textarea rows={2} className="input" value={value.regularMedication} onChange={(e) => set('regularMedication', e.target.value)} />
          </Field>}
          {asks('thingsToAvoid') && <Field label={t('form.avoid')} error={err('thingsToAvoid')} required={must('thingsToAvoid')}>
            <textarea rows={2} className="input" value={value.thingsToAvoid} onChange={(e) => set('thingsToAvoid', e.target.value)} />
          </Field>}
          {asks('allergies') && <Field label={t('form.allergies')} error={err('allergies')} required={must('allergies')}>
            <textarea rows={2} className="input" value={value.allergies} onChange={(e) => set('allergies', e.target.value)} />
          </Field>}
          {added('health')}
        </div>
      </FormSection>}

      {/* §6 */}
      {nums.other && <FormSection id="s6" n={nums.other} icon={<ClipboardList className="h-[18px] w-[18px]" />} title={t('form.s6')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {asks('notes') && <Field label={t('form.parentNotes')} className="sm:col-span-2" error={err('notes')} required={must('notes')}>
            <textarea rows={3} className="input" value={value.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>}
          {added('other')}
        </div>
      </FormSection>}

      {/* §7 */}
      {nums.consent && <FormSection id="s7" n={nums.consent} icon={<ShieldCheck className="h-[18px] w-[18px]" />} title={t('form.s7')}>
        <div className="space-y-2.5">
          {asks('consentInfoAccurate') && <Check checked={value.consentInfoAccurate} onChange={(v) => set('consentInfoAccurate', v)} error={err('consentInfoAccurate')}>{t('form.c1')}{must('consentInfoAccurate') && <span className="text-red-600"> *</span>}</Check>}
          {asks('consentNotifyChanges') && <Check checked={value.consentNotifyChanges} onChange={(v) => set('consentNotifyChanges', v)} error={err('consentNotifyChanges')}>{t('form.c2')}{must('consentNotifyChanges') && <span className="text-red-600"> *</span>}</Check>}
          {asks('consentDataUse') && <Check checked={value.consentDataUse} onChange={(v) => set('consentDataUse', v)} error={err('consentDataUse')}>{t('form.c3')}{must('consentDataUse') && <span className="text-red-600"> *</span>}</Check>}
        </div>
        {asks('consentMedia') && <label className={`mt-4 flex cursor-pointer items-center gap-4 rounded-2xl border-2 p-4 transition ${value.consentMedia ? 'border-sage-300 bg-sage-50/60' : 'border-burgundy-200 bg-burgundy-50/40'}`}>
          <span className="flex shrink-0 items-center gap-2 text-burgundy-700">
            <Camera className="h-7 w-7" />
            <span className="h-7 w-px bg-burgundy-200" />
            <Video className="h-7 w-7" />
          </span>
          <input type="checkbox" className="h-5 w-5 shrink-0 rounded accent-burgundy-800" checked={value.consentMedia} onChange={(e) => set('consentMedia', e.target.checked)} />
          <span className="text-sm">
            <strong className="text-charcoal-900">{t('form.media')}</strong>
            <span className="block text-slate-600">{t('form.mediaSub')}</span>
          </span>
        </label>}
        <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_12rem]">
          {asks('signedBy') && <Field label={t('form.signedBy')} error={err('signedBy')} required={must('signedBy')}>
            <input className={`${cls('signedBy')} font-heading italic`} value={value.signedBy} onChange={(e) => set('signedBy', e.target.value)} placeholder={value.guardianName || undefined} />
          </Field>}
          {asks('signedOn') && <Field label={t('form.signedOn')} error={err('signedOn')} required={must('signedOn')}>
            <input type="date" className="input" value={value.signedOn} max={todayISO()} onChange={(e) => set('signedOn', e.target.value)} />
          </Field>}
          {added('consent')}
        </div>
      </FormSection>}
    </div>
  )
}
