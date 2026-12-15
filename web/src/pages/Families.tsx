import { Pencil, Phone, Search, UserPlus, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { RELATIONS } from '../components/StudentForm'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination, Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money } from '../lib/format'
import { useApi, useDebounced } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'

interface FamilyRow {
  id: number
  full_name: string
  relation: string | null
  phone: string
  phone_alt: string | null
  address: string | null
  children: number
  active_children: number
  kids: { id: number; full_name: string; class_name: string | null; status: string }[]
  monthly_total: number
  balance: number
}

export default function Families() {
  const { t } = useT()
  const { app } = useAuth()
  const cur = app?.currency ?? 'USD'
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const { data, error, loading, reload } = useApi<{ rows: FamilyRow[]; total: number; page: number; pageSize: number }>('/guardians', { q: dq, page, pageSize: 24 })
  const [editing, setEditing] = useState<FamilyRow | null>(null)

  return (
    <div>
      <PageHeader
        icon={<Users className="h-5 w-5" />}
        title={t('fam.title')}
        subtitle={data ? `${data.total} · ${t('fam.subtitle')}` : t('fam.subtitle')}
        actions={<Link to="/enroll"><Button icon={<UserPlus className="h-4 w-4" />}>{t('students.new')}</Button></Link>}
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
          <div className={`grid gap-4 md:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
            {data.rows.map((g) => (
              <div key={g.id} className="card flex flex-col p-5">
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
                    <li key={k.id}>
                      <Link to={`/students/${k.id}`} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-cream-50">
                        <span className="truncate font-medium text-charcoal-900">{k.full_name}</span>
                        <span className="shrink-0 text-xs text-slate-500">{k.class_name ?? '—'}{k.status !== 'active' ? ` · ${t(`students.status.${k.status}` as never)}` : ''}</span>
                      </Link>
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
                  <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(g)} aria-label={t('fam.edit')} title={t('fam.edit')} />
                  <Link to={`/enroll?guardianId=${g.id}`} className="min-w-0 flex-1">
                    <Button size="sm" className="w-full whitespace-nowrap" icon={<UserPlus className="h-3.5 w-3.5" />}>{t('fam.addChild')}</Button>
                  </Link>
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
    </div>
  )
}

function FamilyModal({ family, onClose, onSaved }: { family: FamilyRow; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [f, setF] = useState({
    fullName: family.full_name,
    relation: family.relation ?? 'Aabe',
    phone: family.phone,
    phoneAlt: family.phone_alt ?? '',
    address: family.address ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      await api.put(`/guardians/${family.id}`, { ...f, phoneAlt: f.phoneAlt || null, address: f.address || null })
      toast(t('fam.saved'))
      onSaved()
    } catch (err) {
      setErrors((err as ApiError).fields ?? {})
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={t('fam.edit')}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Alert tone="blue">{t('fam.editNote')}</Alert></div>
        <Field label={t('form.parentName')} required error={errors.fullName} className="sm:col-span-2">
          <input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        </Field>
        <Field label={t('enroll.relation')}>
          <select className="input" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}>
            {RELATIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        <Field label={t('form.parentPhone')} required error={errors.phone}>
          <input className="input tabular" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label={t('enroll.phoneAlt')} error={errors.phoneAlt}>
          <input className="input tabular" value={f.phoneAlt} onChange={(e) => setF({ ...f, phoneAlt: e.target.value })} />
        </Field>
        <Field label={t('enroll.address')}>
          <input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={busy}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
