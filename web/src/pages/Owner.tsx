import { Building2, Check, Copy, ImageUp, KeyRound, LogOut, PauseCircle, Pencil, PlayCircle, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { primaryShades } from '@shared/brand'
import { OFFERED_MODULES, type SchoolModule } from '@shared/schools'
import { Alert, Badge, Button, Card, Field, Modal, Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'

type L = [so: string, en: string]
const useL = () => {
  const { lang } = useT()
  return (l: L) => l[lang === 'so' ? 0 : 1]
}

interface Owner { username: string; mustChangePassword: boolean }
interface SchoolItem {
  code: string
  name: string
  status: 'creating' | 'active' | 'paused'
  modules: SchoolModule[]
  color: string | null
  accent: string | null
  logo_version: number
  contact_name: string
  contact_phone: string
  isDefault: boolean
  counts: { students: number; users: number; last_login: string | null } | null
}

const MODULES: Record<SchoolModule, L> = {
  attendance: ['Xaadirinta', 'Attendance'],
  hifdh: ["Xifdinta Qur'aanka", "Qur'an hifdh"],
  schedule: ['Jadwalka fasallada', 'Class timetable'],
  finance: ['Lacagaha & mushaharka', 'Fees & payroll'],
  transport: ['Baska', 'Bus'],
  meals: ['Cuntada', 'Meals'],
  website: ['Website-ka', 'Website'],
}
/** Starting points for the common kinds of school; everything can still be changed. */
const KINDS: { key: string; label: L; modules: SchoolModule[]; classes: string }[] = [
  { key: 'madrasa', label: ['Madrasad (xifdi)', 'Madrasah (hifdh)'], modules: ['attendance', 'hifdh', 'schedule', 'finance'], classes: 'Halaqada 1aad\nHalaqada 2aad' },
  { key: 'kg', label: ['Xannaano', 'Kindergarten'], modules: ['attendance', 'schedule', 'finance', 'transport', 'meals'], classes: 'Xannaano 1\nXannaano 2' },
  { key: 'both', label: ['Labadaba', 'Both'], modules: [...OFFERED_MODULES], classes: 'Xannaano\nFasalka 1aad\nFasalka 2aad' },
]
const COLORS = ['#692d40', '#0f766e', '#1d4ed8', '#15803d', '#6d28d9', '#b45309', '#334155']
const DAYS: [number, L][] = [[6, ['Sab', 'Sat']], [0, ['Axd', 'Sun']], [1, ['Isn', 'Mon']], [2, ['Tal', 'Tue']], [3, ['Arb', 'Wed']], [4, ['Kha', 'Thu']], [5, ['Jim', 'Fri']]]

export default function OwnerPage() {
  const [owner, setOwner] = useState<Owner | null | undefined>(undefined)
  useEffect(() => {
    document.title = 'Milkiilaha — Dugsiyada'
    api.get<{ owner: Owner }>('/platform/me').then((r) => setOwner(r.owner)).catch(() => setOwner(null))
  }, [])
  if (owner === undefined) return <Spinner />
  if (!owner || owner.mustChangePassword) return <OwnerSignIn owner={owner} onDone={setOwner} />
  return <Schools owner={owner} onLogout={() => setOwner(null)} />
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

function Schools({ owner, onLogout }: { owner: Owner; onLogout: () => void }) {
  const l = useL()
  const { lang, setLang } = useT()
  const toast = useToast()
  const [list, setList] = useState<SchoolItem[] | null>(null)
  const [form, setForm] = useState<SchoolItem | 'new' | null>(null)
  const [access, setAccess] = useState<{ username: string; password: string } | null>(null)
  const load = useCallback(() => {
    api.get<SchoolItem[]>('/platform/schools').then(setList).catch((e: ApiError) => (e.status === 401 ? onLogout() : toast(e.message, 'error')))
  }, [onLogout, toast])
  useEffect(load, [load])
  async function act(fn: () => Promise<unknown>) {
    try {
      await fn()
      load()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }
  const pause = (s: SchoolItem) => {
    if (s.status === 'active' && !window.confirm(l([`Ma joojinaysaa "${s.name}"? Shaqaalahooda ma geli karaan, laakiin xogtu way joogaysaa.`, `Pause "${s.name}"? Its staff cannot sign in, but the data stays.`]))) return
    act(() => api.put(`/platform/schools/${s.code}/status`, { status: s.status === 'active' ? 'paused' : 'active' }))
  }
  const reset = (s: SchoolItem) => {
    if (!window.confirm(l([`Fure cusub u samee maamulaha "${s.name}"? Kii hore wuu joogsanayaa.`, `Make a new password for the administrator of "${s.name}"? The old one stops working.`]))) return
    act(async () => setAccess(await api.post(`/platform/schools/${s.code}/reset-admin`)))
  }
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Building2 className="h-5 w-5 text-charcoal-900" />
          <span className="font-heading font-bold text-charcoal-900">{l(['Dugsiyada', 'Schools'])}</span>
          <div className="ml-auto flex items-center gap-2 text-sm">
            <button type="button" className="rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100" onClick={() => setLang(lang === 'so' ? 'en' : 'so')}>{lang === 'so' ? 'English' : 'Soomaali'}</button>
            <span className="hidden text-slate-500 sm:inline">{owner.username}</span>
            <Button size="sm" variant="ghost" icon={<LogOut className="h-4 w-4" />} onClick={() => api.post('/platform/logout').finally(onLogout)}>{l(['Ka bax', 'Sign out'])}</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-sm text-slate-600">{l(['Dugsi walba database u gaar ah ayuu leeyahay. Halkan tirooyin keliya ayaa ka muuqda, magacyo iyo lacag midna.', 'Every school has its own database. Only counts show here, never names or money.'])}</p>
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setForm('new')}>{l(['Diiwaangeli dugsi', 'Register a school'])}</Button>
        </div>
        {!list ? <Spinner /> : (
          <div className="grid gap-4 md:grid-cols-2">
            {list.map((s) => (
              <Card key={s.code}>
                <div className="flex items-start gap-3">
                  <SchoolBadge s={s} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-heading font-semibold text-charcoal-900">{s.name}</div>
                    <div className="text-xs text-slate-500">{s.isDefault ? l(['Dugsiga koowaad, halkan lagama maamulo', 'First school, not managed from here']) : `…@${s.code}`}</div>
                  </div>
                  <Badge tone={s.status === 'active' ? 'green' : s.status === 'paused' ? 'red' : 'amber'}>{s.status === 'active' ? l(['Furan', 'Open']) : s.status === 'paused' ? l(['Joogsan', 'Paused']) : l(['Lama dhammayn', 'Unfinished'])}</Badge>
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-xs text-slate-500">
                  <div className="rounded-lg bg-slate-50 py-2"><dd className="tabular text-lg font-bold text-charcoal-900">{s.counts?.students ?? '—'}</dd><dt>{l(['Arday', 'Students'])}</dt></div>
                  <div className="rounded-lg bg-slate-50 py-2"><dd className="tabular text-lg font-bold text-charcoal-900">{s.counts?.users ?? '—'}</dd><dt>{l(['Akoon', 'Logins'])}</dt></div>
                  <div className="rounded-lg bg-slate-50 py-2"><dd className="text-sm font-bold leading-7 text-charcoal-900">{s.counts?.last_login ? new Date(s.counts.last_login).toLocaleDateString('en-GB') : '—'}</dd><dt>{l(['Gelitaankii dambe', 'Last sign-in'])}</dt></div>
                </dl>
                {!s.isDefault && (
                  <>
                    <div className="mt-3 flex flex-wrap gap-1">{s.modules.map((m) => <Badge key={m} tone="gray">{l(MODULES[m])}</Badge>)}</div>
                    {(s.contact_name || s.contact_phone) && <div className="mt-2 text-xs text-slate-500">{[s.contact_name, s.contact_phone].filter(Boolean).join(' · ')}</div>}
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                      <Button size="sm" variant="secondary" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setForm(s)}>{l(['Wax ka beddel', 'Edit'])}</Button>
                      <LogoButton code={s.code} onDone={load} />
                      <Button size="sm" variant="ghost" icon={<KeyRound className="h-3.5 w-3.5" />} onClick={() => reset(s)}>{l(['Fure cusub', 'New password'])}</Button>
                      <Button size="sm" variant="ghost" icon={s.status === 'active' ? <PauseCircle className="h-3.5 w-3.5" /> : <PlayCircle className="h-3.5 w-3.5" />} onClick={() => pause(s)}>{s.status === 'active' ? l(['Jooji', 'Pause']) : l(['Fur', 'Open'])}</Button>
                    </div>
                  </>
                )}
              </Card>
            ))}
          </div>
        )}
      </main>
      {form && <SchoolForm school={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={(a) => { setForm(null); if (a) setAccess(a); load() }} />}
      {access && <AccessModal access={access} onClose={() => setAccess(null)} />}
    </div>
  )
}

function SchoolBadge({ s }: { s: Pick<SchoolItem, 'code' | 'name' | 'color' | 'logo_version' | 'isDefault'> }) {
  const src = s.isDefault ? '/logo.jpg' : s.logo_version ? `/api/settings/logo/${s.code}?v=${s.logo_version}` : null
  if (src) return <img src={src} alt="" className="h-11 w-11 rounded-full border border-slate-200 bg-white object-cover" />
  return <span className="flex h-11 w-11 items-center justify-center rounded-full font-bold text-white" style={{ background: `rgb(${primaryShades(s.color ?? COLORS[0])[800].join(',')})` }}>{s.name[0]?.toUpperCase()}</span>
}

function LogoButton({ code, onDone }: { code: string; onDone: () => void }) {
  const l = useL()
  const toast = useToast()
  const ref = useRef<HTMLInputElement>(null)
  async function pick(file?: File) {
    if (!file) return
    try {
      const img = await createImageBitmap(file)
      const c = document.createElement('canvas')
      c.width = c.height = 512
      const x = c.getContext('2d')!
      x.fillStyle = '#fff'
      x.fillRect(0, 0, 512, 512)
      const k = Math.min(512 / img.width, 512 / img.height)
      x.drawImage(img, (512 - img.width * k) / 2, (512 - img.height * k) / 2, img.width * k, img.height * k)
      await api.put(`/platform/schools/${code}/logo`, { data: c.toDataURL('image/jpeg', 0.9) })
      onDone()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : l(['Sawirka lama akhrin karo.', 'Could not read the picture.']), 'error')
    }
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <Button size="sm" variant="secondary" icon={<ImageUp className="h-3.5 w-3.5" />} onClick={() => ref.current?.click()}>Logo</Button>
    </>
  )
}

/** The sign-in details to hand to the school. The password is shown once and never stored readable. */
function AccessModal({ access, onClose }: { access: { username: string; password: string }; onClose: () => void }) {
  const l = useL()
  const [copied, setCopied] = useState(false)
  const text = `${location.origin}\n${l(['Magaca', 'Username'])}: ${access.username}\n${l(['Furaha', 'Password'])}: ${access.password}`
  return (
    <Modal open onClose={onClose} size="sm" title={l(['Sii maamulaha dugsiga', 'Give this to the school'])} footer={<Button onClick={onClose}>{l(['Waan qaatay', 'Done'])}</Button>}>
      <div className="space-y-3">
        <Alert tone="amber">{l(['Furahan hal mar ayaa la tusayaa. Markuu galo, isagaa mid cusub dooranaya.', 'This password is shown once. They choose their own after signing in.'])}</Alert>
        <pre className="whitespace-pre-wrap break-all rounded-xl bg-slate-50 p-4 text-sm text-charcoal-900">{text}</pre>
        <Button variant="secondary" className="w-full" icon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}>{copied ? l(['La koobiyeeyay', 'Copied']) : l(['Koobiyee', 'Copy'])}</Button>
      </div>
    </Modal>
  )
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${on ? 'border-charcoal-900 bg-charcoal-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'}`}>
      {on && <Check className="h-3 w-3" />}{children}
    </button>
  )
}

function SchoolForm({ school, onClose, onSaved }: { school: SchoolItem | null; onClose: () => void; onSaved: (access?: { username: string; password: string }) => void }) {
  const l = useL()
  const [f, setF] = useState({
    name: school?.name ?? '', code: '', nameAr: '', tagline: '', phone: '', address: '', currency: 'USD',
    workingDays: [6, 0, 1, 2, 3], classes: KINDS[0].classes, modules: school?.modules ?? KINDS[0].modules,
    color: school?.color ?? '#0f766e', accent: school?.accent ?? null as string | null,
    contactName: school?.contact_name ?? '', contactPhone: school?.contact_phone ?? '', adminName: '', adminUsername: 'maamule',
  })
  const [codeTouched, setCodeTouched] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const input = (k: 'name' | 'code' | 'nameAr' | 'tagline' | 'phone' | 'address' | 'currency' | 'contactName' | 'contactPhone' | 'adminName' | 'adminUsername', label: L, required = false, hint?: string) => (
    <Field label={l(label)} required={required} error={errors[k]} hint={hint}>
      <input
        className="input"
        value={f[k]}
        required={required}
        autoCapitalize={k === 'code' || k === 'adminUsername' ? 'none' : undefined}
        onChange={(e) => {
          if (k === 'code') setCodeTouched(true)
          // The code follows the name until it is typed by hand.
          const auto = k === 'name' && !codeTouched ? { code: e.target.value.toLowerCase().replace(/^(madrasatu|madrasada|madrasad|dugsiga|dugsi)\s+/, '').replace(/[^a-z0-9]/g, '').replace(/^[0-9]+/, '').slice(0, 20) } : {}
          set({ [k]: k === 'code' ? e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '') : e.target.value, ...auto })
        }}
      />
    </Field>
  )
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setMsg(null)
    try {
      if (school) {
        await api.put(`/platform/schools/${school.code}`, { name: f.name, modules: f.modules, color: f.color, accent: f.accent, contactName: f.contactName, contactPhone: f.contactPhone })
        onSaved()
      } else {
        const r = await api.post<{ username: string; password: string }>('/platform/schools', { ...f, classes: f.classes.split('\n').map((c) => c.trim()).filter(Boolean) })
        onSaved(r)
      }
    } catch (err) {
      const x = err as ApiError
      setErrors(x.fields)
      setMsg(Object.values(x.fields)[0] ?? x.message)
      setBusy(false)
    }
  }
  const shade = primaryShades(f.color)
  return (
    <Modal open onClose={onClose} size="lg" title={school ? `${l(['Wax ka beddel', 'Edit'])}: ${school.name}` : l(['Diiwaangeli dugsi cusub', 'Register a new school'])}
      footer={<><Button variant="secondary" onClick={onClose}>{l(['Jooji', 'Cancel'])}</Button><Button type="submit" form="school-form" loading={busy}>{school ? l(['Kaydi', 'Save']) : l(['Samee dugsiga', 'Create school'])}</Button></>}>
      <form id="school-form" onSubmit={save} className="space-y-5">
        {msg && <Alert tone="red">{msg}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          {input('name', ['Magaca dugsiga', 'School name'], true, school ? l(['Magaca warbixinnada dugsigu Habaynta ayuu ka beddelaa', 'The school changes the name on its reports in Settings']) : undefined)}
          {!school && input('code', ['Koodhka (ma beddelmo)', 'Code (cannot change)'], true, `${f.adminUsername || 'maamule'}@${f.code || 'alnuur'}`)}
          {input('contactName', ['Qofka lala xiriiro', 'Contact person'])}
          {input('contactPhone', ['Telefoonkiisa', 'Contact phone'])}
        </div>
        <Field label={l(['Qaybaha dugsigu helayo', 'Parts this school gets'])} error={errors.modules}>
          {!school && <div className="mb-2 flex flex-wrap gap-1.5">{KINDS.map((k) => <button key={k.key} type="button" className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-charcoal-800 hover:bg-slate-200" onClick={() => set({ modules: k.modules, classes: k.classes })}>{l(k.label)}</button>)}</div>}
          <div className="flex flex-wrap gap-1.5">
            {OFFERED_MODULES.map((m) => <Toggle key={m} on={f.modules.includes(m)} onClick={() => set({ modules: f.modules.includes(m) ? f.modules.filter((x) => x !== m) : [...f.modules, m] })}>{l(MODULES[m])}</Toggle>)}
          </div>
        </Field>
        <Field label={l(['Midabka', 'Colour'])}>
          <div className="flex flex-wrap items-center gap-2">
            {COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={f.color === c} onClick={() => set({ color: c })} className={`h-8 w-8 rounded-full ring-offset-2 ${f.color === c ? 'ring-2 ring-charcoal-900' : ''}`} style={{ background: c }} />)}
            <input type="color" value={f.color} onChange={(e) => set({ color: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-white" aria-label={l(['Midab kale', 'Another colour'])} />
            <span className="ml-auto flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white" style={{ background: `rgb(${shade[950].join(',')})` }}>{f.name || l(['Tusaale', 'Preview'])}<span className="rounded-md px-2 py-1" style={{ background: `rgb(${shade[800].join(',')})` }}>{l(['Badhan', 'Button'])}</span></span>
          </div>
        </Field>
        {!school && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {input('nameAr', ['Magaca Carabiga', 'Arabic name'])}
              {input('tagline', ['Hal-ku-dhigga', 'Motto'])}
              {input('phone', ['Telefoonka dugsiga', 'School phone'])}
              {input('address', ['Cinwaanka', 'Address'])}
              {input('currency', ['Lacagta (USD, SOS…)', 'Currency (USD, SOS…)'], true)}
              <Field label={l(['Maalmaha shaqada', 'Working days'])} error={errors.workingDays}>
                <div className="flex flex-wrap gap-1">{DAYS.map(([d, n]) => <Toggle key={d} on={f.workingDays.includes(d)} onClick={() => set({ workingDays: f.workingDays.includes(d) ? f.workingDays.filter((x) => x !== d) : [...f.workingDays, d] })}>{l(n)}</Toggle>)}</div>
              </Field>
            </div>
            <Field label={l(['Fasallada (sadar walba hal fasal)', 'Classes (one per line)'])} error={errors.classes} required>
              <textarea className="input" rows={4} value={f.classes} onChange={(e) => set({ classes: e.target.value })} />
            </Field>
            <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
              {input('adminName', ['Magaca maamulaha dugsiga', "School administrator's name"], true)}
              {input('adminUsername', ['Magaca uu ku galayo', 'Sign-in name'], true, l(['Furaha nidaamka ayaa samaynaya', 'The system makes the password']))}
            </div>
          </>
        )}
      </form>
    </Modal>
  )
}
