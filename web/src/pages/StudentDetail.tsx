import { ArrowLeft, ArrowRightLeft, CalendarDays, Camera, CameraOff, FileDown, FilePlus2, HeartPulse, Pencil, Phone, ReceiptText, ShieldCheck, Trash2, User, UserPlus, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { EnrollmentField } from '../components/CustomFields'
import { StudentFormSections, studentFromDetail, studentPayload, type StudentFormState } from '../components/StudentForm'
import { openPreviewTab, previewStudentFormPdf } from '../lib/pdf'
import { DeleteDialog } from '../components/DeleteDialog'
import { EditFeesModal } from '../components/EditFeesModal'
import { FamilyModal, MoveFamilyModal } from '../components/FamilyDialogs'
import { feePlanFromServer, feePlanTotal, useFeeBreakdown } from '../components/FeePlanEditor'
import { EditablePhoto } from '../components/PhotoEditor'
import { HifdhStudentCard } from '../components/hifdh/StudentCard'
import { Alert, Avatar, Badge, Button, Card, ErrorState, InvoiceStatusBadge, Modal, Spinner, TableWrap, td, th } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ageFrom, date, money, periodLabel, shortDate } from '../lib/format'
import { useApi } from '../lib/hooks'
import { fieldModes, formNumbers, isUnanswered, type FieldSection, type FormFieldKey } from '@shared/constants'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { STATUS_COLORS } from '../lib/colors'

interface Detail {
  id: number
  admission_no: string
  full_name: string
  gender: 'male' | 'female'
  date_of_birth: string | null
  class_id: number | null
  class_name: string | null
  status: string
  enrollment_date: string
  guardian_name: string | null
  guardian_relation: string | null
  guardian_phone: string | null
  guardian_phone_alt: string | null
  medical_notes: string | null
  address?: string | null
  notes?: string | null
  custom_fields?: Record<string, unknown>
  guardian_id: number
  siblings: { id: number; full_name: string; admission_no: string; class_name: string | null; status: string }[]
  pickup_name: string | null
  pickup_relation: string | null
  pickup_phone: string | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  quran_level: string | null
  current_surahs: string | null
  can_read_quran: boolean | null
  temperament: string[]
  likes: string | null
  dislikes: string | null
  regular_medication: string | null
  things_to_avoid: string | null
  allergies: string | null
  consent_info_accurate: boolean
  consent_notify_changes: boolean
  consent_data_use: boolean
  consent_media: boolean
  signed_by: string | null
  signed_on: string | null
  attendance: { total: number; present: number; absent: number; late: number; excused: number } | null
  recentAttendance: { attendance_date: string; status: string; note: string | null }[]
  feePlan?: Parameters<typeof feePlanFromServer>[0] | null
  invoices?: { id: number; invoice_no: string; period: string; issue_date: string; due_date: string | null; total: number; amount_paid: number; balance: number; status: string }[]
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm text-charcoal-900">{children || '—'}</dd>
    </div>
  )
}

export default function StudentDetail() {
  const { id } = useParams()
  const { t, lang } = useT()
  const { can, app } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const cur = app?.currency ?? 'USD'
  const nums = formNumbers(app?.hiddenSections ?? [])
  const modes = app?.fieldModes ?? fieldModes({ hidden: app?.hiddenSections ?? [] })
  /** A question taken off the form is still shown where it was answered before. */
  const shows = (k: FormFieldKey, ...v: unknown[]) => modes[k] !== 'off' || v.some((x) => !isUnanswered(k, x))
  const { data: s, error, loading, reload } = useApi<Detail>(`/students/${id}`)
  const fields = useApi<EnrollmentField[]>(can('students.write') ? '/settings/enrollment-fields' : null)
  const [editOpen, setEditOpen] = useState(false)
  const [feesOpen, setFeesOpen] = useState(false)
  const [dialog, setDialog] = useState<'parent' | 'move' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (loading || !s) return <Spinner />

  const att = s.attendance
  const rate = att?.total ? Math.round(((att.present + att.late) / att.total) * 1000) / 10 : null
  const age = ageFrom(s.date_of_birth)
  const free = Boolean(s.feePlan) && tryFeeTotal(s.feePlan!) === 0
  const statusTone = { active: 'green', inactive: 'gray', graduated: 'blue', withdrawn: 'red' } as const

  async function changeStatus(status: string) {
    try {
      await api.patch(`/students/${s!.id}/status`, { status })
      toast(t('settings.saved'))
      reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  async function createInvoice() {
    setBusy(true)
    try {
      const inv = await api.post<{ id: number; invoice_no: string }>('/fees/invoices', { studentId: s!.id })
      toast(`${t('fees.invoiceCreated')} — ${inv.invoice_no}`)
      reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  /** Answers to the questions the school added, in the part of the form they belong to. */
  const added = (section: FieldSection) =>
    (fields.data ?? [])
      .filter((f) => f.section === section && s.custom_fields && f.field_key in s.custom_fields)
      .map((f) => {
        const v = s.custom_fields?.[f.field_key]
        return <Info key={f.id} label={lang === 'so' ? f.label_so : f.label_en}>{typeof v === 'boolean' ? (v ? t('common.yes') : t('common.no')) : String(v ?? '')}</Info>
      })
  const confirmed = ([['consentInfoAccurate', s.consent_info_accurate], ['consentNotifyChanges', s.consent_notify_changes], ['consentDataUse', s.consent_data_use], ['signedBy', s.signed_by]] as const).every(([k, v]) => modes[k] === 'off' || Boolean(v))

  return (
    <div className="space-y-5">
      <button type="button" onClick={() => navigate(-1)} className="no-print inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-charcoal-900">
        <ArrowLeft className="h-4 w-4" /> {t('common.back')}
      </button>

      {/* Header */}
      <div className="card flex flex-col gap-5 p-6 md:flex-row md:items-center">
        {can('students.write') ? <EditablePhoto id={s.id} name={s.full_name} size="xl" tone={s.gender === 'female' ? 'amber' : 'burgundy'} /> : <Avatar student={s.id} name={s.full_name} size="xl" tone={s.gender === 'female' ? 'amber' : 'burgundy'} />}
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-bold text-charcoal-900">{s.full_name}</h1>
            <Badge tone={statusTone[s.status as keyof typeof statusTone] ?? 'gray'}>{t(`students.status.${s.status}` as never)}</Badge>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
            <span className="font-semibold text-burgundy-800">{s.admission_no}</span>
            <span>{s.class_name ?? '—'}</span>
            <span>{s.gender === 'male' ? `♂ ${t('students.male')}` : `♀ ${t('students.female')}`}</span>
            {age !== null && <span>{age} {t('students.years')}</span>}
          </div>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={<FileDown className="h-3.5 w-3.5" />} onClick={() => {
              const w = openPreviewTab(t('print.opening'))
              previewStudentFormPdf(w, s.id, app, t).catch((e) => {
                w?.close()
                toast((e as Error).message, 'error')
              })
            }}>
            {t('form.printForm')}
          </Button>
        {can('students.write') && (
          <>
            <select className="input w-auto py-2 text-xs" value={s.status} onChange={(e) => changeStatus(e.target.value)} aria-label={t('students.changeStatus')}>
              {['active', 'inactive', 'graduated', 'withdrawn'].map((x) => <option key={x} value={x}>{t(`students.status.${x}` as never)}</option>)}
            </select>
            <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditOpen(true)}>{t('common.edit')}</Button>
            <Button variant="secondary" size="sm" className="text-red-600" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setDialog('delete')}>{t('common.delete')}</Button>
          </>
        )}
        </div>
      </div>

      <div className="grid gap-5 [&>*]:min-w-0 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {/* Health alert banner first: staff must see it */}
          {[s.medical_notes, s.regular_medication, s.things_to_avoid, s.allergies].some(Boolean) && (
            <Alert tone="red" icon={<HeartPulse className="mt-0.5 h-4 w-4 shrink-0" />}>
              <div className="grid gap-1 sm:grid-cols-2">
                {s.medical_notes && <div><strong>{t('form.illness')}:</strong> {s.medical_notes}</div>}
                {s.allergies && <div><strong>{t('form.allergies')}:</strong> {s.allergies}</div>}
                {s.regular_medication && <div><strong>{t('form.medication')}:</strong> {s.regular_medication}</div>}
                {s.things_to_avoid && <div><strong>{t('form.avoid')}:</strong> {s.things_to_avoid}</div>}
              </div>
            </Alert>
          )}

          <Card title={<span className="inline-flex items-center gap-2"><User className="h-4 w-4 text-burgundy-700" />1. {t('form.s1')}</span>}>
            <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <Info label={t('form.parentName')}>
                {s.guardian_name}
                {s.guardian_relation && <span className="text-slate-500"> · {s.guardian_relation}</span>}
              </Info>
              <Info label={t('form.parentPhone')}>
                {s.guardian_phone && (
                  <span className="inline-flex items-center gap-1.5 tabular">
                    <Phone className="h-3.5 w-3.5 text-slate-400" /> {s.guardian_phone}
                  </span>
                )}
              </Info>
              {shows('guardianPhoneAlt', s.guardian_phone_alt) && <Info label={t('enroll.phoneAlt')}>{s.guardian_phone_alt}</Info>}
              {shows('dateOfBirth', s.date_of_birth) && <Info label={t('form.dob')}>{s.date_of_birth ? date(s.date_of_birth, lang) : null}</Info>}
              <Info label={t('enroll.date')}>{date(s.enrollment_date, lang)}</Info>
              {s.address !== undefined && <Info label={t('enroll.address')}>{s.address}</Info>}
              {added('child')}
            </dl>
            {can('students.write') && (
              <div className="no-print mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setDialog('parent')}>{t('fam.edit')}</Button>
                <Button variant="secondary" size="sm" icon={<ArrowRightLeft className="h-3.5 w-3.5" />} onClick={() => setDialog('move')}>{t('fam.move')}</Button>
              </div>
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            {nums.pickup && <Card title={`${nums.pickup}. ${t('form.s2')}`}>
              <dl className="grid gap-4 sm:grid-cols-2">
                {shows('pickupName', s.pickup_name) && <Info label={t('form.pickupName')}>{s.pickup_name}</Info>}
                {shows('pickupRelation', s.pickup_relation) && <Info label={t('form.pickupRelation')}>{s.pickup_relation}</Info>}
                {shows('pickupPhone', s.pickup_phone) && <Info label={t('form.pickupPhone')}><span className="tabular">{s.pickup_phone}</span></Info>}
                {shows('emergencyContactName', s.emergency_contact_name, s.emergency_contact_phone) && <Info label={t('form.emergencyName')}>
                  {s.emergency_contact_name}
                  {s.emergency_contact_phone && <span className="tabular block text-slate-500">{s.emergency_contact_phone}</span>}
                </Info>}
                {added('pickup')}
              </dl>
            </Card>}
            {nums.learning && <Card title={`${nums.learning}. ${t('form.s3')}`}>
              <dl className="grid gap-4 sm:grid-cols-2">
                {shows('quranLevel', s.quran_level) && <Info label={t('form.quranLevel')}>{s.quran_level}</Info>}
                {shows('currentSurahs', s.current_surahs) && <Info label={t('form.currentSurahs')}>{s.current_surahs}</Info>}
                {shows('canReadQuran', s.can_read_quran) && <Info label={t('form.canReadQuran')}>{s.can_read_quran === null ? null : s.can_read_quran ? t('common.yes') : t('common.no')}</Info>}
                {added('learning')}
              </dl>
            </Card>}
            {nums.character && <Card title={`${nums.character}. ${t('form.s4')}`}>
              <div className="mb-4 flex flex-wrap gap-1.5">
                {(s.temperament ?? []).length ? s.temperament.map((k) => <Badge key={k} tone="burgundy">{t(`form.temp.${k}` as never)}</Badge>) : <span className="text-sm text-slate-400">—</span>}
              </div>
              <dl className="grid gap-4 sm:grid-cols-2">
                {shows('likes', s.likes) && <Info label={t('form.likes')}>{s.likes}</Info>}
                {shows('dislikes', s.dislikes) && <Info label={t('form.dislikes')}>{s.dislikes}</Info>}
                {added('character')}
              </dl>
            </Card>}
            {nums.health && added('health').length > 0 && <Card title={`${nums.health}. ${t('form.s5')}`}><dl className="grid gap-4 sm:grid-cols-2">{added('health')}</dl></Card>}
            {nums.other && <Card title={`${nums.other}. ${t('form.s6')}`}>
              {s.notes ? <p className="whitespace-pre-line text-sm text-charcoal-800">{s.notes}</p> : <p className="text-sm text-slate-400">—</p>}
              {added('other').length > 0 && <dl className="mt-4 grid gap-4 sm:grid-cols-2">{added('other')}</dl>}
            </Card>}
          </div>

          {nums.consent && <Card title={`${nums.consent}. ${t('form.s7')}`}>
            <div className="flex flex-wrap items-center gap-2">
              {modes.consentMedia === 'off' && !s.consent_media ? null : s.consent_media ? (
                <Badge tone="green" icon={<Camera className="h-3 w-3" />}>{t('form.mediaYes')}</Badge>
              ) : (
                <Badge tone="red" icon={<CameraOff className="h-3 w-3" />}>{t('form.mediaNo')}</Badge>
              )}
              {confirmed ? (
                <Badge tone="green" icon={<ShieldCheck className="h-3 w-3" />}>
                  {t('form.confirmedBy', { name: s.signed_by ?? s.guardian_name ?? '—', date: s.signed_on ? date(s.signed_on, lang) : '—' })}
                </Badge>
              ) : (
                <Badge tone="amber">{t('form.notConfirmed')}</Badge>
              )}
            </div>
            {added('consent').length > 0 && <dl className="mt-4 grid gap-4 sm:grid-cols-2">{added('consent')}</dl>}
          </Card>}

          {s.invoices && (
            <Card
              padded={false}
              title={<span className="inline-flex items-center gap-2"><ReceiptText className="h-4 w-4 text-burgundy-700" />{t('students.invoices')}</span>}
              actions={can('fees.write') && s.status === 'active' && !free ? <Button size="sm" variant="secondary" loading={busy} icon={<FilePlus2 className="h-3.5 w-3.5" />} onClick={createInvoice}>{t('students.createInvoice')}</Button> : undefined}
            >
              {s.invoices.length ? (
                <TableWrap>
                  <table className="min-w-full divide-y divide-slate-100">
                    <thead className="bg-slate-50/70">
                      <tr>
                        <th className={th}>{t('fees.invoiceNo')}</th>
                        <th className={th}>{t('fees.period')}</th>
                        <th className={`${th} text-right`}>{t('common.total')}</th>
                        <th className={`${th} text-right`}>{t('fees.paid')}</th>
                        <th className={`${th} text-right`}>{t('fees.balance')}</th>
                        <th className={th}>{t('common.status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {s.invoices.map((i) => (
                        <tr key={i.id} className="cursor-pointer hover:bg-cream-50" onClick={() => navigate(`/fees/invoices/${i.id}`)}>
                          <td className={`${td} font-semibold text-burgundy-800`}>{i.invoice_no}</td>
                          <td className={td}>{periodLabel(i.period, lang)}</td>
                          <td className={`${td} tabular text-right`}>{money(i.total, cur)}</td>
                          <td className={`${td} tabular text-right text-sage-700`}>{money(i.amount_paid, cur)}</td>
                          <td className={`${td} tabular text-right font-semibold`}>{money(i.balance, cur)}</td>
                          <td className={td}><InvoiceStatusBadge status={i.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              ) : (
                <p className="p-5 text-sm text-slate-500">{t('common.none')}</p>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card
            title={<span className="inline-flex items-center gap-2"><Users className="h-4 w-4 text-burgundy-700" />{t('fam.siblings')}</span>}
            actions={can('students.write') ? <Link to={`/enroll?guardianId=${s.guardian_id}`}><Button size="sm" variant="ghost" icon={<UserPlus className="h-3.5 w-3.5" />}>{t('fam.addChild')}</Button></Link> : undefined}
          >
            {s.siblings.length ? (
              <ul className="space-y-2">
                {s.siblings.map((b) => (
                  <li key={b.id}>
                    <Link to={`/students/${b.id}`} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 hover:border-burgundy-300 hover:bg-cream-50">
                      <Avatar student={b.id} name={b.full_name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-charcoal-900">{b.full_name}</div>
                        <div className="text-[11px] text-slate-500">{b.admission_no} · {b.class_name ?? '—'}</div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">{t('fam.noSiblings')}</p>
            )}
          </Card>
          {can('hifdh.read') && <HifdhStudentCard studentId={s.id} />}
          {s.feePlan !== undefined && (
            <Card
              title={t('students.feePlan')}
              actions={can('fees.write') ? <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setFeesOpen(true)}>{t('students.editFees')}</Button> : undefined}
            >
              {s.feePlan ? <FeePlanReadout plan={s.feePlan} currency={cur} /> : <p className="text-sm text-slate-500">{t('common.none')}</p>}
            </Card>
          )}

          {att && <Card title={<span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4 text-burgundy-700" />{t('students.attendance90')}</span>}>
            <div className="flex items-end justify-between">
              <div className="tabular font-heading text-3xl font-bold text-charcoal-900">{rate === null ? '—' : `${rate}%`}</div>
              <div className="text-xs text-slate-500">{att.total} {t('reports.days').toLowerCase()}</div>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-1.5 text-center text-[11px]">
              {(['present', 'late', 'absent', 'excused'] as const).map((k) => (
                <div key={k} className="rounded-lg bg-slate-50 py-2">
                  <div className="tabular text-base font-bold" style={{ color: STATUS_COLORS[k] }}>{att[k]}</div>
                  <div className="text-slate-500">{t(`att.${k}`)}</div>
                </div>
              ))}
            </div>
            {s.recentAttendance.length > 0 && (
              <div className="mt-4">
                <div className="flex flex-wrap gap-1">
                  {[...s.recentAttendance].reverse().map((a) => (
                    <span
                      key={a.attendance_date}
                      title={`${shortDate(a.attendance_date, lang)} · ${t(`att.${a.status}` as never)}${a.note ? ` — ${a.note}` : ''}`}
                      className="h-4 w-4 rounded"
                      style={{ background: STATUS_COLORS[a.status as keyof typeof STATUS_COLORS] }}
                    />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">
                  {(['present', 'late', 'absent', 'excused'] as const).map((k) => (
                    <span key={k} className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-sm" style={{ background: STATUS_COLORS[k] }} />
                      {t(`att.${k}`)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Card>}
        </div>
      </div>

      {editOpen && <EditStudentModal student={s} fields={fields.data ?? []} onClose={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); reload() }} />}
      {feesOpen && <EditFeesModal studentId={s.id} onClose={() => setFeesOpen(false)} onSaved={() => { setFeesOpen(false); reload() }} />}
      {dialog === 'parent' && (
        <FamilyModal
          family={{ id: s.guardian_id, full_name: s.guardian_name ?? '', relation: s.guardian_relation, phone: s.guardian_phone ?? '', phone_alt: s.guardian_phone_alt, address: s.address ?? null }}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); reload() }}
        />
      )}
      {dialog === 'move' && <MoveFamilyModal student={s} guardianId={s.guardian_id} onClose={() => setDialog(null)} onMoved={() => { setDialog(null); reload() }} />}
      {dialog === 'delete' && <DeleteDialog kind="student" id={s.id} onClose={() => setDialog(null)} onDeleted={() => navigate('/students', { replace: true })} />}
    </div>
  )
}

const tryFeeTotal = (p: NonNullable<Detail['feePlan']>) => feePlanTotal(feePlanFromServer(p))

function FeePlanReadout({ plan, currency }: { plan: NonNullable<Detail['feePlan']>; currency: string }) {
  const { t } = useT()
  const { result } = useFeeBreakdown(feePlanFromServer(plan))
  if (result?.total === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="green">{t('enroll.free')}</Badge>
        <span className="text-slate-600">{plan.overrideReason ?? plan.discountReason}</span>
      </div>
    )
  }
  const rows: [string, string, boolean][] = [
    [t('enroll.tuition'), money(plan.tuitionAmount, currency), true],
    [t('enroll.bus'), plan.busEnabled ? money(plan.busAmount, currency) : t('common.no'), plan.busEnabled],
    [t('enroll.food'), plan.foodEnabled ? money(plan.foodAmount, currency) : t('common.no'), plan.foodEnabled],
  ]
  return (
    <div>
      <dl className="space-y-2 text-sm">
        {rows.map(([k, v, on]) => (
          <div key={k} className="flex justify-between">
            <dt className="text-slate-600">{k}</dt>
            <dd className={`tabular font-semibold ${on ? 'text-charcoal-900' : 'text-slate-400'}`}>{v}</dd>
          </div>
        ))}
        {result && result.discount > 0 && (
          <div className="flex justify-between text-sage-700">
            <dt>{t('enroll.discount')} {plan.discountReason && <span className="text-xs text-slate-500">({plan.discountReason})</span>}</dt>
            <dd className="tabular font-semibold">−{money(result.discount, currency)}</dd>
          </div>
        )}
        {plan.overrideTotal !== null && (
          <div className="flex justify-between text-amberGold-700">
            <dt>{t('enroll.override')}</dt>
            <dd className="text-xs">{plan.overrideReason}</dd>
          </div>
        )}
      </dl>
      <div className="mt-3 flex items-baseline justify-between border-t border-slate-200 pt-3">
        <span className="text-sm font-semibold text-charcoal-900">{plan.billingCycle === 'monthly' ? t('enroll.monthly') : t('enroll.term')}</span>
        <span className="tabular font-heading text-xl font-bold text-burgundy-800">{result ? money(result.total, currency) : '—'}</span>
      </div>
    </div>
  )
}

function EditStudentModal({ student, fields, onClose, onSaved }: { student: Detail; fields: EnrollmentField[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const classes = useApi<{ id: number; name: string }[]>('/classes')
  const [f, setF] = useState<StudentFormState>(() => studentFromDetail(student as unknown as Record<string, unknown>))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function save(ev: FormEvent) {
    ev.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      await api.put(`/students/${student.id}`, studentPayload(f))
      toast(t('settings.saved'))
      onSaved()
    } catch (err) {
      setErrors((err as ApiError).fields ?? {})
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`${t('common.edit')} — ${student.full_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form="edit-student" loading={busy}>{t('common.save')}</Button>
        </>
      }
    >
      <form id="edit-student" onSubmit={save}>
        <StudentFormSections value={f} onChange={setF} errors={errors} classes={classes.data ?? []} fields={fields} mode="edit" />
      </form>
    </Modal>
  )
}
