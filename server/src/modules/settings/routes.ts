import { Router } from 'express'
import { z } from 'zod'
import { one, query } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { parseId } from '../../lib/validate.js'
import { requireAnyPermission, requireAuth, requirePermission } from '../auth/middleware.js'
import { can } from '../auth/permissions.js'
import { currentSchool, type School } from '../../schools/context.js'
import { platformPool, renameSchool } from '../../schools/registry.js'
import { FIELD_SECTIONS, fieldModes, hiddenParts } from '../../../../shared/constants.js'
import { getAllSettings, getSetting, isSettingsKey, listEnrollmentFields, setSetting, type Settings } from './service.js'

export const settingsRouter = Router()

/** How a school looks. null values = the built-in look. */
const brandOf = (s: School) => ({
  code: s.code,
  isDefault: s.isDefault,
  color: s.color,
  accent: s.accent,
  logo: s.logoVersion ? `/api/settings/logo/${s.code}?v=${s.logoVersion}` : null,
})

/** Public (unauthenticated) branding for the login screen. */
settingsRouter.get('/public', async (_req, res) => {
  const school = await getSetting('school')
  res.json({ name: school.name, nameAr: school.nameAr, tagline: school.tagline, address: school.address, brand: brandOf(currentSchool()) })
})

/** A school's logo (shown on its sign-in page, so no sign-in needed). */
settingsRouter.get('/logo/:code', async (req, res) => {
  const r = await platformPool.query('SELECT logo, logo_mime FROM schools WHERE code = $1 AND logo IS NOT NULL', [String(req.params.code)])
  if (!r.rowCount) throw notFound('Logo')
  // The phone app shows it from its own address.
  res.set('Cross-Origin-Resource-Policy', 'cross-origin')
  // The address carries the version, so it can be cached for good.
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type(r.rows[0].logo_mime).send(r.rows[0].logo)
})

settingsRouter.use(requireAuth)

/** Safe subset every signed-in user needs (currency, school identity, working days). */
settingsRouter.get('/app', async (_req, res) => {
  const [s, added] = await Promise.all([getAllSettings(), listEnrollmentFields(true)])
  res.json({
    school: s.school,
    brand: brandOf(currentSchool()),
    modules: currentSchool().modules,
    currency: s.fees.currency,
    teacherAttendanceEditDays: s.permissions.teacherAttendanceEditDays,
    hiddenSections: hiddenParts(s.enrollment, added.map((f) => f.section)),
    fieldModes: fieldModes(s.enrollment),
  })
})

/** Fee defaults the enrollment form starts from (enrolling does not need the whole settings page). */
settingsRouter.get('/fee-defaults', requireAnyPermission('students.write', 'fees.read', 'settings.manage'), async (_req, res) => {
  res.json({ fees: (await getAllSettings()).fees })
})

settingsRouter.get('/', requirePermission('settings.manage'), async (_req, res) => {
  res.json(await getAllSettings())
})

settingsRouter.put('/:key', requirePermission('settings.manage'), async (req, res) => {
  const key = String(req.params.key)
  if (!isSettingsKey(key)) throw badRequest('Unknown settings key')
  // The phone app of an earlier version sends only the hidden parts: what it does not know about stays as it is.
  const body = key === 'enrollment' ? { ...(await getSetting('enrollment')), ...req.body } : req.body
  const value = await setSetting(key, body, req.user!.id)
  // One name everywhere: the owner's list follows the school's own settings.
  if (key === 'school') {
    await renameSchool(currentSchool().code, (value as Settings['school']).name).catch((e) => console.error('[owner list] name not updated:', (e as Error).message))
  }
  await logActivity({ userId: req.user!.id, action: 'settings.update', entity: 'settings', summary: `Updated ${key} settings` })
  res.json(value)
})

// ───────────── Enrollment form fields (custom fields) ─────────────

const fieldSchema = z
  .object({
    fieldKey: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .regex(/^[a-z][a-z0-9_]*$/, 'Use lowercase letters, numbers and underscores')
      .optional(),
    labelSo: z.string().trim().min(1).max(120),
    /** Empty = the same as in Somali. */
    labelEn: z.string().trim().max(120).default(''),
    fieldType: z.enum(['text', 'textarea', 'number', 'date', 'select', 'checkbox', 'phone']),
    options: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
    isRequired: z.boolean().default(false),
    isActive: z.boolean().default(true),
    sortOrder: z.coerce.number().int().min(0).max(999).optional(),
    section: z.enum(FIELD_SECTIONS).optional(),
  })
  .refine((f) => f.fieldType !== 'select' || f.options.length > 0, {
    message: 'Select fields need at least one option',
    path: ['options'],
  })
  .transform((f) => ({ ...f, labelEn: f.labelEn || f.labelSo }))

/** The name answers are stored under: made from the question, and never used twice. */
async function newFieldKey(label: string) {
  const base = `q_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 36) || 'su_aal'}`
  const used = new Set((await listEnrollmentFields()).map((f) => f.field_key))
  let key = base
  // A deleted question's answers are still with the students, so its name is not given to another one.
  for (let n = 2; used.has(key) || (await one('SELECT 1 FROM students WHERE custom_fields ? $1 LIMIT 1', [key])); n++) key = `${base}_${n}`
  return key
}

settingsRouter.get('/enrollment-fields', async (req, res) => {
  const activeOnly = req.query.active === '1' || !can(req.user!, 'settings.manage')
  res.json(await listEnrollmentFields(activeOnly))
})

settingsRouter.post('/enrollment-fields', requirePermission('settings.manage'), async (req, res) => {
  const f = fieldSchema.parse(req.body)
  const row = await one(
    `INSERT INTO enrollment_fields (field_key, label_so, label_en, field_type, options, is_required, is_active, sort_order, section)
     VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8, (SELECT LEAST(999, COALESCE(max(sort_order), 0) + 1) FROM enrollment_fields)),$9) RETURNING *`,
    [f.fieldKey ?? (await newFieldKey(f.labelSo)), f.labelSo, f.labelEn, f.fieldType, JSON.stringify(f.options), f.isRequired, f.isActive, f.sortOrder ?? null, f.section ?? 'other'],
  )
  await logActivity({ userId: req.user!.id, action: 'enrollment_field.create', entity: 'enrollment_field', entityId: row.id, summary: f.labelEn })
  res.status(201).json(row)
})

settingsRouter.put('/enrollment-fields/:id', requirePermission('settings.manage'), async (req, res) => {
  const id = parseId(req.params.id)
  const f = fieldSchema.parse(req.body)
  const row = await one(
    `UPDATE enrollment_fields SET field_key=COALESCE($1, field_key), label_so=$2, label_en=$3, field_type=$4, options=$5,
            is_required=$6, is_active=$7, sort_order=COALESCE($8, sort_order), section=COALESCE($10, section) WHERE id=$9 RETURNING *`,
    [f.fieldKey ?? null, f.labelSo, f.labelEn, f.fieldType, JSON.stringify(f.options), f.isRequired, f.isActive, f.sortOrder ?? null, id, f.section ?? null],
  )
  if (!row) throw notFound('Field')
  res.json(row)
})

settingsRouter.delete('/enrollment-fields/:id', requirePermission('settings.manage'), async (req, res) => {
  const id = parseId(req.params.id)
  const r = await query('DELETE FROM enrollment_fields WHERE id = $1', [id])
  if (!r.rowCount) throw notFound('Field')
  res.status(204).end()
})
