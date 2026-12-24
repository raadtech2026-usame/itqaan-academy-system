import { BadgeCheck, CircleDashed, KeyRound, Pencil, Phone, Plus, ShieldCheck, UsersRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { STAFF_POSITIONS, type StaffPosition } from '@shared/constants'
import { initialPermissions, PermissionBadges, PermissionEditor, type LoginRole } from '../components/PermissionEditor'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, Modal, PageHeader, Segmented, Spinner, Switch } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { date, money, relativeTime, todayISO } from '../lib/format'
import { brand, isDefaultSchool } from '../lib/brand'
import { useApi } from '../lib/hooks'
import { useT, type TKey } from '../lib/i18n'
import { useToast } from '../lib/toast'

interface StaffRow {
  id: number
  full_name: string
  position: StaffPosition
  phone: string | null
  monthly_salary: number
  start_date: string | null
  is_active: boolean
  notes: string | null
  user_id: number | null
  username: string | null
  role: LoginRole | null
  permissions: string[] | null
  login_active: boolean | null
  last_login_at: string | null
  classes: { id: number; name: string }[]
  paid_this_month: { id: number; amount: number; expense_date: string } | null
}
interface StaffList {
  rows: StaffRow[]
  period: string
  totals: { active: number; monthlyPayroll: number; withLogin: number }
}

export const positionLabel = (t: (k: TKey) => string, p: string) => t(`staff.pos.${p}` as TKey)

export default function Staff() {
  const { t, lang } = useT()
  const { app, user: me } = useAuth()
  const cur = app?.currency ?? 'USD'
  const { data, error, loading, reload } = useApi<StaffList>('/staff')
  const classes = useApi<{ id: number; name: string }[]>('/classes', { all: 1 })
  const [editing, setEditing] = useState<StaffRow | 'new' | null>(null)
  const [resetting, setResetting] = useState<StaffRow | null>(null)
  const [filter, setFilter] = useState<'all' | StaffPosition>('all')

  const rows = (data?.rows ?? []).filter((r) => filter === 'all' || r.position === filter)
  const positionsInUse = STAFF_POSITIONS.filter((p) => data?.rows.some((r) => r.position === p))

  return (
    <div>
      <PageHeader
        icon={<UsersRound className="h-5 w-5" />}
        title={t('staff.title')}
        subtitle={t('staff.subtitle')}
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>{t('staff.new')}</Button>}
      />

      {data && (
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <div className="text-xs font-semibold text-slate-500">{t('staff.active')}</div>
            <div className="tabular mt-1 font-heading text-2xl font-bold text-charcoal-900">{data.totals.active}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs font-semibold text-slate-500">{t('staff.payroll')}</div>
            <div className="tabular mt-1 font-heading text-2xl font-bold text-burgundy-800">{money(data.totals.monthlyPayroll, cur)}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs font-semibold text-slate-500">{t('staff.withLogin')}</div>
            <div className="tabular mt-1 font-heading text-2xl font-bold text-charcoal-900">{data.totals.withLogin}</div>
          </div>
        </div>
      )}

      {positionsInUse.length > 1 && (
        <div className="mb-5">
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[{ value: 'all' as const, label: t('common.all') }, ...positionsInUse.map((p) => ({ value: p, label: positionLabel(t, p) }))]}
          />
        </div>
      )}

      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !rows.length ? (
        <Card><EmptyState title={t('staff.empty')} action={<Button onClick={() => setEditing('new')}>{t('staff.new')}</Button>} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((s) => (
            <div key={s.id} className={`card flex flex-col p-5 ${s.is_active ? '' : 'opacity-60'}`}>
              <div className="flex items-start gap-3">
                <Avatar name={s.full_name} tone={s.position === 'admin' ? 'burgundy' : s.position === 'teacher' ? 'sage' : 'amber'} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="truncate font-heading text-base font-semibold text-charcoal-900">{s.full_name}</h3>
                    {s.user_id && s.user_id === me?.id && <Badge tone="blue">you</Badge>}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    <span>{positionLabel(t, s.position)}</span>
                    {s.phone && <span className="tabular inline-flex items-center gap-1"><Phone className="h-3 w-3" />{s.phone}</span>}
                  </div>
                </div>
                {!s.is_active && <Badge tone="red">{t('common.inactive')}</Badge>}
              </div>

              <div className="mt-4 flex items-end justify-between gap-3 rounded-xl bg-cream-50 px-3.5 py-2.5">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500">{t('staff.salary')}</div>
                  <div className="tabular font-heading text-lg font-bold text-charcoal-900">{money(s.monthly_salary, cur)}</div>
                </div>
                {s.monthly_salary > 0 &&
                  (s.paid_this_month ? (
                    <Badge tone="green" icon={<BadgeCheck className="h-3 w-3" />}>{t('staff.paidThisMonth')}</Badge>
                  ) : (
                    <Badge tone="amber" icon={<CircleDashed className="h-3 w-3" />}>{t('staff.unpaidThisMonth')}</Badge>
                  ))}
              </div>

              <div className="mt-3 text-xs text-slate-500">
                {s.user_id ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={s.role === 'admin' ? 'burgundy' : s.role === 'manager' ? 'amber' : 'green'} icon={s.role !== 'teacher' ? <ShieldCheck className="h-3 w-3" /> : undefined}>
                      @{s.username}{isDefaultSchool() ? '' : `@${brand.code}`} · {t(`role.${s.role ?? 'teacher'}`)}
                    </Badge>
                    {!s.login_active && <Badge tone="red">{t('staff.loginOff')}</Badge>}
                    {s.login_active && <span>{t('teachers.lastLogin')}: {s.last_login_at ? relativeTime(s.last_login_at, lang) : t('teachers.never')}</span>}
                  </div>
                ) : (
                  <span>{t('staff.noLogin')}</span>
                )}
                {s.user_id && s.login_active && s.role && s.role !== 'admin' && (
                  <div className="mt-2"><PermissionBadges role={s.role} permissions={s.permissions} /></div>
                )}
                {s.role === 'teacher' && s.classes.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">{s.classes.map((c) => <Badge key={c.id} tone="amber">{c.name}</Badge>)}</div>
                )}
                {s.start_date && <div className="mt-2">{t('staff.startDate')}: {date(s.start_date, lang)}</div>}
              </div>

              <div className="mt-auto flex justify-end gap-1 border-t border-slate-100 pt-3">
                {s.user_id && s.login_active && (me?.role === 'admin' || s.role !== 'admin') && (
                  <Button size="sm" variant="ghost" icon={<KeyRound className="h-3.5 w-3.5" />} onClick={() => setResetting(s)}>{t('teachers.resetPassword')}</Button>
                )}
                <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(s)}>{t('common.edit')}</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <StaffModal
          staff={editing === 'new' ? null : editing}
          classes={classes.data ?? []}
          isSelf={editing !== 'new' && !!editing.user_id && editing.user_id === me?.id}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload() }}
        />
      )}
      {resetting && <ResetModal staff={resetting} onClose={() => setResetting(null)} />}
    </div>
  )
}

function StaffModal({ staff, classes, isSelf, onClose, onSaved }: {
  staff: StaffRow | null
  classes: { id: number; name: string }[]
  isSelf: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useT()
  const toast = useToast()
  const { app, user: me } = useAuth()
  const [f, setF] = useState({
    fullName: staff?.full_name ?? '',
    position: staff?.position ?? ('teacher' as StaffPosition),
    phone: staff?.phone ?? '',
    monthlySalary: staff ? String(staff.monthly_salary) : '',
    startDate: staff?.start_date ?? todayISO(),
    isActive: staff?.is_active ?? true,
    notes: staff?.notes ?? '',
  })
  const hadLogin = Boolean(staff?.user_id)
  const [login, setLogin] = useState({
    enabled: staff ? Boolean(staff.user_id && staff.login_active) : true,
    username: staff?.username ?? '',
    role: (staff?.role ?? 'teacher') as LoginRole,
    permissions: initialPermissions(staff?.role ?? 'teacher', staff?.permissions),
    password: '',
    mustChangePassword: true,
    classIds: staff?.classes.map((c) => c.id) ?? [],
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }))

  function choosePosition(p: StaffPosition) {
    setF((x) => ({ ...x, position: p }))
    // Teachers and admins usually need a login; cooks, drivers… usually don't.
    if (!staff) {
      const role: LoginRole = p === 'admin' ? (me?.role === 'admin' ? 'admin' : 'manager') : 'teacher'
      setLogin((l) => ({ ...l, enabled: p === 'teacher' || p === 'admin', role, permissions: initialPermissions(role, null) }))
    }
  }

  /** A new role starts from its default ticks (a manager's from nothing, or the pages they had). */
  function chooseRole(role: LoginRole) {
    if (isSelf || role === login.role) return
    const permissions = role === 'teacher' ? initialPermissions('teacher', null) : role === 'manager' && staff?.role === 'manager' ? initialPermissions('manager', staff.permissions) : []
    setLogin({ ...login, role, permissions })
  }
  const adminTarget = staff?.role === 'admin' && me?.role !== 'admin'

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setMsg(null)
    const body = {
      ...f,
      phone: f.phone || null,
      notes: f.notes || null,
      monthlySalary: Number(f.monthlySalary) || 0,
      startDate: f.startDate || null,
      login: {
        ...login,
        username: login.username || undefined,
        password: login.password || undefined,
        permissions: login.role === 'admin' ? null : login.permissions,
      },
    }
    try {
      if (staff) await api.put(`/staff/${staff.id}`, body)
      else await api.post('/staff', body)
      toast(t('staff.saved'))
      onSaved()
    } catch (err) {
      const ae = err as ApiError
      setErrors(ae.fields ?? {})
      setMsg(ae.message)
    } finally {
      setBusy(false)
    }
  }

  const needsPassword = login.enabled && !hadLogin

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={staff ? `${t('common.edit')} — ${staff.full_name}` : t('staff.new')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form="staff-form" loading={busy}>{t('common.save')}</Button>
        </>
      }
    >
      <form id="staff-form" onSubmit={save} className="space-y-5">
        {msg && <Alert tone="red">{msg}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.name')} required error={errors.fullName} className="sm:col-span-2">
            <input className="input" value={f.fullName} onChange={(e) => set('fullName', e.target.value)} required />
          </Field>
          <Field label={t('staff.position')} required>
            <select className="input" value={f.position} onChange={(e) => choosePosition(e.target.value as StaffPosition)} disabled={isSelf}>
              {STAFF_POSITIONS.map((p) => <option key={p} value={p}>{positionLabel(t, p)}</option>)}
            </select>
          </Field>
          <Field label={t('common.phone')} error={errors.phone}>
            <input className="input tabular" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label={`${t('staff.salary')} (${app?.currency ?? 'USD'})`} error={errors.monthlySalary}>
            <input type="number" min={0} step="0.01" className="input tabular" value={f.monthlySalary} onChange={(e) => set('monthlySalary', e.target.value)} placeholder="0.00" />
          </Field>
          <Field label={t('staff.startDate')}>
            <input type="date" className="input" value={f.startDate} onChange={(e) => set('startDate', e.target.value)} />
          </Field>
          <Field label={t('staff.notes')} className="sm:col-span-2">
            <input className="input" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>
        </div>
        {!isSelf && <Switch checked={f.isActive} onChange={(v) => set('isActive', v)} label={t('common.active')} />}

        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="mb-3 font-heading text-sm font-semibold text-charcoal-900">{t('staff.login')}</div>
          <Switch
            checked={login.enabled}
            disabled={isSelf}
            onChange={(v) => setLogin({ ...login, enabled: v })}
            label={t('staff.loginEnable')}
            description={t('staff.loginHelp')}
          />
          {login.enabled && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0">
                <Field label={t('teachers.username')} required hint={!isDefaultSchool() && login.username ? t('login.nameHere', { name: `${login.username}@${brand.code}` }) : undefined} error={errors['login.username'] ?? errors.username}>
                  <input className="input" autoCapitalize="none" spellCheck={false} value={login.username} onChange={(e) => setLogin({ ...login, username: e.target.value.replace(/\s/g, '') })} />
                </Field>
                <Field label={t('teachers.role')}>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1" role="radiogroup" aria-label={t('teachers.role')}>
                    {(['teacher', 'manager', ...(me?.role === 'admin' || adminTarget ? ['admin'] : [])] as LoginRole[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        role="radio"
                        aria-checked={login.role === r}
                        disabled={(isSelf || adminTarget) && login.role !== r}
                        onClick={() => !adminTarget && chooseRole(r)}
                        className={`rounded-lg px-2 py-2 text-xs font-semibold leading-tight transition sm:text-sm ${login.role === r ? 'bg-white text-burgundy-800 shadow-sm' : 'text-slate-600 hover:text-charcoal-900 disabled:opacity-40'}`}
                      >
                        {t(`role.${r}`)}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>
              {login.role === 'admin' && <p className="text-xs text-slate-500">{t('teachers.adminNote')}</p>}
              {adminTarget && <Alert tone="amber">{t('perm.adminOnly')}</Alert>}
              {needsPassword && (
                <div className="grid gap-4 rounded-xl bg-cream-50 p-4 sm:grid-cols-2">
                  <Field label={t('teachers.password')} required error={errors['login.password']} hint={t('pw.rules')}>
                    <input type="text" className="input" autoComplete="new-password" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} />
                  </Field>
                  <div className="flex items-end pb-2">
                    <Switch checked={login.mustChangePassword} onChange={(v) => setLogin({ ...login, mustChangePassword: v })} label={t('teachers.mustChange')} />
                  </div>
                </div>
              )}
              {login.role !== 'admin' && (
                <div className="rounded-xl border border-slate-200 p-3 sm:p-4">
                  <PermissionEditor role={login.role} value={login.permissions} disabled={isSelf} onChange={(permissions) => setLogin({ ...login, permissions })} />
                </div>
              )}
              {login.role === 'teacher' && (
                <Field label={t('teachers.classes')}>
                  <div className="flex flex-wrap gap-2">
                    {classes.map((c) => {
                      const on = login.classIds.includes(c.id)
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setLogin({ ...login, classIds: on ? login.classIds.filter((x) => x !== c.id) : [...login.classIds, c.id] })}
                          className={`rounded-xl border px-3 py-1.5 text-sm font-semibold transition ${on ? 'border-burgundy-800 bg-burgundy-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-burgundy-300'}`}
                        >
                          {c.name}
                        </button>
                      )
                    })}
                  </div>
                </Field>
              )}
            </div>
          )}
        </div>
      </form>
    </Modal>
  )
}

function ResetModal({ staff, onClose }: { staff: StaffRow; onClose: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [mustChange, setMustChange] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      await api.post(`/users/${staff.user_id}/reset-password`, { password, mustChangePassword: mustChange })
      toast(t('teachers.resetDone'))
      onClose()
    } catch (e2) {
      setErr((e2 as ApiError).fields?.password ?? (e2 as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} size="sm" title={`${t('teachers.resetPassword')} — ${staff.full_name}`}>
      <form onSubmit={save} className="space-y-4">
        <Field label={t('pw.new')} error={err ?? undefined} hint={t('pw.rules')} required>
          <input type="text" className="input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <Switch checked={mustChange} onChange={setMustChange} label={t('teachers.mustChange')} />
        <Button type="submit" loading={busy} className="w-full">{t('teachers.resetPassword')}</Button>
      </form>
    </Modal>
  )
}
