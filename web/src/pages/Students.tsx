import { Bus, Download, Search, Trash2, UserPlus, Users, Utensils } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Spinner, TableWrap, td, th } from '../components/ui'
import { EditablePhoto } from '../components/PhotoEditor'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ageFrom, downloadCsv, money } from '../lib/format'
import { useApi, useDebounced } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { STATUS_COLORS } from '../lib/colors'

export interface StudentRow {
  id: number
  admission_no: string
  full_name: string
  gender: 'male' | 'female'
  date_of_birth: string | null
  class_id: number | null
  class_name: string | null
  status: string
  guardian_name: string | null
  guardian_phone: string | null
  monthly_fee?: number | null
  bus_enabled?: boolean
  food_enabled?: boolean
  billing_cycle?: string
  balance?: number
  today_status: string | null
}

export function TodayStatus({ status }: { status: string | null }) {
  const { t } = useT()
  if (!status) return <span className="text-xs text-slate-400">—</span>
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-800">
      <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[status as keyof typeof STATUS_COLORS] }} />
      {t(`att.${status}` as never)}
    </span>
  )
}

export default function Students() {
  const { t } = useT()
  const { can, app } = useAuth()
  const navigate = useNavigate()
  const financial = can('fees.read')
  const attendance = can('attendance.read')
  const [q, setQ] = useState('')
  const [searchParams] = useSearchParams()
  const [classId, setClassId] = useState(searchParams.get('classId') ?? '')
  const [status, setStatus] = useState('active')
  const [fee, setFee] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const classes = useApi<{ id: number; name: string }[]>('/classes')
  const { data, error, loading, reload } = useApi<{ rows: StudentRow[]; total: number; page: number; pageSize: number }>('/students', {
    q: dq,
    classId,
    status,
    fee,
    page,
    pageSize: 25,
  })
  const cur = app?.currency ?? 'USD'

  async function exportCsv() {
    const all = await api.get<{ rows: StudentRow[] }>('/students', { q: dq, classId, status, fee, pageSize: 200 })
    downloadCsv(`students-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Admission #', 'Full name', 'Gender', 'Date of birth', 'Class', 'Status', 'Guardian', 'Phone', ...(financial ? ['Fee', 'Bus', 'Food', 'Balance'] : [])],
      ...all.rows.map((s) => [
        s.admission_no, s.full_name, s.gender, s.date_of_birth, s.class_name, s.status, s.guardian_name, s.guardian_phone,
        ...(financial ? [s.monthly_fee, s.bus_enabled ? 'Yes' : 'No', s.food_enabled ? 'Yes' : 'No', s.balance] : []),
      ]),
    ])
  }

  return (
    <div>
      <PageHeader
        icon={<Users className="h-5 w-5" />}
        title={t('students.title')}
        subtitle={data ? `${data.total} · ${t('students.subtitle')}` : t('students.subtitle')}
        actions={
          <>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportCsv}>
              {t('common.exportCsv')}
            </Button>
            {can('students.write') && (
              <Link to="/trash">
                <Button variant="secondary" icon={<Trash2 className="h-4 w-4" />}>{t('trash.title')}</Button>
              </Link>
            )}
            {can('students.write') && (
              <Link to="/enroll">
                <Button icon={<UserPlus className="h-4 w-4" />}>{t('students.new')}</Button>
              </Link>
            )}
          </>
        }
      />

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-10"
              placeholder={t('common.search')}
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setPage(1)
              }}
            />
          </div>
          <select className="input md:w-48" value={classId} onChange={(e) => { setClassId(e.target.value); setPage(1) }}>
            <option value="">{t('common.all')} — {t('common.class')}</option>
            {classes.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input md:w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
            {['active', 'inactive', 'graduated', 'withdrawn'].map((s) => (
              <option key={s} value={s}>{t(`students.status.${s}` as never)}</option>
            ))}
            <option value="all">{t('common.all')}</option>
          </select>
          {financial && (
            <select className="input md:w-44" value={fee} onChange={(e) => { setFee(e.target.value); setPage(1) }} aria-label={t('students.feeAll')}>
              <option value="">{t('students.feeAll')}</option>
              <option value="free">{t('enroll.free')}</option>
              <option value="paying">{t('students.feePaying')}</option>
            </select>
          )}
        </div>

        {error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : loading && !data ? (
          <Spinner />
        ) : !data?.rows.length ? (
          <EmptyState
            title={dq || classId ? t('common.noResults') : t('students.empty')}
            action={can('students.write') && !dq ? <Link to="/enroll"><Button icon={<UserPlus className="h-4 w-4" />}>{t('students.new')}</Button></Link> : undefined}
          />
        ) : (
          <TableWrap>
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/70">
                <tr>
                  <th className={th}>{t('students.fullName')}</th>
                  <th className={th}>{t('common.class')}</th>
                  <th className={th}>{t('students.guardian')}</th>
                  {financial && <th className={th}>{t('students.services')}</th>}
                  {financial && <th className={`${th} text-right`}>{t('students.monthlyFee')}</th>}
                  {financial && <th className={`${th} text-right`}>{t('students.balance')}</th>}
                  {attendance && <th className={th}>{t('students.today')}</th>}
                </tr>
              </thead>
              <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
                {data.rows.map((s) => {
                  const age = ageFrom(s.date_of_birth)
                  return (
                    <tr key={s.id} onClick={() => navigate(`/students/${s.id}`)} className="cursor-pointer transition hover:bg-cream-50">
                      <td className={td}>
                        <div className="flex items-center gap-3">
                          {can('students.write') ? <EditablePhoto id={s.id} name={s.full_name} size="sm" tone={s.gender === 'female' ? 'amber' : 'burgundy'} /> : <Avatar student={s.id} name={s.full_name} size="sm" tone={s.gender === 'female' ? 'amber' : 'burgundy'} />}
                          <div>
                            <div className="font-semibold text-charcoal-900">
                              {s.full_name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {s.admission_no}
                              {age !== null && ` · ${age} ${t('students.years')}`}
                              {s.status !== 'active' && ` · ${t(`students.status.${s.status}` as never)}`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={td}>{s.class_name ?? '—'}</td>
                      <td className={td}>
                        <div className="text-sm">{s.guardian_name ?? '—'}</div>
                        <div className="tabular text-[11px] text-slate-500">{s.guardian_phone}</div>
                      </td>
                      {financial && (
                        <td className={td}>
                          <div className="flex gap-1.5">
                            <span title={t('enroll.bus')} className={`rounded-md p-1 ${s.bus_enabled ? 'bg-amberGold-50 text-amberGold-700' : 'text-slate-300'}`}>
                              <Bus className="h-3.5 w-3.5" />
                            </span>
                            <span title={t('enroll.food')} className={`rounded-md p-1 ${s.food_enabled ? 'bg-sage-50 text-sage-700' : 'text-slate-300'}`}>
                              <Utensils className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </td>
                      )}
                      {financial && <td className={`${td} tabular text-right`}>{s.monthly_fee === 0 ? <Badge tone="green">{t('enroll.free')}</Badge> : s.monthly_fee != null ? money(s.monthly_fee, cur) : '—'}</td>}
                      {financial && (
                        <td className={`${td} tabular text-right font-semibold ${s.balance ? 'text-burgundy-700' : 'text-slate-400'}`}>
                          {money(s.balance ?? 0, cur)}
                        </td>
                      )}
                      {attendance && <td className={td}><TodayStatus status={s.today_status} /></td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
    </div>
  )
}
