import { CheckCircle2, ClipboardSignature, FileText, Printer, ReceiptText, UserPlus, Users } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { EnrollmentField } from '../components/CustomFields'
import { emptyFeePlan, FeePlanEditor, feePlanPayload, FeeSummary, useFeeBreakdown, type FeePlanState } from '../components/FeePlanEditor'
import { emptyStudent, FormSection, StudentFormSections, studentPayload, type StudentFormState } from '../components/StudentForm'
import { Alert, Button, Field, PageHeader, Spinner, Switch } from '../components/ui'
import { formNumbers } from '@shared/constants'
import { api, ApiError } from '../lib/api'
import { isApp } from '../lib/app'
import { useAuth } from '../lib/auth'
import { money } from '../lib/format'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { loadPhotos, type NewPhoto } from '../lib/photos'
import { useToast } from '../lib/toast'
import { openPreviewTab, previewStudentFormPdf } from '../lib/pdf'

interface ClassRow {
  id: number
  name: string
  level: string | null
  age_range: string | null
  default_tuition: number | null
  student_count: number
  capacity: number | null
}
interface FeeSettings {
  fees: { currency: string; tuitionDefault: number; busDefault: number; foodDefault: number; registrationDefault?: number; billingCycleDefault: 'monthly' | 'term' }
}
interface EnrollResult {
  student: { id: number; full_name: string; admission_no: string; guardian_id: number }
  breakdown: { total: number }
  invoice: { id: number; invoice_no: string; total: number } | null
  payment: { receipt_no: string; amount: number } | null
}

const SECTIONS = [['child', 'form.s1'], ['pickup', 'form.s2'], ['learning', 'form.s3'], ['character', 'form.s4'], ['health', 'form.s5'], ['other', 'form.s6'], ['consent', 'form.s7'], ['fees', 'form.s8']] as const

export default function Enroll() {
  const { t } = useT()
  const { app, can } = useAuth()
  /** Taking money at the desk needs Fees · Edit; enrolling itself does not. */
  const canTakePayment = can('fees.write')
  /** A school without the finance part enrolls children with no fees at all. */
  const billing = app?.modules.includes('finance') ?? true
  const nums = formNumbers(app?.hiddenSections ?? [])
  const toast = useToast()
  const classes = useApi<ClassRow[]>('/classes')
  const settings = useApi<FeeSettings>('/settings/fee-defaults')
  const fields = useApi<EnrollmentField[]>('/settings/enrollment-fields', { active: 1 })
  const currency = app?.currency ?? 'USD'

  const [student, setStudent] = useState<StudentFormState>(emptyStudent)
  const [photo, setPhoto] = useState<NewPhoto | null>(null)
  const [fee, setFee] = useState<FeePlanState | null>(null)
  const [tuitionTouched, setTuitionTouched] = useState(false)
  const [createInvoice, setCreateInvoice] = useState(true)
  /** One-time registration fee (string while typing). */
  const [regFee, setRegFee] = useState('')
  const [payNow, setPayNow] = useState({ amount: '', method: 'evc_plus', reference: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<EnrollResult | null>(null)
  const [printBlocked, setPrintBlocked] = useState(false)
  const [params, setParams] = useSearchParams()

  // "Add another child" from a family: prefill the parent and link the new child to them.
  useEffect(() => {
    const gid = Number(params.get('guardianId'))
    if (!gid) return
    api
      .get<{ id: number; full_name: string; relation: string | null; phone: string; phone_alt: string | null; address: string | null }>(`/guardians/${gid}`)
      .then((g) =>
        setStudent((s) => ({
          ...s,
          guardianId: g.id,
          guardianName: g.full_name,
          guardianRelation: g.relation || s.guardianRelation,
          guardianPhone: g.phone,
          guardianPhoneAlt: g.phone_alt ?? '',
          address: g.address ?? '',
        })),
      )
      .catch(() => {})
  }, [params])

  function printForm(studentId: number, win?: Window | null) {
    const w = win === undefined ? openPreviewTab(t('print.opening')) : win
    setPrintBlocked(!w && !isApp)
    previewStudentFormPdf(w, studentId, app, t).catch((e) => {
      w?.close()
      toast((e as Error).message, 'error')
    })
  }

  useEffect(() => {
    if (settings.data && !fee) {
      const f = settings.data.fees
      setFee(emptyFeePlan({ tuition: f.tuitionDefault, bus: f.busDefault, food: f.foodDefault, cycle: f.billingCycleDefault }))
    setRegFee(f.registrationDefault ? String(f.registrationDefault) : '')
      setRegFee(f.registrationDefault ? String(f.registrationDefault) : '')
    }
  }, [settings.data, fee])

  // When the class changes, default the tuition from that class (unless typed by hand).
  function changeStudent(next: StudentFormState) {
    if (next.classId !== student.classId && fee && !tuitionTouched) {
      const c = classes.data?.find((x) => String(x.id) === next.classId)
      if (c?.default_tuition != null) setFee({ ...fee, tuitionAmount: String(c.default_tuition) })
    }
    setStudent(next)
  }

  const { result, error: feeError } = fee ? useFeeBreakdown(fee) : { result: null, error: null }
  const regAmount = Math.max(0, Math.round((Number(regFee) || 0) * 100) / 100)
  const firstInvoiceTotal = Math.round(((result?.total ?? 0) + regAmount) * 100) / 100
  // The registration fee has to be billed, so it always creates the first invoice.
  const nothingDue = Boolean(result) && firstInvoiceTotal === 0
  const invoiceOn = !nothingDue && (createInvoice || regAmount > 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!fee) return
    setErrors({})
    setFormError(null)
    setBusy(true)
    // Open the print tab now, inside the click, so the browser allows it; it is filled after saving.
    const win = openPreviewTab(t('print.opening'))
    try {
      const r = await api.post<EnrollResult>('/students/enroll', {
        student: studentPayload(student),
        photo,
        feePlan: feePlanPayload(fee),
        registrationFee: billing ? regAmount : 0,
        invoice: { create: billing && invoiceOn },
        payment: canTakePayment && invoiceOn && Number(payNow.amount) > 0 ? { amount: Number(payNow.amount), method: payNow.method, reference: payNow.reference || null } : undefined,
      })
      setDone(r)
      if (photo) await loadPhotos()
      toast(t('enroll.success', { name: r.student.full_name }))
      window.scrollTo({ top: 0, behavior: 'smooth' })
      // The registration form opens for printing so the parent can sign it.
      printForm(r.student.id, win)
    } catch (e2) {
      win?.close()
      const ae = e2 as ApiError
      setErrors(ae.fields ?? {})
      setFormError(Object.keys(ae.fields ?? {}).length ? t('enroll.fixErrors') : ae.message)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setBusy(false)
    }
  }

  /** Next child: keep the parent (same family) when `sameParent`, otherwise start blank. */
  function reset(sameParent = false) {
    const prev = student
    setDone(null)
    setPrintBlocked(false)
    setPhoto(null)
    setErrors({})
    setFormError(null)
    if (params.get('guardianId')) setParams({}, { replace: true })
    setStudent(
      sameParent && done
        ? {
            ...emptyStudent(),
            guardianId: done.student.guardian_id,
            guardianName: prev.guardianName,
            guardianRelation: prev.guardianRelation,
            guardianPhone: prev.guardianPhone,
            guardianPhoneAlt: prev.guardianPhoneAlt,
            address: prev.address,
            pickupName: prev.pickupName,
            pickupRelation: prev.pickupRelation,
            pickupPhone: prev.pickupPhone,
            emergencyContactName: prev.emergencyContactName,
            emergencyContactPhone: prev.emergencyContactPhone,
          }
        : emptyStudent(),
    )
    window.scrollTo({ top: 0 })
    setTuitionTouched(false)
    setPayNow({ amount: '', method: 'evc_plus', reference: '' })
    const f = settings.data!.fees
    setFee(emptyFeePlan({ tuition: f.tuitionDefault, bus: f.busDefault, food: f.foodDefault, cycle: f.billingCycleDefault }))
  }

  if (classes.loading || settings.loading || !fee) return <Spinner />

  if (done) {
    return (
      <div className="mx-auto max-w-xl animate-fade-up py-8">
        <div className="card p-8 text-center">
          <div className="mx-auto mb-4 flex h-16 items-center justify-center gap-3 text-sage-500">
            {photo && <img src={photo.photo} alt="" className="h-16 w-16 rounded-full object-cover" />}
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-sage-50"><CheckCircle2 className="h-9 w-9" /></span>
          </div>
          <h1 className="font-heading text-2xl font-bold text-charcoal-900">{t('enroll.successTitle')}</h1>
          <p className="mt-2 text-slate-600">{t('enroll.success', { name: done.student.full_name })}</p>
          <dl className="mx-auto mt-6 max-w-xs space-y-2 rounded-xl bg-cream-50 p-4 text-left text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">{t('students.admissionNo')}</dt><dd className="font-semibold">{done.student.admission_no}</dd></div>
            {billing && <div className="flex justify-between"><dt className="text-slate-500">{t('common.total')}</dt><dd className="tabular font-semibold">{done.breakdown.total === 0 ? t('enroll.free') : money(done.breakdown.total, currency)}</dd></div>}
            {done.invoice && <div className="flex justify-between"><dt className="text-slate-500">{t('fees.invoice')}</dt><dd className="font-semibold">{done.invoice.invoice_no}</dd></div>}
            {done.payment && <div className="flex justify-between"><dt className="text-slate-500">{t('fees.receipt')}</dt><dd className="font-semibold text-sage-700">{done.payment.receipt_no} · {money(done.payment.amount, currency)}</dd></div>}
          </dl>
          {printBlocked && <p className="mx-auto mt-5 max-w-sm rounded-xl bg-amberGold-50 px-4 py-3 text-xs text-amberGold-800">{t('print.blocked')}</p>}
          <div className="mt-7 grid gap-2 sm:grid-cols-2">
            <Button size="lg" icon={<Printer className="h-4 w-4" />} onClick={() => printForm(done.student.id)} className="sm:col-span-2">
              {t('print.form')}
            </Button>
            <Button variant="success" icon={<Users className="h-4 w-4" />} onClick={() => reset(true)}>{t('fam.addChildFor')}</Button>
            <Button variant="secondary" onClick={() => reset(false)} icon={<UserPlus className="h-4 w-4" />}>{t('enroll.another')}</Button>
            <Link to={`/students/${done.student.id}`}><Button variant="secondary" className="w-full">{t('enroll.viewProfile')}</Button></Link>
            {done.invoice && <Link to={`/fees/invoices/${done.invoice.id}`}><Button variant="secondary" className="w-full" icon={<FileText className="h-4 w-4" />}>{t('enroll.viewInvoice')}</Button></Link>}
          </div>
        </div>
      </div>
    )
  }

  const methods = ['cash', 'evc_plus', 'edahab', 'zaad', 'bank', 'other']

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader icon={<UserPlus className="h-5 w-5" />} title={t('enroll.title')} subtitle={t('enroll.subtitle')} />

      {/* Section index — mirrors the paper form */}
      <nav className="no-print -mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Form sections">
        {SECTIONS.map(([part, k], i) => nums[part] && (part !== 'fees' || billing) && (
          <a key={k} href={`#s${i + 1}`} className="flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-burgundy-300 hover:text-burgundy-800">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-burgundy-800 text-[10px] text-white">{nums[part]}</span>
            {t(k)}
          </a>
        ))}
      </nav>

      {formError && <div className="mb-5"><Alert tone="red">{formError}</Alert></div>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-5">
          <StudentFormSections value={student} onChange={changeStudent} errors={errors} classes={classes.data ?? []} fields={fields.data ?? []} mode="enroll" photo={photo} onPhoto={setPhoto} />

          {billing && <FormSection id="s8" n={nums.fees!} icon={<ReceiptText className="h-[18px] w-[18px]" />} title={t('form.s8')}>
            <div className="mb-4 rounded-2xl border border-amberGold-200 bg-amberGold-50/50 p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amberGold-100 text-amberGold-700"><ClipboardSignature className="h-[18px] w-[18px]" /></span>
                <span className="font-heading text-[15px] font-semibold text-charcoal-900">{t('enroll.registration')}</span>
                <span className="text-xs text-slate-500">{t('enroll.oneTime')}</span>
              </div>
              <div className="relative sm:w-56">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">{currency}</span>
                <input type="number" inputMode="decimal" min={0} step="0.01" className={`input tabular pl-12 ${errors.registrationFee ? 'input-error' : ''}`} placeholder="0.00" value={regFee} onChange={(e) => setRegFee(e.target.value)} />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">{errors.registrationFee ?? t('enroll.registrationHint')}</p>
            </div>
            <FeePlanEditor
              value={fee}
              onChange={(v) => {
                if (v.tuitionAmount !== fee.tuitionAmount) setTuitionTouched(true)
                setFee(v)
              }}
              currency={currency}
              errors={errors}
            />
          </FormSection>}
        </div>

        <aside className="xl:sticky xl:top-24 xl:self-start">
          {!billing ? (
            <Button type="submit" size="lg" loading={busy} className="w-full" icon={<UserPlus className="h-4 w-4" />}>{t('enroll.submit')}</Button>
          ) : (
          <FeeSummary result={result} error={feeError} currency={currency} cycle={fee.billingCycle}>
            <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
              {regAmount > 0 && result && (
                <dl className="space-y-1.5 rounded-xl border border-amberGold-200 bg-amberGold-50/50 p-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-600">{t('enroll.registration')}</dt>
                    <dd className="tabular font-semibold">{money(regAmount, currency)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-amberGold-200 pt-1.5">
                    <dt className="font-semibold text-charcoal-900">{t('enroll.firstInvoiceTotal')}</dt>
                    <dd className="tabular font-heading font-bold text-burgundy-800">{money(firstInvoiceTotal, currency)}</dd>
                  </div>
                </dl>
              )}
              {nothingDue ? <p className="rounded-xl bg-sage-50 px-3 py-2 text-xs font-medium text-sage-800">{t('enroll.freeNoInvoice')}</p> : <Switch checked={invoiceOn} disabled={regAmount > 0} onChange={setCreateInvoice} label={t('enroll.firstInvoice')} description={regAmount > 0 ? t('enroll.regForcesInvoice') : undefined} />}
              {invoiceOn && canTakePayment && (
                <div className="space-y-3 rounded-xl bg-cream-50 p-3.5">
                  <Field label={t('enroll.payNow')} error={errors['payment.amount'] ?? errors.amount}>
                    <input type="number" min={0} step="0.01" max={firstInvoiceTotal} className="input tabular" placeholder="0.00" value={payNow.amount} onChange={(e) => setPayNow({ ...payNow, amount: e.target.value })} />
                  </Field>
                  {Number(payNow.amount) > 0 && (
                    <>
                      <Field label={t('enroll.method')}>
                        <select className="input" value={payNow.method} onChange={(e) => setPayNow({ ...payNow, method: e.target.value })}>
                          {methods.map((m) => <option key={m} value={m}>{t(`fees.method.${m}` as never)}</option>)}
                        </select>
                      </Field>
                      <Field label={t('enroll.reference')}>
                        <input className="input" value={payNow.reference} onChange={(e) => setPayNow({ ...payNow, reference: e.target.value })} />
                      </Field>
                    </>
                  )}
                </div>
              )}
              <Button type="submit" size="lg" loading={busy} disabled={!result} className="w-full" icon={<UserPlus className="h-4 w-4" />}>
                {t('enroll.submit')}
              </Button>
            </div>
          </FeeSummary>
          )}
        </aside>
      </div>
    </form>
  )
}
