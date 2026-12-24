import { PERMISSIONS, type Permission } from './constants.js'

/** The school the system was built for: it keeps its own database, look and usernames exactly as they are. */
export const DEFAULT_SCHOOL_CODE = 'itqaan'

/** Parts of the system a school can have switched on or off. */
export const SCHOOL_MODULES = ['attendance', 'hifdh', 'schedule', 'finance', 'transport', 'meals', 'website'] as const
export type SchoolModule = (typeof SCHOOL_MODULES)[number]

/** What the owner can switch on for a new school. The public website still belongs to the first school only. */
export const OFFERED_MODULES: readonly SchoolModule[] = ['attendance', 'hifdh', 'schedule', 'finance', 'transport', 'meals']

const MODULE_PERMISSIONS: Partial<Record<SchoolModule, readonly Permission[]>> = {
  attendance: ['attendance.read', 'attendance.write'],
  hifdh: ['hifdh.read', 'hifdh.write'],
  schedule: ['schedule.read', 'schedule.write'],
  finance: ['fees.read', 'fees.write', 'expenses.read', 'expenses.write', 'reports.read'],
  website: ['website.manage'],
}

/** Takes away what belongs to a switched-off part, for everyone in the school including its administrator. */
export function withinModules(perms: Permission[] | '*', modules: readonly SchoolModule[]): Permission[] | '*' {
  const off = SCHOOL_MODULES.filter((m) => !modules.includes(m)).flatMap((m) => MODULE_PERMISSIONS[m] ?? [])
  if (!off.length) return perms
  return (perms === '*' ? [...PERMISSIONS] : perms).filter((p) => !off.includes(p))
}

export const SCHOOL_CODE = /^[a-z][a-z0-9]{2,19}$/
export const HEX_COLOR = /^#[0-9a-f]{6}$/i

/**
 * "bahjo@alnuur" → user "bahjo" at school "alnuur". Without a known school after the last @ (a plain
 * username, or an e-mail address) the name is left whole.
 */
export function splitLogin(login: string, isSchool: (code: string) => boolean): { username: string; school: string | null } {
  const at = login.lastIndexOf('@')
  const code = login.slice(at + 1).toLowerCase()
  return at > 0 && SCHOOL_CODE.test(code) && isSchool(code) ? { username: login.slice(0, at), school: code } : { username: login, school: null }
}
