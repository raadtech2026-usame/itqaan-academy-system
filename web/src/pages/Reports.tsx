import { BarChart3, HeartPulse } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Avatar, Alert, Badge, Card, EmptyState, ErrorState, Segmented, Spinner, TableWrap, Tabs, td, th } from '../components/ui'
import { useAuth } from '../lib/auth'
import { STATUS_COLORS } from '../lib/colors'
import { ageFrom, date, money, todayISO } from '../lib/format'
import { StatusBadge, subacRangeText, type Group } from '../lib/hifdh'
import { useApi } from '../lib/hooks'
import type { FormSectionKey } from '@shared/constants'
import { useT, type TKey } from '../lib/i18n'
import { PdfReport } from '../lib/pdf'
import { ExportButtons, useExcelExport, usePdfPreview } from '../lib/exporting'
import { ProfitView } from './Finance'
import { positionLabel } from './Staff'

// ───────────── Types ─────────────

interface Overview {
  from: string
  to: string
  students: {
    active: number; inactive: number; graduated: number; withdrawn: number; boys: number; girls: number; new_in_range: number
    bus: number; food: number; media_consent: number; health_alerts: number; can_read_quran: number
    byClass: { id: number; name: string; capacity: number | null; students: number; boys: number; girls: number; bus: number; food: number; monthly_fees: number; teachers: string }[]
    newByMonth: { month: string; n: number }[]
    ages: { age: string; n: number }[]
  }
  attendance: {
    marked: number; present: number; late: number; absent: number; excused: number; days: number; rate: number | null
    byClass: { name: string; marked: number; present: number; late: number; absent: number; excused: number; rate: number | null }[]
    trend: { date: string; marked: number; attended: number; rate: number | null }[]
    absentees: { id: number; full_name: string; admission_no: string; class_name: string; guardian_phone: string; absences: number }[]
  }
  finance: {
    invoices: number; paid: number; partial: number; unpaid: number; void: number
    billed: number; collected_on_invoices: number; received_in_range: number; outstanding_all: number; collectionRate: number | null
    byClass: { name: string; billed: number; collected: number; outstanding: number }[]
    components: { item_type: string; amount: number }[]
    methods: { method: string; n: number; amount: number }[]
    collectedByMonth: { month: string; amount: number; n: number }[]
    aging: { not_due: number; d1_30: number; d31_60: number; d60_plus: number }
  }
  staff: { id: number; full_name: string; position: string; username: string | null; phone: string | null; monthly_salary: number; classes: string; students: number; marks_recorded: number; salary_paid: number }[]
}
interface AttRow { id: number; admission_no: string; full_name: string; class_name: string; days: number; present: number; absent: number; late: number; excused: number; rate: number | null }
interface BalRow { id: number; admission_no: string; full_name: string; class_name: string; guardian_name: string; guardian_phone: string; open_invoices: number; balance: number; oldest_due: string | null }
interface PayRow { student_id: number; receipt_no: string; paid_on: string; amount: number; method: string; reference: string | null; invoice_no: string; period: string; full_name: string; admission_no: string; class_name: string; received_by: string | null }
interface RosterRow {
  id: number
  admission_no: string; full_name: string; gender: string; date_of_birth: string | null; class_name: string
  guardian_name?: string; guardian_relation?: string; guardian_phone?: string; pickup_name?: string | null; pickup_relation?: string | null; pickup_phone?: string | null
  emergency_contact_name?: string | null; emergency_contact_phone?: string | null
  quran_level: string | null; current_surahs: string | null; can_read_quran: boolean | null; temperament: string[]; consent_media: boolean
  bus_enabled?: boolean; food_enabled?: boolean; total_amount?: number
}
interface HealthRow { id: number; admission_no: string; full_name: string; class_name: string; guardian_name: string; guardian_phone: string; medical_notes: string | null; regular_medication: string | null; things_to_avoid: string | null; allergies: string | null }

type Tab = 'overview' | 'attendance' | 'education' | 'payments' | 'balances' | 'roster' | 'health' | 'profit'

// ───────────── Shared filter state ─────────────

function shift(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

interface Filters { from: string; to: string; classId: string }

function FilterBar({ f, setF, showRange = true, classes, actions }: {
  f: Filters
  setF: (f: Filters) => void
  showRange?: boolean
  classes: { id: number; name: string }[]
  actions: ReactNode
}) {
  const { t } = useT()
  const today = todayISO()
  const quick = [
    { k: 'reports.thisMonth' as TKey, from: `${today.slice(0, 7)}-01`, to: today },
    { k: 'reports.last30' as TKey, from: shift(today, -30), to: today },
    { k: 'reports.thisYear' as TKey, from: `${today.slice(0, 4)}-01-01`, to: today },
  ]
  return (
    <div className="no-print card mb-5 space-y-3 p-4">
      {/* Row 1: the fields — one column on phones, three on wider screens */}
      <div className={`grid grid-cols-1 gap-3 ${showRange ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
        {showRange && (
          <>
            <label className="min-w-0">
              <span className="label">{t('common.from')}</span>
              <input type="date" className="input" value={f.from} max={f.to} onChange={(e) => setF({ ...f, from: e.target.value })} />
            </label>
            <label className="min-w-0">
              <span className="label">{t('common.to')}</span>
              <input type="date" className="input" value={f.to} max={today} onChange={(e) => setF({ ...f, to: e.target.value })} />
            </label>
          </>
        )}
        <label className="min-w-0">
          <span className="label">{t('common.class')}</span>
          <select className="input" value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value })}>
            <option value="">{t('common.all')}</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      {/* Row 2: quick ranges on the left, export actions on the right */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {showRange &&
            quick.map((q) => (
              <button
                key={q.k}
                type="button"
                onClick={() => setF({ ...f, from: q.from, to: q.to })}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${f.from === q.from && f.to === q.to ? 'border-burgundy-800 bg-burgundy-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-burgundy-300'}`}
              >
                {t(q.k)}
              </button>
            ))}
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">{actions}</div>
      </div>
    </div>
  )
}

const pctText = (n: number | null) => (n === null ? '—' : `${n}%`)
const rateColor = (rate: number | null) => (rate === null ? 'text-slate-400' : rate >= 90 ? 'text-sage-700' : rate >= 75 ? 'text-amberGold-700' : 'text-red-600')

// ───────────── Page ─────────────

export default function Reports() {
  const { t, lang } = useT()
  const { can, app } = useAuth()
  // Each report shows only to those who may open it (the server checks the same).
  const money = can('reports.read') && can('fees.read')
  const tabs: { key: Tab; label: TKey; show: boolean }[] = [
    { key: 'overview', label: 'reports.overview', show: money && can('expenses.read') && can('students.read') && can('attendance.read') },
    { key: 'attendance', label: 'reports.attendance', show: can('attendance.read') },
    { key: 'education', label: 'reports.education', show: can('hifdh.read') },
    { key: 'payments', label: 'reports.payments', show: money },
    { key: 'balances', label: 'reports.balances', show: money },
    { key: 'roster', label: 'reports.roster', show: can('students.read') },
    { key: 'health', label: 'reports.health', show: can('students.read') && !app?.hiddenSections?.includes('health') },
    { key: 'profit', label: 'reports.profit', show: can('reports.read') && can('expenses.read') },
  ]
  const visible = tabs.filter((x) => x.show)
  const [picked, setTab] = useState<Tab | null>(null)
  // Falls back to the first open report when the picked one is closed meanwhile.
  const tab = visible.some((x) => x.key === picked) ? picked : (visible[0]?.key ?? null)
  const today = todayISO()
  const [f, setF] = useState<Filters>({ from: `${today.slice(0, 7)}-01`, to: today, classId: '' })
  const classes = useApi<{ id: number; name: string }[]>('/classes')
  const cls = classes.data ?? []
  const className = cls.find((c) => String(c.id) === f.classId)?.name
  const scopeText = `${date(f.from, lang)} - ${date(f.to, lang)}${className ? `  |  ${className}` : ''}`

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-burgundy-200 bg-burgundy-50 text-burgundy-800 sm:flex">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold text-charcoal-900 sm:text-[1.7rem]">{t('reports.title')}</h1>
            <p className="mt-1 text-sm text-slate-500">{t('reports.subtitle')}</p>
          </div>
        </div>
      </div>
      {!visible.length && <Card><EmptyState title={t('perm.noReports')} /></Card>}
      {visible.length > 0 && <Tabs value={tab!} onChange={setTab} tabs={visible.map((x) => ({ value: x.key, label: t(x.label) }))} />}
      {tab === 'overview' && <OverviewReport f={f} setF={setF} classes={cls} scopeText={scopeText} />}
      {tab === 'attendance' && <AttendanceReport f={f} setF={setF} classes={cls} scopeText={scopeText} />}
      {tab === 'education' && <EducationReport f={f} setF={setF} classes={cls} scopeText={scopeText} />}
      {tab === 'payments' && <PaymentsReport f={f} setF={setF} classes={cls} scopeText={scopeText} />}
      {tab === 'balances' && <BalancesReport f={f} setF={setF} classes={cls} className={className} />}
      {tab === 'roster' && <RosterReport f={f} setF={setF} classes={cls} className={className} />}
      {tab === 'health' && <HealthReport f={f} setF={setF} classes={cls} className={className} />}
      {tab === 'profit' && <ProfitView from={f.from} to={f.to} setRange={(from, to) => setF({ ...f, from, to })} />}
    </div>
  )
}

interface ReportProps { f: Filters; setF: (f: Filters) => void; classes: { id: number; name: string }[] }

// ───────────── 1. Overview ─────────────

function Kpi({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-cream-50/60 p-3.5">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className="tabular mt-1 font-heading text-xl font-bold text-charcoal-900">{value}</div>
      {note && <div className="mt-0.5 text-[11px] text-slate-500">{note}</div>}
    </div>
  )
}

function Bar({ label, value, share, color = '#94445e' }: { label: string; value: string; share: number; color?: string }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-36 shrink-0 truncate text-slate-600">{label}</span>
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, background: color }} />
      </div>
      <span className="tabular w-28 shrink-0 text-right font-semibold text-charcoal-900">{value}</span>
    </div>
  )
}

function OverviewReport({ f, setF, classes, scopeText }: ReportProps & { scopeText: string }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const off = app?.hiddenSections ?? []
  const cur = app?.currency ?? 'USD'
  const { data: o, error, loading, reload } = useApi<Overview>('/reports/overview', { from: f.from, to: f.to, classId: f.classId })
  const pdf = usePdfPreview()
  const xls = useExcelExport()
  const compLabel: Record<string, string> = { registration: t('enroll.registration'), tuition: t('enroll.tuition'), bus: t('enroll.bus'), food: t('enroll.food'), discount: t('enroll.discount'), adjustment: t('enroll.adjustment') }
  const methodLabel = (m: string) => t(`fees.method.${m}` as TKey)

  function makeExcel() {
    if (!o) return
    xls.run(`warbixin-guud-${f.from}_${f.to}`, t('reports.overview'), scopeText, [
      { name: t('reports.sec.enrollment'), columns: [{ header: t('common.class') }, { header: t('classes.teachers') }, { header: t('nav.students'), type: 'number' }, { header: t('students.male'), type: 'number' }, { header: t('students.female'), type: 'number' }, { header: t('reports.busUsers'), type: 'number' }, { header: t('reports.foodUsers'), type: 'number' }, { header: t('students.monthlyFee'), type: 'money' }],
        rows: o.students.byClass.map((c) => [c.name, c.teachers, c.students, c.boys, c.girls, c.bus, c.food, c.monthly_fees]) },
      { name: t('reports.sec.attendance'), columns: [{ header: t('common.class') }, { header: t('reports.marks'), type: 'number' }, { header: t('att.present'), type: 'number' }, { header: t('att.late'), type: 'number' }, { header: t('att.absent'), type: 'number' }, { header: t('att.excused'), type: 'number' }, { header: t('att.rate'), type: 'percent' }],
        rows: o.attendance.byClass.map((c) => [c.name, c.marked, c.present, c.late, c.absent, c.excused, c.rate]) },
      { name: t('reports.sec.finance'), columns: [{ header: t('common.class') }, { header: t('reports.billed'), type: 'money' }, { header: t('dash.collected'), type: 'money' }, { header: t('dash.outstanding'), type: 'money' }],
        rows: o.finance.byClass.map((c) => [c.name, c.billed, c.collected, c.outstanding]) },
      { name: t('reports.sec.staff'), columns: [{ header: t('common.name') }, { header: t('staff.position') }, { header: t('teachers.classes') }, { header: t('staff.salary'), type: 'money' }, { header: t('reports.salaryPaid'), type: 'money' }, { header: t('reports.marksRecorded'), type: 'number' }],
        rows: o.staff.map((x) => [x.full_name, positionLabel(t, x.position), x.classes, x.monthly_salary, x.salary_paid, x.marks_recorded]) },
    ])
  }
  async function makePdf() {
    if (!o) throw new Error('No data')
    const r = await PdfReport.create({ app, title: t('reports.overview'), subtitle: `${t('reports.range')}: ${scopeText}`, footerNote: t('reports.overview') })
    const s = o.students
    r.section(t('reports.sec.enrollment'))
    r.kpis([
      { label: t('dash.kpi.students'), value: String(s.active), note: `${t('reports.boysGirls')}: ${s.boys} / ${s.girls}` },
      { label: t('reports.newInRange'), value: String(s.new_in_range) },
      { label: t('reports.busUsers'), value: String(s.bus), note: pctText(s.active ? Math.round((s.bus / s.active) * 100) : null) },
      { label: t('reports.foodUsers'), value: String(s.food), note: pctText(s.active ? Math.round((s.food / s.active) * 100) : null) },
      ...(off.includes('consent') ? [] : [{ label: t('reports.mediaConsent'), value: String(s.media_consent) }]),
      ...(off.includes('health') ? [] : [{ label: t('reports.healthAlerts'), value: String(s.health_alerts) }]),
      ...(off.includes('learning') ? [] : [{ label: t('reports.canReadQuran'), value: String(s.can_read_quran) }]),
      { label: `${t('students.status.inactive')} / ${t('students.status.withdrawn')} / ${t('students.status.graduated')}`, value: `${s.inactive} / ${s.withdrawn} / ${s.graduated}` },
    ])
    r.table(
      [t('common.class'), t('classes.teachers'), t('nav.students'), t('reports.boysGirls'), t('reports.busUsers'), t('reports.foodUsers'), t('students.monthlyFee')],
      s.byClass.map((c) => [c.name, c.teachers || '-', `${c.students}${c.capacity ? `/${c.capacity}` : ''}`, `${c.boys} / ${c.girls}`, c.bus, c.food, money(c.monthly_fees, cur)]),
      { align: ['left', 'left', 'right', 'right', 'right', 'right', 'right'] },
    )
    if (s.ages.length) {
      r.paragraph(t('reports.ages'))
      const maxAge = Math.max(1, ...s.ages.map((a) => a.n))
      r.bars(s.ages.map((a) => ({ label: a.age === 'unknown' ? '-' : `${a.age} ${t('students.years')}`, value: String(a.n), share: a.n / maxAge })))
    }

    const a = o.attendance
    r.section(t('reports.sec.attendance'))
    r.kpis([
      { label: t('att.rate'), value: pctText(a.rate), note: `${a.days} ${t('reports.schoolDays').toLowerCase()}` },
      { label: t('att.present'), value: String(a.present) },
      { label: t('att.late'), value: String(a.late) },
      { label: t('att.absent'), value: String(a.absent), note: `${t('att.excused')}: ${a.excused}` },
    ])
    r.table(
      [t('common.class'), t('reports.marks'), t('att.present'), t('att.late'), t('att.absent'), t('att.excused'), t('att.rate')],
      a.byClass.map((c) => [c.name, c.marked, c.present, c.late, c.absent, c.excused, pctText(c.rate)]),
      { align: ['left', 'right', 'right', 'right', 'right', 'right', 'right'] },
    )
    if (a.absentees.length) {
      r.paragraph(t('reports.absentees'))
      r.table([t('nav.students'), t('students.admissionNo'), t('common.class'), t('common.phone'), t('att.absent')],
        a.absentees.map((x) => [x.full_name, x.admission_no, x.class_name, x.guardian_phone, x.absences]),
        { align: ['left', 'left', 'left', 'left', 'right'] })
    }

    const fi = o.finance
    r.section(t('reports.sec.finance'))
    r.kpis([
      { label: t('reports.billed'), value: money(fi.billed, cur), note: `${fi.invoices} ${t('students.invoices').toLowerCase()}` },
      { label: t('dash.collected'), value: money(fi.collected_on_invoices, cur), note: `${t('fees.collectionRate')}: ${pctText(fi.collectionRate)}` },
      { label: t('reports.received'), value: money(fi.received_in_range, cur) },
      { label: t('reports.outstandingAll'), value: money(fi.outstanding_all, cur) },
    ])
    r.kpis([
      { label: t('fees.status.paid'), value: String(fi.paid) },
      { label: t('fees.status.partial'), value: String(fi.partial) },
      { label: t('fees.status.unpaid'), value: String(fi.unpaid) },
      { label: t('fees.status.void'), value: String(fi.void) },
    ])
    r.table([t('common.class'), t('reports.billed'), t('dash.collected'), t('dash.outstanding')],
      fi.byClass.map((c) => [c.name, money(c.billed, cur), money(c.collected, cur), money(c.outstanding, cur)]),
      { align: ['left', 'right', 'right', 'right'], foot: [t('common.total'), money(fi.byClass.reduce((x, c) => x + c.billed, 0), cur), money(fi.byClass.reduce((x, c) => x + c.collected, 0), cur), money(fi.byClass.reduce((x, c) => x + c.outstanding, 0), cur)] })
    const compMax = Math.max(1, ...fi.components.map((c) => Math.abs(c.amount)))
    r.paragraph(t('reports.feeMix'))
    const compColor: Record<string, [number, number, number]> = { tuition: [148, 68, 94], bus: [217, 119, 6], food: [22, 147, 107] }
    const order = ['tuition', 'bus', 'food', 'discount', 'adjustment']
    r.bars([...fi.components].sort((x, y) => order.indexOf(x.item_type) - order.indexOf(y.item_type)).map((c) => ({ label: compLabel[c.item_type] ?? c.item_type, value: money(c.amount, cur), share: Math.abs(c.amount) / compMax, color: compColor[c.item_type] ?? [148, 163, 184] })))
    if (fi.methods.length) {
      r.paragraph(t('reports.byMethod'))
      r.table([t('enroll.method'), t('reports.receipts'), t('fees.amount')], fi.methods.map((m) => [methodLabel(m.method), m.n, money(m.amount, cur)]), { align: ['left', 'right', 'right'] })
    }
    r.paragraph(t('reports.aging'))
    const agingTotal = Math.max(1, fi.aging.not_due + fi.aging.d1_30 + fi.aging.d31_60 + fi.aging.d60_plus)
    r.bars([
      { label: t('reports.notDue'), value: money(fi.aging.not_due, cur), share: fi.aging.not_due / agingTotal, color: [22, 147, 107] },
      { label: t('reports.d1_30'), value: money(fi.aging.d1_30, cur), share: fi.aging.d1_30 / agingTotal, color: [217, 119, 6] },
      { label: t('reports.d31_60'), value: money(fi.aging.d31_60, cur), share: fi.aging.d31_60 / agingTotal, color: [180, 83, 9] },
      { label: t('reports.d60'), value: money(fi.aging.d60_plus, cur), share: fi.aging.d60_plus / agingTotal, color: [148, 68, 94] },
    ])

    r.section(t('reports.sec.staff'))
    r.table([t('common.name'), t('teachers.username'), t('teachers.classes'), t('nav.students'), t('reports.marksRecorded')],
      o.staff.map((x) => [x.full_name, x.username, x.classes || '-', x.students, x.marks_recorded]),
      { align: ['left', 'left', 'left', 'right', 'right'] })
    return [r, `warbixin-guud-${f.from}_${f.to}.pdf`] as [PdfReport, string]
  }

  return (
    <div>
      <FilterBar f={f} setF={setF} classes={classes} actions={<ExportButtons onPdf={() => pdf.run(null, makePdf)} pdfBusy={pdf.busy} onExcel={makeExcel} excelBusy={xls.busy} disabled={!o} />} />
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading && !o ? (
        <Spinner />
      ) : o ? (
        <div className={`space-y-5 ${loading ? 'opacity-60' : ''}`}>
          <Card title={t('reports.sec.enrollment')}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi label={t('dash.kpi.students')} value={o.students.active} note={`${t('reports.boysGirls')}: ${o.students.boys} / ${o.students.girls}`} />
              <Kpi label={t('reports.newInRange')} value={o.students.new_in_range} />
              <Kpi label={t('reports.busUsers')} value={o.students.bus} />
              <Kpi label={t('reports.foodUsers')} value={o.students.food} />
              {!off.includes('consent') && <Kpi label={t('reports.mediaConsent')} value={o.students.media_consent} />}
              {!off.includes('health') && <Kpi label={t('reports.healthAlerts')} value={o.students.health_alerts} />}
              {!off.includes('learning') && <Kpi label={t('reports.canReadQuran')} value={o.students.can_read_quran} />}
              <Kpi label={`${t('students.status.withdrawn')} / ${t('students.status.graduated')}`} value={`${o.students.withdrawn} / ${o.students.graduated}`} />
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <TableWrap>
                <table className="min-w-full divide-y divide-slate-100 text-sm">
                  <thead className="bg-slate-50/70"><tr>
                    <th className={th}>{t('common.class')}</th><th className={th}>{t('classes.teachers')}</th>
                    <th className={`${th} text-right`}>{t('nav.students')}</th><th className={`${th} text-right`}>{t('reports.boysGirls')}</th>
                    <th className={`${th} text-right`}>{t('reports.busUsers')}</th><th className={`${th} text-right`}>{t('reports.foodUsers')}</th>
                    <th className={`${th} text-right`}>{t('students.monthlyFee')}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {o.students.byClass.map((c) => (
                      <tr key={c.id}>
                        <td className={`${td} font-semibold`}>{c.name}</td>
                        <td className={`${td} text-xs text-slate-500`}>{c.teachers || '—'}</td>
                        <td className={`${td} tabular text-right`}>{c.students}{c.capacity ? `/${c.capacity}` : ''}</td>
                        <td className={`${td} tabular text-right`}>{c.boys} / {c.girls}</td>
                        <td className={`${td} tabular text-right`}>{c.bus}</td>
                        <td className={`${td} tabular text-right`}>{c.food}</td>
                        <td className={`${td} tabular text-right`}>{money(c.monthly_fees, cur)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
              <div>
                <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{t('reports.ages')}</div>
                <div className="space-y-2">
                  {o.students.ages.map((a) => (
                    <Bar key={a.age} label={a.age === 'unknown' ? '—' : `${a.age} ${t('students.years')}`} value={String(a.n)} share={a.n / Math.max(1, ...o.students.ages.map((x) => x.n))} />
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card title={t('reports.sec.attendance')} subtitle={`${o.attendance.days} ${t('reports.schoolDays').toLowerCase()} · ${o.attendance.marked} ${t('reports.marks').toLowerCase()}`}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Kpi label={t('att.rate')} value={<span className={rateColor(o.attendance.rate)}>{pctText(o.attendance.rate)}</span>} />
              {(['present', 'late', 'absent', 'excused'] as const).map((k) => (
                <Kpi key={k} label={t(`att.${k}`)} value={<span style={{ color: STATUS_COLORS[k] }}>{o.attendance[k]}</span>} />
              ))}
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <div className="space-y-2.5">
                {o.attendance.byClass.map((c) => (
                  <Bar key={c.name} label={c.name} value={`${pctText(c.rate)} · ${c.absent} ${t('att.absent').toLowerCase()}`} share={(c.rate ?? 0) / 100} color="#16936b" />
                ))}
              </div>
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{t('reports.absentees')}</div>
                {o.attendance.absentees.length ? (
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {o.attendance.absentees.slice(0, 8).map((x) => (
                      <li key={x.id} className="flex items-center justify-between gap-3 px-3.5 py-2 text-sm">
                        <span className="flex items-center gap-2"><Avatar student={x.id} name={x.full_name} size="xs" /><Link to={`/students/${x.id}`} className="font-semibold text-charcoal-900 hover:text-burgundy-800">{x.full_name}</Link></span>
                        <span className="text-xs text-slate-500">{x.class_name}</span>
                        <span className="tabular rounded-full bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">{x.absences}×</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-500">{t('common.none')}</p>}
              </div>
            </div>
          </Card>

          <Card title={t('reports.sec.finance')}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi label={t('reports.billed')} value={money(o.finance.billed, cur)} note={`${o.finance.invoices} · ${t('fees.status.paid')} ${o.finance.paid} · ${t('fees.status.partial')} ${o.finance.partial} · ${t('fees.status.unpaid')} ${o.finance.unpaid}`} />
              <Kpi label={t('dash.collected')} value={<span className="text-sage-700">{money(o.finance.collected_on_invoices, cur)}</span>} note={`${t('fees.collectionRate')}: ${pctText(o.finance.collectionRate)}`} />
              <Kpi label={t('reports.received')} value={money(o.finance.received_in_range, cur)} />
              <Kpi label={t('reports.outstandingAll')} value={<span className="text-burgundy-700">{money(o.finance.outstanding_all, cur)}</span>} />
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-3">
              <div>
                <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{t('reports.feeMix')}</div>
                <div className="space-y-2">
                  {[...o.finance.components].sort((x, y) => ['tuition', 'bus', 'food', 'discount', 'adjustment'].indexOf(x.item_type) - ['tuition', 'bus', 'food', 'discount', 'adjustment'].indexOf(y.item_type)).map((c) => (
                    <Bar key={c.item_type} label={compLabel[c.item_type] ?? c.item_type} value={money(c.amount, cur)} share={Math.abs(c.amount) / Math.max(1, ...o.finance.components.map((x) => Math.abs(x.amount)))} color={c.item_type === 'bus' ? '#d97706' : c.item_type === 'food' ? '#16936b' : c.amount < 0 ? '#94a3b8' : '#94445e'} />
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{t('reports.byMethod')}</div>
                <div className="space-y-2">
                  {o.finance.methods.map((m) => (
                    <Bar key={m.method} label={`${methodLabel(m.method)} (${m.n})`} value={money(m.amount, cur)} share={m.amount / Math.max(1, ...o.finance.methods.map((x) => x.amount))} color="#3b82f6" />
                  ))}
                  {!o.finance.methods.length && <p className="text-sm text-slate-500">{t('common.none')}</p>}
                </div>
              </div>
              <div>
                <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{t('reports.aging')}</div>
                {(() => {
                  const ag = o.finance.aging
                  const tot = Math.max(1, ag.not_due + ag.d1_30 + ag.d31_60 + ag.d60_plus)
                  return (
                    <div className="space-y-2">
                      <Bar label={t('reports.notDue')} value={money(ag.not_due, cur)} share={ag.not_due / tot} color="#16936b" />
                      <Bar label={t('reports.d1_30')} value={money(ag.d1_30, cur)} share={ag.d1_30 / tot} color="#d97706" />
                      <Bar label={t('reports.d31_60')} value={money(ag.d31_60, cur)} share={ag.d31_60 / tot} color="#b45309" />
                      <Bar label={t('reports.d60')} value={money(ag.d60_plus, cur)} share={ag.d60_plus / tot} color="#94445e" />
                    </div>
                  )
                })()}
              </div>
            </div>
            <div className="mt-5">
              <TableWrap>
                <table className="min-w-full divide-y divide-slate-100 text-sm">
                  <thead className="bg-slate-50/70"><tr>
                    <th className={th}>{t('common.class')}</th><th className={`${th} text-right`}>{t('reports.billed')}</th>
                    <th className={`${th} text-right`}>{t('dash.collected')}</th><th className={`${th} text-right`}>{t('dash.outstanding')}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {o.finance.byClass.map((c) => (
                      <tr key={c.name}>
                        <td className={`${td} font-semibold`}>{c.name}</td>
                        <td className={`${td} tabular text-right`}>{money(c.billed, cur)}</td>
                        <td className={`${td} tabular text-right text-sage-700`}>{money(c.collected, cur)}</td>
                        <td className={`${td} tabular text-right font-semibold text-burgundy-700`}>{money(c.outstanding, cur)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </div>
          </Card>

          {o.staff.length > 0 && <Card title={t('reports.sec.staff')} padded={false}>
            <TableWrap>
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-slate-50/70"><tr>
                  <th className={th}>{t('common.name')}</th><th className={th}>{t('teachers.classes')}</th>
                  <th className={`${th} text-right`}>{t('nav.students')}</th><th className={`${th} text-right`}>{t('reports.marksRecorded')}</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {o.staff.map((x) => (
                    <tr key={x.username}>
                      <td className={td}><div className="font-semibold">{x.full_name}</div><div className="text-[11px] text-slate-500">@{x.username}{` · ${positionLabel(t, x.position)}`}</div></td>
                      <td className={td}>{x.classes || '—'}</td>
                      <td className={`${td} tabular text-right`}>{x.students}</td>
                      <td className={`${td} tabular text-right`}>{x.marks_recorded}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Card>}
          <p className="text-xs text-slate-400">{t('reports.generated')}: {date(todayISO(), lang)}</p>
        </div>
      ) : null}
    </div>
  )
}

// ───────────── 2. Attendance (per student) ─────────────

function AttendanceReport({ f, setF, classes, scopeText }: ReportProps & { scopeText: string }) {
  const { t } = useT()
  const { app } = useAuth()
  const { data, error, loading, reload } = useApi<{ rows: AttRow[] }>('/reports/attendance', { from: f.from, to: f.to, classId: f.classId })
  const pdf = usePdfPreview()
  const xls = useExcelExport()
  const rows = data?.rows ?? []
  const totals = rows.reduce((a, r) => ({ days: a.days + r.days, present: a.present + r.present, late: a.late + r.late, absent: a.absent + r.absent, excused: a.excused + r.excused }), { days: 0, present: 0, late: 0, absent: 0, excused: 0 })
  const overall = totals.days ? Math.round(((totals.present + totals.late) / totals.days) * 1000) / 10 : null
  const head = [t('nav.students'), t('students.admissionNo'), t('common.class'), t('reports.days'), t('att.present'), t('att.late'), t('att.absent'), t('att.excused'), t('att.rate')]
  const body = rows.map((r) => [r.full_name, r.admission_no, r.class_name, r.days, r.present, r.late, r.absent, r.excused, pctText(r.rate)])

  function makeExcel() {
    xls.run(t('reports.attendance').replace(/\s+/g, '-').toLowerCase(), t('reports.attendance'), '', [{ name: t('reports.attendance'), columns: head.map((h) => ({ header: String(h) })), rows: body as (string | number | null)[][] }])
  }
  async function makePdf() {
    const r = await PdfReport.create({ app, title: t('reports.attendance'), subtitle: `${t('reports.range')}: ${scopeText}` })
    r.kpis([
      { label: t('att.rate'), value: pctText(overall) },
      { label: t('att.present'), value: String(totals.present) },
      { label: t('att.late'), value: String(totals.late) },
      { label: t('att.absent'), value: String(totals.absent), note: `${t('att.excused')}: ${totals.excused}` },
    ])
    r.table(head, body, { align: ['left', 'left', 'left', 'right', 'right', 'right', 'right', 'right', 'right'], fontSize: 7.5 })
    return [r, `xaadirinta-${f.from}_${f.to}.pdf`] as [PdfReport, string]
  }

  return (
    <div>
      <FilterBar f={f} setF={setF} classes={classes} actions={<>
        <ExportButtons onPdf={() => pdf.run(null, makePdf)} pdfBusy={pdf.busy} onExcel={makeExcel} excelBusy={xls.busy} disabled={!rows.length} />
      </>} />
      <Card padded={false}>
        {error ? <ErrorState message={error.message} onRetry={reload} /> : loading && !data ? <Spinner /> : !rows.length ? <EmptyState title={t('common.noResults')} /> : (
          <TableWrap>
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/70"><tr>
                <th className={th}>{t('nav.students')}</th><th className={th}>{t('common.class')}</th><th className={`${th} text-right`}>{t('reports.days')}</th>
                {(['present', 'late', 'absent', 'excused'] as const).map((k) => (
                  <th key={k} className={`${th} text-right`}><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[k] }} />{t(`att.${k}`)}</span></th>
                ))}
                <th className={`${th} text-right`}>{t('att.rate')}</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-cream-50">
                    <td className={td}><div className="flex items-center gap-2.5"><Avatar student={r.id} name={r.full_name} size="sm" /><div className="min-w-0"><Link to={`/students/${r.id}`} className="font-semibold text-charcoal-900 hover:text-burgundy-800">{r.full_name}</Link><div className="text-[11px] text-slate-500">{r.admission_no}</div></div></div></td>
                    <td className={td}>{r.class_name}</td>
                    <td className={`${td} tabular text-right`}>{r.days}</td>
                    <td className={`${td} tabular text-right`}>{r.present}</td>
                    <td className={`${td} tabular text-right`}>{r.late}</td>
                    <td className={`${td} tabular text-right ${r.absent >= 3 ? 'font-semibold text-red-600' : ''}`}>{r.absent}</td>
                    <td className={`${td} tabular text-right`}>{r.excused}</td>
                    <td className={`${td} tabular text-right font-bold ${rateColor(r.rate)}`}>{pctText(r.rate)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-cream-50 font-semibold"><tr>
                <td className={td} colSpan={2}>{t('common.total')}</td>
                <td className={`${td} tabular text-right`}>{totals.days}</td><td className={`${td} tabular text-right`}>{totals.present}</td>
                <td className={`${td} tabular text-right`}>{totals.late}</td><td className={`${td} tabular text-right`}>{totals.absent}</td>
                <td className={`${td} tabular text-right`}>{totals.excused}</td><td className={`${td} tabular text-right ${rateColor(overall)}`}>{pctText(overall)}</td>
              </tr></tfoot>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  )
}

// ───────────── 3. Payments received ─────────────

function PaymentsReport({ f, setF, classes, scopeText }: ReportProps & { scopeText: string }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const cur = app?.currency ?? 'USD'
  const { data, error, loading, reload } = useApi<{ rows: PayRow[]; total: number }>('/reports/payments', { from: f.from, to: f.to, classId: f.classId })
  const pdf = usePdfPreview()
  const xls = useExcelExport()
  const rows = data?.rows ?? []
  const byMethod = Object.entries(rows.reduce<Record<string, { n: number; amount: number }>>((a, r) => {
    a[r.method] = { n: (a[r.method]?.n ?? 0) + 1, amount: (a[r.method]?.amount ?? 0) + r.amount }
    return a
  }, {}))
  const head = [t('fees.receipt'), t('common.date'), t('nav.students'), t('common.class'), t('fees.invoice'), t('enroll.method'), t('enroll.reference'), t('fees.amount')]
  const body = rows.map((r) => [r.receipt_no, date(r.paid_on, lang), r.full_name, r.class_name, r.invoice_no, t(`fees.method.${r.method}` as TKey), r.reference ?? '', money(r.amount, cur)])

  function makeExcel() {
    xls.run(t('reports.payments').replace(/\s+/g, '-').toLowerCase(), t('reports.payments'), '', [{ name: t('reports.payments'), columns: head.map((h) => ({ header: String(h) })), rows: body as (string | number | null)[][] }])
  }
  async function makePdf() {
    const r = await PdfReport.create({ app, title: t('reports.payments'), subtitle: `${t('reports.range')}: ${scopeText}` })
    r.kpis([
      { label: t('common.total'), value: money(data?.total ?? 0, cur) },
      { label: t('reports.receipts'), value: String(rows.length) },
      ...byMethod.slice(0, 2).map(([m, v]) => ({ label: t(`fees.method.${m}` as TKey), value: money(v.amount, cur), note: `${v.n}` })),
    ])
    r.table(head, body, { align: ['left', 'left', 'left', 'left', 'left', 'left', 'left', 'right'], foot: ['', '', '', '', '', '', t('common.total'), money(data?.total ?? 0, cur)], fontSize: 7.5 })
    return [r, `lacag-bixinnada-${f.from}_${f.to}.pdf`] as [PdfReport, string]
  }

  return (
    <div>
      <FilterBar f={f} setF={setF} classes={classes} actions={<>
        <ExportButtons onPdf={() => pdf.run(null, makePdf)} pdfBusy={pdf.busy} onExcel={makeExcel} excelBusy={xls.busy} disabled={!rows.length} />
      </>} />
      {data && (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label={t('common.total')} value={<span className="text-sage-700">{money(data.total, cur)}</span>} />
          <Kpi label={t('reports.receipts')} value={rows.length} />
          {byMethod.slice(0, 2).map(([m, v]) => <Kpi key={m} label={t(`fees.method.${m}` as TKey)} value={money(v.amount, cur)} note={`${v.n} ${t('reports.receipts').toLowerCase()}`} />)}
        </div>
      )}
      <Card padded={false}>
        {error ? <ErrorState message={error.message} onRetry={reload} /> : loading && !data ? <Spinner /> : !rows.length ? <EmptyState title={t('common.noResults')} /> : (
          <TableWrap>
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/70"><tr>{head.map((h, i) => <th key={h} className={`${th} ${i === head.length - 1 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.receipt_no} className="hover:bg-cream-50">
                    <td className={`${td} font-semibold text-burgundy-800`}>{r.receipt_no}</td>
                    <td className={td}>{date(r.paid_on, lang)}</td>
                    <td className={td}><span className="flex items-center gap-2"><Avatar student={r.student_id} name={r.full_name} size="xs" />{r.full_name}</span></td>
                    <td className={td}>{r.class_name}</td>
                    <td className={td}>{r.invoice_no}</td>
                    <td className={td}>{t(`fees.method.${r.method}` as TKey)}</td>
                    <td className={`${td} text-xs text-slate-500`}>{r.reference ?? '—'}</td>
                    <td className={`${td} tabular text-right font-semibold text-sage-700`}>{money(r.amount, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  )
}

// ───────────── 4. Outstanding balances ─────────────

function BalancesReport({ f, setF, classes, className }: ReportProps & { className?: string }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const cur = app?.currency ?? 'USD'
  const { data, error, loading, reload } = useApi<{ rows: BalRow[]; total: number }>('/reports/balances', { classId: f.classId })
  const pdf = usePdfPreview()
  const xls = useExcelExport()
  const rows = data?.rows ?? []
  const head = [t('nav.students'), t('students.admissionNo'), t('common.class'), t('students.guardian'), t('common.phone'), t('reports.openInvoices'), t('reports.oldestDue'), t('fees.balance')]
  const body = rows.map((r) => [r.full_name, r.admission_no, r.class_name, r.guardian_name, r.guardian_phone, r.open_invoices, date(r.oldest_due, lang), money(r.balance, cur)])

  function makeExcel() {
    xls.run(t('reports.balances').replace(/\s+/g, '-').toLowerCase(), t('reports.balances'), '', [{ name: t('reports.balances'), columns: head.map((h) => ({ header: String(h) })), rows: body as (string | number | null)[][] }])
  }
  async function makePdf() {
    const r = await PdfReport.create({ app, title: t('reports.balances'), subtitle: `${date(todayISO(), lang)}${className ? `  |  ${className}` : ''}` })
    r.kpis([
      { label: t('reports.totalOutstanding'), value: money(data?.total ?? 0, cur) },
      { label: t('nav.students'), value: String(rows.length) },
    ], 2)
    r.table(head, body, { align: ['left', 'left', 'left', 'left', 'left', 'right', 'left', 'right'], foot: ['', '', '', '', '', '', t('common.total'), money(data?.total ?? 0, cur)], fontSize: 7.5 })
    return [r, `deymaha-${todayISO()}.pdf`] as [PdfReport, string]
  }

  return (
    <div>
      <FilterBar f={f} setF={setF} showRange={false} classes={classes} actions={<>
        <ExportButtons onPdf={() => pdf.run(null, makePdf)} pdfBusy={pdf.busy} onExcel={makeExcel} excelBusy={xls.busy} disabled={!rows.length} />
      </>} />
      {data && <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi label={t('reports.totalOutstanding')} value={<span className="text-burgundy-700">{money(data.total, cur)}</span>} /><Kpi label={t('nav.students')} value={rows.length} /></div>}
      <Card padded={false}>
        {error ? <ErrorState message={error.message} onRetry={reload} /> : loading && !data ? <Spinner /> : !rows.length ? <EmptyState title={t('common.noResults')} /> : (
          <TableWrap>
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/70"><tr>
                <th className={th}>{t('nav.students')}</th><th className={th}>{t('common.class')}</th><th className={th}>{t('students.guardian')}</th>
                <th className={`${th} text-right`}>{t('reports.openInvoices')}</th><th className={th}>{t('reports.oldestDue')}</th><th className={`${th} text-right`}>{t('fees.balance')}</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-cream-50">
                    <td className={td}><div className="flex items-center gap-2.5"><Avatar student={r.id} name={r.full_name} size="sm" /><div className="min-w-0"><Link to={`/students/${r.id}`} className="font-semibold text-charcoal-900 hover:text-burgundy-800">{r.full_name}</Link><div className="text-[11px] text-slate-500">{r.admission_no}</div></div></div></td>
                    <td className={td}>{r.class_name}</td>
                    <td className={td}><div>{r.guardian_name}</div><div className="tabular text-[11px] text-slate-500">{r.guardian_phone}</div></td>
                    <td className={`${td} tabular text-right`}>{r.open_invoices}</td>
                    <td className={`${td} ${r.oldest_due && r.oldest_due < todayISO() ? 'font-semibold text-red-600' : ''}`}>{date(r.oldest_due, lang)}</td>
                    <td className={`${td} tabular text-right font-bold text-burgundy-700`}>{money(r.balance, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  )
}

// ───────────── 5. Class roster (paper-form details) ─────────────

function RosterReport({ f, setF, classes, className }: ReportProps & { className?: string }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  /** Columns of a form part the school left out are left out here too. */
  const col = <V,>(part: FormSectionKey, ...cells: V[]) => (app?.hiddenSections?.includes(part) ? [] : cells)
  const cur = app?.currency ?? 'USD'
  const { data, error, loading, reload } = useApi<{ rows: RosterRow[]; contact: boolean; financial: boolean }>('/reports/roster', { classId: f.classId })
  const pdf = usePdfPreview()
  const xls = useExcelExport()
  const rows = data?.rows ?? []
  const temp = (r: RosterRow) => (r.temperament ?? []).map((k) => t(`form.temp.${k}` as TKey)).join(', ')
  const yn = (v: boolean | null | undefined) => (v === null || v === undefined ? '—' : v ? t('common.yes') : t('common.no'))

  const head = [
    t('nav.students'), t('common.class'), t('students.age'),
    ...(data?.contact ? [t('form.parentName'), t('common.phone'), ...col('pickup', t('form.pickupName'))] : []),
    ...col('learning', t('form.quranLevel'), t('form.canReadQuran')), ...col('character', t('form.temperament')), ...col('consent', t('reports.mediaConsent')),
    ...(data?.financial ? [t('students.services'), t('students.monthlyFee')] : []),
  ]
  const body = rows.map((r) => [
    `${r.full_name} (${r.admission_no})`, r.class_name, ageFrom(r.date_of_birth) ?? '—',
    ...(data?.contact ? [r.guardian_name ?? '', r.guardian_phone ?? '', ...col('pickup', [r.pickup_name, r.pickup_phone].filter(Boolean).join(' · '))] : []),
    ...col('learning', r.quran_level ?? '', yn(r.can_read_quran)), ...col('character', temp(r)), ...col('consent', yn(r.consent_media)),
    ...(data?.financial ? [[r.bus_enabled && t('enroll.bus'), r.food_enabled && t('enroll.food')].filter(Boolean).join(', ') || '—', money(r.total_amount ?? 0, cur)] : []),
  ])

  function makeExcel() {
    xls.run(t('reports.roster').replace(/\s+/g, '-').toLowerCase(), t('reports.roster'), '', [{ name: t('reports.roster'), columns: head.map((h) => ({ header: String(h) })), rows: body as (string | number | null)[][] }])
  }
  async function makePdf() {
    const r = await PdfReport.create({ app, title: `${t('reports.roster')}${className ? ` - ${className}` : ''}`, subtitle: `${rows.length} ${t('classes.students')}  |  ${date(todayISO(), lang)}` })
    r.table(head, body, { fontSize: 7 })
    return [r, `liiska-fasalka-${todayISO()}.pdf`] as [PdfReport, string]
  }

  return (
    <div>
      <FilterBar f={f} setF={setF} showRange={false} classes={classes} actions={<>
        <ExportButtons onPdf={() => pdf.run(null, makePdf)} pdfBusy={pdf.busy} onExcel={makeExcel} excelBusy={xls.busy} disabled={!rows.length} />
      </>} />
      <Card padded={false}>
        {error ? <ErrorState message={error.message} onRetry={reload} /> : loading && !data ? <Spinner /> : !rows.length ? <EmptyState title={t('common.noResults')} /> : (
          <TableWrap>
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/70"><tr>{head.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {body.map((r, i) => (
                  <tr key={rows[i].admission_no} className="hover:bg-cream-50">
                    {r.map((c, j) => <td key={j} className={`${td} ${j === 0 ? 'font-semibold' : ''}`}>{j === 0 ? <span className="flex items-center gap-2"><Avatar student={rows[i].id} name={rows[i].full_name} size="xs" />{c}</span> : c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  )
}

// ───────────── 6. Health & care alerts ─────────────

function HealthReport({ f, setF, classes, className }: ReportProps & { className?: string }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const { data, error, loading, reload } = useApi<{ rows: HealthRow[] }>('/reports/health', { classId: f.classId })
  const pdf = usePdfPreview()
  const xls = useExcelExport()
  const rows = data?.rows ?? []
  const head = [t('nav.students'), t('common.class'), t('students.guardian'), t('form.illness'), t('form.allergies'), t('form.medication'), t('form.avoid')]
  const body = rows.map((r) => [`${r.full_name} (${r.admission_no})`, r.class_name, `${r.guardian_name} ${r.guardian_phone}`, r.medical_notes ?? '', r.allergies ?? '', r.regular_medication ?? '', r.things_to_avoid ?? ''])

  function makeExcel() {
    xls.run(t('reports.health').replace(/\s+/g, '-').toLowerCase(), t('reports.health'), '', [{ name: t('reports.health'), columns: head.map((h) => ({ header: String(h) })), rows: body as (string | number | null)[][] }])
  }
  async function makePdf() {
    const r = await PdfReport.create({ app, title: `${t('reports.health')}${className ? ` - ${className}` : ''}`, subtitle: `${rows.length} ${t('classes.students')}  |  ${date(todayISO(), lang)}` })
    r.table(head, body, { fontSize: 7.5 })
    return [r, `caafimaadka-${todayISO()}.pdf`] as [PdfReport, string]
  }

  return (
    <div>
      <FilterBar f={f} setF={setF} showRange={false} classes={classes} actions={<>
        <ExportButtons onPdf={() => pdf.run(null, makePdf)} pdfBusy={pdf.busy} onExcel={makeExcel} excelBusy={xls.busy} disabled={!rows.length} />
      </>} />
      {error ? (
        error.status === 403 ? <Alert tone="amber">{error.message}</Alert> : <ErrorState message={error.message} onRetry={reload} />
      ) : loading && !data ? <Spinner /> : !rows.length ? (
        <Card><EmptyState icon={<HeartPulse className="h-6 w-6" />} title={t('reports.noHealth')} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <div key={r.admission_no} className="card border-l-4 border-l-red-400 p-4">
              <div className="flex items-center gap-2 font-heading font-semibold text-charcoal-900"><Avatar student={r.id} name={r.full_name} size="sm" />{r.full_name}</div>
              <div className="text-xs text-slate-500">{r.class_name} · {r.guardian_name} · <span className="tabular">{r.guardian_phone}</span></div>
              <dl className="mt-3 space-y-1.5 text-sm">
                {r.medical_notes && <div><dt className="inline font-semibold text-red-700">{t('form.illness')}: </dt><dd className="inline">{r.medical_notes}</dd></div>}
                {r.allergies && <div><dt className="inline font-semibold text-red-700">{t('form.allergies')}: </dt><dd className="inline">{r.allergies}</dd></div>}
                {r.regular_medication && <div><dt className="inline font-semibold text-amberGold-800">{t('form.medication')}: </dt><dd className="inline">{r.regular_medication}</dd></div>}
                {r.things_to_avoid && <div><dt className="inline font-semibold text-amberGold-800">{t('form.avoid')}: </dt><dd className="inline">{r.things_to_avoid}</dd></div>}
              </dl>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ───────────── Education (Qur'an hifdh) ─────────────

interface EduStudent {
  id: number; fullName: string; admissionNo: string; classId: number; className: string; groupId: number | null; groupName: string | null
  hasPlan: boolean; status: Parameters<typeof StatusBadge>[0]['status']; juz: number; overallPercent: number; lines: number
  expected: { min: number; max: number } | null; gapLines: number
  level: { name: string; percent: number; juzFrom: number; juzTo: number } | null; quota: { min: number; max: number } | null
  periodLines: number; scheduledDays: number; sabaqDone: number; sabaqMissed: number; murajacaDone: number; murajacaMissed: number
  absentDays: number; examCount: number; examAvg: number | null; examBest: number | null
  subacCount: number; subacMistakes: number; subacAvg: number | null
}
interface EduSubac {
  sessionId: number; date: string; juzFrom: number; juzTo: number; surahFrom: number | null; surahTo: number | null; className: string; groupName: string | null
  studentId: number; fullName: string; mistakes: number; points: number; rank: number; participants: number
}
type EduView = 'summary' | 'students' | 'subac'

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)
const juzRange = (a: number, b: number) => (a === b ? String(a) : `${a}-${b}`)

function EducationReport({ f, setF, classes, scopeText }: ReportProps & { scopeText: string }) {
  const { t } = useT()
  const { app } = useAuth()
  const [view, setView] = useState<EduView>('summary')
  const [groupId, setGroupId] = useState('')
  const [studentId, setStudentId] = useState('')
  const groups = useApi<Group[]>(f.classId ? '/hifdh/groups' : null, { classId: f.classId })
  const { data, error, loading, reload } = useApi<{ students: EduStudent[]; subac: EduSubac[] }>('/reports/hifdh', {
    from: f.from, to: f.to, classId: f.classId || undefined, groupId: groupId || undefined, studentId: studentId || undefined,
  })
  const pdf = usePdfPreview()
  const xls = useExcelExport()
  const students = data?.students ?? []
  const subac = data?.subac ?? []

  // Keep the student picker filled even after one student is chosen.
  const [options, setOptions] = useState<{ id: number; name: string }[]>([])
  useEffect(() => {
    if (data && !studentId) setOptions(data.students.map((s) => ({ id: s.id, name: s.fullName })))
  }, [data, studentId])
  useEffect(() => { setGroupId(''); setStudentId('') }, [f.classId])
  useEffect(() => { setStudentId('') }, [groupId])

  const started = students.filter((s) => s.hasPlan)
  const good = started.filter((s) => s.status === 'on_track' || s.status === 'ahead').length
  const behind = started.filter((s) => s.status === 'behind').length
  const newLines = students.reduce((a, s) => a + s.periodLines, 0)
  const avgOverall = avg(started.map((s) => s.overallPercent))

  // Overview rows: one per class + group.
  const summary = useMemo(() => {
    const map = new Map<string, { class: string; group: string | null; list: EduStudent[] }>()
    for (const s of students) {
      const key = `${s.classId}:${s.groupId ?? 'none'}`
      if (!map.has(key)) map.set(key, { class: s.className, group: s.groupName, list: [] })
      map.get(key)!.list.push(s)
    }
    return [...map.values()].map((g) => {
      const st = g.list.filter((s) => s.hasPlan)
      return {
        class: g.class,
        group: g.group ?? t('er.noGroup'),
        members: g.list.length,
        levels: [...new Set(g.list.map((s) => s.level?.name).filter(Boolean))].join(', ') || '—',
        levelPct: avg(st.filter((s) => s.level).map((s) => s.level!.percent)),
        overall: avg(st.map((s) => s.overallPercent)),
        period: g.list.reduce((a, s) => a + s.periodLines, 0),
        onTrack: st.filter((s) => s.status === 'on_track' || s.status === 'ahead').length,
        behind: st.filter((s) => s.status === 'behind').length,
        sabaq: `${g.list.reduce((a, s) => a + s.sabaqDone, 0)} / ${g.list.reduce((a, s) => a + s.sabaqMissed, 0)}`,
        rev: `${g.list.reduce((a, s) => a + s.murajacaDone, 0)} / ${g.list.reduce((a, s) => a + s.murajacaMissed, 0)}`,
        exam: avg(g.list.filter((s) => s.examAvg !== null).map((s) => s.examAvg!)),
        subacAvg: avg(g.list.filter((s) => s.subacAvg !== null).map((s) => s.subacAvg!)),
      }
    })
  }, [students, t])

  const sumHead = [t('common.class'), t('er.group'), t('er.col.level'), t('er.col.members'), t('er.col.levelPct'), t('er.col.overall'), t('er.col.period'), t('er.col.onTrack'), t('er.col.behind'), t('er.col.sabaq'), t('er.col.rev'), t('er.col.exam'), t('er.col.mistakes')]
  const sumBody = summary.map((r) => [r.class, r.group, r.levels, r.members, r.levelPct === null ? '—' : `${r.levelPct}%`, r.overall === null ? '—' : `${r.overall}%`, r.period, r.onTrack, r.behind, r.sabaq, r.rev, r.exam ?? '—', r.subacAvg ?? '—'])
  const stuHead = [t('nav.students'), t('common.class'), t('er.group'), t('er.col.level'), t('er.col.levelPct'), t('er.col.overall'), t('er.col.juzRange'), t('er.col.lines'), t('common.status'), t('er.col.period'), t('er.col.sabaq'), t('er.col.rev'), t('er.col.absent'), t('er.col.exam'), t('er.col.subac')]
  const stuBody = students.map((s) => [
    s.fullName, s.className, s.groupName ?? '—', s.level?.name ?? '—', s.level ? `${s.level.percent}%` : '—', s.hasPlan ? `${s.overallPercent}%` : '—', s.hasPlan ? s.juz : '—',
    s.hasPlan ? `${s.lines}${s.expected ? ` / ${s.expected.min}-${s.expected.max}` : ''}` : '—', t(`hif.status.${s.status}` as TKey), s.periodLines,
    `${s.sabaqDone} / ${s.sabaqMissed}`, `${s.murajacaDone} / ${s.murajacaMissed}`, s.absentDays, s.examAvg ?? '—', s.subacCount ? `${s.subacCount} · ${s.subacAvg}` : '—',
  ])
  const subHead = [t('common.date'), t('common.class'), t('er.group'), t('er.col.subacRange'), t('nav.students'), t('er.col.mistakes'), t('er.col.points'), t('er.col.rank')]
  const subBody = subac.map((r) => [date(r.date, 'so'), r.className, r.groupName ?? '—', r.surahFrom && r.surahTo ? subacRangeText(r, String) : juzRange(r.juzFrom, r.juzTo), r.fullName, r.mistakes, r.points, `${r.rank}/${r.participants}`])

  const subStudents = students.filter((s) => s.subacCount > 0)
  const leaders = [...subStudents].sort((a, b) => (a.subacAvg! - b.subacAvg!) || a.fullName.localeCompare(b.fullName)).slice(0, 5)
  const weakest = [...subStudents].sort((a, b) => (b.subacAvg! - a.subacAvg!) || a.fullName.localeCompare(b.fullName)).filter((s) => s.subacMistakes > 0).slice(0, 5)

  function makeExcel() {
    const cols = (h: string[]) => h.map((x) => ({ header: String(x) }))
    xls.run('waxbarasho', t('reports.education'), scopeText, [
      { name: t('er.excel.summary'), columns: cols(sumHead), rows: sumBody as (string | number | null)[][] },
      { name: t('er.excel.students'), columns: cols(stuHead), rows: stuBody as (string | number | null)[][] },
      { name: t('er.excel.subac'), columns: cols(subHead), rows: subBody as (string | number | null)[][] },
    ])
  }
  async function makePdf() {
    const r = await PdfReport.create({ app, title: t('reports.education'), subtitle: `${t('reports.range')}: ${scopeText}` })
    r.kpis([
      { label: t('er.kpi.students'), value: String(students.length) },
      { label: t('er.kpi.good'), value: String(good) },
      { label: t('er.kpi.behind'), value: String(behind) },
      { label: t('er.kpi.lines'), value: String(newLines) },
    ])
    r.section(t('er.summary.title'))
    r.table(sumHead, sumBody, { fontSize: 7 })
    if (view !== 'summary' || students.length <= 40) {
      r.section(t('er.view.students'))
      r.table(stuHead, stuBody, { fontSize: 6.5 })
    }
    if (subac.length) {
      r.section(t('er.subac.results'))
      r.table(subHead, subBody, { align: ['left', 'left', 'left', 'left', 'left', 'right', 'right', 'right'], fontSize: 7.5 })
    }
    return [r, `waxbarasho-${f.from}_${f.to}.pdf`] as [PdfReport, string]
  }

  return (
    <div>
      <FilterBar f={f} setF={setF} classes={classes} actions={
        <ExportButtons onPdf={() => pdf.run(null, makePdf)} pdfBusy={pdf.busy} onExcel={makeExcel} excelBusy={xls.busy} disabled={!students.length} />
      } />
      <div className="no-print mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="min-w-0">
          <span className="label">{t('er.group')}</span>
          <select className="input" value={groupId} disabled={!f.classId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">{t('er.allGroups')}</option>
            {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            {f.classId && <option value="none">{t('er.noGroup')}</option>}
          </select>
        </label>
        <label className="min-w-0">
          <span className="label">{t('er.student')}</span>
          <select className="input" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="">{t('er.allStudents')}</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <div className="flex items-end"><Segmented size="sm" value={view} onChange={setView} options={[
          { value: 'summary', label: t('er.view.summary') }, { value: 'students', label: t('er.view.students') }, { value: 'subac', label: t('er.view.subac') },
        ]} /></div>
      </div>

      {error ? <ErrorState message={error.message} onRetry={reload} /> : loading && !data ? <Spinner /> : !students.length ? <Card><EmptyState title={t('common.noResults')} /></Card> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi label={t('er.kpi.students')} value={students.length} />
            <Kpi label={t('er.kpi.good')} value={good} />
            <Kpi label={t('er.kpi.behind')} value={behind} />
            <Kpi label={t('er.kpi.lines')} value={newLines} />
            <Kpi label={t('er.kpi.avg')} value={avgOverall === null ? '—' : `${avgOverall}%`} />
          </div>

          {view === 'summary' && (
            <Card title={t('er.summary.title')} padded={false}>
              <TableWrap>
                <table className="min-w-full divide-y divide-slate-100">
                  <thead className="bg-slate-50/70"><tr>{sumHead.map((h, i) => <th key={i} className={`${th} ${i >= 3 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {sumBody.map((row, i) => (
                      <tr key={i} className="hover:bg-cream-50">
                        {row.map((c, j) => <td key={j} className={`${td} ${j >= 3 ? 'tabular text-right' : j < 2 ? 'font-semibold text-charcoal-900' : ''}`}>{c}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Card>
          )}

          {view === 'students' && (
            <Card padded={false}>
              <TableWrap>
                <table className="min-w-full divide-y divide-slate-100">
                  <thead className="bg-slate-50/70"><tr>{stuHead.map((h, i) => <th key={i} className={`${th} ${i >= 4 && i !== 8 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((s, i) => (
                      <tr key={s.id} className="hover:bg-cream-50">
                        <td className={td}><div className="flex items-center gap-2.5"><Avatar student={s.id} name={s.fullName} size="sm" /><div className="min-w-0"><Link to={`/hifdh/student/${s.id}`} className="font-semibold text-charcoal-900 hover:text-burgundy-800">{s.fullName}</Link><div className="text-[11px] text-slate-500">{s.admissionNo}</div></div></div></td>
                        {stuBody[i].slice(1, 7).map((c, j) => <td key={j} className={`${td} ${j >= 3 ? 'tabular text-right' : ''}`}>{c}</td>)}
                        <td className={`${td} tabular text-right`}>{stuBody[i][7]}</td>
                        <td className={td}>{s.hasPlan ? <StatusBadge status={s.status} /> : <Badge>{t('er.noPlan')}</Badge>}</td>
                        {stuBody[i].slice(9).map((c, j) => <td key={j} className={`${td} tabular text-right`}>{c}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Card>
          )}

          {view === 'subac' && (
            !subac.length ? <Card><EmptyState title={t('er.subac.empty')} /></Card> : (
              <>
                <div className="grid gap-5 md:grid-cols-2">
                  <Card title={t('er.subac.leaders')}>
                    <ol className="space-y-1.5">{leaders.map((s, i) => (
                      <li key={s.id} className="flex items-center gap-3 text-sm"><span className="tabular w-5 text-slate-400">{i + 1}</span><Avatar student={s.id} name={s.fullName} size="xs" /><span className="flex-1 truncate font-semibold text-charcoal-900">{s.fullName}</span><span className="tabular text-slate-600">{s.subacCount} · {s.subacAvg}</span></li>
                    ))}</ol>
                  </Card>
                  <Card title={t('er.subac.weakest')}>
                    <ol className="space-y-1.5">{weakest.map((s, i) => (
                      <li key={s.id} className="flex items-center gap-3 text-sm"><span className="tabular w-5 text-slate-400">{i + 1}</span><Avatar student={s.id} name={s.fullName} size="xs" /><span className="flex-1 truncate font-semibold text-charcoal-900">{s.fullName}</span><span className="tabular font-semibold text-red-600">{s.subacMistakes} · {s.subacAvg}</span></li>
                    ))}</ol>
                  </Card>
                </div>
                <Card title={t('er.subac.results')} padded={false}>
                  <TableWrap>
                    <table className="min-w-full divide-y divide-slate-100">
                      <thead className="bg-slate-50/70"><tr>{subHead.map((h, i) => <th key={i} className={`${th} ${i >= 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {subBody.map((row, i) => (
                          <tr key={i} className="hover:bg-cream-50">{row.map((c, j) => <td key={j} className={`${td} ${j >= 5 ? 'tabular text-right' : ''} ${j === 5 && Number(c) >= 3 ? 'font-semibold text-red-600' : ''}`}>{c}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  </TableWrap>
                </Card>
              </>
            )
          )}
        </div>
      )}
    </div>
  )
}
