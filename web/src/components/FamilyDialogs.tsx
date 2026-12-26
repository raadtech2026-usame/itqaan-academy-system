import { Check, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { useApi, useDebounced } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { RELATIONS } from './StudentForm'
import { Alert, Button, Field, Modal, Segmented, Spinner } from './ui'

export interface FamilyInfo {
  id: number
  full_name: string
  relation: string | null
  phone: string
  phone_alt: string | null
  address: string | null
}

interface FamilyState { fullName: string; relation: string; phone: string; phoneAlt: string; address: string }
const payload = (f: FamilyState) => ({ ...f, relation: f.relation || null, phoneAlt: f.phoneAlt || null, address: f.address || null })

function FamilyFields({ f, setF, errors }: { f: FamilyState; setF: (f: FamilyState) => void; errors: Record<string, string> }) {
  const { t } = useT()
  // What is saved is shown, even if it is empty or not on the list: saving must not change it unasked.
  const relations = RELATIONS.includes(f.relation) ? RELATIONS : [f.relation, ...RELATIONS]
  return (
    <>
      <Field label={t('form.parentName')} required error={errors.fullName} className="sm:col-span-2">
        <input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
      </Field>
      <Field label={t('enroll.relation')}>
        <select className="input" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}>
          {relations.map((r) => <option key={r} value={r}>{r || '—'}</option>)}
        </select>
      </Field>
      <Field label={t('form.parentPhone')} required error={errors.phone}>
        <input className="input tabular" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      </Field>
      <Field label={t('enroll.phoneAlt')} error={errors.phoneAlt}>
        <input className="input tabular" inputMode="tel" value={f.phoneAlt} onChange={(e) => setF({ ...f, phoneAlt: e.target.value })} />
      </Field>
      <Field label={t('enroll.address')}>
        <input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
      </Field>
    </>
  )
}

export function FamilyModal({ family, onClose, onSaved }: { family: FamilyInfo; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [f, setF] = useState<FamilyState>({
    fullName: family.full_name,
    relation: family.relation ?? '',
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
      await api.put(`/guardians/${family.id}`, payload(f))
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
        <FamilyFields f={f} setF={setF} errors={errors} />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={busy}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}

/** Take a child out of this family: under another registered parent, or a new one. */
export function MoveFamilyModal({ student, guardianId, onClose, onMoved }: {
  student: { id: number; full_name: string }
  guardianId: number
  onClose: () => void
  onMoved: () => void
}) {
  const { t } = useT()
  const toast = useToast()
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data } = useApi<{ rows: (FamilyInfo & { children: number })[] }>(mode === 'existing' ? '/guardians' : null, { q: dq, pageSize: 20 })
  const [picked, setPicked] = useState<number | null>(null)
  const [f, setF] = useState<FamilyState>({ fullName: '', relation: '', phone: '', phoneAlt: '', address: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const rows = (data?.rows ?? []).filter((g) => g.id !== guardianId)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      await api.post(`/students/${student.id}/family`, mode === 'existing' ? { guardianId: picked } : { guardian: payload(f) })
      toast(t('fam.moved', { name: student.full_name }))
      onMoved()
    } catch (err) {
      setErrors(Object.fromEntries(Object.entries((err as ApiError).fields ?? {}).map(([k, v]) => [k.replace('guardian.', ''), v])))
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${t('fam.move')} — ${student.full_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form="move-family" loading={busy} disabled={mode === 'existing' && !picked}>{t('fam.moveDo')}</Button>
        </>
      }
    >
      <form id="move-family" onSubmit={save} className="space-y-4">
        <p className="text-sm text-slate-600">{t('fam.moveHelp')}</p>
        <Segmented value={mode} onChange={setMode} options={[{ value: 'existing', label: t('fam.moveExisting') }, { value: 'new', label: t('fam.moveNew') }]} />
        {mode === 'existing' ? (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="input pl-10" placeholder={t('common.search')} value={q} onChange={(e) => { setQ(e.target.value); setPicked(null) }} />
            </div>
            {!data ? <Spinner /> : !rows.length ? <p className="py-6 text-center text-sm text-slate-500">{t('common.noResults')}</p> : (
              <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200" role="radiogroup">
                {rows.map((g) => (
                  <li key={g.id}>
                    <button type="button" role="radio" aria-checked={picked === g.id} onClick={() => setPicked(g.id)} className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left ${picked === g.id ? 'bg-burgundy-50' : 'hover:bg-cream-50'}`}>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-charcoal-900">{g.full_name}</span>
                        <span className="tabular block text-[11px] text-slate-500">{g.phone} · {t('fam.childrenCount', { n: g.children })}</span>
                      </span>
                      {picked === g.id && <Check className="h-4 w-4 shrink-0 text-burgundy-800" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2"><FamilyFields f={f} setF={setF} errors={errors} /></div>
        )}
      </form>
    </Modal>
  )
}
