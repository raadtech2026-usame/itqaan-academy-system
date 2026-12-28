import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileText,
  GraduationCap,
  Info,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Avatar, Badge, Button, Card, ErrorState, Skeleton } from '../components/ui'
import { useAuth } from '../lib/auth'
import { money, moneyShort, periodLabel, relativeTime, shortDate } from '../lib/format'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'

import { SERIES, STATUS_COLORS } from '../lib/colors'

const GRID = '#ece7df'
const AXIS = '#94a3b8'

interface Summary {
  today: string
  period: string
  isWorkingDay: boolean
  students: { active: number; boys: number; girls: number; new_this_month: number; demo: number; byClass: { id: number; name: string; capacity: number | null; students: number }[] } | null
  attendance: {
    today: { marked: number; present: number; late: number; absent: number; excused: number; expected: number; rate: number | null; classesMarked: number; classesTotal: number }
    classes: { id: number; name: string; students: number; marked: number; teachers: string }[]
    trend: { date: string; marked: number; present: number; late: number; absent: number; excused: number; rate: number | null }[]
  } | null
  fees: {
    period: string
    expected: number
    collected: number
    outstanding: number
    invoices: number
    paid: number
    rate: number | null
    months: { period: string; expected: number; collected: number }[]
    components: { item_type: string; amount: number }[]
    overdue: { invoices: number; amount: number; students: number }
  } | null
  profit: { income: number; expenses: number; net: number } | null
  teachers: { active: number; assigned: number; active_week: number } | null
  recentPayments: { id: number; receipt_no: string; amount: number; method: string; paid_on: string; student_name: string; student_id: number }[] | null
  activity: { id: number; action: string; summary: string; created_at: string; user_name: string | null }[] | null
}

function Kpi({ icon: Icon, label, value, hint, tone, meter, to }: {
  icon: LucideIcon
  label: string
  value: ReactNode
  hint?: ReactNode
  tone: 'burgundy' | 'green' | 'amber' | 'blue'
  meter?: number | null
  to?: string
}) {
  const tones = {
    burgundy: 'bg-burgundy-50 text-burgundy-800 border-burgundy-100',
    green: 'bg-sage-50 text-sage-700 border-sage-100',
    amber: 'bg-amberGold-50 text-amberGold-700 border-amberGold-100',
    blue: 'bg-blue-50 text-blue-700 border-blue-100',
  }
  const bar = { burgundy: 'bg-burgundy-600', green: 'bg-sage-500', amber: 'bg-amberGold-600', blue: 'bg-blue-500' }
  const body = (
    <div className="card group h-full p-5 transition hover:-translate-y-0.5 hover:shadow-card">
      <div className="flex items-start justify-between">
        <span className="text-[13px] font-semibold text-slate-500">{label}</span>
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl border ${tones[tone]}`}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <div className="tabular mt-2 font-heading text-[2rem] font-bold leading-none text-charcoal-900">{value}</div>
      {meter !== undefined && meter !== null && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" role="meter" aria-valuenow={meter} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full rounded-full ${bar[tone]}`} style={{ width: `${Math.min(100, Math.max(0, meter))}%` }} />
        </div>
      )}
      {hint && <div className="mt-2.5 text-xs text-slate-500">{hint}</div>}
    </div>
  )
  return to ? <Link to={to} className="block h-full">{body}</Link> : body
}

function ChartTooltip({ active, payload, label, formatter, labelFormatter }: {
  active?: boolean
  payload?: { name: string; value: number; color: string; dataKey: string }[]
  label?: string
  formatter: (v: number, key: string) => string
  labelFormatter?: (l: string) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-elevated">
      <div className="mb-1 font-semibold text-charcoal-900">{labelFormatter ? labelFormatter(label ?? '') : label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-slate-600">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="tabular ml-auto pl-3 font-semibold text-charcoal-900">{formatter(p.value, p.dataKey)}</span>
        </div>
      ))}
    </div>
  )
}

function AttendanceBreakdown({ s }: { s: NonNullable<Summary['attendance']>['today'] }) {
  const { t } = useT()
  const parts = [
    { key: 'present', n: s.present, icon: CheckCircle2, label: t('att.present') },
    { key: 'late', n: s.late, icon: Clock3, label: t('att.late') },
    { key: 'absent', n: s.absent, icon: XCircle, label: t('att.absent') },
    { key: 'excused', n: s.excused, icon: Info, label: t('att.excused') },
  ] as const
  const unmarked = Math.max(0, s.expected - s.marked)
  const total = Math.max(1, s.expected)
  return (
    <div>
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-slate-100">
        {parts.map((p) =>
          p.n > 0 ? <div key={p.key} style={{ width: `${(p.n / total) * 100}%`, background: STATUS_COLORS[p.key] }} title={`${p.label}: ${p.n}`} /> : null,
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {parts.map((p) => (
          <div key={p.key} className="flex items-center gap-2 text-xs">
            <p.icon className="h-3.5 w-3.5" style={{ color: STATUS_COLORS[p.key] }} />
            <span className="text-slate-600">{p.label}</span>
            <span className="tabular ml-auto font-semibold text-charcoal-900 sm:ml-0">{p.n}</span>
          </div>
        ))}
        <div className="flex items-center gap-2 text-xs">
          <span className="h-3 w-3 rounded-full border-2 border-dashed border-slate-300" />
          <span className="text-slate-600">{t('att.unmarked')}</span>
          <span className="tabular ml-auto font-semibold text-charcoal-900 sm:ml-0">{unmarked}</span>
        </div>
      </div>
    </div>
  )
}

/** Home for administrators and managers: one card per open area. */
function SchoolDashboard() {
  const { t, lang } = useT()
  const { user, app, can } = useAuth()
  const { data, error, loading, reload } = useApi<Summary>('/dashboard/summary')
  const cur = app?.currency ?? 'USD'
  const hour = new Date().getHours()

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (loading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          <Skeleton className="h-80 xl:col-span-2" />
          <Skeleton className="h-80" />
        </div>
      </div>
    )
  }
  if (!data) return null
  // Only the areas open to this person come back from the server; the rest are null and get no card.
  const { students, attendance, fees: f, profit, teachers, recentPayments, activity } = data
  const a = attendance?.today
  const nothing = !students && !attendance && !f && !profit && !teachers && !activity
  const compLabel: Record<string, string> = {
    tuition: t('enroll.tuition'),
    bus: t('enroll.bus'),
    food: t('enroll.food'),
    discount: t('enroll.discount'),
    adjustment: t('enroll.adjustment'),
    registration: t('enroll.registration'),
  }
  const compColor: Record<string, string> = { tuition: SERIES.s1, bus: SERIES.s2, food: SERIES.s3 }
  const positives = (f?.components ?? []).filter((c) => c.amount > 0).sort((x, y) => ['tuition', 'bus', 'food'].indexOf(x.item_type) - ['tuition', 'bus', 'food'].indexOf(y.item_type))
  const compTotal = positives.reduce((s, c) => s + c.amount, 0) || 1
  const reductions = (f?.components ?? []).filter((c) => c.amount < 0).reduce((s, c) => s + c.amount, 0)
  const maxClass = Math.max(1, ...(students?.byClass ?? []).map((c) => Math.max(c.students, c.capacity ?? 0)))
  // Skip months before the first invoice ever issued (a new school has no history yet).
  const months = f?.months ?? []
  const firstBilled = months.findIndex((m) => m.expected > 0)
  const feeMonths = firstBilled > 0 ? months.slice(firstBilled) : months

  return (
    <div className="space-y-6">
      {/* Greeting + quick actions */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="animate-fade-up">
          <h1 className="font-heading text-2xl font-bold text-charcoal-900 sm:text-3xl">
            {t(hour < 12 ? 'dash.greeting.morning' : 'dash.greeting.afternoon')}, {user?.fullName.split(' ')[0]} 👋
          </h1>
          <p className="mt-1 text-sm text-slate-500">{t('dash.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('students.write') && <Link to="/enroll"><Button icon={<UserPlus className="h-4 w-4" />}>{t('dash.quick.enroll')}</Button></Link>}
          {can('attendance.write') && <Link to="/attendance"><Button variant="secondary" icon={<ClipboardCheck className="h-4 w-4" />}>{t('dash.quick.attendance')}</Button></Link>}
          {can('fees.write') && <Link to="/fees?action=pay"><Button variant="secondary" icon={<Wallet className="h-4 w-4" />}>{t('dash.quick.payment')}</Button></Link>}
          {can('fees.write') && <Link to="/fees?action=generate"><Button variant="secondary" icon={<FileText className="h-4 w-4" />}>{t('dash.quick.invoices')}</Button></Link>}
        </div>
      </div>


      {nothing && <Card><div className="flex items-center gap-3 text-sm text-slate-600"><Info className="h-5 w-5 text-blue-600" /> {t('perm.nothing')}</div></Card>}

      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {students && <Kpi
          to="/students"
          icon={GraduationCap}
          tone="burgundy"
          label={t('dash.kpi.students')}
          value={students.active}
          hint={
            <span className="flex flex-wrap gap-x-3">
              <span>{t('dash.kpi.studentsHint', { n: students.new_this_month })}</span>
              <span>♂ {students.boys} · ♀ {students.girls}</span>
            </span>
          }
        />}
        {a && <Kpi
          to="/attendance"
          icon={CalendarCheck}
          tone="green"
          label={t('dash.kpi.attendance')}
          value={a.rate === null ? '—' : `${a.rate}%`}
          meter={a.rate}
          hint={
            !data.isWorkingDay && !a.marked
              ? t('dash.noSchool')
              : a.marked
                ? t('dash.kpi.attendanceHint', { marked: a.marked, expected: a.expected, classes: `${a.classesMarked}/${a.classesTotal}` })
                : t('dash.notMarked')
          }
        />}
        {f && <Kpi
          to="/fees"
          icon={Wallet}
          tone="amber"
          label={`${t('dash.kpi.fees')} · ${periodLabel(f.period, lang)}`}
          value={<span className="text-[1.65rem]">{money(f.collected, cur)}</span>}
          meter={f.rate}
          hint={
            <span>
              {t('dash.kpi.feesHint', { expected: money(f.expected, cur) })} · <strong className="text-charcoal-800">{f.rate ?? 0}%</strong>
            </span>
          }
        />}
        {teachers && <Kpi
          to="/staff"
          icon={UsersRound}
          tone="blue"
          label={t('dash.kpi.teachers')}
          value={teachers.active}
          hint={t('dash.kpi.teachersHint', { n: teachers.assigned })}
        />}
      </div>

      {/* Today's attendance + fees snapshot (a lone card takes the full width) */}
      <div className={`grid gap-4 ${attendance && f ? 'xl:grid-cols-3' : ''}`}>
        {attendance && a && <Card
          className={f ? 'xl:col-span-2' : ''}
          title={t('dash.classesToday')}
          subtitle={`${a.marked}/${a.expected}`}
          actions={<Link to="/attendance" className="text-xs font-semibold text-burgundy-800 hover:underline">{t(can('attendance.write') ? 'dash.quick.attendance' : 'common.view')} →</Link>}
        >
          <AttendanceBreakdown s={a} />
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {attendance.classes.map((c) => {
              const done = c.students > 0 && c.marked >= c.students
              const pct = c.students ? Math.round((c.marked / c.students) * 100) : 0
              return (
                <Link
                  key={c.id}
                  to={`/attendance?classId=${c.id}`}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-3 transition hover:border-burgundy-300 hover:bg-cream-50"
                >
                  {done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-sage-500" /> : <AlertCircle className="h-5 w-5 shrink-0 text-amberGold-600" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-charcoal-900">{c.name}</div>
                    <div className="truncate text-[11px] text-slate-500">{c.teachers || '—'}</div>
                  </div>
                  <span className="tabular text-xs font-semibold text-slate-600">{c.students ? `${pct}%` : '—'}</span>
                </Link>
              )
            })}
          </div>
        </Card>}

        {f && <Card title={`${t('nav.fees')} · ${periodLabel(f.period, lang)}`} actions={<Link to="/fees" className="text-xs font-semibold text-burgundy-800 hover:underline">{t('common.view')} →</Link>}>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">{t('dash.expected')}</dt><dd className="tabular font-semibold">{money(f.expected, cur)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">{t('dash.collected')}</dt><dd className="tabular font-semibold text-sage-700">{money(f.collected, cur)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">{t('dash.outstanding')}</dt><dd className="tabular font-semibold text-burgundy-700">{money(f.outstanding, cur)}</dd></div>
            {profit && <>
            <div className="flex justify-between border-t border-slate-100 pt-3"><dt className="text-slate-500">{t('dash.expensesMonth')}</dt><dd className="tabular font-semibold">{money(profit.expenses, cur)}</dd></div>
            <div className="flex justify-between">
              <dt className="font-semibold text-charcoal-900">{t('dash.netMonth')}</dt>
              <dd className={`tabular font-heading font-bold ${profit.net < 0 ? 'text-red-600' : 'text-sage-700'}`}>{money(profit.net, cur)}</dd>
            </div>
            </>}
          </dl>
          <div className="mt-4 rounded-xl border border-red-100 bg-red-50/60 p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-red-700">
              <span>{t('dash.overdue')}</span>
              <span className="tabular">{money(f.overdue.amount, cur)}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-red-600/80">{t('dash.overdueHint', { n: f.overdue.invoices, s: f.overdue.students })}</div>
          </div>
          <div className="mt-5">
            <div className="mb-2 text-xs font-semibold text-slate-500">{t('dash.chart.feeMix')}</div>
            <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-slate-100">
              {positives.map((c) => (
                <div key={c.item_type} style={{ width: `${(c.amount / compTotal) * 100}%`, background: compColor[c.item_type] ?? '#94a3b8' }} />
              ))}
            </div>
            <ul className="mt-3 space-y-1.5 text-xs">
              {positives.map((c) => (
                <li key={c.item_type} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: compColor[c.item_type] ?? '#94a3b8' }} />
                  <span className="text-slate-600">{compLabel[c.item_type] ?? c.item_type}</span>
                  <span className="tabular ml-auto font-semibold text-charcoal-900">{money(c.amount, cur)}</span>
                </li>
              ))}
              {reductions < 0 && (
                <li className="flex items-center gap-2 text-slate-500">
                  <span className="h-2.5 w-2.5 rounded-sm border border-slate-300" />
                  <span>{t('enroll.discount')}</span>
                  <span className="tabular ml-auto font-semibold">{money(reductions, cur)}</span>
                </li>
              )}
            </ul>
          </div>
        </Card>}
      </div>

      {/* Charts */}
      <div className={`grid gap-4 ${attendance && f ? 'xl:grid-cols-2' : ''}`}>
        {attendance && <Card title={t('dash.chart.attendance')} subtitle={t('dash.chart.attendanceSub')}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendance.trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="attFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={SERIES.s3} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={SERIES.s3} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="date" tickFormatter={(d) => shortDate(d, lang)} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} minTickGap={16} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ stroke: '#cbd5e1', strokeDasharray: '3 3' }}
                  content={<ChartTooltip formatter={(v) => (v === null ? '—' : `${v}%`)} labelFormatter={(l) => shortDate(l, lang)} />}
                />
                <Area type="monotone" dataKey="rate" name={t('att.rate')} stroke={SERIES.s3} strokeWidth={2} fill="url(#attFill)" connectNulls dot={{ r: 3, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 5 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>}

        {f && <Card title={t('dash.chart.fees')} subtitle={t('dash.chart.feesSub')}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={feeMonths} margin={{ top: 8, right: 8, left: -6, bottom: 0 }} barGap={2} barCategoryGap="24%">
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="period" tickFormatter={(p) => periodLabel(p, lang).split(' ')[0]} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => moneyShort(v, cur)} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(148,163,184,.08)' }} content={<ChartTooltip formatter={(v) => money(v, cur)} labelFormatter={(l) => periodLabel(l, lang)} />} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Bar dataKey="expected" name={t('dash.expected')} fill={SERIES.s1} radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="collected" name={t('dash.collected')} fill={SERIES.s3} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>}
      </div>

      <div className={`grid gap-4 ${students && recentPayments ? (activity ? 'xl:grid-cols-3' : 'xl:grid-cols-2') : ''}`}>
        {students && <Card title={t('dash.chart.classes')}>
          <ul className="space-y-3.5">
            {students.byClass.map((c) => (
              <li key={c.id}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-semibold text-charcoal-800">{c.name}</span>
                  <span className="tabular text-slate-500">
                    {c.students}
                    {c.capacity ? ` / ${c.capacity}` : ''}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-burgundy-600" style={{ width: `${(c.students / maxClass) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>}

        {recentPayments && <Card title={t('dash.recentPayments')} padded={false} actions={<Link to="/fees" className="text-xs font-semibold text-burgundy-800 hover:underline">{t('common.view')} →</Link>}>
          {recentPayments.length ? (
            <ul className="divide-y divide-slate-100">
              {recentPayments.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                  <Avatar student={p.student_id} name={p.student_name} size="sm" tone="sage" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/students/${p.student_id}`} className="block truncate text-sm font-semibold text-charcoal-900 hover:text-burgundy-800">
                      {p.student_name}
                    </Link>
                    <div className="text-[11px] text-slate-500">
                      {p.receipt_no} · {t(`fees.method.${p.method}` as never)} · {shortDate(p.paid_on, lang)}
                    </div>
                  </div>
                  <span className="tabular text-sm font-semibold text-sage-700">+{money(p.amount, cur)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-5 text-sm text-slate-500">{t('common.none')}</div>
          )}
        </Card>}

        {activity && <Card title={t('dash.activity')} padded={false}>
          <ul className="divide-y divide-slate-100">
            {activity.map((a2) => (
              <li key={a2.id} className="px-5 py-3">
                <div className="text-sm text-charcoal-800">{a2.summary}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {a2.user_name ?? '—'} · {relativeTime(a2.created_at, lang)}
                </div>
              </li>
            ))}
          </ul>
        </Card>}
      </div>
    </div>
  )
}

// ───────────── Teacher home ─────────────

interface TeacherSummary {
  today: string
  isWorkingDay: boolean
  classes: { id: number; name: string; level: string | null; room: string | null; hifdh_enabled: boolean; students: number; marked: number; present: number; absent: number; late: number; excused: number }[]
  trend: { date: string; rate: number | null; marked: number }[]
  frequentAbsence: { id: number; full_name: string; class_name: string; absences: number }[]
}

function TeacherDashboard() {
  const { t, lang } = useT()
  const { user, can } = useAuth()
  const hifdh = can('hifdh.read')
  const schedule = can('schedule.read')
  const attendance = can('attendance.read')
  const { data, error, loading, reload } = useApi<TeacherSummary>('/dashboard/teacher')
  const hour = new Date().getHours()

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (loading && !data) return <Skeleton className="h-64" />
  if (!data) return null

  return (
    <div className="space-y-6">
      <div className="animate-fade-up">
        <h1 className="font-heading text-2xl font-bold text-charcoal-900 sm:text-3xl">
          {t(hour < 12 ? 'dash.greeting.morning' : 'dash.greeting.afternoon')}, {user?.fullName.split(' ')[0]} 👋
        </h1>
        <p className="mt-1 text-sm text-slate-500">{data.isWorkingDay ? t('dash.teacher.title') : t('dash.noSchool')}</p>
      </div>

      {!data.classes.length ? (
        <Card>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <Info className="h-5 w-5 text-blue-600" /> {t('dash.teacher.noClasses')}
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.classes.map((c) => {
            const done = c.students > 0 && c.marked >= c.students
            return (
              <div key={c.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-heading text-lg font-semibold text-charcoal-900">{c.name}</h3>
                    <p className="text-xs text-slate-500">{c.level}</p>
                  </div>
                  {attendance && (done ? (
                    <Badge tone="green" icon={<CheckCircle2 className="h-3 w-3" />}>{t('dash.teacher.done')}</Badge>
                  ) : (
                    <Badge tone="amber" icon={<Clock3 className="h-3 w-3" />}>{t('dash.teacher.pending')}</Badge>
                  ))}
                </div>
                <div className="mt-4 flex items-center gap-2 text-sm text-slate-600">
                  <Users className="h-4 w-4 text-slate-400" /> {c.students} {t('classes.students')}
                </div>
                {c.marked > 0 && (
                  <div className="mt-3 grid grid-cols-4 gap-1.5 text-center text-[11px]">
                    {(['present', 'late', 'absent', 'excused'] as const).map((k) => (
                      <div key={k} className="rounded-lg bg-slate-50 py-1.5">
                        <div className="tabular text-base font-bold" style={{ color: STATUS_COLORS[k] }}>{c[k]}</div>
                        <div className="text-slate-500">{t(`att.${k}`)}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-5 grid grid-cols-2 gap-2">
                  {hifdh && c.hifdh_enabled && <Link to={`/hifdh?classId=${c.id}`}><Button className="w-full" size="sm" variant="secondary" icon={<BookOpenCheck className="h-4 w-4" />}>{t('nav.hifdh')}</Button></Link>}
                  {schedule && <Link className={hifdh && c.hifdh_enabled ? '' : 'col-span-2'} to={`/schedule?classId=${c.id}`}><Button className="w-full" size="sm" variant="secondary" icon={<CalendarClock className="h-4 w-4" />}>{t('nav.schedule')}</Button></Link>}
                </div>
                {can('attendance.write') && <Link to={`/attendance?classId=${c.id}`} className="mt-2">
                  <Button className="w-full" variant={done ? 'secondary' : 'primary'} icon={<ClipboardCheck className="h-4 w-4" />}>
                    {done ? t('dash.teacher.update') : t('dash.teacher.take')}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>}
              </div>
            )
          })}
        </div>
      )}

      {attendance && <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={t('dash.chart.attendance')}>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="date" tickFormatter={(d) => shortDate(d, lang)} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(148,163,184,.08)' }} content={<ChartTooltip formatter={(v) => (v === null ? '—' : `${v}%`)} labelFormatter={(l) => shortDate(l, lang)} />} />
                <Bar dataKey="rate" name={t('att.rate')} fill={SERIES.s3} radius={[4, 4, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t('dash.teacher.absences')} padded={false}>
          {data.frequentAbsence.length ? (
            <ul className="divide-y divide-slate-100">
              {data.frequentAbsence.map((s) => (
                <li key={s.id}>
                  <Link to={can('students.read') ? `/students/${s.id}` : '/attendance'} className="flex items-center gap-3 px-5 py-3 hover:bg-cream-50">
                    <Avatar student={s.id} name={s.full_name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-charcoal-900">{s.full_name}</div>
                      <div className="text-[11px] text-slate-500">{s.class_name}</div>
                    </div>
                    <Badge tone="red">{s.absences}×</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-5 text-sm text-slate-500">{t('common.none')}</div>
          )}
        </Card>
      </div>}
    </div>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  // Remounts when the open areas change, so closed figures leave the screen at once.
  const key = user?.permissions.join()
  return user?.role === 'teacher' ? <TeacherDashboard key={key} /> : <SchoolDashboard key={key} />
}
