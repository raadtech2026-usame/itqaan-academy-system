export const ROLES = ['admin', 'teacher'] as const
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
] as const
export type Permission = (typeof PERMISSIONS)[number]
