import { Check, Copy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { primaryShades } from '@shared/brand'
import type { FormSectionKey } from '@shared/constants'
import { OFFERED_MODULES, type SchoolModule } from '@shared/schools'
import { Alert, Badge, Button, Modal } from '../../components/ui'
import { useT } from '../../lib/i18n'

/** The owner's panel keeps its own words, apart from the schools' dictionary. */
export type L = [so: string, en: string]
export const useL = () => {
  const { lang } = useT()
  return (l: L) => l[lang === 'so' ? 0 : 1]
}

export interface Owner { username: string; mustChangePassword: boolean }
export interface Access { username: string; password: string }
export interface SchoolItem {
  code: string
  name: string
  status: 'creating' | 'active' | 'paused'
  modules: SchoolModule[]
  color: string | null
  accent: string | null
  logo_version: number
  contact_name: string
  contact_phone: string
  created_at: string
  isDefault: boolean
  /** null = its database could not be read. */
  counts: {
    students: number; new_students: number; classes: number; staff: number; users: number; active_users: number
    last_login: string | null; bytes: number; admin: string | null; hidden_sections: FormSectionKey[]
  } | null
}

export const MODULES: Record<SchoolModule, L> = {
  attendance: ['Xaadirinta', 'Attendance'],
  hifdh: ["Xifdinta Qur'aanka", "Qur'an hifdh"],
  schedule: ['Jadwalka fasallada', 'Class timetable'],
  finance: ['Lacagaha & mushaharka', 'Fees & payroll'],
  transport: ['Baska', 'Bus'],
  meals: ['Cuntada', 'Meals'],
  website: ['Website-ka', 'Website'],
}
/** Starting points for the common kinds of school; everything can still be changed. */
export const KINDS: { key: string; label: L; modules: SchoolModule[]; classes: string }[] = [
  { key: 'madrasa', label: ['Madrasad (xifdi)', 'Madrasah (hifdh)'], modules: ['attendance', 'hifdh', 'schedule', 'finance'], classes: 'Halaqada 1aad\nHalaqada 2aad' },
  { key: 'kg', label: ['Xannaano', 'Kindergarten'], modules: ['attendance', 'schedule', 'finance', 'transport', 'meals'], classes: 'Xannaano 1\nXannaano 2' },
  { key: 'both', label: ['Labadaba', 'Both'], modules: [...OFFERED_MODULES], classes: 'Xannaano\nFasalka 1aad\nFasalka 2aad' },
]
export const COLORS = ['#692d40', '#0f766e', '#1d4ed8', '#15803d', '#6d28d9', '#b45309', '#334155']
export const DAYS: [number, L][] = [[6, ['Sab', 'Sat']], [0, ['Axd', 'Sun']], [1, ['Isn', 'Mon']], [2, ['Tal', 'Tue']], [3, ['Arb', 'Wed']], [4, ['Kha', 'Thu']], [5, ['Jim', 'Fri']]]

/** The built-in colour, for a school that has not chosen one. */
export const BUILT_IN_COLOR = '#692d40'
export const shadesOf = (color: string | null) => primaryShades(color ?? BUILT_IN_COLOR)
export const rgb = (c: number[]) => `rgb(${c.join(',')})`

/** "today", "yesterday", "5 days ago". */
export function useAgo() {
  const l = useL()
  return (iso: string | null) => {
    if (!iso) return l(['Weli lama gelin', 'Never'])
    const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const n = Math.round((day(new Date()) - day(new Date(iso))) / 86_400_000)
    return n <= 0 ? l(['Maanta', 'Today']) : n === 1 ? l(['Shalay', 'Yesterday']) : l([`${n} maalmood ka hor`, `${n} days ago`])
  }
}

export function StatusBadge({ status }: { status: SchoolItem['status'] }) {
  const l = useL()
  if (status === 'active') return <Badge tone="green">{l(['Furan', 'Open'])}</Badge>
  if (status === 'paused') return <Badge tone="red">{l(['Joogsan', 'Paused'])}</Badge>
  return <Badge tone="amber">{l(['Lama dhammayn', 'Unfinished'])}</Badge>
}

export function SchoolBadge({ s, size = 'h-11 w-11' }: { s: Pick<SchoolItem, 'code' | 'name' | 'color' | 'logo_version' | 'isDefault'>; size?: string }) {
  const src = s.logo_version ? `/api/settings/logo/${s.code}?v=${s.logo_version}` : s.isDefault ? '/logo.jpg' : null
  if (src) return <img src={src} alt="" className={`${size} shrink-0 rounded-full border border-slate-200 bg-white object-cover`} />
  return <span className={`${size} flex shrink-0 items-center justify-center rounded-full font-bold text-white`} style={{ background: rgb(shadesOf(s.color)[800]) }}>{s.name[0]?.toUpperCase()}</span>
}

export function ColorPicker({ value, onChange, name, allowBuiltIn }: { value: string | null; onChange: (c: string | null) => void; name: string; allowBuiltIn?: boolean }) {
  const l = useL()
  const shade = shadesOf(value)
  return (
    <div className="flex flex-wrap items-center gap-2">
      {allowBuiltIn && <Toggle on={value === null} onClick={() => onChange(null)}>{l(['Midabka asalka ah', 'Original colour'])}</Toggle>}
      {COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={value === c} onClick={() => onChange(c)} className={`h-8 w-8 rounded-full ring-offset-2 ${value === c ? 'ring-2 ring-charcoal-900' : ''}`} style={{ background: c }} />)}
      <input type="color" value={value ?? BUILT_IN_COLOR} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-white" aria-label={l(['Midab kale', 'Another colour'])} />
      <span className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white sm:ml-auto" style={{ background: rgb(shade[950]) }}>{name || l(['Tusaale', 'Preview'])}<span className="rounded-md px-2 py-1" style={{ background: rgb(shade[800]) }}>{l(['Badhan', 'Button'])}</span></span>
    </div>
  )
}

export function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${on ? 'border-charcoal-900 bg-charcoal-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'}`}>
      {on && <Check className="h-3 w-3" />}{children}
    </button>
  )
}

/** The sign-in details to hand to the school. The password is shown once and never stored readable. */
export function AccessModal({ access, onClose }: { access: { username: string; password: string }; onClose: () => void }) {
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
