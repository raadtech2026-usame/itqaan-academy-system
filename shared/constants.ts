/**
 * admin   = Maamulaha guud: every page, every class.
 * manager = Maamule: only the pages ticked for them (e.g. finance, enrollment, operations), every class.
 * teacher = Macallin: only their own classes; the default teacher pages unless the admin ticks others.
 */
export const ROLES = ['admin', 'manager', 'teacher'] as const
export type Role = (typeof ROLES)[number]

export const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'excused'] as const
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number]

export const STUDENT_STATUSES = ['active', 'inactive', 'graduated', 'withdrawn'] as const
export type StudentStatus = (typeof STUDENT_STATUSES)[number]

/** Paper form §4 "Dabeecaddiisu" checkboxes. */
export const TEMPERAMENTS = ['calm', 'energetic', 'shy', 'sociable'] as const
export type Temperament = (typeof TEMPERAMENTS)[number]

export const PAYMENT_METHODS = ['cash', 'evc_plus', 'edahab', 'zaad', 'bank', 'other'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const INVOICE_STATUSES = ['unpaid', 'partial', 'paid', 'void'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

/** Staff positions (Shaqaalaha) — teachers and every other employee. */
export const STAFF_POSITIONS = ['teacher', 'admin', 'assistant', 'cook', 'driver', 'cleaner', 'guard', 'other'] as const
export type StaffPosition = (typeof STAFF_POSITIONS)[number]

/** Expense categories (Qarashaadka). 'salary' rows are created by payroll. */
export const EXPENSE_CATEGORIES = ['salary', 'rent', 'utilities', 'food', 'transport', 'supplies', 'maintenance', 'other'] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

export const ENROLLMENT_FIELD_TYPES = ['text', 'textarea', 'number', 'date', 'select', 'checkbox', 'phone'] as const
export type EnrollmentFieldType = (typeof ENROLLMENT_FIELD_TYPES)[number]

/**
 * Permission catalogue. Roles map to permissions in server/src/modules/auth/permissions.ts.
 * New modules add their own permission strings here.
 */
export const PERMISSIONS = [
  'dashboard.executive',
  'dashboard.teacher',
  'students.read',
  'students.read.financial',
  'students.write',
  'classes.read',
  'classes.write',
  'users.manage',
  'attendance.read',
  'attendance.write',
  'fees.read',
  'fees.write',
  'reports.read',
  'settings.manage',
  'expenses.read',
  'expenses.write',
  'staff.manage',
  'schedule.read',
  'schedule.write',
  'hifdh.read',
  'hifdh.write',
  'website.manage',
] as const
export type Permission = (typeof PERMISSIONS)[number]

/** What a teacher may do when the admin has not ticked anything special for them. */
export const TEACHER_DEFAULT_PERMISSIONS: readonly Permission[] = [
  'dashboard.teacher',
  'students.read',
  'classes.read',
  'attendance.read',
  'attendance.write',
  'schedule.read',
  'schedule.write',
  'hifdh.read',
  'hifdh.write',
]

/**
 * The pages an admin can open or close for a teacher or manager: a "view" permission and, where it
 * exists, an "edit" one. Edit always brings view with it.
 */
export const PERMISSION_GROUPS: readonly { key: string; read: Permission; write?: Permission }[] = [
  { key: 'dashboard', read: 'dashboard.executive' },
  { key: 'students', read: 'students.read', write: 'students.write' },
  { key: 'attendance', read: 'attendance.read', write: 'attendance.write' },
  { key: 'hifdh', read: 'hifdh.read', write: 'hifdh.write' },
  { key: 'schedule', read: 'schedule.read', write: 'schedule.write' },
  { key: 'classes', read: 'classes.read', write: 'classes.write' },
  { key: 'fees', read: 'fees.read', write: 'fees.write' },
  { key: 'expenses', read: 'expenses.read', write: 'expenses.write' },
  { key: 'reports', read: 'reports.read' },
  { key: 'staff', read: 'staff.manage' },
  { key: 'settings', read: 'settings.manage' },
  { key: 'website', read: 'website.manage' },
]

/** Permissions that can be ticked for a user (everything in PERMISSION_GROUPS). */
export const GRANTABLE_PERMISSIONS: readonly Permission[] = PERMISSION_GROUPS.flatMap((g) => (g.write ? [g.read, g.write] : [g.read]))

export const MANAGER_PRESETS = ['operations', 'finance', 'registration'] as const
export type ManagerPreset = (typeof MANAGER_PRESETS)[number]

/** Ready-made sets for a new manager; the admin can still tick or untick anything. */
export const MANAGER_PRESET_PERMISSIONS: Record<ManagerPreset, readonly Permission[]> = {
  operations: [
    'students.read', 'students.write', 'attendance.read', 'attendance.write', 'hifdh.read', 'schedule.read', 'schedule.write',
    'classes.read', 'classes.write', 'reports.read',
  ],
  finance: ['dashboard.executive', 'students.read', 'classes.read', 'fees.read', 'fees.write', 'expenses.read', 'expenses.write', 'reports.read'],
  registration: ['students.read', 'students.write', 'classes.read'],
}

/**
 * Cleans a ticked list: only grantable permissions, edit brings view with it, and every signed-in user
 * keeps the basic dashboard.
 */
export function normalizePermissions(list: readonly string[]): Permission[] {
  const set = new Set<string>(['dashboard.teacher'])
  for (const p of list) if ((GRANTABLE_PERMISSIONS as readonly string[]).includes(p)) set.add(p)
  for (const g of PERMISSION_GROUPS) if (g.write && set.has(g.write)) set.add(g.read)
  return PERMISSIONS.filter((p) => set.has(p))
}

/** The permissions a user actually has. '*' = everything (admin). */
export function effectivePermissions(role: Role, custom: readonly string[] | null | undefined): Permission[] | '*' {
  if (role === 'admin') return '*'
  if (custom) return normalizePermissions(custom)
  return role === 'teacher' ? [...TEACHER_DEFAULT_PERMISSIONS] : normalizePermissions([])
}

export function hasPermission(perms: readonly Permission[] | '*', p: Permission): boolean {
  return perms === '*' || perms.includes(p)
}
