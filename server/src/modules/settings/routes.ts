import { Router } from 'express'
import { z } from 'zod'
import { one, query } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { parseId } from '../../lib/validate.js'
import { requireAnyPermission, requireAuth, requirePermission } from '../auth/middleware.js'
import { can } from '../auth/permissions.js'
import { getAllSettings, getSetting, isSettingsKey, listEnrollmentFields, setSetting } from './service.js'

export const settingsRouter = Router()

/** Public (unauthenticated) branding for the login screen. */
settingsRouter.get('/public', async (_req, res) => {
  const school = await getSetting('school')
  res.json({ name: school.name, nameAr: school.nameAr, tagline: school.tagline })
})

settingsRouter.use(requireAuth)

/** Safe subset every signed-in user needs (currency, school identity, working days). */
settingsRouter.get('/app', async (_req, res) => {
  const s = await getAllSettings()
  res.json({
    school: s.school,
    currency: s.fees.currency,
    teacherAttendanceEditDays: s.permissions.teacherAttendanceEditDays,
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
  const value = await setSetting(key, req.body, req.user!.id)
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
      .regex(/^[a-z][a-z0-9_]*$/, 'Use lowercase letters, numbers and underscores'),
    labelSo: z.string().trim().min(1).max(120),
    labelEn: z.string().trim().min(1).max(120),
    fieldType: z.enum(['text', 'textarea', 'number', 'date', 'select', 'checkbox', 'phone']),
    options: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
    isRequired: z.boolean().default(false),
    isActive: z.boolean().default(true),
    sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  })
  .refine((f) => f.fieldType !== 'select' || f.options.length > 0, {
    message: 'Select fields need at least one option',
    path: ['options'],
  })

settingsRouter.get('/enrollment-fields', async (req, res) => {
  const activeOnly = req.query.active === '1' || !can(req.user!, 'settings.manage')
  res.json(await listEnrollmentFields(activeOnly))
})

settingsRouter.post('/enrollment-fields', requirePermission('settings.manage'), async (req, res) => {
  const f = fieldSchema.parse(req.body)
  const row = await one(
    `INSERT INTO enrollment_fields (field_key, label_so, label_en, field_type, options, is_required, is_active, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [f.fieldKey, f.labelSo, f.labelEn, f.fieldType, JSON.stringify(f.options), f.isRequired, f.isActive, f.sortOrder],
  )
  await logActivity({ userId: req.user!.id, action: 'enrollment_field.create', entity: 'enrollment_field', entityId: row.id, summary: f.labelEn })
  res.status(201).json(row)
})

settingsRouter.put('/enrollment-fields/:id', requirePermission('settings.manage'), async (req, res) => {
  const id = parseId(req.params.id)
  const f = fieldSchema.parse(req.body)
  const row = await one(
    `UPDATE enrollment_fields SET field_key=$1, label_so=$2, label_en=$3, field_type=$4, options=$5,
            is_required=$6, is_active=$7, sort_order=$8 WHERE id=$9 RETURNING *`,
    [f.fieldKey, f.labelSo, f.labelEn, f.fieldType, JSON.stringify(f.options), f.isRequired, f.isActive, f.sortOrder, id],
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
