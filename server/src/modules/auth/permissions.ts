import { withinModules } from '../../../../shared/schools.js'
import { currentSchool } from '../../schools/context.js'
import { effectivePermissions, hasPermission, type Permission, type Role } from '../../../../shared/constants.js'

/**
 * Who may do what. admin = everything; manager / teacher = the pages ticked for them on the Staff page
 * (teachers fall back to the default teacher pages). Teachers are additionally *scoped* to their assigned
 * classes inside each service (see scope.ts) — the permission says "may read students", the scope says
 * "only these students".
 */
export interface PermissionHolder {
  role: Role
  permissions: Permission[] | '*'
}

export function can(user: PermissionHolder, permission: Permission): boolean {
  return hasPermission(user.permissions, permission)
}

/** What a user may do here: their own access, minus the parts their school does not have. */
export const permissionsOf = (role: Role, custom: readonly string[] | null | undefined) =>
  withinModules(effectivePermissions(role, custom), currentSchool().modules)

/** The list sent to the browser ('*' for admin). */
export function permissionsFor(role: Role, custom: readonly string[] | null | undefined): Permission[] | ['*'] {
  const perms = permissionsOf(role, custom)
  return perms === '*' ? ['*'] : perms
}

/** Admin and managers see every class; teachers only their own. */
export const seesAllClasses = (user: { role: Role }) => user.role !== 'teacher'
