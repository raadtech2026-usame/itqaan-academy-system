import { ArrowRightLeft, Pencil, Phone, Search, Trash2, UserPlus, Users, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DeleteDialog } from '../components/DeleteDialog'
import { EditFeesModal } from '../components/EditFeesModal'
import { FamilyModal, MoveFamilyModal } from '../components/FamilyDialogs'
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Spinner } from '../components/ui'
import { useAuth } from '../lib/auth'
import { money } from '../lib/format'
import { useApi, useDebounced } from '../lib/hooks'
import { useT } from '../lib/i18n'

interface FamilyRow {
  id: number
  full_name: string
  relation: string | null
  phone: string
  phone_alt: string | null
  address: string | null
  children: number
  active_children: number
  kids: { id: number; full_name: string; class_name: string | null; status: string; free: boolean }[]
  monthly_total: number
  balance: number
}

export default function Families() {
  const { t } = useT()
  const { app, can } = useAuth()
  const cur = app?.currency ?? 'USD'
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const { data, error, loading, reload } = useApi<{ rows: FamilyRow[]; total: number; page: number; pageSize: number }>('/guardians', { q: dq, page, pageSize: 24 })
  const [editing, setEditing] = useState<FamilyRow | null>(null)
  const [moving, setMoving] = useState<{ student: { id: number; full_name: string }; guardianId: number } | null>(null)
  const [feesOf, setFeesOf] = useState<number | null>(null)
  const [deleting, setDeleting] = useState<{ kind: 'student' | 'family'; id: number } | null>(null)
  const iconBtn = 'rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-charcoal-900'

  return (
    <div>
      <PageHeader
        icon={<Users className="h-5 w-5" />}
        title={t('fam.title')}
        subtitle={data ? `${data.total} · ${t('fam.subtitle')}` : t('fam.subtitle')}
        actions={
          <>
            <Link to="/trash"><Button variant="secondary" icon={<Trash2 className="h-4 w-4" />}>{t('trash.title')}</Button></Link>
            <Link to="/enroll"><Button icon={<UserPlus className="h-4 w-4" />}>{t('students.new')}</Button></Link>
          </>
        }
      />
      <div className="relative mb-5">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input className="input pl-10" placeholder={t('common.search')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.rows.length ? (
        <Card><EmptyState icon={<Users className="h-6 w-6" />} title={dq ? t('common.noResults') : t('fam.empty')} /></Card>
      ) : (
        <>
          <div className={`grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
            {data.rows.map((g) => (
              <div key={g.id} className="card flex min-w-0 flex-col p-5">
                <div className="flex items-start gap-3">
                  <Avatar name={g.full_name} tone="sage" />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-heading text-base font-semibold text-charcoal-900">{g.full_name}</h3>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      {g.relation && <span>{g.relation}</span>}
                      <span className="tabular inline-flex items-center gap-1"><Phone className="h-3 w-3" />{g.phone}</span>
                    </div>
                  </div>
                  <Badge tone="burgundy">{t('fam.childrenCount', { n: g.children })}</Badge>
                </div>

                <ul className="mt-4 space-y-1.5">
                  {g.kids.map((k) => (
                    <li key={k.id} className="flex items-center gap-1">
                      <Avatar student={k.id} name={k.full_name} size="sm" />
                      <Link to={`/students/${k.id}`} className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-sm hover:bg-cream-50">
                        <span className="block break-words font-medium text-charcoal-900">{k.full_name}</span>
                        <span className="block truncate text-xs text-slate-500">{k.class_name ?? '—'}{k.status !== 'active' ? ` · ${t(`students.status.${k.status}` as never)}` : ''}{k.free && can('fees.read') && <span className="font-semibold text-sage-700"> · {t('enroll.free')}</span>}</span>
                      </Link>
                      {can('fees.write') && <button type="button" className={iconBtn} title={t('students.editFees')} aria-label={`${t('students.editFees')}: ${k.full_name}`} onClick={() => setFeesOf(k.id)}><Wallet className="h-4 w-4" /></button>}
                      <button type="button" className={iconBtn} title={t('fam.move')} aria-label={`${t('fam.move')}: ${k.full_name}`} onClick={() => setMoving({ student: k, guardianId: g.id })}><ArrowRightLeft className="h-4 w-4" /></button>
                      <button type="button" className={`${iconBtn} hover:!bg-red-50 hover:!text-red-600`} title={t('trash.deleteStudent')} aria-label={`${t('trash.deleteStudent')}: ${k.full_name}`} onClick={() => setDeleting({ kind: 'student', id: k.id })}><Trash2 className="h-4 w-4" /></button>
                    </li>
                  ))}
                </ul>

                <dl className="mt-auto grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
                  <div>
                    <dt className="text-slate-500">{t('fam.monthlyTotal')}</dt>
                    <dd className="tabular mt-0.5 text-sm font-semibold text-charcoal-900">{money(g.monthly_total, cur)}</dd>
                  </div>
                  <div className="text-right">
                    <dt className="text-slate-500">{t('fam.balance')}</dt>
                    <dd className={`tabular mt-0.5 text-sm font-semibold ${g.balance > 0 ? 'text-burgundy-700' : 'text-sage-700'}`}>{money(g.balance, cur)}</dd>
                  </div>
                </dl>
                <div className="mt-4 flex gap-2">
                  <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(g)} aria-label={t('fam.edit')} title={t('fam.edit')}><span className="xl:hidden 2xl:inline">{t('fam.editShort')}</span></Button>
                  <Link to={`/enroll?guardianId=${g.id}`} className="min-w-0 flex-1">
                    <Button size="sm" className="w-full whitespace-nowrap" icon={<UserPlus className="h-3.5 w-3.5" />}>{t('fam.addChild')}</Button>
                  </Link>
                  <Button variant="secondary" size="sm" className="text-red-600" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setDeleting({ kind: 'family', id: g.id })} aria-label={t('trash.deleteFamily')} title={t('trash.deleteFamily')} />
                </div>
              </div>
            ))}
          </div>
          {data.total > data.pageSize && (
            <div className="card mt-4"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></div>
          )}
        </>
      )}

      {editing && <FamilyModal family={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
      {moving && <MoveFamilyModal {...moving} onClose={() => setMoving(null)} onMoved={() => { setMoving(null); reload() }} />}
      {feesOf !== null && <EditFeesModal studentId={feesOf} onClose={() => setFeesOf(null)} onSaved={() => { setFeesOf(null); reload() }} />}
      {deleting && <DeleteDialog {...deleting} onClose={() => setDeleting(null)} onDeleted={() => { setDeleting(null); reload() }} />}
    </div>
  )
}
