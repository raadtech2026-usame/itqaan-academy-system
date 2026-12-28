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
  'dashboard.teacher',
  'students.read',
  'students.write',
  'classes.read',
  'classes.write',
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

/** Every signed-in user: their own home page, and class names (almost every page has a class filter). */
export const BASE_PERMISSIONS: readonly Permission[] = ['dashboard.teacher', 'classes.read']

/** What a teacher may do when the admin has not chosen anything special for them. */
export const TEACHER_DEFAULT_PERMISSIONS: readonly Permission[] = [
  ...BASE_PERMISSIONS,
  'students.read',
  'attendance.read',
  'attendance.write',
  'schedule.read',
  'schedule.write',
  'hifdh.read',
  'hifdh.write',
]

export const ACCESS_LEVELS = ['cashier', 'view', 'full'] as const
export type AccessLevel = (typeof ACCESS_LEVELS)[number]
export type AccessSection = 'academics' | 'finance' | 'admin'
export interface AccessArea {
  key: string
  section: AccessSection
  /** From least to most access. A person has exactly one of these, or none. */
  levels: readonly { key: AccessLevel; grants: readonly Permission[] }[]
}

/**
 * What the admin chooses on the Staff page: one level per area. The fine-grained permissions above are what
 * the server checks; nobody ticks them one by one. Rules that keep this honest:
 *  - every level opens something the person can see (no choice without an effect);
 *  - an area brings its own reports and its own cards on the home page (no separate "reports" or
 *    "dashboard" switch that could show data from an area that is closed);
 *  - a permission belongs to one area only.
 */
export const ACCESS_AREAS: readonly AccessArea[] = [
  { key: 'students', section: 'academics', levels: [
    { key: 'view', grants: ['students.read'] },
    { key: 'full', grants: ['students.read', 'students.write'] },
  ] },
  { key: 'attendance', section: 'academics', levels: [
    { key: 'view', grants: ['attendance.read'] },
    { key: 'full', grants: ['attendance.read', 'attendance.write'] },
  ] },
  { key: 'hifdh', section: 'academics', levels: [
    { key: 'view', grants: ['hifdh.read'] },
    { key: 'full', grants: ['hifdh.read', 'hifdh.write'] },
  ] },
  { key: 'schedule', section: 'academics', levels: [
    { key: 'view', grants: ['schedule.read'] },
    { key: 'full', grants: ['schedule.read', 'schedule.write'] },
  ] },
  { key: 'classes', section: 'academics', levels: [{ key: 'full', grants: ['classes.write'] }] },
  { key: 'finance', section: 'finance', levels: [
    // Takes money and makes invoices; never sees expenses, salaries, profit or the financial reports.
    { key: 'cashier', grants: ['fees.read', 'fees.write'] },
    { key: 'view', grants: ['fees.read', 'expenses.read', 'reports.read'] },
    { key: 'full', grants: ['fees.read', 'fees.write', 'expenses.read', 'expenses.write', 'reports.read'] },
  ] },
  { key: 'staff', section: 'admin', levels: [{ key: 'full', grants: ['staff.manage'] }] },
  { key: 'settings', section: 'admin', levels: [{ key: 'full', grants: ['settings.manage'] }] },
  { key: 'website', section: 'admin', levels: [{ key: 'full', grants: ['website.manage'] }] },
]

/** The highest level of an area fully covered by a permission list (null = closed). */
export function areaLevel(perms: readonly string[], area: AccessArea): AccessLevel | null {
  // 'reports.read' comes with the area, so lists saved before that rule still match their level.
  const fits = area.levels.filter((l) => l.grants.every((g) => g === 'reports.read' || perms.includes(g)))
  return fits.length ? fits[fits.length - 1].key : null
}

/** Puts one area at a level (null = closed) and leaves the others alone. */
export function setAreaLevel(perms: readonly string[], area: AccessArea, level: AccessLevel | null): Permission[] {
  const own = new Set<string>(area.levels.flatMap((l) => l.grants))
  const grants = area.levels.find((l) => l.key === level)?.grants ?? []
  return normalizePermissions([...perms.filter((p) => !own.has(p)), ...grants])
}

/**
 * Cleans a stored or submitted list down to whole levels, plus what everyone has. Anything that does not add
 * up to a level is dropped, never rounded up.
 */
export function normalizePermissions(list: readonly string[]): Permission[] {
  const set = new Set<string>(BASE_PERMISSIONS)
  for (const area of ACCESS_AREAS) {
    const level = areaLevel(list, area)
    for (const g of area.levels.find((l) => l.key === level)?.grants ?? []) set.add(g)
  }
  return PERMISSIONS.filter((p) => set.has(p))
}

export const MANAGER_PRESETS = ['operations', 'finance', 'cashier', 'registration'] as const
export type ManagerPreset = (typeof MANAGER_PRESETS)[number]

/** Ready-made jobs for a new manager; the admin can still change any area. */
const PRESET_LEVELS: Record<ManagerPreset, Record<string, AccessLevel>> = {
  operations: { students: 'full', attendance: 'full', hifdh: 'view', schedule: 'full', classes: 'full' },
  finance: { students: 'view', finance: 'full' },
  cashier: { students: 'view', finance: 'cashier' },
  registration: { students: 'full' },
}
export function presetPermissions(preset: ManagerPreset): Permission[] {
  return ACCESS_AREAS.reduce<Permission[]>((p, a) => setAreaLevel(p, a, PRESET_LEVELS[preset][a.key] ?? null), [])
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

/** Parts of the enrollment form a school can leave out. The child, parent and class always stay. */
export const FORM_SECTIONS = ['pickup', 'learning', 'character', 'health', 'other', 'consent'] as const
export type FormSectionKey = (typeof FORM_SECTIONS)[number]

/** Number each part carries on the form (1 = the child); parts left out have none. */
export function formNumbers(hidden: readonly FormSectionKey[]): Partial<Record<FormSectionKey | 'child' | 'fees', number>> {
  const shown = ['child', ...FORM_SECTIONS.filter((k) => !hidden.includes(k)), 'fees'] as const
  return Object.fromEntries(shown.map((k, i) => [k, i + 1]))
}

/** required = must be answered when a child is enrolled; off = not on this school's form. */
export const FIELD_MODES = ['required', 'optional', 'off'] as const
export type FieldMode = (typeof FIELD_MODES)[number]
/** Where a question of the form stands. */
export const FIELD_SECTIONS = ['child', ...FORM_SECTIONS] as const
export type FieldSection = (typeof FIELD_SECTIONS)[number]

/** Without these a child cannot be registered: brothers and sisters are found by the parent's phone. */
export const FIXED_FIELDS = [
  ['fullName', 'form.childName'],
  ['gender', 'enroll.gender'],
  ['classId', 'common.class'],
  ['guardianName', 'form.parentName'],
  ['guardianPhone', 'form.parentPhone'],
] as const

/** The built-in questions a school may require, leave optional or take off the form: [key, part, label, usual mode]. */
export const FORM_FIELDS = [
  ['photo', 'child', 'photo.title', 'optional'],
  ['dateOfBirth', 'child', 'form.dob', 'optional'],
  ['enrollmentDate', 'child', 'enroll.date', 'optional'],
  ['guardianRelation', 'child', 'enroll.relation', 'optional'],
  ['guardianPhoneAlt', 'child', 'enroll.phoneAlt', 'optional'],
  ['address', 'child', 'enroll.address', 'optional'],
  ['pickupName', 'pickup', 'form.pickupName', 'optional'],
  ['pickupRelation', 'pickup', 'form.pickupRelation', 'optional'],
  ['pickupPhone', 'pickup', 'form.pickupPhone', 'optional'],
  ['emergencyContactName', 'pickup', 'form.emergencyName', 'optional'],
  ['emergencyContactPhone', 'pickup', 'form.emergencyPhone', 'optional'],
  ['quranLevel', 'learning', 'form.quranLevel', 'optional'],
  ['currentSurahs', 'learning', 'form.currentSurahs', 'optional'],
  ['canReadQuran', 'learning', 'form.canReadQuran', 'optional'],
  ['temperament', 'character', 'form.temperament', 'optional'],
  ['likes', 'character', 'form.likes', 'optional'],
  ['dislikes', 'character', 'form.dislikes', 'optional'],
  ['medicalNotes', 'health', 'form.illness', 'optional'],
  ['regularMedication', 'health', 'form.medication', 'optional'],
  ['thingsToAvoid', 'health', 'form.avoid', 'optional'],
  ['allergies', 'health', 'form.allergies', 'optional'],
  ['notes', 'other', 'form.parentNotes', 'optional'],
  ['consentInfoAccurate', 'consent', 'form.c1', 'required'],
  ['consentNotifyChanges', 'consent', 'form.c2', 'required'],
  ['consentDataUse', 'consent', 'form.c3', 'required'],
  ['consentMedia', 'consent', 'form.media', 'optional'],
  ['signedBy', 'consent', 'form.signedBy', 'optional'],
  ['signedOn', 'consent', 'form.signedOn', 'optional'],
] as const satisfies readonly (readonly [string, FieldSection, string, FieldMode])[]
export type FormFieldKey = (typeof FORM_FIELDS)[number][0]
export const FORM_FIELD_KEYS = FORM_FIELDS.map((f) => f[0]) as [FormFieldKey, ...FormFieldKey[]]
/** A parent may always refuse pictures of the child, so that answer is never forced. */
export const NEVER_REQUIRED: readonly string[] = ['consentMedia'] satisfies FormFieldKey[]

export interface FormConfig {
  hidden: readonly FormSectionKey[]
  fields?: Partial<Record<FormFieldKey, FieldMode>>
}
/** How every built-in question is asked at this school. */
export function fieldModes(form: FormConfig): Record<FormFieldKey, FieldMode> {
  return Object.fromEntries(
    FORM_FIELDS.map(([key, section, , usual]) => {
      if (section !== 'child' && form.hidden.includes(section)) return [key, 'off']
      const mode = form.fields?.[key] ?? usual
      return [key, mode === 'required' && NEVER_REQUIRED.includes(key) ? 'optional' : mode]
    }),
  ) as Record<FormFieldKey, FieldMode>
}
/** Unanswered: nothing written, nothing chosen or a box not ticked ("no" is an answer where it can be chosen). */
export const isUnanswered = (key: string, v: unknown): boolean =>
  v === null || v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length) || (v === false && key !== 'canReadQuran')

/** Parts left with no question at all are not shown either. `added` = parts holding a question the school added. */
export function hiddenParts(form: FormConfig, added: readonly string[]): FormSectionKey[] {
  const modes = fieldModes(form)
  return FORM_SECTIONS.filter((s) => form.hidden.includes(s) || (!added.includes(s) && FORM_FIELDS.every(([k, sec]) => sec !== s || modes[k] === 'off')))
}
