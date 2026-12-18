import type { Permission, Role } from '../../../../shared/constants.js'

/**
 * Role → permission map. Teachers are additionally *scoped* to their assigned
 * classes inside each service (see scope.ts) — the permission says "may read
 * students", the scope says "only these students".
 */
const ROLE_PERMISSIONS: Record<Role, readonly Permission[] | '*'> = {
  admin: '*',
  teacher: ['dashboard.teacher', 'students.read', 'classes.read', 'attendance.read', 'attendance.write', 'schedule.read', 'schedule.write', 'hifdh.read', 'hifdh.write'],
}

export function can(role: Role, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role]
  return perms === '*' || perms.includes(permission)
}

export function permissionsFor(role: Role): Permission[] | ['*'] {
  const perms = ROLE_PERMISSIONS[role]
  return perms === '*' ? ['*'] : [...perms]
}
