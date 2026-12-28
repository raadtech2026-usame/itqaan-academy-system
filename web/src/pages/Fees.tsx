import { Ban, Download, FilePlus2, FileText, Pencil, Printer, Receipt, Search, Trash2, TrendingUp, UsersRound, Wallet } from 'lucide-react'
import { isApp } from '../lib/app'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Avatar, Alert, Button, Card, EmptyState, ErrorState, Field, InvoiceStatusBadge, Modal, PageHeader, Pagination, Segmented, Spinner, TableWrap, Tabs, td, th } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { logoUrl } from '../lib/brand'
import { date, downloadCsv, money, periodLabel, todayISO } from '../lib/format'
import { useApi, useDebounced } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { ExpensesTab, PayrollTab, ProfitTab } from './Finance'

interface InvoiceRow {
  id: number
  invoice_no: string
  period: string
  issue_date: string
  due_date: string | null
  total: number
  amount_paid: number
  balance: number
  status: string
  student_id: number
  student_name: string
  admission_no: string
  class_name: string | null
  overdue: boolean
}
interface InvoiceList {
  rows: InvoiceRow[]
  total: number
  billed: number
  collected: number
  page: number
  pageSize: number
}
interface PeriodSummary {
  period: string
  expected: number
  collected: number
  outstanding: number
  invoices: number
  paid: number
  partial: number
  unpaid: number
  uninvoicedStudents: number
}

const METHODS = ['cash', 'evc_plus', 'edahab', 'zaad', 'bank', 'other'] as const

type FinanceTab = 'invoices' | 'expenses' | 'payroll' | 'profit'

/** Lacagaha: invoices & payments (income), expenses, payroll and profit & loss. */
export default function Fees() {
  const { t } = useT()
  const { can } = useAuth()
  const [params, setParams] = useSearchParams()
  const { id: invoiceId } = useParams()
  const canExpenses = can('expenses.read')
  const requested = params.get('tab') as FinanceTab | null
  const tab: FinanceTab = invoiceId || !requested || (!canExpenses && requested !== 'invoices') ? 'invoices' : requested
  const tabs: { value: FinanceTab; label: string; icon: ReactNode }[] = [
    { value: 'invoices', label: t('fees.tab.invoices'), icon: <FileText className="h-4 w-4" /> },
    ...(canExpenses
      ? ([
          { value: 'expenses', label: t('fees.tab.expenses'), icon: <Receipt className="h-4 w-4" /> },
          { value: 'payroll', label: t('fees.tab.payroll'), icon: <UsersRound className="h-4 w-4" /> },
          { value: 'profit', label: t('fees.tab.profit'), icon: <TrendingUp className="h-4 w-4" /> },
        ] as const)
      : []),
  ]
  return (
    <div>
      <PageHeader icon={<Wallet className="h-5 w-5" />} title={t('fees.title')} subtitle={t('fees.subtitle')} />
      <Tabs value={tab} onChange={(v) => setParams(v === 'invoices' ? {} : { tab: v })} tabs={tabs} />
      {tab === 'invoices' && <InvoicesTab />}
      {tab === 'expenses' && <ExpensesTab />}
      {tab === 'payroll' && <PayrollTab />}
      {tab === 'profit' && <ProfitTab />}
    </div>
  )
}

function InvoicesTab() {
  const { t, lang } = useT()
  const { app, can } = useAuth()
  const cur = app?.currency ?? 'USD'
  const { id: invoiceId } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [period, setPeriod] = useState(todayISO().slice(0, 7))
  const [status, setStatus] = useState('all')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const list = useApi<InvoiceList>('/fees/invoices', { period, status: status === 'all' ? undefined : status, q: dq, page, pageSize: 25 })
  const summary = useApi<PeriodSummary>(period ? '/fees/summary' : null, { period })
  const action = params.get('action')
  const writable = can('fees.write')

  const refresh = () => {
    list.reload()
    summary.reload()
  }
  const closeAction = () => setParams({}, { replace: true })

  async function exportCsv() {
    const all = await api.get<InvoiceList>('/fees/invoices', { period, status: status === 'all' ? undefined : status, q: dq, pageSize: 200 })
    downloadCsv(`invoices-${period || 'all'}.csv`, [
      ['Invoice', 'Period', 'Student', 'Admission #', 'Class', 'Issued', 'Due', 'Total', 'Paid', 'Balance', 'Status'],
      ...all.rows.map((r) => [r.invoice_no, r.period, r.student_name, r.admission_no, r.class_name, r.issue_date, r.due_date, r.total, r.amount_paid, r.balance, r.status]),
    ])
  }

  const s = summary.data
  const rate = s && s.expected ? Math.round((s.collected / s.expected) * 1000) / 10 : 0

  return (
    <div>
      <div className="no-print mb-5 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportCsv}>{t('common.exportCsv')}</Button>
        {writable && <Button variant="secondary" icon={<FilePlus2 className="h-4 w-4" />} onClick={() => setParams({ action: 'generate' })}>{t('fees.generate')}</Button>}
        {writable && <Button icon={<Wallet className="h-4 w-4" />} onClick={() => setParams({ action: 'pay' })}>{t('fees.recordPayment')}</Button>}
      </div>

      {/* Period summary */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: t('dash.expected'), value: money(s?.expected ?? 0, cur), cls: 'text-charcoal-900' },
          { label: t('dash.collected'), value: money(s?.collected ?? 0, cur), cls: 'text-sage-700' },
          { label: t('dash.outstanding'), value: money(s?.outstanding ?? 0, cur), cls: 'text-burgundy-700' },
          { label: t('fees.collectionRate'), value: `${rate}%`, cls: 'text-charcoal-900', meter: rate },
        ].map((k) => (
          <div key={k.label} className="card p-4">
            <div className="text-xs font-semibold text-slate-500">{k.label} {period && <span className="font-normal">· {periodLabel(period, lang)}</span>}</div>
            <div className={`tabular mt-1 font-heading text-2xl font-bold ${k.cls}`}>{k.value}</div>
            {k.meter !== undefined && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-sage-500" style={{ width: `${Math.min(100, k.meter)}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>

      {s && s.uninvoicedStudents > 0 && writable && (
        <div className="mb-5">
          <Alert tone="amber">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>{t('fees.uninvoiced', { n: s.uninvoicedStudents })}</span>
              <Button size="sm" onClick={() => setParams({ action: 'generate' })}>{t('fees.generate')}</Button>
            </div>
          </Alert>
        </div>
      )}

      <Card padded={false}>
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_12rem]">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="input pl-10" placeholder={t('fees.searchPlaceholder')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
            </div>
            <input type="month" className="input" value={period} onChange={(e) => { setPeriod(e.target.value); setPage(1) }} aria-label={t('fees.period')} />
          </div>
          <div className="max-w-full overflow-x-auto">
            <Segmented
              size="sm"
              value={status}
              onChange={(v) => { setStatus(v); setPage(1) }}
              options={['all', 'outstanding', 'paid', 'partial', 'unpaid', 'void'].map((x) => ({ value: x, label: x === 'all' ? t('common.all') : t(`fees.status.${x}` as never) }))}
            />
          </div>
        </div>
        {list.error ? (
          <ErrorState message={list.error.message} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Spinner />
        ) : !list.data?.rows.length ? (
          <EmptyState title={t('fees.empty')} />
        ) : (
          <TableWrap>
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/70">
                <tr>
                  <th className={th}>{t('fees.invoiceNo')}</th>
                  <th className={th}>{t('nav.students')}</th>
                  <th className={th}>{t('fees.period')}</th>
                  <th className={th}>{t('fees.dueDate')}</th>
                  <th className={`${th} text-right`}>{t('common.total')}</th>
                  <th className={`${th} text-right`}>{t('fees.paid')}</th>
                  <th className={`${th} text-right`}>{t('fees.balance')}</th>
                  <th className={th}>{t('common.status')}</th>
                </tr>
              </thead>
              <tbody className={`divide-y divide-slate-100 ${list.loading ? 'opacity-60' : ''}`}>
                {list.data.rows.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-cream-50" onClick={() => navigate(`/fees/invoices/${r.id}`)}>
                    <td className={`${td} font-semibold text-burgundy-800`}>{r.invoice_no}</td>
                    <td className={td}>
                      <div className="flex items-center gap-2.5"><Avatar student={r.student_id} name={r.student_name} size="sm" /><div className="min-w-0"><div className="font-semibold text-charcoal-900">{r.student_name}</div><div className="text-[11px] text-slate-500">{r.admission_no} · {r.class_name}</div></div></div>
                    </td>
                    <td className={td}>{periodLabel(r.period, lang)}</td>
                    <td className={`${td} ${r.overdue ? 'font-semibold text-red-600' : ''}`}>{date(r.due_date, lang)}</td>
                    <td className={`${td} tabular text-right`}>{money(r.total, cur)}</td>
                    <td className={`${td} tabular text-right text-sage-700`}>{money(r.amount_paid, cur)}</td>
                    <td className={`${td} tabular text-right font-semibold`}>{r.status === 'void' ? '—' : money(r.balance, cur)}</td>
                    <td className={td}><InvoiceStatusBadge status={r.status} overdue={r.overdue} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
        {list.data && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
      </Card>

      {invoiceId && <InvoiceModal id={Number(invoiceId)} onClose={() => navigate('/fees')} onChanged={refresh} />}
      {action === 'generate' && writable && <GenerateModal onClose={closeAction} onDone={refresh} />}
      {action === 'pay' && writable && <QuickPaymentModal onClose={closeAction} onDone={refresh} />}
    </div>
  )
}

// ───────────── Invoice detail (printable) ─────────────

interface InvoiceDetail extends InvoiceRow {
  subtotal: number
  discount: number
  notes: string | null
  void_reason: string | null
  guardian_name: string
  guardian_phone: string
  created_by_name: string | null
  items: { id: number; item_type: string; description: string; amount: number }[]
  payments: { id: number; receipt_no: string; amount: number; method: string; reference: string | null; paid_on: string; received_by_name: string | null }[]
}

function InvoiceModal({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { t, lang } = useT()
  const { app, can } = useAuth()
  const toast = useToast()
  const cur = app?.currency ?? 'USD'
  const { data: inv, error, loading, reload } = useApi<InvoiceDetail>(`/fees/invoices/${id}`)
  const [pay, setPay] = useState({ amount: '', method: 'evc_plus', reference: '', paidOn: todayISO() })
  const [voiding, setVoiding] = useState(false)
  const [fix, setFix] = useState<{ payment: InvoiceDetail['payments'][number]; mode: 'edit' | 'remove' } | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (inv) setPay((p) => ({ ...p, amount: inv.balance > 0 ? String(inv.balance) : '' }))
  }, [inv])

  async function recordPayment(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const p = await api.post<{ receipt_no: string }>('/fees/payments', { invoiceId: id, amount: Number(pay.amount), method: pay.method, reference: pay.reference || null, paidOn: pay.paidOn })
      toast(t('fees.paymentSaved', { receipt: p.receipt_no }))
      reload()
      onChanged()
    } catch (e2) {
      setErr((e2 as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  async function doVoid() {
    setBusy(true)
    try {
      await api.post(`/fees/invoices/${id}/void`, { reason: voidReason })
      toast(t('fees.voided'))
      setVoiding(false)
      reload()
      onChanged()
    } catch (e2) {
      toast((e2 as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const itemLabel: Record<string, string> = { registration: t('enroll.registration'), tuition: t('enroll.tuition'), bus: t('enroll.bus'), food: t('enroll.food'), discount: t('enroll.discount'), adjustment: t('enroll.adjustment') }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={inv ? `${t('fees.invoice')} ${inv.invoice_no}` : t('fees.invoice')}
      footer={
        inv && (
          <>
            {can('fees.write') && inv.status !== 'void' && inv.amount_paid === 0 && (
              <Button variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={() => setVoiding(true)} className="mr-auto text-red-600 hover:bg-red-50 hover:text-red-700">
                {t('fees.void')}
              </Button>
            )}
            {!isApp && <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>{t('common.print')}</Button>}
            <Button variant="secondary" onClick={onClose}>{t('common.close')}</Button>
          </>
        )
      }
    >
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading || !inv ? (
        <Spinner />
      ) : (
        <div className="print-area space-y-5">
          {/* Printable header */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <img src={logoUrl()} alt="" className="h-12 w-12 rounded-full border border-amberGold-400 object-cover" />
              <div>
                <div className="font-heading font-bold text-burgundy-900">{app?.school.name}</div>
                <div className="text-[11px] text-slate-500">{app?.school.address}</div>
                <div className="text-[11px] text-slate-500">{app?.school.phone}</div>
              </div>
            </div>
            <div className="text-right">
              <InvoiceStatusBadge status={inv.status} overdue={inv.overdue} />
              <div className="mt-1 text-xs text-slate-500">{periodLabel(inv.period, lang)}</div>
            </div>
          </div>

          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t('fees.billTo')}</div>
              <div className="mt-1 flex items-center gap-2 font-semibold text-charcoal-900"><Avatar student={inv.student_id} name={inv.student_name} size="sm" />{inv.student_name}</div>
              <div className="text-xs text-slate-500">{inv.admission_no} · {inv.class_name}</div>
              <div className="text-xs text-slate-500">{inv.guardian_name} · {inv.guardian_phone}</div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs text-slate-500">{t('fees.issued')}: <span className="font-semibold text-charcoal-800">{date(inv.issue_date, lang)}</span></div>
              <div className="text-xs text-slate-500">{t('fees.dueDate')}: <span className="font-semibold text-charcoal-800">{date(inv.due_date, lang)}</span></div>
            </div>
          </div>

          {inv.status === 'void' && <Alert tone="red">{t('fees.status.void')}: {inv.void_reason}</Alert>}

          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {inv.items.map((i) => (
                <tr key={i.id}>
                  <td className="py-2 text-slate-700">{itemLabel[i.item_type] ?? i.description}{i.description?.includes('—') && <span className="text-xs text-slate-500"> — {i.description.split('—')[1]}</span>}</td>
                  <td className={`tabular py-2 text-right font-semibold ${i.amount < 0 ? 'text-sage-700' : ''}`}>{money(i.amount, cur)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200">
              <tr><td className="pt-3 font-semibold">{t('common.total')}</td><td className="tabular pt-3 text-right font-heading text-lg font-bold text-burgundy-800">{money(inv.total, cur)}</td></tr>
              <tr><td className="text-slate-500">{t('fees.paid')}</td><td className="tabular text-right text-sage-700">{money(inv.amount_paid, cur)}</td></tr>
              <tr><td className="font-semibold">{t('fees.balance')}</td><td className="tabular text-right font-semibold">{money(inv.balance, cur)}</td></tr>
            </tfoot>
          </table>

          {inv.payments.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{t('fees.payments')}</div>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {inv.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <div>
                      <div className="font-semibold text-charcoal-900">{p.receipt_no}</div>
                      <div className="text-[11px] text-slate-500">
                        {date(p.paid_on, lang)} · {t(`fees.method.${p.method}` as never)}
                        {p.reference && ` · ${p.reference}`}
                        {p.received_by_name && ` · ${p.received_by_name}`}
                      </div>
                    </div>
                    <span className="flex shrink-0 items-center gap-1">
                      <span className="tabular mr-1 font-semibold text-sage-700">{money(p.amount, cur)}</span>
                      {can('fees.write') && (
                        <>
                          <button type="button" className="no-print rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-charcoal-900" title={t('fees.editPayment')} aria-label={`${t('fees.editPayment')}: ${p.receipt_no}`} onClick={() => setFix({ payment: p, mode: 'edit' })}><Pencil className="h-4 w-4" /></button>
                          <button type="button" className="no-print rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" title={t('fees.removePayment')} aria-label={`${t('fees.removePayment')}: ${p.receipt_no}`} onClick={() => setFix({ payment: p, mode: 'remove' })}><Trash2 className="h-4 w-4" /></button>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {fix && (
            <PaymentFix
              key={`${fix.payment.id}-${fix.mode}`}
              {...fix}
              max={inv.balance + fix.payment.amount}
              currency={cur}
              onClose={() => setFix(null)}
              onDone={() => { setFix(null); reload(); onChanged() }}
            />
          )}

          {!fix && can('fees.write') && inv.status !== 'void' && inv.balance > 0 && (
            <form onSubmit={recordPayment} className="no-print rounded-2xl border border-sage-200 bg-sage-50/50 p-4">
              <div className="mb-3 font-heading text-sm font-semibold text-sage-800">{t('fees.recordPayment')}</div>
              {err && <div className="mb-3"><Alert tone="red">{err}</Alert></div>}
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label={t('fees.amount')}>
                  <input type="number" step="0.01" min="0.01" max={inv.balance} className="input tabular" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} required />
                </Field>
                <Field label={t('enroll.method')}>
                  <select className="input" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                    {METHODS.map((m) => <option key={m} value={m}>{t(`fees.method.${m}`)}</option>)}
                  </select>
                </Field>
                <Field label={t('common.date')}>
                  <input type="date" max={todayISO()} className="input" value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} />
                </Field>
                <Field label={t('enroll.reference')}>
                  <input className="input" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
                </Field>
              </div>
              <Button type="submit" variant="success" loading={busy} className="mt-3 w-full sm:w-auto" icon={<Wallet className="h-4 w-4" />}>
                {t('fees.recordPayment')}
              </Button>
            </form>
          )}

          {voiding && (
            <div className="no-print rounded-2xl border border-red-200 bg-red-50/60 p-4">
              <Field label={t('fees.voidReason')}>
                <input className="input" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} autoFocus />
              </Field>
              <div className="mt-3 flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setVoiding(false)}>{t('common.cancel')}</Button>
                <Button variant="danger" size="sm" loading={busy} disabled={voidReason.trim().length < 3} onClick={doVoid}>{t('common.confirm')}</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

/** Correct or delete a payment that was written down wrong. */
function PaymentFix({ payment, mode, max, currency, onClose, onDone }: {
  payment: InvoiceDetail['payments'][number]
  mode: 'edit' | 'remove'
  max: number
  currency: string
  onClose: () => void
  onDone: () => void
}) {
  const { t } = useT()
  const toast = useToast()
  const [f, setF] = useState({ amount: String(payment.amount), method: payment.method, paidOn: payment.paid_on, reference: payment.reference ?? '' })
  const [busy, setBusy] = useState(false)

  async function run(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      if (mode === 'remove') await api.del(`/fees/payments/${payment.id}`)
      else await api.put(`/fees/payments/${payment.id}`, { ...f, amount: Number(f.amount), reference: f.reference || null })
      toast(t(mode === 'remove' ? 'fees.paymentRemoved' : 'fees.paymentUpdated'))
      onDone()
    } catch (err) {
      toast((err as ApiError).message, 'error')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={run} className={`no-print rounded-2xl border p-4 ${mode === 'remove' ? 'border-red-200 bg-red-50/60' : 'border-slate-200 bg-cream-50'}`}>
      {mode === 'remove' ? (
        <p className="text-sm text-charcoal-800">{t('fees.removePaymentAsk', { receipt: payment.receipt_no, amount: money(payment.amount, currency) })}</p>
      ) : (
        <>
          <div className="mb-3 font-heading text-sm font-semibold text-charcoal-900">{t('fees.editPayment')} · {payment.receipt_no}</div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label={t('fees.amount')}>
              <input type="number" step="0.01" min="0.01" max={max} className="input tabular" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />
            </Field>
            <Field label={t('enroll.method')}>
              <select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
                {METHODS.map((m) => <option key={m} value={m}>{t(`fees.method.${m}`)}</option>)}
              </select>
            </Field>
            <Field label={t('common.date')}>
              <input type="date" max={todayISO()} className="input" value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} required />
            </Field>
            <Field label={t('enroll.reference')}>
              <input className="input" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
            </Field>
          </div>
        </>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="submit" size="sm" variant={mode === 'remove' ? 'danger' : 'primary'} loading={busy}>{t(mode === 'remove' ? 'common.delete' : 'common.save')}</Button>
      </div>
    </form>
  )
}

// ───────────── Generate invoices ─────────────

function GenerateModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t, lang } = useT()
  const toast = useToast()
  const [cycle, setCycle] = useState<'monthly' | 'term'>('monthly')
  const [month, setMonth] = useState(todayISO().slice(0, 7))
  const [term, setTerm] = useState({ year: todayISO().slice(0, 4), n: '1' })
  const [dueDate, setDueDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ created: number; totalAmount: number; alreadyInvoiced: number; period: string } | null>(null)
  const { app } = useAuth()
  const period = cycle === 'monthly' ? month : `${term.year}-T${term.n}`

  async function run() {
    setBusy(true)
    try {
      const r = await api.post<typeof result & object>('/fees/invoices/generate', { period, dueDate: dueDate || null })
      setResult(r)
      toast(t('fees.generated', { n: r.created, period: periodLabel(r.period, lang) }))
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
      title={t('fees.generateTitle')}
      footer={
        result ? (
          <Button onClick={onClose}>{t('common.close')}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
            <Button onClick={run} loading={busy} icon={<FilePlus2 className="h-4 w-4" />}>{t('fees.generate')}</Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-2 text-center">
          <div className="tabular font-heading text-4xl font-bold text-sage-700">{result.created}</div>
          <p className="text-sm text-slate-600">{t('fees.generated', { n: result.created, period: periodLabel(result.period, lang) })}</p>
          <p className="tabular text-sm font-semibold">{money(result.totalAmount, app?.currency)}</p>
          {result.alreadyInvoiced > 0 && <p className="text-xs text-slate-500">+{result.alreadyInvoiced} ✓</p>}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">{t('fees.generateHelp')}</p>
          <Segmented value={cycle} onChange={setCycle} options={[{ value: 'monthly', label: t('enroll.monthly') }, { value: 'term', label: t('enroll.term') }]} />
          {cycle === 'monthly' ? (
            <Field label={t('fees.period')}>
              <input type="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)} />
            </Field>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Year">
                <input type="number" className="input" value={term.year} onChange={(e) => setTerm({ ...term, year: e.target.value })} />
              </Field>
              <Field label={t('enroll.term')}>
                <select className="input" value={term.n} onChange={(e) => setTerm({ ...term, n: e.target.value })}>
                  {['1', '2', '3', '4'].map((n) => <option key={n} value={n}>T{n}</option>)}
                </select>
              </Field>
            </div>
          )}
          <Field label={`${t('fees.dueDate')} (${t('common.optional')})`}>
            <input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  )
}

// ───────────── Quick payment (find an open invoice) ─────────────

function QuickPaymentModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data, loading } = useApi<InvoiceList>('/fees/invoices', { status: 'outstanding', q: dq, pageSize: 10 })
  void onDone
  return (
    <Modal open onClose={onClose} title={t('fees.recordPayment')}>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input className="input pl-10" autoFocus placeholder={t('fees.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {loading && !data ? (
        <Spinner />
      ) : !data?.rows.length ? (
        <EmptyState title={t('common.noResults')} />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {data.rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => navigate(`/fees/invoices/${r.id}`)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-cream-50"
              >
                <Avatar student={r.student_id} name={r.student_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-charcoal-900">{r.student_name}</div>
                  <div className="text-[11px] text-slate-500">{r.invoice_no} · {periodLabel(r.period, lang)} · {r.class_name}</div>
                </div>
                <div className="text-right">
                  <div className="tabular text-sm font-semibold text-burgundy-700">{money(r.balance, app?.currency)}</div>
                  <InvoiceStatusBadge status={r.status} overdue={r.overdue} />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
