import { Check } from 'lucide-react'
import {
  MANAGER_PRESET_PERMISSIONS,
  MANAGER_PRESETS,
  PERMISSION_GROUPS,
  TEACHER_DEFAULT_PERMISSIONS,
  type ManagerPreset,
} from '@shared/constants'
import { useAuth } from '../lib/auth'
import { useT, type TKey } from '../lib/i18n'
import { Badge } from './ui'

export type LoginRole = 'admin' | 'manager' | 'teacher'

/** The ticks shown for an account: its own list, or the role's default when none was saved. */
export function initialPermissions(role: LoginRole, saved: string[] | null | undefined): string[] {
  if (saved) return saved.filter((p) => p !== 'dashboard.teacher')
  return role === 'teacher' ? TEACHER_DEFAULT_PERMISSIONS.filter((p) => p !== 'dashboard.teacher') : []
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Sections a user can open, for the staff card. */
export function PermissionBadges({ role, permissions }: { role: LoginRole; permissions: string[] | null }) {
  const { t } = useT()
  if (role === 'admin') return null
  const list = initialPermissions(role, permissions)
  const open = PERMISSION_GROUPS.filter((g) => list.includes(g.read))
  if (role === 'teacher' && !permissions) return <span className="text-slate-400">{t('perm.teacherDefault')}</span>
  if (!open.length) return <span className="text-red-600">{t('perm.none')}</span>
  return (
    <div className="flex flex-wrap gap-1">
      {open.map((g) => (
        <Badge key={g.key} tone={g.write && list.includes(g.write) ? 'blue' : 'gray'}>
          {t(`perm.short.${g.key}` as TKey)}
        </Badge>
      ))}
    </div>
  )
}

/**
 * The page-by-page ticks for a teacher or manager. "Edit" always brings "view" with it; unticking "view"
 * takes "edit" away. Someone who is not the main administrator can only hand out what they have.
 */
export function PermissionEditor({ role, value, onChange, disabled }: { role: LoginRole; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const { t } = useT()
  const { user, can } = useAuth()
  const mayGrant = (p: string) => user?.role === 'admin' || can(p)

  const toggle = (perm: string, on: boolean, group: (typeof PERMISSION_GROUPS)[number]) => {
    const next = new Set(value)
    if (on) {
      next.add(perm)
      if (perm === group.write) next.add(group.read)
    } else {
      next.delete(perm)
      if (perm === group.read && group.write) next.delete(group.write)
    }
    onChange([...next])
  }
  const applyPreset = (p: ManagerPreset) => onChange(MANAGER_PRESET_PERMISSIONS[p].filter(mayGrant))
  const teacherDefault = TEACHER_DEFAULT_PERMISSIONS.filter((p) => p !== 'dashboard.teacher')
  const isDefault = role === 'teacher' && sameSet(value, teacherDefault)

  const box = (perm: string, group: (typeof PERMISSION_GROUPS)[number], label: string) => {
    const on = value.includes(perm)
    const locked = disabled || (!on && !mayGrant(perm))
    return (
      <label className={`inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold ${locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-cream-50'}`}>
        <input type="checkbox" className="h-4 w-4 accent-burgundy-800" checked={on} disabled={locked} onChange={(e) => toggle(perm, e.target.checked, group)} aria-label={`${t(`perm.g.${group.key}` as TKey)}: ${label}`} />
        <span className="sm:hidden">{label}</span>
      </label>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-charcoal-900">{t('perm.title')}</div>
        {role === 'manager' && !disabled && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">{t('perm.presets')}:</span>
            {MANAGER_PRESETS.map((p) => {
              const active = sameSet(value, MANAGER_PRESET_PERMISSIONS[p].filter(mayGrant))
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${active ? 'border-burgundy-800 bg-burgundy-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-burgundy-300'}`}
                >
                  {active && <Check className="h-3 w-3" />}
                  {t(`perm.preset.${p}` as TKey)}
                </button>
              )
            })}
          </div>
        )}
        {role === 'teacher' && !disabled && !isDefault && (
          <button type="button" className="text-xs font-semibold text-burgundy-800 hover:underline" onClick={() => onChange(teacherDefault)}>
            {t('perm.resetDefault')}
          </button>
        )}
      </div>
      <p className="text-xs text-slate-500">{t(role === 'manager' ? 'perm.managerNote' : 'perm.teacherNote')}</p>

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="hidden grid-cols-[minmax(0,1fr)_5.5rem_7rem] bg-cream-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-500 sm:grid">
          <span>{t('perm.section')}</span>
          <span className="text-center">{t('perm.view')}</span>
          <span className="text-center">{t('perm.edit')}</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {PERMISSION_GROUPS.map((g) => (
            <li key={g.key} className="grid grid-cols-1 items-center gap-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_5.5rem_7rem]">
              <div className="min-w-0">
                <div className="text-sm font-medium text-charcoal-900">{t(`perm.g.${g.key}` as TKey)}</div>
                <div className="text-[11px] text-slate-500">{t(`perm.d.${g.key}` as TKey)}</div>
              </div>
              <div className="flex gap-2 sm:contents">
                <div className="sm:flex sm:justify-center">{box(g.read, g, t('perm.view'))}</div>
                <div className="sm:flex sm:justify-center">{g.write ? box(g.write, g, t('perm.edit')) : <span className="hidden text-center text-slate-300 sm:block">—</span>}</div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {disabled && <p className="text-xs text-amberGold-700">{t('perm.selfLocked')}</p>}
    </div>
  )
}
