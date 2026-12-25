import { useState, type FormEvent } from 'react'
import { OFFERED_MODULES } from '@shared/schools'
import { Alert, Button, Field, Modal } from '../../components/ui'
import { api, type ApiError } from '../../lib/api'
import { ColorPicker, DAYS, KINDS, MODULES, Toggle, useL, type Access, type L } from './shared'

/** Registers a school: its own database, classes, look and first administrator. */
export function NewSchool({ onClose, onSaved }: { onClose: () => void; onSaved: (access: Access) => void }) {
  const l = useL()
  const [f, setF] = useState({
    name: '', code: '', nameAr: '', tagline: '', phone: '', address: '', currency: 'USD',
    workingDays: [6, 0, 1, 2, 3], classes: KINDS[0].classes, modules: KINDS[0].modules,
    color: '#0f766e' as string | null, accent: null as string | null,
    contactName: '', contactPhone: '', adminName: '', adminUsername: 'maamule',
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
      onSaved(await api.post<Access>('/platform/schools', { ...f, classes: f.classes.split('\n').map((c) => c.trim()).filter(Boolean) }))
    } catch (err) {
      const x = err as ApiError
      setErrors(x.fields)
      setMsg(Object.values(x.fields)[0] ?? x.message)
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} size="lg" title={l(['Diiwaangeli dugsi cusub', 'Register a new school'])}
      footer={<><Button variant="secondary" onClick={onClose}>{l(['Jooji', 'Cancel'])}</Button><Button type="submit" form="school-form" loading={busy}>{l(['Samee dugsiga', 'Create school'])}</Button></>}>
      <form id="school-form" onSubmit={save} className="space-y-5">
        {msg && <Alert tone="red">{msg}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          {input('name', ['Magaca dugsiga', 'School name'], true)}
          {input('code', ['Koodhka (ma beddelmo)', 'Code (cannot change)'], true, `${f.adminUsername || 'maamule'}@${f.code || 'alnuur'}`)}
          {input('contactName', ['Qofka lala xiriiro', 'Contact person'])}
          {input('contactPhone', ['Telefoonkiisa', 'Contact phone'])}
        </div>
        <Field label={l(['Qaybaha dugsigu helayo', 'Parts this school gets'])} error={errors.modules}>
          <div className="mb-2 flex flex-wrap gap-1.5">{KINDS.map((k) => <button key={k.key} type="button" className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-charcoal-800 hover:bg-slate-200" onClick={() => set({ modules: k.modules, classes: k.classes })}>{l(k.label)}</button>)}</div>
          <div className="flex flex-wrap gap-1.5">
            {OFFERED_MODULES.map((m) => <Toggle key={m} on={f.modules.includes(m)} onClick={() => set({ modules: f.modules.includes(m) ? f.modules.filter((x) => x !== m) : [...f.modules, m] })}>{l(MODULES[m])}</Toggle>)}
          </div>
        </Field>
        <Field label={l(['Midabka', 'Colour'])}>
          <ColorPicker value={f.color} onChange={(color) => set({ color })} name={f.name} />
        </Field>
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
      </form>
    </Modal>
  )
}
