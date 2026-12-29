import { Activity, AlertTriangle, ArrowRight, Building2, CalendarClock, GraduationCap, KeyRound, LayoutDashboard, LogOut, Plus, Search, UserCheck, Users } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Button, Card, EmptyState, Field, Segmented, Spinner, TableWrap, td, th } from '../components/ui'
import { Version } from '../components/Version'
import { api, ApiError } from '../lib/api'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { ManageSchool } from './owner/ManageSchool'
import { NewSchool } from './owner/NewSchool'
import { AccessModal, SchoolBadge, StatusBadge, useAgo, useL, type Access, type L, type Owner, type SchoolItem } from './owner/shared'

export default function OwnerPage() {
  const [owner, setOwner] = useState<Owner | null | undefined>(undefined)
  useEffect(() => {
    document.title = 'Milkiilaha — Dugsiyada'
    api.get<{ owner: Owner }>('/platform/me').then((r) => setOwner(r.owner)).catch(() => setOwner(null))
  }, [])
  const signedOut = useCallback(() => setOwner(null), [])
  if (owner === undefined) return <Spinner />
  if (!owner || owner.mustChangePassword) return <OwnerSignIn owner={owner} onDone={setOwner} />
  return <Panel owner={owner} onLogout={signedOut} />
}

/** Sign-in, and the first change of the temporary password. */
function OwnerSignIn({ owner, onDone }: { owner: Owner | null; onDone: (o: Owner) => void }) {
  const l = useL()
  const [f, setF] = useState({ a: '', b: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = owner
        ? await api.post<{ owner: Owner }>('/platform/change-password', { currentPassword: f.a, newPassword: f.b })
        : await api.post<{ owner: Owner }>('/platform/login', { username: f.a.trim(), password: f.b })
      setF({ a: '', b: '' })
      onDone(r.owner)
    } catch (err) {
      const x = err as ApiError
      setError(Object.values(x.fields)[0] ?? x.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <form key={owner ? 'change' : 'login'} onSubmit={submit} className="card w-full max-w-sm space-y-4 p-7">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-charcoal-900 text-white"><Building2 className="h-5 w-5" /></span>
          <div>
            <h1 className="font-heading text-lg font-bold text-charcoal-900">{l(['Guddiga milkiilaha', 'Owner panel'])}</h1>
            <p className="text-xs text-slate-500">{owner ? l(['Dooro furahaaga cusub', 'Choose your new password']) : l(['Maamulka dugsiyada', 'Managing the schools'])}</p>
          </div>
        </div>
        {error && <Alert tone="red">{error}</Alert>}
        <Field label={owner ? l(['Furaha ku-meel-gaarka ah', 'Temporary password']) : l(['Magaca isticmaalaha', 'Username'])}>
          <input className="input" required autoFocus type={owner ? 'password' : 'text'} autoComplete={owner ? 'current-password' : 'username'} autoCapitalize="none" value={f.a} onChange={(e) => setF({ ...f, a: e.target.value })} />
        </Field>
        <Field label={owner ? l(['Furaha cusub', 'New password']) : l(['Furaha', 'Password'])} hint={owner ? l(['Ugu yaraan 8 xaraf, oo leh xarfo iyo tirooyin', 'At least 8 characters, with letters and numbers']) : undefined}>
          <input className="input" required type="password" autoComplete={owner ? 'new-password' : 'current-password'} value={f.b} onChange={(e) => setF({ ...f, b: e.target.value })} />
        </Field>
        <Button type="submit" size="lg" loading={busy} className="w-full">{owner ? l(['Kaydi', 'Save']) : l(['Gal', 'Sign in'])}</Button>
      </form>
    </div>
  )
}

type View = 'home' | 'schools' | 'activity' | 'account'
const VIEWS: { key: View; label: L; icon: ReactNode }[] = [
  { key: 'home', label: ['Guudmar', 'Overview'], icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
  { key: 'schools', label: ['Dugsiyada', 'Schools'], icon: <Building2 className="h-[18px] w-[18px]" /> },
  { key: 'activity', label: ['Dhaqdhaqaaqa', 'Activity'], icon: <Activity className="h-[18px] w-[18px]" /> },
  { key: 'account', label: ['Akoonkayga', 'My account'], icon: <KeyRound className="h-[18px] w-[18px]" /> },
]

/** The signed-in panel. The open page is kept in the address, so Back and refresh work. */
function Panel({ owner, onLogout }: { owner: Owner; onLogout: () => void }) {
  const l = useL()
  const { lang, setLang } = useT()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [list, setList] = useState<SchoolItem[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [access, setAccess] = useState<Access | null>(null)
  const load = useCallback(
    () => api.get<SchoolItem[]>('/platform/schools').then(setList).catch((e: ApiError) => (e.status === 401 ? onLogout() : toast(e.message, 'error'))),
    [onLogout, toast],
  )
  useEffect(() => { load() }, [load])

  const code = params.get('school')
  const view = code ? 'schools' : (VIEWS.find((v) => v.key === params.get('view'))?.key ?? 'home')
  const go = (v: View) => { setParams(v === 'home' ? {} : { view: v }); window.scrollTo({ top: 0 }) }
  const openSchool = (c: string) => { setParams({ school: c }); window.scrollTo({ top: 0 }) }
  const school = list?.find((s) => s.code === code)
  const add = <Button icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>{l(['Diiwaangeli dugsi', 'Register a school'])}</Button>

  const nav = (cls: (on: boolean) => string) =>
    VIEWS.map((v) => (
      <button key={v.key} type="button" onClick={() => go(v.key)} aria-current={view === v.key ? 'page' : undefined} className={cls(view === v.key)}>
        {v.icon}{l(v.label)}
      </button>
    ))

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-charcoal-900 p-4 text-slate-300 lg:flex">
        <div className="mb-6 flex items-center gap-3 px-2 pt-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white"><Building2 className="h-5 w-5" /></span>
          <div>
            <div className="font-heading font-bold text-white">{l(['Milkiilaha', 'Owner'])}</div>
            <div className="text-[11px] text-slate-400">{l(['Maamulka dugsiyada', 'Managing the schools'])}</div>
          </div>
        </div>
        <nav className="space-y-1">{nav((on) => `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${on ? 'bg-white/10 text-white' : 'hover:bg-white/5 hover:text-white'}`)}</nav>
        <div className="mt-auto border-t border-white/10 px-3 pt-4 text-xs text-slate-400">{owner.username}<Version className="mt-1 text-[11px]" /></div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <Building2 className="h-5 w-5 text-charcoal-900 lg:hidden" />
            <span className="font-heading font-bold text-charcoal-900">{l(VIEWS.find((v) => v.key === view)!.label)}</span>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" className="rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100" onClick={() => setLang(lang === 'so' ? 'en' : 'so')}>{lang === 'so' ? 'English' : 'Soomaali'}</button>
              <Button size="sm" variant="ghost" icon={<LogOut className="h-4 w-4" />} onClick={() => api.post('/platform/logout').finally(onLogout)}>{l(['Ka bax', 'Sign out'])}</Button>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2 lg:hidden">{nav((on) => `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${on ? 'bg-charcoal-900 text-white' : 'text-slate-600'}`)}</nav>
        </header>
        <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
          {view === 'account' ? <Account onExpired={onLogout} />
            : view === 'activity' ? <ActivityList />
            : !list ? <Spinner />
            : code ? (
              school
                ? <ManageSchool key={school.code} s={school} tab={params.get('tab')} onTab={(tab) => setParams({ school: school.code, tab })} onBack={() => go('schools')} reload={load} onAccess={setAccess} />
                : <Card><EmptyState title={l(['Dugsigan lama helin', 'School not found'])} action={<Button onClick={() => go('schools')}>{l(['Dugsiyada', 'Schools'])}</Button>} /></Card>
            )
            : view === 'schools' ? <SchoolList list={list} onOpen={openSchool} add={add} />
            : <Home list={list} onOpen={openSchool} onAll={() => go('schools')} onActivity={() => go('activity')} add={add} />}
          <Version className="text-center text-xs text-slate-500 lg:hidden" />
        </main>
      </div>
      {adding && <NewSchool onClose={() => setAdding(false)} onSaved={(a) => { setAdding(false); setAccess(a); load() }} />}
      {access && <AccessModal access={access} onClose={() => setAccess(null)} />}
    </div>
  )
}

// ───────────── Overview ─────────────

function Tile({ icon, label, value, note }: { icon: ReactNode; label: string; value: number; note: string }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between text-slate-400"><span className="text-xs font-semibold text-slate-500">{label}</span>{icon}</div>
      <div className="tabular mt-2 font-heading text-3xl font-bold text-charcoal-900">{value}</div>
      <div className="mt-1 text-xs text-slate-500">{note}</div>
    </div>
  )
}

/** What deserves the owner's eye, most serious first. */
function warnings(s: SchoolItem): L[] {
  if (s.status === 'creating') return [['Samaynteedu ma dhammaan', 'Was not finished']]
  if (s.status === 'paused') return [['Way joogsan tahay, shaqaaluhu ma geli karaan', 'Paused, its staff cannot sign in']]
  if (!s.counts) return [['Database-keeda lama furi karo', 'Its database cannot be opened']]
  const out: L[] = []
  const last = s.counts.last_login
  if (!last) out.push(['Weli cidna ma gelin', 'Nobody has signed in yet'])
  else if (Date.now() - new Date(last).getTime() > 14 * 86_400_000) out.push(['Cidna ma gelin 14-kii maalmood ee dambe', 'Nobody signed in for 14 days'])
  if (!s.counts.students) out.push(['Weli arday lama gelin', 'No students yet'])
  if (!s.isDefault && !s.logo_version) out.push(['Logo ma laha', 'Has no logo'])
  return out
}

function Home({ list, onOpen, onAll, onActivity, add }: { list: SchoolItem[]; onOpen: (code: string) => void; onAll: () => void; onActivity: () => void; add: ReactNode }) {
  const l = useL()
  const sum = (k: 'students' | 'new_students' | 'staff' | 'users' | 'active_users' | 'classes') => list.reduce((n, s) => n + (s.counts?.[k] ?? 0), 0)
  const open = list.filter((s) => s.status === 'active').length
  const todo = list.flatMap((s) => warnings(s).map((w) => ({ s, w })))
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-slate-600">{l(['Dhammaan dugsiyada hal meel. Halkan tirooyin keliya ayaa ka muuqda: magacyada ardayda iyo lacagta lama tuso.', "All schools in one place. Only counts show here, never students' names or money."])}</p>
        {add}
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile icon={<Building2 className="h-4 w-4" />} label={l(['Dugsiyo', 'Schools'])} value={list.length} note={l([`${open} furan`, `${open} open`])} />
        <Tile icon={<GraduationCap className="h-4 w-4" />} label={l(['Arday', 'Students'])} value={sum('students')} note={l([`${sum('new_students')} cusub 30 maalmood`, `${sum('new_students')} new in 30 days`])} />
        <Tile icon={<Users className="h-4 w-4" />} label={l(['Shaqaale', 'Staff'])} value={sum('staff')} note={l([`${sum('classes')} fasal`, `${sum('classes')} classes`])} />
        <Tile icon={<UserCheck className="h-4 w-4" />} label={l(['Galay 7 maalmood', 'Signed in, 7 days'])} value={sum('active_users')} note={l([`${sum('users')} akoon guud ahaan`, `of ${sum('users')} logins`])} />
      </div>
      <SchoolTable list={list} onOpen={onOpen} title={l(['Dugsiyada', 'Schools'])} actions={<Button size="sm" variant="ghost" onClick={onAll}>{l(['Eeg dhammaan', 'See all'])}</Button>} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={l(['U baahan in la eego', 'Needs a look'])} padded={false}>
          {todo.length ? (
            <ul className="divide-y divide-slate-100">
              {todo.map(({ s, w }, i) => (
                <li key={i}>
                  <button type="button" onClick={() => onOpen(s.code)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-slate-50">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amberGold-600" />
                    <span className="min-w-0 flex-1 text-sm"><strong className="text-charcoal-900">{s.name}</strong><span className="block text-xs text-slate-500">{l(w)}</span></span>
                    <ArrowRight className="h-4 w-4 text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="p-5 text-sm text-slate-500">{l(['Wax walba waa hagaagsan yihiin.', 'Everything is in order.'])}</p>}
        </Card>
        <ActivityList short onAll={onActivity} />
      </div>
    </>
  )
}

// ───────────── Schools ─────────────

function SchoolTable({ list, onOpen, title, actions }: { list: SchoolItem[]; onOpen: (code: string) => void; title?: string; actions?: ReactNode }) {
  const l = useL()
  const ago = useAgo()
  return (
    <Card padded={false} title={title} actions={actions}>
      {!list.length ? <EmptyState title={l(['Dugsi lama helin', 'No school found'])} /> : (
        <TableWrap>
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="bg-slate-50/70">
              <tr>
                <th className={th}>{l(['Dugsiga', 'School'])}</th>
                <th className={`${th} text-right`}>{l(['Arday', 'Students'])}</th>
                <th className={`${th} text-right`}>{l(['Fasallo', 'Classes'])}</th>
                <th className={`${th} text-right`}>{l(['Shaqaale', 'Staff'])}</th>
                <th className={th}>{l(['Gelitaankii dambe', 'Last sign-in'])}</th>
                <th className={th}>{l(['Xaaladda', 'Status'])}</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((s) => (
                <tr key={s.code} className="cursor-pointer hover:bg-slate-50" onClick={() => onOpen(s.code)}>
                  <td className={td}>
                    <div className="flex items-center gap-3">
                      <SchoolBadge s={s} size="h-9 w-9" />
                      <div><div className="font-semibold text-charcoal-900">{s.name}</div><div className="text-xs text-slate-500">{s.isDefault ? l(['Dugsiga koowaad', 'First school']) : `@${s.code}`}</div></div>
                    </div>
                  </td>
                  <td className={`${td} tabular text-right font-semibold`}>{s.counts?.students ?? '—'}</td>
                  <td className={`${td} tabular text-right`}>{s.counts?.classes ?? '—'}</td>
                  <td className={`${td} tabular text-right`}>{s.counts?.staff ?? '—'}</td>
                  <td className={td}>{s.counts ? ago(s.counts.last_login) : '—'}</td>
                  <td className={td}><StatusBadge status={s.status} /></td>
                  <td className={`${td} text-right`}><Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); onOpen(s.code) }}>{l(['Maamul', 'Manage'])}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </Card>
  )
}

function SchoolList({ list, onOpen, add }: { list: SchoolItem[]; onOpen: (code: string) => void; add: ReactNode }) {
  const l = useL()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'all' | 'active' | 'paused'>('all')
  const text = q.trim().toLowerCase()
  const shown = list.filter((s) => (status === 'all' || s.status === status) && [s.name, s.code, s.contact_name, s.contact_phone].some((x) => x.toLowerCase().includes(text)))
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[12rem] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={l(['Raadi dugsi…', 'Find a school…'])} aria-label={l(['Raadi dugsi', 'Find a school'])} />
        </label>
        <Segmented value={status} onChange={setStatus} options={[{ value: 'all', label: l(['Dhammaan', 'All']) }, { value: 'active', label: l(['Furan', 'Open']) }, { value: 'paused', label: l(['Joogsan', 'Paused']) }]} />
        <div className="sm:ml-auto">{add}</div>
      </div>
      <SchoolTable list={shown} onOpen={onOpen} />
    </>
  )
}

// ───────────── Activity ─────────────

const ACTIONS: Record<string, L> = {
  'school.create': ['Dugsi cusub ayaa la sameeyay', 'School registered'],
  'school.update': ['Xogta ama qaybaha ayaa la beddelay', 'Details or parts changed'],
  'school.logo': ['Logo cusub', 'New logo'],
  'school.logo_removed': ['Logo-ga waa la saaray', 'Logo removed'],
  'school.form': ['Foomka diiwaangelinta ayaa la beddelay', 'Enrollment form changed'],
  'school.active': ['Dugsiga waa la furay', 'School opened'],
  'school.paused': ['Dugsiga waa la joojiyay', 'School paused'],
  'school.reset_admin': ['Fure cusub ayaa loo sameeyay maamulaha', 'New administrator password'],
}
interface LogRow { id: number; action: string; school: string | null; school_name: string | null; username: string | null; created_at: string }

function ActivityList({ short, onAll }: { short?: boolean; onAll?: () => void }) {
  const l = useL()
  const [rows, setRows] = useState<LogRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api.get<LogRow[]>('/platform/activity').then(setRows).catch((e: ApiError) => setError(e.message)) }, [])
  return (
    <Card title={l(['Wixii aad samaysay', 'What was done here'])} padded={false} actions={onAll && <Button size="sm" variant="ghost" onClick={onAll}>{l(['Eeg dhammaan', 'See all'])}</Button>}>
      {error ? <div className="p-5"><Alert tone="red">{error}</Alert></div> : !rows ? <Spinner /> : !rows.length ? <p className="p-5 text-sm text-slate-500">{l(['Weli waxba.', 'Nothing yet.'])}</p> : (
        <ul className="divide-y divide-slate-100">
          {rows.slice(0, short ? 5 : undefined).map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <CalendarClock className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1"><span className="text-charcoal-900">{l(ACTIONS[r.action] ?? [r.action, r.action])}</span><span className="block text-xs text-slate-500">{[r.school_name ?? r.school, r.username].filter(Boolean).join(' · ')}</span></span>
              <time className="tabular shrink-0 text-xs text-slate-500">{new Date(r.created_at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ───────────── The owner's own password ─────────────

function Account({ onExpired }: { onExpired: () => void }) {
  const l = useL()
  const toast = useToast()
  const empty = { currentPassword: '', newPassword: '', again: '' }
  const [f, setF] = useState(empty)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (f.newPassword !== f.again) return setError(l(['Labada fure ee cusub isku mid ma aha', 'The two new passwords differ']))
    setBusy(true)
    try {
      await api.post('/platform/change-password', { currentPassword: f.currentPassword, newPassword: f.newPassword })
      setF(empty)
      toast(l(['Furaha waa la beddelay', 'Password changed']))
    } catch (err) {
      const x = err as ApiError
      if (x.status === 401) return onExpired()
      setError(Object.values(x.fields)[0] ?? x.message)
    } finally {
      setBusy(false)
    }
  }
  const input = (k: keyof typeof f, label: L, auto: string, hint?: L) => (
    <Field label={l(label)} hint={hint && l(hint)}><input className="input" type="password" required autoComplete={auto} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  )
  return (
    <Card title={l(['Beddel furahaaga', 'Change your password'])} className="max-w-md">
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="red">{error}</Alert>}
        {input('currentPassword', ['Furaha hadda', 'Current password'], 'current-password')}
        {input('newPassword', ['Furaha cusub', 'New password'], 'new-password', ['Ugu yaraan 8 xaraf, oo leh xarfo iyo tirooyin', 'At least 8 characters, with letters and numbers'])}
        {input('again', ['Ku celi furaha cusub', 'New password again'], 'new-password')}
        <Button type="submit" loading={busy}>{l(['Kaydi', 'Save'])}</Button>
      </form>
    </Card>
  )
}
