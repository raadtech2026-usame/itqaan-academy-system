import { ArrowLeft, ImageUp, KeyRound, PauseCircle, PlayCircle, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { FORM_SECTIONS, type FormSectionKey } from '@shared/constants'
import { OFFERED_MODULES, SCHOOL_MODULES, type SchoolModule } from '@shared/schools'
import { Alert, Badge, Button, Card, Field, Switch, Tabs } from '../../components/ui'
import { api, ApiError } from '../../lib/api'
import { useT, type TKey } from '../../lib/i18n'
import { useToast } from '../../lib/toast'
import { ColorPicker, MODULES, SchoolBadge, StatusBadge, useAgo, useL, type Access, type L, type SchoolItem } from './shared'

type Tab = 'overview' | 'look' | 'parts' | 'form' | 'access'
const TABS: { value: Tab; label: L }[] = [
  { value: 'overview', label: ['Guudmar', 'Overview'] },
  { value: 'look', label: ['Magaca & muuqaalka', 'Name & look'] },
  { value: 'parts', label: ['Qaybaha nidaamka', 'Parts of the system'] },
  { value: 'form', label: ['Foomka diiwaangelinta', 'Enrollment form'] },
  { value: 'access', label: ['Gelitaanka', 'Access'] },
]
interface Props { s: SchoolItem; reload: () => Promise<unknown> }

/** Runs a change, says how it went and reads the list again. */
function useChange(reload: Props['reload']) {
  const l = useL()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
      await reload()
      toast(l(['Waa la kaydiyay', 'Saved']))
    } catch (e) {
      const x = e as ApiError
      toast(Object.values(x.fields ?? {})[0] ?? x.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

/** The server takes the details of a school whole, so each tab sends what it changes with the rest as it was. */
const save = (s: SchoolItem, change: Partial<Pick<SchoolItem, 'name' | 'modules' | 'color'> & { contactName: string; contactPhone: string }>) =>
  api.put(`/platform/schools/${s.code}`, { name: s.name, modules: s.modules, color: s.color, accent: s.accent, contactName: s.contact_name, contactPhone: s.contact_phone, ...change })

export function ManageSchool({ s, tab, onTab, onBack, reload, onAccess }: Props & { tab: string | null; onTab: (t: Tab) => void; onBack: () => void; onAccess: (a: Access) => void }) {
  const l = useL()
  const current = TABS.find((x) => x.value === tab)?.value ?? 'overview'
  return (
    <>
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-charcoal-900"><ArrowLeft className="h-4 w-4" />{l(['Dugsiyada', 'Schools'])}</button>
      <div className="flex items-center gap-4">
        <SchoolBadge s={s} size="h-14 w-14" />
        <div className="min-w-0">
          <h1 className="truncate font-heading text-2xl font-bold text-charcoal-900">{s.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500"><StatusBadge status={s.status} />{s.isDefault ? l(['Dugsiga koowaad', 'First school']) : `@${s.code}`}</div>
        </div>
      </div>
      {s.status === 'creating' ? <Alert tone="amber">{l(['Dugsigan samayntiisu ma dhammaan.', 'This school was not finished.'])}</Alert> : (
        <>
          <Tabs value={current} onChange={onTab} tabs={TABS.map((x) => ({ value: x.value, label: l(x.label) }))} />
          {current === 'overview' && <Overview s={s} />}
          {current === 'look' && <Look s={s} reload={reload} />}
          {current === 'parts' && <Parts s={s} reload={reload} />}
          {current === 'form' && <FormParts s={s} reload={reload} />}
          {current === 'access' && <AccessTab s={s} reload={reload} onAccess={onAccess} />}
        </>
      )}
    </>
  )
}

function Overview({ s }: { s: SchoolItem }) {
  const l = useL()
  const ago = useAgo()
  const c = s.counts
  if (!c) return <Alert tone="red">{l(['Database-ka dugsigan lama furi karo hadda.', "This school's database cannot be opened now."])}</Alert>
  const tiles: [L, ReactNode, L?][] = [
    [['Arday', 'Students'], c.students, [`${c.new_students} cusub 30 maalmood`, `${c.new_students} new in 30 days`]],
    [['Fasallo', 'Classes'], c.classes],
    [['Shaqaale', 'Staff'], c.staff],
    [['Akoonno', 'Logins'], c.users, [`${c.active_users} galay 7 maalmood`, `${c.active_users} signed in, 7 days`]],
  ]
  const facts: [L, ReactNode][] = [
    [['Gelitaankii dambe', 'Last sign-in'], ago(c.last_login)],
    [['Maamulaha dugsiga', 'School administrator'], c.admin ?? '—'],
    [['Qofka lala xiriiro', 'Contact person'], [s.contact_name, s.contact_phone].filter(Boolean).join(' · ') || '—'],
    [['Cabbirka xogta', 'Size of the data'], `${(c.bytes / 1_048_576).toFixed(1)} MB`],
    // The first school was there before the list was.
    ...(s.isDefault ? [] : [[['La diiwaangeliyay', 'Registered'], new Date(s.created_at).toLocaleDateString('en-GB')] as [L, ReactNode]]),
  ]
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([label, value, note]) => (
          <div key={label[1]} className="card p-4">
            <div className="text-xs font-semibold text-slate-500">{l(label)}</div>
            <div className="tabular mt-1 font-heading text-3xl font-bold text-charcoal-900">{value}</div>
            {note && <div className="mt-1 text-xs text-slate-500">{l(note)}</div>}
          </div>
        ))}
      </div>
      <Card>
        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([k, v]) => <div key={k[1]}><dt className="text-xs font-semibold text-slate-500">{l(k)}</dt><dd className="mt-0.5 break-words text-sm text-charcoal-900">{v}</dd></div>)}
        </dl>
        <div className="mt-5 flex flex-wrap gap-1 border-t border-slate-100 pt-4">{s.modules.map((m) => <Badge key={m}>{l(MODULES[m])}</Badge>)}</div>
      </Card>
    </div>
  )
}

function Look({ s, reload }: Props) {
  const l = useL()
  const { busy, run } = useChange(reload)
  const from = () => ({ name: s.name, color: s.color, contactName: s.contact_name, contactPhone: s.contact_phone })
  const [f, setF] = useState(from)
  function submit(e: FormEvent) {
    e.preventDefault()
    run(() => save(s, f))
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <Card title={l(['Magaca & midabka', 'Name & colour'])}>
        <form onSubmit={submit} className="space-y-5">
          <Field label={l(['Magaca dugsiga', 'School name'])} required hint={l(['Isla magacan ayaa ka muuqanaya dugsiga iyo warbixinnadiisa', 'The same name shows inside the school and on its reports'])}>
            <input className="input" required minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={l(['Qofka lala xiriiro', 'Contact person'])}><input className="input" maxLength={120} value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} /></Field>
            <Field label={l(['Telefoonkiisa', 'Contact phone'])}><input className="input" maxLength={40} value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} /></Field>
          </div>
          <Field label={l(['Midabka', 'Colour'])}><ColorPicker value={f.color} onChange={(color) => setF({ ...f, color })} name={f.name} allowBuiltIn /></Field>
          <Button type="submit" loading={busy}>{l(['Kaydi', 'Save'])}</Button>
        </form>
      </Card>
      <Card title="Logo">
        <div className="flex flex-col items-center gap-4">
          <SchoolBadge s={s} size="h-28 w-28 text-3xl" />
          <LogoPicker onPick={(data) => run(() => api.put(`/platform/schools/${s.code}/logo`, { data }))} />
          {s.logo_version > 0 && <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => run(() => api.del(`/platform/schools/${s.code}/logo`))}>{s.isDefault ? l(['Ku celi logo-gii hore', 'Back to the original logo']) : l(['Ka saar logo-ga', 'Remove the logo'])}</Button>}
        </div>
      </Card>
    </div>
  )
}

/** Any picture becomes a 512 px square JPEG on white. */
function LogoPicker({ onPick }: { onPick: (data: string) => void }) {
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
      onPick(c.toDataURL('image/jpeg', 0.9))
    } catch {
      toast(l(['Sawirka lama akhrin karo.', 'Could not read the picture.']), 'error')
    }
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <Button size="sm" variant="secondary" icon={<ImageUp className="h-3.5 w-3.5" />} onClick={() => ref.current?.click()}>{l(['Dooro sawir', 'Choose a picture'])}</Button>
    </>
  )
}

const PART_NOTES: Record<SchoolModule, L> = {
  attendance: ['Xaadirinta maalinlaha ah', 'Daily attendance'],
  hifdh: ['Mustawayaal, subac iyo kaarka toddobaadka', 'Levels, review and the weekly card'],
  schedule: ['Jadwalka casharrada', 'Lesson timetable'],
  finance: ['Biilal, lacag-bixin, kharash, mushahar iyo warbixinno', 'Invoices, payments, expenses, payroll and reports'],
  transport: ['Lacagta baska ee ardayda', 'Bus fee of the students'],
  meals: ['Lacagta cuntada ee ardayda', 'Meals fee of the students'],
  website: ['Maamulka itqaanacademy.com', 'Managing itqaanacademy.com'],
}

function Parts({ s, reload }: Props) {
  const l = useL()
  const { busy, run } = useChange(reload)
  const [on, setOn] = useState(s.modules)
  return (
    <Card title={l(['Qaybaha nidaamka', 'Parts of the system'])} subtitle={l(['Qaybta la damiyo dugsiga oo dhan way ka baxaysaa, maamulaha xitaa. Xogteedu ma tirtiranto, markaad shiddona way soo noqonaysaa.', 'A part that is off disappears for the whole school, its administrator too. Its data stays and returns when you switch it on.'])}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => save(s, { modules: on })) }} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {(s.isDefault ? SCHOOL_MODULES : OFFERED_MODULES).map((m) => (
            <Switch key={m} checked={on.includes(m)} onChange={(v) => setOn(v ? [...on, m] : on.filter((x) => x !== m))} label={l(MODULES[m])} description={l(PART_NOTES[m])} />
          ))}
        </div>
        <Button type="submit" loading={busy}>{l(['Kaydi', 'Save'])}</Button>
      </form>
    </Card>
  )
}

function FormParts({ s, reload }: Props) {
  const l = useL()
  const { t } = useT()
  const { busy, run } = useChange(reload)
  const saved = s.counts?.hidden_sections
  const [hidden, setHidden] = useState<FormSectionKey[]>(saved ?? [])
  // The school may have changed it meanwhile.
  useEffect(() => { if (saved) setHidden(saved) }, [saved])
  if (!saved) return <Alert tone="red">{l(['Database-ka dugsigan lama furi karo hadda.', "This school's database cannot be opened now."])}</Alert>
  return (
    <Card title={t('settings.sections')} subtitle={l(['Dami qaybaha uusan dugsigani isticmaalin. Foomka, bogga ardayga iyo warqadda la daabaco way ka baxayaan. Wixii hore loo qoray lama tirtiro.', 'Switch off the parts this school does not use. They leave the form, the student page and the printed form. What was saved before is not deleted.'])}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => api.put(`/platform/schools/${s.code}/form`, { hidden })) }} className="space-y-4">
        <Switch checked disabled onChange={() => {}} label={t('form.s1')} description={t('settings.sectionAlways')} />
        {FORM_SECTIONS.map((k, i) => (
          <Switch key={k} checked={!hidden.includes(k)} onChange={(v) => setHidden(v ? hidden.filter((x) => x !== k) : [...hidden, k])} label={t(`form.s${i + 2}` as TKey)} />
        ))}
        <Button type="submit" loading={busy}>{l(['Kaydi', 'Save'])}</Button>
      </form>
    </Card>
  )
}

function AccessTab({ s, reload, onAccess }: Props & { onAccess: (a: Access) => void }) {
  const l = useL()
  const { busy, run } = useChange(reload)
  const open = s.status === 'active'
  function reset() {
    if (!window.confirm(l([`Fure cusub u samee maamulaha "${s.name}"? Kii hore wuu joogsanayaa.`, `Make a new password for the administrator of "${s.name}"? The old one stops working.`]))) return
    run(async () => onAccess(await api.post<Access>(`/platform/schools/${s.code}/reset-admin`)))
  }
  function toggle() {
    if (open && !window.confirm(l([`Ma joojinaysaa "${s.name}"? Shaqaalaheedu ma geli karaan, laakiin xogtu way joogaysaa.`, `Pause "${s.name}"? Its staff cannot sign in, but the data stays.`]))) return
    run(() => api.put(`/platform/schools/${s.code}/status`, { status: open ? 'paused' : 'active' }))
  }
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title={l(['Maamulaha dugsiga', 'School administrator'])}>
        <p className="text-sm text-slate-600">{l(['Magaca uu ku galo', 'Signs in as'])}: <strong className="break-all text-charcoal-900">{s.counts?.admin ?? '—'}</strong></p>
        <p className="mt-2 text-sm text-slate-500">{l(['Haddii uu furaha ilaaway, halkan mid cusub uga samee. Isagaa markuu galo mid kale dooranaya.', 'If they forgot the password, make a new one here. They choose their own after signing in.'])}</p>
        <Button className="mt-4" variant="secondary" loading={busy} icon={<KeyRound className="h-4 w-4" />} onClick={reset}>{l(['Samee fure cusub', 'Make a new password'])}</Button>
      </Card>
      <Card title={open ? l(['Jooji dugsiga', 'Pause the school']) : l(['Fur dugsiga', 'Open the school'])}>
        <p className="text-sm text-slate-500">{open
          ? l(['Shaqaaluhu ma geli karaan ilaa aad dib u furto. Xogtu waxba kama lumaan.', 'Its staff cannot sign in until you open it again. No data is lost.'])
          : l(['Dugsigu waa joogsan yahay. Markaad furto, wax walba sidoodii ayay ku soo noqonayaan.', 'The school is paused. Opening it brings everything back as it was.'])}</p>
        {open && s.isDefault && <p className="mt-2 text-sm text-slate-500">{l(['Website-ka itqaanacademy.com wuu sii shaqaynayaa.', 'The website itqaanacademy.com keeps working.'])}</p>}
        <Button className="mt-4" variant={open ? 'danger' : 'success'} loading={busy} icon={open ? <PauseCircle className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />} onClick={toggle}>{open ? l(['Jooji', 'Pause']) : l(['Fur', 'Open'])}</Button>
      </Card>
    </div>
  )
}
