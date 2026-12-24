import { Check, Eye } from 'lucide-react'
import {
  ACCESS_AREAS,
  areaLevel,
  MANAGER_PRESETS,
  normalizePermissions,
  presetPermissions,
  setAreaLevel,
  TEACHER_DEFAULT_PERMISSIONS,
  type AccessArea,
  type AccessLevel,
  type AccessSection,
  type Permission,
} from '@shared/constants'
import { SCHOOL_MODULES, withinModules } from '@shared/schools'
import { useAuth } from '../lib/auth'
import { useT, type TKey } from '../lib/i18n'
import { menuFor } from '../lib/nav'
import { Badge } from './ui'

export type LoginRole = 'admin' | 'manager' | 'teacher'

const SECTIONS: AccessSection[] = ['academics', 'finance', 'admin']

/** What an account starts from: its own saved list, or the role's default when none was saved. */
export function initialPermissions(role: LoginRole, saved: string[] | null | undefined): string[] {
  if (saved) return normalizePermissions(saved)
  return role === 'teacher' ? [...TEACHER_DEFAULT_PERMISSIONS] : normalizePermissions([])
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Open areas and their level, for the staff card. */
export function PermissionBadges({ role, permissions }: { role: LoginRole; permissions: string[] | null }) {
  const { t } = useT()
  if (role === 'admin') return null
  if (role === 'teacher' && !permissions) return <span className="text-slate-400">{t('perm.teacherDefault')}</span>
  const open = ACCESS_AREAS.map((a) => ({ a, level: areaLevel(permissions ?? [], a) })).filter((x) => x.level)
  if (!open.length) return <span className="text-red-600">{t('perm.none')}</span>
  return (
    <div className="flex flex-wrap gap-1">
      {open.map(({ a, level }) => (
        <Badge key={a.key} tone={level === 'view' ? 'gray' : 'blue'}>
          {t(`perm.a.${a.key}` as TKey)} · {t(`perm.l.${level!}`)}
        </Badge>
      ))}
    </div>
  )
}

/**
 * One choice per area: closed, view or manage. Someone who is not the main administrator can only hand out
 * levels they have themselves. The menu at the bottom is worked out by the same code as the real menu.
 */
export function PermissionEditor({ role, value, onChange, disabled }: { role: LoginRole; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const { t } = useT()
  const { can, app } = useAuth()
  // Areas of a part this school does not have are left out altogether.
  const available = ACCESS_AREAS.filter((a) => a.levels.some((l) => withinModules([...l.grants], app?.modules ?? SCHOOL_MODULES).length))
  const mayGrant = (area: AccessArea, level: AccessLevel) => area.levels.find((l) => l.key === level)!.grants.every((p) => can(p))
  const isDefault = role === 'teacher' && sameSet(value, TEACHER_DEFAULT_PERMISSIONS)

  const setSection = (section: AccessSection, open: boolean) =>
    onChange(
      available.filter((a) => a.section === section).reduce<string[]>((perms, a) => {
        const top = [...a.levels].reverse().find((l) => mayGrant(a, l.key))
        return open ? (top ? setAreaLevel(perms, a, top.key) : perms) : setAreaLevel(perms, a, null)
      }, value),
    )

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-charcoal-900">{t('perm.title')}</div>
          {role === 'teacher' && !disabled && !isDefault && (
            <button type="button" className="text-xs font-semibold text-burgundy-800 hover:underline" onClick={() => onChange([...TEACHER_DEFAULT_PERMISSIONS])}>
              {t('perm.resetDefault')}
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">{t(role === 'manager' ? 'perm.managerNote' : 'perm.teacherNote')}</p>
      </div>

      {role === 'manager' && !disabled && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">{t('perm.presets')}:</span>
          {MANAGER_PRESETS.map((p) => {
            const preset = presetPermissions(p)
            if (!preset.every((x) => can(x))) return null
            const active = sameSet(value, preset)
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(preset)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${active ? 'border-burgundy-800 bg-burgundy-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-burgundy-300'}`}
              >
                {active && <Check className="h-3 w-3" />}
                {t(`perm.preset.${p}`)}
              </button>
            )
          })}
        </div>
      )}

      {SECTIONS.map((section) => {
        const areas = available.filter((a) => a.section === section)
        if (!areas.length) return null
        return (
          <section key={section} className="overflow-hidden rounded-xl border border-slate-200">
            <header className="flex items-center justify-between gap-2 bg-cream-50 px-3 py-2">
              <span className="text-xs font-bold text-charcoal-900">{t(`perm.sec.${section}`)}</span>
              {!disabled && areas.length > 1 && (
                <span className="flex gap-3 text-xs font-semibold text-burgundy-800">
                  <button type="button" className="hover:underline" onClick={() => setSection(section, true)}>{t('perm.openAll')}</button>
                  <button type="button" className="hover:underline" onClick={() => setSection(section, false)}>{t('perm.closeAll')}</button>
                </span>
              )}
            </header>
            <ul className="divide-y divide-slate-100">
              {areas.map((a) => {
                const level = areaLevel(value, a)
                const name = t(`perm.a.${a.key}` as TKey)
                return (
                  <li key={a.key} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className={`text-sm font-medium ${level ? 'text-charcoal-900' : 'text-slate-500'}`}>{name}</div>
                      {level && <div className="text-xs text-slate-500">{t(`perm.a.${a.key}.${level}` as TKey)}</div>}
                    </div>
                    <div className="flex shrink-0 gap-0.5 self-start rounded-lg bg-slate-100 p-0.5 sm:self-auto" role="radiogroup" aria-label={name}>
                      {([null, ...a.levels.map((l) => l.key)] as (AccessLevel | null)[]).map((l) => {
                        const on = l === level
                        return (
                          <button
                            key={l ?? 'off'}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            disabled={disabled || (!on && l !== null && !mayGrant(a, l))}
                            onClick={() => onChange(setAreaLevel(value, a, l))}
                            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed ${
                              on ? (l ? 'bg-burgundy-800 text-white shadow-sm' : 'bg-white text-slate-700 shadow-sm') : 'text-slate-600 hover:text-charcoal-900 disabled:opacity-40'
                            }`}
                          >
                            {t(`perm.l.${l ?? 'off'}`)}
                          </button>
                        )
                      })}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}

      <div className="rounded-xl bg-cream-50 p-3" aria-live="polite">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-charcoal-900"><Eye className="h-3.5 w-3.5" />{t('perm.preview')}</div>
        <div className="flex flex-wrap gap-1.5">
          {menuFor([...withinModules(value as Permission[], app?.modules ?? SCHOOL_MODULES)]).map((i) => (
            <span key={i.to} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-charcoal-800">
              <i.icon className="h-3.5 w-3.5 text-burgundy-700" />{t(i.label)}
            </span>
          ))}
        </div>
      </div>
      {disabled && <p className="text-xs text-amberGold-700">{t('perm.selfLocked')}</p>}
    </div>
  )
}
