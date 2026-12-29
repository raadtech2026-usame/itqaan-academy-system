import { Ban, BadgeCheck, Pencil, Plus, Receipt, Search, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, type ExpenseCategory } from '@shared/constants'
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Field, Modal, Pagination, Spinner, TableWrap, Toolbar, td, th } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ExportButtons, useExcelExport, usePdfPreview } from '../lib/exporting'
import { date, money, periodLabel, todayISO } from '../lib/format'
import { useApi, useDebounced } from '../lib/hooks'
import { useT, type TKey } from '../lib/i18n'
import { PdfReport } from '../lib/pdf'
import { useToast } from '../lib/toast'
import { positionLabel } from './Staff'

export const catLabel = (t: (k: TKey) => string, c: string) => t(`exp.cat.${c}` as TKey)
const CAT_COLORS: Record<string, string> = {
  salary: '#94445e', rent: '#d97706', utilities: '#3b82f6', food: '#16936b',
  transport: '#b45309', supplies: '#7c3aed', maintenance: '#64748b', other: '#94a3b8',
}

function Kpi({ label, value, tone = 'ink', icon, note }: { label: string; value: ReactNode; tone?: 'ink' | 'green' | 'red' | 'burgundy'; icon?: ReactNode; note?: ReactNode }) {
  const color = { ink: 'text-charcoal-900', green: 'text-sage-700', red: 'text-red-600', burgundy: 'text-burgundy-800' }[tone]
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">{label}{icon}</div>
      <div className={`tabular mt-1 font-heading text-2xl font-bold ${color}`}>{value}</div>
      {note && <div className="mt-0.5 text-[11px] text-slate-500">{note}</div>}
    </div>
  )
}

function ShareBar({ label, value, share, color }: { label: string; value: string; share: number; color: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,8.5rem)_1fr_auto] items-center gap-3 text-sm">
      <span className="truncate text-slate-600">{label}</span>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, background: color }} />
      </div>
      <span className="tabular text-right font-semibold text-charcoal-900">{value}</span>
    </div>
  )
}

// ───────────────────────── Expenses ─────────────────────────

interface ExpenseRow {
  id: number
  expense_no: string
  expense_date: string
  category: ExpenseCategory
  description: string | null
  amount: number
  method: string
  reference: string | null
  status: 'posted' | 'void'
  void_reason: string | null
  staff_name: string | null
  salary_period: string | null
  base_salary: number | null
  bonus: number
  deduction: number
}

export function ExpensesTab() {
  const { t, lang } = useT()
  const { app, can } = useAuth()
  const cur = app?.currency ?? 'USD'
  const today = todayISO()
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(today)
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('posted')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const { data, error, loading, reload } = useApi<{ rows: ExpenseRow[]; total: number; amount: number; byCategory: { category: string; amount: number; n: number }[]; page: number; pageSize: number }>(
    '/expenses',
    { from, to, category, status, q: dq, page, pageSize: 25 },
  )
  const [editing, setEditing] = useState<ExpenseRow | 'new' | null>(null)
  const [voiding, setVoiding] = useState<ExpenseRow | null>(null)
  const writable = can('expenses.write')
  const maxCat = Math.max(1, ...(data?.byCategory ?? []).map((c) => c.amount))

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Kpi label={t('exp.total')} value={money(data?.amount ?? 0, cur)} tone="burgundy" icon={<TrendingDown className="h-4 w-4 text-burgundy-600" />} note={`${date(from, lang)} – ${date(to, lang)}`} />
        <div className="card p-4">
          <div className="mb-3 text-xs font-semibold text-slate-500">{t('exp.category')}</div>
          <div className="space-y-2">
            {(data?.byCategory ?? []).map((c) => (
              <ShareBar key={c.category} label={`${catLabel(t, c.category)} (${c.n})`} value={money(c.amount, cur)} share={c.amount / maxCat} color={CAT_COLORS[c.category] ?? '#94a3b8'} />
            ))}
            {!data?.byCategory.length && <p className="text-sm text-slate-400">—</p>}
          </div>
        </div>
      </div>

      <Card padded={false}>
        <Toolbar actions={writable ? <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>{t('exp.new')}</Button> : undefined}>
          <label className="relative">
            <span className="label">{t('common.search')}</span>
            <Search className="pointer-events-none absolute bottom-3 left-3.5 h-4 w-4 text-slate-400" />
            <input className="input pl-10" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
          </label>
          <label>
            <span className="label">{t('common.from')}</span>
            <input type="date" className="input" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setPage(1) }} />
          </label>
          <label>
            <span className="label">{t('common.to')}</span>
            <input type="date" className="input" value={to} onChange={(e) => { setTo(e.target.value); setPage(1) }} />
          </label>
          <label>
            <span className="label">{t('exp.category')}</span>
            <select className="input" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }}>
              <option value="">{t('common.all')}</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{catLabel(t, c)}</option>)}
            </select>
          </label>
          <label>
            <span className="label">{t('common.status')}</span>
            <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
              <option value="posted">{t('common.active')}</option>
              <option value="void">{t('fees.status.void')}</option>
              <option value="all">{t('common.all')}</option>
            </select>
          </label>
        </Toolbar>
        {error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : loading && !data ? (
          <Spinner />
        ) : !data?.rows.length ? (
          <EmptyState icon={<Receipt className="h-6 w-6" />} title={t('exp.empty')} />
        ) : (
          <TableWrap>
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/70">
                <tr>
                  <th className={th}>{t('exp.no')}</th>
                  <th className={th}>{t('common.date')}</th>
                  <th className={th}>{t('exp.category')}</th>
                  <th className={th}>{t('exp.description')}</th>
                  <th className={th}>{t('enroll.method')}</th>
                  <th className={`${th} text-right`}>{t('fees.amount')}</th>
                  {writable && <th className={th}><span className="sr-only">{t('common.actions')}</span></th>}
                </tr>
              </thead>
              <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
                {data.rows.map((e) => (
                  <tr key={e.id} className={e.status === 'void' ? 'bg-slate-50/60 text-slate-400' : ''}>
                    <td className={`${td} font-semibold text-burgundy-800`}>{e.expense_no}</td>
                    <td className={td}>{date(e.expense_date, lang)}</td>
                    <td className={td}>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: CAT_COLORS[e.category] }} />
                        {catLabel(t, e.category)}
                      </span>
                    </td>
                    <td className={`${td} max-w-[22rem] whitespace-normal`}>
                      <div className={e.status === 'void' ? 'line-through' : ''}>{e.description}</div>
                      {e.category === 'salary' && (e.bonus > 0 || e.deduction > 0) && (
                        <div className="text-[11px] text-slate-500">
                          {money(e.base_salary ?? 0, cur)}{e.bonus > 0 && ` + ${money(e.bonus, cur)}`}{e.deduction > 0 && ` − ${money(e.deduction, cur)}`}
                        </div>
                      )}
                      {e.status === 'void' && <Badge tone="gray">{t('fees.status.void')}: {e.void_reason}</Badge>}
                    </td>
                    <td className={td}>{t(`fees.method.${e.method}` as TKey)}{e.reference && <div className="text-[11px] text-slate-500">{e.reference}</div>}</td>
                    <td className={`${td} tabular text-right font-semibold`}>{money(e.amount, cur)}</td>
                    {writable && (
                      <td className={`${td} text-right`}>
                        {e.status === 'posted' && (
                          <div className="flex justify-end gap-1">
                            {e.category !== 'salary' && (
                              <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(e)} aria-label={t('common.edit')} />
                            )}
                            <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Ban className="h-3.5 w-3.5" />} onClick={() => setVoiding(e)} aria-label={t('fees.void')} />
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>

      {editing && <ExpenseModal expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
      {voiding && <VoidModal expense={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); reload() }} />}
    </div>
  )
}

function ExpenseModal({ expense, onClose, onSaved }: { expense: ExpenseRow | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [f, setF] = useState({
    expenseDate: expense?.expense_date ?? todayISO(),
    category: (expense?.category ?? 'rent') as ExpenseCategory,
    description: expense?.description ?? '',
    amount: expense ? String(expense.amount) : '',
    method: expense?.method ?? 'cash',
    reference: expense?.reference ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    const body = { ...f, amount: Number(f.amount), reference: f.reference || null }
    try {
      if (expense) await api.put(`/expenses/${expense.id}`, body)
      else await api.post('/expenses', body)
      toast(t('exp.saved'))
      onSaved()
    } catch (err) {
      setErrors((err as ApiError).fields ?? {})
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={expense ? `${t('common.edit')} — ${expense.expense_no}` : t('exp.new')}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label={t('exp.category')} required error={errors.category}>
          <select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ExpenseCategory })}>
            {EXPENSE_CATEGORIES.filter((c) => c !== 'salary').map((c) => <option key={c} value={c}>{catLabel(t, c)}</option>)}
          </select>
        </Field>
        <Field label={t('common.date')} required error={errors.expenseDate}>
          <input type="date" className="input" max={todayISO()} value={f.expenseDate} onChange={(e) => setF({ ...f, expenseDate: e.target.value })} />
        </Field>
        <Field label={t('exp.description')} required error={errors.description} className="sm:col-span-2">
          <input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <Field label={t('fees.amount')} required error={errors.amount}>
          <input type="number" min="0.01" step="0.01" className="input tabular" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        </Field>
        <Field label={t('enroll.method')}>
          <select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`fees.method.${m}` as TKey)}</option>)}
          </select>
        </Field>
        <Field label={t('enroll.reference')} className="sm:col-span-2">
          <input className="input" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
        </Field>
        <p className="text-xs text-slate-500 sm:col-span-2">{t('exp.salaryHint')}</p>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={busy}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}

function VoidModal({ expense, onClose, onDone }: { expense: ExpenseRow; onClose: () => void; onDone: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      await api.post(`/expenses/${expense.id}/void`, { reason })
      toast(t('exp.voided'))
      onDone()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`${t('fees.void')} — ${expense.expense_no}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={go}>{t('common.confirm')}</Button>
        </>
      }
    >
      <Field label={t('fees.voidReason')}>
        <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
    </Modal>
  )
}

// ───────────────────────── Payroll ─────────────────────────

interface PayrollRow {
  staff_id: number
  full_name: string
  position: string
  monthly_salary: number
  expense_id: number | null
  expense_no: string | null
  paid_amount: number | null
  bonus: number | null
  deduction: number | null
  paid_on: string | null
}

export function PayrollTab() {
  const { t, lang } = useT()
  const { app, can } = useAuth()
  const toast = useToast()
  const cur = app?.currency ?? 'USD'
  const [period, setPeriod] = useState(todayISO().slice(0, 7))
  const { data, error, loading, reload } = useApi<{ period: string; rows: PayrollRow[]; totals: { paidCount: number; paidAmount: number; dueCount: number; dueAmount: number } }>(
    '/expenses/payroll',
    { period },
  )
  const [adj, setAdj] = useState<Record<number, { include: boolean; bonus: string; deduction: string }>>({})
  const [paidOn, setPaidOn] = useState(todayISO())
  const [method, setMethod] = useState('cash')
  const [busy, setBusy] = useState(false)

  const unpaid = useMemo(() => (data?.rows ?? []).filter((r) => !r.expense_id && r.monthly_salary > 0), [data])
  useEffect(() => {
    setAdj(Object.fromEntries(unpaid.map((r) => [r.staff_id, { include: true, bonus: '', deduction: '' }])))
  }, [unpaid])

  const net = (r: PayrollRow) => {
    const a = adj[r.staff_id]
    return Math.round((r.monthly_salary + (Number(a?.bonus) || 0) - (Number(a?.deduction) || 0)) * 100) / 100
  }
  const selected = unpaid.filter((r) => adj[r.staff_id]?.include && net(r) > 0)
  const selectedTotal = selected.reduce((s, r) => s + net(r), 0)

  async function pay() {
    setBusy(true)
    try {
      const r = await api.post<{ created: unknown[]; total: number }>('/expenses/payroll', {
        period,
        paidOn,
        method,
        items: selected.map((s) => ({ staffId: s.staff_id, bonus: Number(adj[s.staff_id]?.bonus) || 0, deduction: Number(adj[s.staff_id]?.deduction) || 0 })),
      })
      toast(t('pay.done', { n: r.created.length, amount: money(r.total, cur) }))
      reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="card block p-4">
          <span className="text-xs font-semibold text-slate-500">{t('pay.month')}</span>
          <input type="month" className="input mt-1.5" value={period} onChange={(e) => setPeriod(e.target.value)} />
        </label>
        <Kpi label={t('pay.paid')} value={money(data?.totals.paidAmount ?? 0, cur)} tone="green" note={`${data?.totals.paidCount ?? 0} · ${periodLabel(period, lang)}`} icon={<BadgeCheck className="h-4 w-4 text-sage-600" />} />
        <Kpi label={t('pay.due')} value={money(data?.totals.dueAmount ?? 0, cur)} tone="burgundy" note={`${data?.totals.dueCount ?? 0}`} icon={<Wallet className="h-4 w-4 text-burgundy-600" />} />
      </div>

      <Card padded={false} title={`${t('pay.title')} · ${periodLabel(period, lang)}`}>
        {error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : loading && !data ? (
          <Spinner />
        ) : !data?.rows.some((r) => r.monthly_salary > 0 || r.expense_id) ? (
          <EmptyState title={t('pay.none')} />
        ) : (
          <TableWrap>
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/70">
                <tr>
                  <th className={th}><span className="sr-only">✓</span></th>
                  <th className={th}>{t('common.name')}</th>
                  <th className={`${th} text-right`}>{t('pay.base')}</th>
                  <th className={`${th} text-right`}>{t('pay.bonus')}</th>
                  <th className={`${th} text-right`}>{t('pay.deduction')}</th>
                  <th className={`${th} text-right`}>{t('pay.net')}</th>
                  <th className={th}>{t('common.status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => {
                  const paid = Boolean(r.expense_id)
                  const a = adj[r.staff_id]
                  const noSalary = !paid && r.monthly_salary <= 0
                  return (
                    <tr key={r.staff_id} className={paid ? 'bg-sage-50/40' : noSalary ? 'text-slate-400' : ''}>
                      <td className={td}>
                        {!paid && !noSalary && (
                          <input type="checkbox" className="h-4 w-4 accent-burgundy-800" checked={a?.include ?? false} onChange={(e) => setAdj({ ...adj, [r.staff_id]: { ...a, include: e.target.checked } })} aria-label={r.full_name} />
                        )}
                      </td>
                      <td className={td}>
                        <div className="font-semibold text-charcoal-900">{r.full_name}</div>
                        <div className="text-[11px] text-slate-500">{positionLabel(t, r.position)}</div>
                      </td>
                      <td className={`${td} tabular text-right`}>{noSalary ? t('pay.zeroSalary') : money(r.monthly_salary, cur)}</td>
                      <td className={`${td} text-right`}>
                        {paid ? <span className="tabular">{money(r.bonus ?? 0, cur)}</span> : !noSalary && (
                          <input type="number" min={0} step="0.01" className="input tabular w-24 py-1.5 text-right" placeholder="0" value={a?.bonus ?? ''} onChange={(e) => setAdj({ ...adj, [r.staff_id]: { ...a, bonus: e.target.value } })} />
                        )}
                      </td>
                      <td className={`${td} text-right`}>
                        {paid ? <span className="tabular">{money(r.deduction ?? 0, cur)}</span> : !noSalary && (
                          <input type="number" min={0} step="0.01" className="input tabular w-24 py-1.5 text-right" placeholder="0" value={a?.deduction ?? ''} onChange={(e) => setAdj({ ...adj, [r.staff_id]: { ...a, deduction: e.target.value } })} />
                        )}
                      </td>
                      <td className={`${td} tabular text-right font-semibold`}>{paid ? money(r.paid_amount ?? 0, cur) : noSalary ? '—' : money(net(r), cur)}</td>
                      <td className={td}>
                        {paid ? (
                          <Badge tone="green" icon={<BadgeCheck className="h-3 w-3" />}>{r.expense_no} · {date(r.paid_on, lang)}</Badge>
                        ) : noSalary ? null : (
                          <Badge tone="amber">{t('pay.due')}</Badge>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
        {can('expenses.write') && unpaid.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-100 p-4 lg:flex-row lg:items-end">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('common.date')}>
                <input type="date" className="input" max={todayISO()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
              </Field>
              <Field label={t('enroll.method')}>
                <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                  {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`fees.method.${m}` as TKey)}</option>)}
                </select>
              </Field>
            </div>
            <Button size="lg" variant="success" loading={busy} disabled={!selected.length} onClick={pay} icon={<Wallet className="h-4 w-4" />}>
              {t('pay.run', { n: selected.length })} · {money(selectedTotal, cur)}
            </Button>
          </div>
        )}
      </Card>
      <Alert tone="blue">{t('pay.voidHint')}</Alert>
    </div>
  )
}

// ───────────────────────── Profit & loss ─────────────────────────

export interface ProfitData {
  from: string
  to: string
  income: number
  receipts: number
  expenses: number
  expenseCount: number
  net: number
  margin: number | null
  incomeByMethod: { method: string; amount: number; n: number }[]
  byCategory: { category: string; amount: number; n: number }[]
  months: { month: string; income: number; expenses: number; net: number }[]
  salaries: { full_name: string; position: string; payments: number; amount: number }[]
  expensesList?: { expense_no: string; expense_date: string; category: string; description: string | null; amount: number; method: string; reference: string | null; staff_name: string | null }[]
}

/** P&L view with PDF preview + Excel export. Used on the Fees page and in Reports. */
export function ProfitView({ from, to, setRange }: { from: string; to: string; setRange?: (from: string, to: string) => void }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const cur = app?.currency ?? 'USD'
  const { data: p, error, loading, reload } = useApi<ProfitData>('/reports/profit', { from, to })
  const pdf = usePdfPreview()
  const xls = useExcelExport()
  const range = `${date(from, lang)} - ${date(to, lang)}`
  const maxMonth = Math.max(1, ...(p?.months ?? []).flatMap((m) => [m.income, m.expenses]))
  const maxCat = Math.max(1, ...(p?.byCategory ?? []).map((c) => c.amount))

  function makePdf() {
    if (!p) return
    pdf.run(`faaiidada-${from}_${to}.pdf`, async () => {
      const r = await PdfReport.create({ app, title: t('reports.profit'), subtitle: `${t('reports.range')}: ${range}` })
      r.kpis([
        { label: t('pl.income'), value: money(p.income, cur), note: `${p.receipts} ${t('reports.receipts').toLowerCase()}` },
        { label: t('pl.expenses'), value: money(p.expenses, cur), note: String(p.expenseCount) },
        { label: p.net < 0 ? t('pl.loss') : t('pl.net'), value: money(p.net, cur) },
        { label: t('pl.margin'), value: p.margin === null ? '-' : `${p.margin}%` },
      ])
      r.paragraph(t('pl.cashBasis'), 8)
      r.section(t('pl.byMonth'), p.months.length > 1 ? 78 : 48)
      if (p.months.length > 1) r.columns(p.months.map((m) => ({ label: periodLabel(m.month, lang), value: m.income, second: m.expenses })), (n) => money(n, cur).replace(/\.00$/, ''), [t('pl.income'), t('pl.expenses')])
      r.table([t('pay.month'), t('pl.income'), t('pl.expenses'), t('pl.net')], p.months.map((m) => [periodLabel(m.month, lang), money(m.income, cur), money(m.expenses, cur), money(m.net, cur)]), {
        align: ['left', 'right', 'right', 'right'],
        foot: [t('common.total'), money(p.income, cur), money(p.expenses, cur), money(p.net, cur)],
      })
      if (p.byCategory.length) r.section(t('exp.category'))
      r.bars(p.byCategory.map((c) => ({ label: catLabel(t, c.category), value: money(c.amount, cur), share: c.amount / maxCat })))
      if (p.salaries.length) {
        r.section(t('pl.salaries'))
        r.table([t('common.name'), t('staff.position'), t('reports.receipts'), t('fees.amount')], p.salaries.map((s) => [s.full_name, positionLabel(t, s.position), s.payments, money(s.amount, cur)]), { align: ['left', 'left', 'right', 'right'] })
      }
      if (p.expensesList?.length) {
        r.section(t('exp.title'))
        r.table(
          [t('exp.no'), t('common.date'), t('exp.category'), t('exp.description'), t('fees.amount')],
          p.expensesList.map((e) => [e.expense_no, date(e.expense_date, lang), catLabel(t, e.category), e.description ?? '', money(e.amount, cur)]),
          { align: ['left', 'left', 'left', 'left', 'right'], fontSize: 7.5 },
        )
      }
      return r
    })
  }

  function makeExcel() {
    if (!p) return
    xls.run(`faaiidada-${from}_${to}`, t('reports.profit'), range, [
      {
        name: t('pl.byMonth'),
        columns: [{ header: t('pay.month') }, { header: t('pl.income'), type: 'money' }, { header: t('pl.expenses'), type: 'money' }, { header: t('pl.net'), type: 'money' }],
        rows: p.months.map((m) => [periodLabel(m.month, lang), m.income, m.expenses, m.net]),
        totals: [t('common.total'), p.income, p.expenses, p.net],
      },
      {
        name: t('exp.category'),
        columns: [{ header: t('exp.category') }, { header: t('reports.receipts'), type: 'number' }, { header: t('fees.amount'), type: 'money' }],
        rows: p.byCategory.map((c) => [catLabel(t, c.category), c.n, c.amount]),
        totals: [t('common.total'), p.expenseCount, p.expenses],
      },
      {
        name: t('pl.salaries'),
        columns: [{ header: t('common.name') }, { header: t('staff.position') }, { header: t('reports.receipts'), type: 'number' }, { header: t('fees.amount'), type: 'money' }],
        rows: p.salaries.map((s) => [s.full_name, positionLabel(t, s.position), s.payments, s.amount]),
      },
      {
        name: t('exp.title'),
        columns: [{ header: t('exp.no') }, { header: t('common.date'), type: 'date' }, { header: t('exp.category') }, { header: t('exp.description') }, { header: t('enroll.method') }, { header: t('fees.amount'), type: 'money' }],
        rows: (p.expensesList ?? []).map((e) => [e.expense_no, e.expense_date, catLabel(t, e.category), e.description, t(`fees.method.${e.method}` as TKey), e.amount]),
        totals: ['', '', '', '', t('common.total'), p.expenses],
      },
      {
        name: t('pl.income'),
        columns: [{ header: t('enroll.method') }, { header: t('reports.receipts'), type: 'number' }, { header: t('fees.amount'), type: 'money' }],
        rows: p.incomeByMethod.map((m) => [t(`fees.method.${m.method}` as TKey), m.n, m.amount]),
        totals: [t('common.total'), p.receipts, p.income],
      },
    ])
  }

  return (
    <div className="space-y-5">
      <div className="card flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        {setRange && (
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <label>
              <span className="label">{t('common.from')}</span>
              <input type="date" className="input" value={from} max={to} onChange={(e) => setRange(e.target.value, to)} />
            </label>
            <label>
              <span className="label">{t('common.to')}</span>
              <input type="date" className="input" value={to} max={todayISO()} onChange={(e) => setRange(from, e.target.value)} />
            </label>
          </div>
        )}
        {!setRange && <div className="flex-1 text-sm text-slate-500">{range}</div>}
        <div className="flex flex-wrap gap-2">
          <ExportButtons onPdf={makePdf} onExcel={makeExcel} pdfBusy={pdf.busy} excelBusy={xls.busy} disabled={!p} />
        </div>
      </div>
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading && !p ? (
        <Spinner />
      ) : p ? (
        <div className={`space-y-5 ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label={t('pl.income')} value={money(p.income, cur)} tone="green" icon={<TrendingUp className="h-4 w-4 text-sage-600" />} note={`${p.receipts} ${t('reports.receipts').toLowerCase()}`} />
            <Kpi label={t('pl.expenses')} value={money(p.expenses, cur)} tone="burgundy" icon={<TrendingDown className="h-4 w-4 text-burgundy-600" />} note={String(p.expenseCount)} />
            <Kpi label={p.net < 0 ? t('pl.loss') : t('pl.net')} value={money(p.net, cur)} tone={p.net < 0 ? 'red' : 'green'} />
            <Kpi label={t('pl.margin')} value={p.margin === null ? '—' : `${p.margin}%`} tone={(p.margin ?? 0) < 0 ? 'red' : 'ink'} />
          </div>
          <p className="text-xs text-slate-500">{t('pl.cashBasis')}</p>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card title={t('pl.byMonth')} padded={false}>
              <TableWrap>
                <table className="min-w-full divide-y divide-slate-100">
                  <thead className="bg-slate-50/70">
                    <tr>
                      <th className={th}>{t('pay.month')}</th>
                      <th className={th}><span className="sr-only">chart</span></th>
                      <th className={`${th} text-right`}>{t('pl.income')}</th>
                      <th className={`${th} text-right`}>{t('pl.expenses')}</th>
                      <th className={`${th} text-right`}>{t('pl.net')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {p.months.map((m) => (
                      <tr key={m.month}>
                        <td className={`${td} font-semibold`}>{periodLabel(m.month, lang)}</td>
                        <td className={`${td} w-40 min-w-[8rem]`}>
                          <div className="space-y-1">
                            <div className="h-1.5 rounded-full bg-sage-500" style={{ width: `${(m.income / maxMonth) * 100}%` }} title={t('pl.income')} />
                            <div className="h-1.5 rounded-full bg-burgundy-600" style={{ width: `${(m.expenses / maxMonth) * 100}%` }} title={t('pl.expenses')} />
                          </div>
                        </td>
                        <td className={`${td} tabular text-right text-sage-700`}>{money(m.income, cur)}</td>
                        <td className={`${td} tabular text-right text-burgundy-700`}>{money(m.expenses, cur)}</td>
                        <td className={`${td} tabular text-right font-bold ${m.net < 0 ? 'text-red-600' : 'text-charcoal-900'}`}>{money(m.net, cur)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-cream-50 font-semibold">
                    <tr>
                      <td className={td} colSpan={2}>{t('common.total')}</td>
                      <td className={`${td} tabular text-right`}>{money(p.income, cur)}</td>
                      <td className={`${td} tabular text-right`}>{money(p.expenses, cur)}</td>
                      <td className={`${td} tabular text-right ${p.net < 0 ? 'text-red-600' : ''}`}>{money(p.net, cur)}</td>
                    </tr>
                  </tfoot>
                </table>
              </TableWrap>
            </Card>
            <div className="space-y-5">
              <Card title={t('exp.category')}>
                <div className="space-y-2">
                  {p.byCategory.map((c) => <ShareBar key={c.category} label={catLabel(t, c.category)} value={money(c.amount, cur)} share={c.amount / maxCat} color={CAT_COLORS[c.category] ?? '#94a3b8'} />)}
                  {!p.byCategory.length && <p className="text-sm text-slate-400">—</p>}
                </div>
              </Card>
              <Card title={t('pl.salaries')} padded={false}>
                {p.salaries.length ? (
                  <ul className="divide-y divide-slate-100">
                    {p.salaries.map((s) => (
                      <li key={s.full_name} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                        <span className="min-w-0 truncate"><span className="font-semibold text-charcoal-900">{s.full_name}</span> <span className="text-xs text-slate-500">· {positionLabel(t, s.position)}</span></span>
                        <span className="tabular shrink-0 font-semibold">{money(s.amount, cur)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-5 text-sm text-slate-400">—</p>
                )}
              </Card>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function ProfitTab() {
  const today = todayISO()
  const [range, setRangeState] = useState({ from: `${today.slice(0, 4)}-01-01`, to: today })
  return <ProfitView from={range.from} to={range.to} setRange={(from, to) => setRangeState({ from, to })} />
}
