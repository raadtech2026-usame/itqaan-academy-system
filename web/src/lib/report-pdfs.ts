import { api } from './api'
import type { AppSettings } from './auth'
import { ageFrom, date, money, periodLabel, shortDate, todayISO } from './format'
import { rangeText, subacRangeText, type EntryOut, type Progress } from './hifdh'
import type { Lang, TKey } from './i18n'
import { PdfReport, type Cell } from './pdf'
import { loadPhotos, photoForPrint } from './photos'

/**
 * What each report puts on paper. A report holds only the part that was chosen: the key figures, a graph, and one
 * table with the few columns that matter there (the class once at the top, not on every line). Excel has every column.
 */

// ───────────── What the server sends ─────────────

export interface Overview {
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
export interface AttRow { id: number; admission_no: string; full_name: string; class_name: string; days: number; present: number; absent: number; late: number; excused: number; rate: number | null }
export interface BalRow { id: number; admission_no: string; full_name: string; class_name: string; guardian_name: string; guardian_phone: string; open_invoices: number; balance: number; oldest_due: string | null }
export interface PayRow { student_id: number; receipt_no: string; paid_on: string; amount: number; method: string; reference: string | null; invoice_no: string; period: string; full_name: string; admission_no: string; class_name: string; received_by: string | null }
export interface RosterRow {
  id: number
  admission_no: string; full_name: string; gender: string; date_of_birth: string | null; class_name: string
  guardian_name?: string; guardian_relation?: string; guardian_phone?: string; pickup_name?: string | null; pickup_relation?: string | null; pickup_phone?: string | null
  emergency_contact_name?: string | null; emergency_contact_phone?: string | null
  quran_level: string | null; current_surahs: string | null; can_read_quran: boolean | null; temperament: string[]; consent_media: boolean
  bus_enabled?: boolean; food_enabled?: boolean; total_amount?: number
}
export interface HealthRow { id: number; admission_no: string; full_name: string; class_name: string; guardian_name: string; guardian_phone: string; medical_notes: string | null; regular_medication: string | null; things_to_avoid: string | null; allergies: string | null }
export interface EduStudent {
  id: number; fullName: string; admissionNo: string; classId: number; className: string; groupId: number | null; groupName: string | null
  hasPlan: boolean; status: Progress['status']; juz: number; overallPercent: number; lines: number
  expected: { min: number; max: number } | null; gapLines: number
  level: { name: string; percent: number; juzFrom: number; juzTo: number } | null; quota: { min: number; max: number } | null
  periodLines: number; scheduledDays: number; sabaqDone: number; sabaqMissed: number; murajacaDone: number; murajacaMissed: number
  absentDays: number; examCount: number; examAvg: number | null; examBest: number | null
  subacCount: number; subacMistakes: number; subacAvg: number | null
}
export interface EduSubac {
  sessionId: number; date: string; juzFrom: number; juzTo: number; surahFrom: number | null; surahTo: number | null; className: string; groupName: string | null
  studentId: number; fullName: string; mistakes: number; points: number; rank: number; participants: number
}
export interface EduSummary { class: string; group: string; members: number; levels: string; levelPct: number | null; overall: number | null; period: number; onTrack: number; behind: number; exam: number | null }
export type EduView = 'summary' | 'students' | 'subac'
interface HifdhDetail {
  progress: Progress
  series: { date: string; actual: number; expMin: number; expMax: number }[]
  entries: (EntryOut & { date: string; kind: 'sabaq' | 'murajaca' })[]
  exams: { date: string; score: number; scope: string | null }[]
}

export interface Ctx {
  app: AppSettings | null
  t: (key: TKey, vars?: Record<string, string | number>) => string
  lang: Lang
  /** The chosen class, when there is one. */
  className?: string
  from: string
  to: string
}

const pct = (n: number | null | undefined) => (n === null || n === undefined ? '-' : `${n}%`)
const bar = (n: number | null | undefined): Cell => (n === null || n === undefined ? null : { bar: n / 100, text: `${n}%` })
const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)
const join = (...x: (string | null | undefined | false)[]) => x.filter(Boolean).join('  |  ')
const cur = (c: Ctx) => c.app?.currency ?? 'USD'
/** Money beside a chart, without the .00. */
const axis = (c: Ctx) => (n: number) => money(n, cur(c)).replace(/\.00$/, '')
const range = (c: Ctx) => `${date(c.from, c.lang)} - ${date(c.to, c.lang)}`

/** The class: under each name when the report mixes classes, otherwise once, at the top. */
function classes(rows: { class_name: string | null }[], c: Ctx) {
  const names = [...new Set(rows.map((r) => r.class_name).filter((x): x is string => !!x))]
  return { mixed: names.length > 1, names, top: c.className ?? (names.length === 1 ? names[0] : undefined) }
}
const nameCell = (name: string, ...sub: (string | null | undefined | false)[]): Cell => ({ text: name, sub: sub.filter(Boolean).join(' · ') })

// ───────────── Attendance ─────────────

export async function attendancePdf(c: Ctx, rows: AttRow[]) {
  const { t } = c
  const k = classes(rows, c)
  const sum = (f: 'days' | 'present' | 'late' | 'absent' | 'excused') => rows.reduce((a, r) => a + r[f], 0)
  const rate = sum('days') ? Math.round(((sum('present') + sum('late')) / sum('days')) * 1000) / 10 : null
  const r = await PdfReport.create({ app: c.app, title: t('reports.attendance'), subtitle: join(range(c), k.top) })
  r.kpis([
    { label: t('att.rate'), value: pct(rate) },
    { label: t('nav.students'), value: String(rows.length) },
    { label: t('att.absent'), value: String(sum('absent')) },
    { label: t('att.late'), value: String(sum('late')) },
  ])
  r.split((['present', 'late', 'absent', 'excused'] as const).map((x) => ({ label: t(`att.${x}`), value: sum(x) })))
  if (k.mixed) {
    r.section(t('rp.byClass'))
    r.bars(k.names.map((name) => {
      const of = rows.filter((x) => x.class_name === name)
      const days = of.reduce((a, x) => a + x.days, 0)
      const share = days ? of.reduce((a, x) => a + x.present + x.late, 0) / days : 0
      return { label: name, value: days ? `${Math.round(share * 1000) / 10}%` : '-', share }
    }))
  }
  r.section(t('nav.students'))
  const ids = rows.map((x) => x.id)
  await r.loadFaces(ids)
  r.table(
    [t('er.student'), t('att.present'), t('att.late'), t('att.absent'), t('att.excused'), t('att.rate')],
    rows.map((x) => [nameCell(x.full_name, x.admission_no, k.mixed && x.class_name), x.present, x.late, x.absent, x.excused, bar(x.rate)]),
    { align: ['left', 'right', 'right', 'right', 'right', 'left'], students: ids },
  )
  return r
}

// ───────────── Money ─────────────

export async function paymentsPdf(c: Ctx, rows: PayRow[], total: number) {
  const { t, lang } = c
  const k = classes(rows, c)
  const m = (n: number) => money(n, cur(c))
  const by = (key: (r: PayRow) => string) => {
    const out = new Map<string, number>()
    for (const x of rows) out.set(key(x), (out.get(key(x)) ?? 0) + x.amount)
    return [...out]
  }
  const r = await PdfReport.create({ app: c.app, title: t('reports.payments'), subtitle: join(range(c), k.top) })
  r.kpis([
    { label: t('common.total'), value: m(total) },
    { label: t('reports.receipts'), value: String(rows.length) },
    { label: t('nav.students'), value: String(new Set(rows.map((x) => x.student_id)).size) },
  ], 3)
  const days = by((x) => x.paid_on.slice(0, 10))
  const time = days.length <= 31 ? days.map(([d, v]) => ({ label: shortDate(d, lang), value: v })) : by((x) => x.paid_on.slice(0, 7)).map(([d, v]) => ({ label: periodLabel(d, lang), value: v }))
  if (time.length > 1) {
    r.section(t('rp.overTime'), 72)
    r.columns(time, axis(c))
  }
  r.section(t('reports.byMethod'))
  r.bars(by((x) => x.method).sort((a, b) => b[1] - a[1]).map(([x, v]) => ({ label: t(`fees.method.${x}` as TKey), value: m(v), share: total ? v / total : 0 })))
  r.section(t('reports.receipts'))
  const ids = rows.map((x) => x.student_id)
  await r.loadFaces(ids)
  r.table(
    [t('er.student'), t('common.date'), t('fees.receipt'), t('enroll.method'), t('fees.amount')],
    rows.map((x) => [nameCell(x.full_name, x.admission_no, k.mixed && x.class_name), date(x.paid_on, lang), x.receipt_no, x.reference ? { text: t(`fees.method.${x.method}` as TKey), sub: x.reference } : t(`fees.method.${x.method}` as TKey), m(x.amount)]),
    { align: ['left', 'left', 'left', 'left', 'right'], foot: [t('common.total'), '', '', '', m(total)], students: ids },
  )
  return r
}

export async function balancesPdf(c: Ctx, rows: BalRow[], total: number) {
  const { t, lang } = c
  const k = classes(rows, c)
  const m = (n: number) => money(n, cur(c))
  const r = await PdfReport.create({ app: c.app, title: t('reports.balances'), subtitle: join(date(todayISO(), lang), k.top) })
  r.kpis([
    { label: t('reports.totalOutstanding'), value: m(total) },
    { label: t('nav.students'), value: String(rows.length) },
    { label: t('reports.openInvoices'), value: String(rows.reduce((a, x) => a + x.open_invoices, 0)) },
  ], 3)
  if (k.mixed) {
    const per = k.names.map((name) => ({ name, v: rows.filter((x) => x.class_name === name).reduce((a, x) => a + x.balance, 0) })).sort((a, b) => b.v - a.v)
    r.section(t('rp.byClass'))
    r.bars(per.map((x) => ({ label: x.name, value: m(x.v), share: total ? x.v / total : 0 })))
  }
  r.section(t('nav.students'))
  const ids = rows.map((x) => x.id)
  await r.loadFaces(ids)
  r.table(
    [t('er.student'), t('students.guardian'), t('reports.openInvoices'), t('reports.oldestDue'), t('fees.balance')],
    rows.map((x) => [nameCell(x.full_name, x.admission_no, k.mixed && x.class_name), nameCell(x.guardian_name, x.guardian_phone), x.open_invoices, date(x.oldest_due, lang), m(x.balance)]),
    { align: ['left', 'left', 'right', 'left', 'right'], foot: [t('common.total'), '', '', '', m(total)], students: ids },
  )
  return r
}

// ───────────── Class list and health ─────────────

export async function rosterPdf(c: Ctx, rows: RosterRow[], hidden: readonly string[]) {
  const { t, lang } = c
  const k = classes(rows, c)
  const boys = rows.filter((x) => x.gender === 'male').length
  const r = await PdfReport.create({ app: c.app, title: t('reports.roster'), subtitle: join(k.top, date(todayISO(), lang)) })
  r.kpis([
    { label: t('nav.students'), value: String(rows.length) },
    { label: t('students.male'), value: String(boys) },
    { label: t('students.female'), value: String(rows.length - boys) },
    ...(k.mixed ? [{ label: t('nav.classes'), value: String(k.names.length) }] : []),
  ])
  await r.loadFaces(rows.map((x) => x.id))
  const learning = !hidden.includes('learning')
  for (const name of k.mixed ? k.names : [null]) {
    const list = name ? rows.filter((x) => x.class_name === name) : rows
    if (name) r.section(`${name} (${list.length})`)
    r.table(
      [t('er.student'), t('students.age'), t('students.guardian'), t('rp.pickup'), t('rp.quran'), t('students.monthlyFee')],
      list.map((x) => [
        nameCell(x.full_name, x.admission_no),
        ageFrom(x.date_of_birth),
        x.guardian_name ? nameCell(x.guardian_name, x.guardian_phone) : null,
        !hidden.includes('pickup') && x.pickup_name ? nameCell(x.pickup_name, x.pickup_phone) : null,
        learning ? x.quran_level : null,
        x.total_amount === undefined ? null : { text: money(x.total_amount, cur(c)), sub: [x.bus_enabled && t('rp.bus'), x.food_enabled && t('rp.food')].filter(Boolean).join(', ') },
      ]),
      { align: ['left', 'right', 'left', 'left', 'left', 'right'], students: list.map((x) => x.id) },
    )
  }
  return r
}

export async function healthPdf(c: Ctx, rows: HealthRow[]) {
  const { t, lang } = c
  const k = classes(rows, c)
  const n = (f: 'medical_notes' | 'allergies' | 'regular_medication' | 'things_to_avoid') => String(rows.filter((x) => x[f]).length)
  const r = await PdfReport.create({ app: c.app, title: t('reports.health'), subtitle: join(k.top, date(todayISO(), lang)) })
  r.kpis([
    { label: t('nav.students'), value: String(rows.length) },
    { label: t('rp.illness'), value: n('medical_notes') },
    { label: t('rp.allergies'), value: n('allergies') },
    { label: t('rp.medication'), value: n('regular_medication') },
  ])
  const ids = rows.map((x) => x.id)
  await r.loadFaces(ids)
  r.table(
    [t('er.student'), t('students.guardian'), t('rp.illness'), t('rp.allergies'), t('rp.medication'), t('rp.avoid')],
    rows.map((x) => [nameCell(x.full_name, x.admission_no, k.mixed && x.class_name), nameCell(x.guardian_name, x.guardian_phone), x.medical_notes, x.allergies, x.regular_medication, x.things_to_avoid]),
    { students: ids },
  )
  return r
}

// ───────────── Education ─────────────

const STATUSES = ['ahead', 'on_track', 'behind', 'new', 'complete', 'no_plan'] as const

export async function educationPdf(c: Ctx, d: { view: EduView; students: EduStudent[]; subac: EduSubac[]; summary: EduSummary[]; groupName?: string; one: EduStudent | null }) {
  const { t, lang } = c
  if (d.one) return studentPdf(c, d.one, d.subac, d.view === 'subac')
  const k = classes(d.students.map((s) => ({ class_name: s.className })), c)
  const started = d.students.filter((s) => s.hasPlan)
  const r = await PdfReport.create({ app: c.app, title: `${t('reports.education')} - ${t(`er.view.${d.view}`)}`, subtitle: join(range(c), k.top, d.groupName) })

  if (d.view === 'subac') {
    subacPart(r, c, d.subac, false)
    if (d.subac.length) {
      const per = d.students.filter((s) => s.subacCount > 0).sort((a, b) => a.subacAvg! - b.subacAvg! || a.fullName.localeCompare(b.fullName))
      const ids = per.map((s) => s.id)
      await r.loadFaces(ids)
      r.section(t('nav.students'))
      r.table(
        [t('er.student'), t('rp.times'), t('er.col.mistakes'), t('rp.avgMistakes')],
        per.map((s) => [nameCell(s.fullName, s.admissionNo, k.mixed && s.className), s.subacCount, s.subacMistakes, s.subacAvg]),
        { align: ['left', 'right', 'right', 'right'], students: ids },
      )
      r.section(t('er.subac.results'))
      r.table(
        [t('common.date'), t('er.student'), t('er.col.subacRange'), t('er.col.mistakes'), t('er.col.points'), t('er.col.rank')],
        d.subac.map((x) => [date(x.date, lang), x.fullName, subacRangeText(x, (n) => `Juz ${n}`), x.mistakes, x.points, `${x.rank}/${x.participants}`]),
        { align: ['left', 'left', 'left', 'right', 'right', 'right'] },
      )
    }
    return r
  }

  r.kpis([
    { label: t('er.kpi.students'), value: String(d.students.length) },
    { label: t('er.kpi.good'), value: String(started.filter((s) => s.status === 'on_track' || s.status === 'ahead').length) },
    { label: t('er.kpi.behind'), value: String(started.filter((s) => s.status === 'behind').length) },
    { label: t('er.kpi.lines'), value: String(d.students.reduce((a, s) => a + s.periodLines, 0)) },
  ])
  r.split(STATUSES.map((x) => ({ label: t(`hif.status.${x}`), value: d.students.filter((s) => s.status === x).length })))

  if (d.view === 'summary') {
    const one = d.summary.length === 1
    if (!one && d.summary.some((s) => s.period)) {
      const most = Math.max(...d.summary.map((s) => s.period))
      r.section(t('er.kpi.lines'))
      r.bars(d.summary.map((s) => ({ label: s.group && d.summary.some((x) => x !== s && x.class === s.class) ? `${s.class} - ${s.group}` : s.class, value: String(s.period), share: s.period / most })))
    }
    r.section(t('er.summary.title'))
    r.table(
      [t('common.class'), t('er.col.level'), t('er.col.members'), t('er.col.onTrack'), t('er.col.behind'), t('er.col.exam'), t('er.col.overall')],
      d.summary.map((s) => [nameCell(s.class, s.group), s.levels, s.members, s.onTrack, s.behind, s.exam, bar(s.overall)]),
      { align: ['left', 'left', 'right', 'right', 'right', 'right', 'left'] },
    )
    return r
  }

  const levels = d.students.some((s) => s.level)
  const tally = (done: number, missed: number) => (done + missed ? `${done} / ${done + missed}` : null)
  await r.loadFaces(d.students.map((s) => s.id))
  for (const name of k.mixed ? k.names : [null]) {
    const list = name ? d.students.filter((s) => s.className === name) : d.students
    r.section(name ? `${name} (${list.length})` : t('nav.students'))
    r.table(
      [t('er.student'), levels ? t('er.col.levelPct') : t('er.col.overall'), t('rp.lines'), t('hif.sabaqShort'), t('hif.murajaca'), t('rp.exam'), t('att.absent'), t('common.status')],
      list.map((s) => [
        nameCell(s.fullName, s.admissionNo, s.level?.name ?? (s.hasPlan && `Juz ${s.juz}`), !d.groupName && s.groupName),
        bar(levels ? s.level?.percent : s.hasPlan ? s.overallPercent : null),
        s.periodLines || null, tally(s.sabaqDone, s.sabaqMissed), tally(s.murajacaDone, s.murajacaMissed), s.examAvg, s.absentDays || null,
        t(`hif.status.${s.status}`),
      ]),
      { align: ['left', 'left', 'right', 'right', 'right', 'right', 'right', 'left'], students: list.map((s) => s.id) },
    )
  }
  if (d.students.some((s) => s.sabaqDone + s.sabaqMissed + s.murajacaDone + s.murajacaMissed)) r.paragraph(t('rp.tallyNote'), 7.5)
  return r
}

function subacPart(r: PdfReport, c: Ctx, subac: EduSubac[], heading: boolean) {
  const { t, lang } = c
  if (heading) r.section(t('er.view.subac'))
  if (!subac.length) return r.paragraph(t('er.subac.empty'))
  const days = [...new Set(subac.map((x) => x.date))].sort()
  r.kpis([
    { label: t('rp.times'), value: String(subac.length) },
    { label: t('rp.avgMistakes'), value: String(mean(subac.map((x) => x.mistakes))) },
    { label: t('sb.noMistakes'), value: String(subac.filter((x) => !x.mistakes).length) },
  ], 3)
  if (days.length > 1) {
    r.section(t('rp.mistakesByDay'), 72)
    r.columns(days.slice(-31).map((d) => ({ label: shortDate(d, lang), value: mean(subac.filter((x) => x.date === d).map((x) => x.mistakes))! })))
  }
}

/** One child: who it is, how far they are, the graph, and what was recited in the period. */
async function studentPdf(c: Ctx, s: EduStudent, subac: EduSubac[], subacOnly: boolean) {
  const { t, lang } = c
  await loadPhotos(60_000)
  const [photo, h] = await Promise.all([photoForPrint(s.id), subacOnly ? null : api.get<HifdhDetail>(`/hifdh/student/${s.id}`)])
  const r = await PdfReport.create({ app: c.app, title: subacOnly ? `${t('rp.student')} - ${t('er.view.subac')}` : t('rp.student'), subtitle: range(c), footerNote: `${s.fullName} ${s.admissionNo}` })
  r.person(photo, s.fullName, join(s.admissionNo, s.className, s.groupName), t(`hif.status.${s.status}`))
  const results = () => {
    if (subac.length) {
      r.table(
        [t('common.date'), t('er.col.subacRange'), t('er.col.mistakes'), t('er.col.points'), t('er.col.rank')],
        subac.map((x) => [date(x.date, lang), subacRangeText(x, (n) => `Juz ${n}`), x.mistakes, x.points, `${x.rank}/${x.participants}`]),
        { align: ['left', 'left', 'right', 'right', 'right'] },
      )
    }
  }
  if (!h) {
    subacPart(r, c, subac, false)
    results()
    return r
  }

  const p = h.progress
  r.kpis([
    { label: t('er.kpi.lines'), value: String(s.periodLines) },
    { label: t('rp.perDay'), value: p.average === null ? '-' : String(p.average), note: `${t('hif.expected')}: ${p.pace.min === p.pace.max ? p.pace.min : `${p.pace.min}-${p.pace.max}`}` },
    { label: t('er.col.exam'), value: s.examAvg === null ? '-' : String(s.examAvg) },
    { label: t('er.col.absent'), value: String(s.absentDays) },
  ])
  const share = (label: string, done: number, missed: number) => (done + missed ? [{ label, value: `${done} / ${done + missed}`, share: done / (done + missed) }] : [])
  r.section(t('hif.progress'))
  r.bars([
    ...(s.level ? [{ label: s.level.name, value: `${s.level.percent}%`, share: s.level.percent / 100 }] : []),
    { label: t('rp.quran'), value: `${s.overallPercent}%`, share: s.overallPercent / 100 },
    ...share(t('rp.lessons'), s.sabaqDone, s.sabaqMissed),
    ...share(t('rp.revisions'), s.murajacaDone, s.murajacaMissed),
  ])
  if (h.series.length > 1) {
    r.section(t('hif.chart'), 72)
    r.line(h.series.map((x) => ({ label: shortDate(x.date, lang), value: x.actual, lo: x.expMin, hi: x.expMax })), { legend: [t('hif.actual'), t('hif.expected')] })
  }
  const inRange = (d: string) => d >= c.from && d <= c.to
  const days = new Map<string, { sabaq?: EntryOut; murajaca?: EntryOut }>()
  for (const e of h.entries.filter((x) => inRange(x.date))) days.set(e.date, { ...days.get(e.date), [e.kind]: e })
  if (days.size) {
    const cell = (e?: EntryOut): Cell => !e ? null : e.result === 'not_done' ? t('hif.result.not_done') : { text: e.surahFrom ? rangeText(e) : t('hif.nLines', { n: e.lines }), sub: [e.surahFrom && t('hif.nLines', { n: e.lines }), t(`hif.result.${e.result}`)].filter(Boolean).join(' · ') }
    r.section(t('rp.recited'))
    r.table([t('common.date'), t('hif.sabaqShort'), t('hif.murajaca')], [...days].map(([d, e]) => [date(d, lang), cell(e.sabaq), cell(e.murajaca)]))
  }
  if (subac.length) {
    r.section(t('er.subac.results'))
    results()
  }
  const exams = h.exams.filter((x) => inRange(x.date))
  if (exams.length) {
    r.section(t('wk.examTitle'))
    r.table([t('common.date'), t('rp.scope'), t('er.col.points')], exams.map((x) => [date(x.date, lang), x.scope, { bar: x.score / 100, text: String(x.score) }]))
  }
  return r
}

// ───────────── Overview ─────────────

export async function overviewPdf(c: Ctx, o: Overview, position: (p: string) => string) {
  const { t, lang } = c
  const off = c.app?.hiddenSections ?? []
  const m = (n: number) => money(n, cur(c))
  const { students: s, attendance: a, finance: f } = o
  const r = await PdfReport.create({ app: c.app, title: t('reports.overview'), subtitle: join(range(c), c.className) })

  r.section(t('reports.sec.enrollment'))
  r.kpis([
    { label: t('dash.kpi.students'), value: String(s.active), note: `${t('reports.boysGirls')}: ${s.boys} / ${s.girls}` },
    { label: t('reports.newInRange'), value: String(s.new_in_range) },
    { label: t('reports.busUsers'), value: String(s.bus) },
    { label: t('reports.foodUsers'), value: String(s.food) },
    ...(off.includes('consent') ? [] : [{ label: t('reports.mediaConsent'), value: String(s.media_consent) }]),
    ...(off.includes('health') ? [] : [{ label: t('reports.healthAlerts'), value: String(s.health_alerts) }]),
    ...(off.includes('learning') ? [] : [{ label: t('reports.canReadQuran'), value: String(s.can_read_quran) }]),
    { label: `${t('students.status.withdrawn')} / ${t('students.status.graduated')}`, value: `${s.withdrawn} / ${s.graduated}` },
  ])
  // Each class on one line, with its attendance and its money, instead of once in every part.
  const att = new Map(a.byClass.map((x) => [x.name, x]))
  const fin = new Map(f.byClass.map((x) => [x.name, x]))
  r.table(
    [t('common.class'), t('nav.students'), t('reports.sec.attendance'), t('reports.billed'), t('dash.collected'), t('dash.outstanding')],
    s.byClass.map((x) => {
      const y = fin.get(x.name)
      return [nameCell(x.name, x.teachers), x.students, bar(att.get(x.name)?.rate), y ? m(y.billed) : null, y ? m(y.collected) : null, y ? m(y.outstanding) : null]
    }),
    {
      align: ['left', 'right', 'left', 'right', 'right', 'right'],
      foot: [t('common.total'), s.byClass.reduce((n, x) => n + x.students, 0), '', ...(['billed', 'collected', 'outstanding'] as const).map((key) => m(f.byClass.reduce((n, x) => n + x[key], 0)))],
    },
  )
  if (s.ages.length > 1) {
    r.section(t('reports.ages'), 72)
    r.columns(s.ages.map((x) => ({ label: x.age === 'unknown' ? '-' : x.age, value: x.n })), whole)
  }

  r.section(t('reports.sec.attendance'), a.trend.length > 1 ? 94 : 48)
  r.kpis([
    { label: t('att.rate'), value: pct(a.rate), note: `${a.days} ${t('reports.schoolDays').toLowerCase()}` },
    { label: t('att.present'), value: String(a.present) },
    { label: t('att.late'), value: String(a.late) },
    { label: t('att.absent'), value: String(a.absent), note: `${t('att.excused')}: ${a.excused}` },
  ])
  r.line(a.trend.filter((x) => x.rate !== null).map((x) => ({ label: shortDate(x.date, lang), value: x.rate! })), { max: 100, fmt: (n) => `${n}%` })
  if (a.absentees.length) {
    const ids = a.absentees.map((x) => x.id)
    await r.loadFaces(ids)
    r.section(t('reports.absentees'))
    r.table([t('er.student'), t('common.phone'), t('att.absent')], a.absentees.map((x) => [nameCell(x.full_name, x.admission_no, !c.className && x.class_name), x.guardian_phone, x.absences]), { align: ['left', 'left', 'right'], students: ids })
  }

  r.section(t('reports.sec.finance'))
  r.kpis([
    { label: t('reports.billed'), value: m(f.billed), note: `${f.invoices} ${t('students.invoices').toLowerCase()}` },
    { label: t('dash.collected'), value: m(f.collected_on_invoices), note: `${t('fees.collectionRate')}: ${pct(f.collectionRate)}` },
    { label: t('reports.received'), value: m(f.received_in_range) },
    { label: t('reports.outstandingAll'), value: m(f.outstanding_all) },
  ])
  r.split((['paid', 'partial', 'unpaid'] as const).map((x) => ({ label: t(`fees.status.${x}`), value: f[x] })))
  if (f.collectedByMonth.length > 1) {
    r.section(t('rp.overTime'), 72)
    r.columns(f.collectedByMonth.map((x) => ({ label: periodLabel(x.month, lang), value: x.amount })), axis(c))
  }
  const got = f.methods.reduce((n, x) => n + x.amount, 0)
  if (got) {
    r.section(t('reports.byMethod'))
    r.bars(f.methods.map((x) => ({ label: t(`fees.method.${x.method}` as TKey), value: m(x.amount), share: x.amount / got })))
  }
  const owed = f.aging.not_due + f.aging.d1_30 + f.aging.d31_60 + f.aging.d60_plus
  if (owed) {
    r.section(t('reports.aging'))
    r.bars(([['reports.notDue', f.aging.not_due], ['reports.d1_30', f.aging.d1_30], ['reports.d31_60', f.aging.d31_60], ['reports.d60', f.aging.d60_plus]] as [TKey, number][]).map(([k, v]) => ({ label: t(k), value: m(v), share: v / owed })))
  }

  if (o.staff.length) {
    r.section(t('reports.sec.staff'))
    r.table([t('common.name'), t('teachers.classes'), t('nav.students'), t('reports.marksRecorded')], o.staff.map((x) => [nameCell(x.full_name, position(x.position)), x.classes, x.students || null, x.marks_recorded || null]), { align: ['left', 'left', 'right', 'right'] })
  }
  return r
}

/** Counts of children have no halves. */
const whole = (n: number) => (Number.isInteger(n) ? String(n) : '')
