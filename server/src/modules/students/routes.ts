import { Router } from 'express'
import { z } from 'zod'
import { many, one, pool, type Queryable, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { addDays, todayISO } from '../../lib/dates.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { isoDate, optionalText, pagination, parseId, phone } from '../../lib/validate.js'
import { currentSchool } from '../../schools/context.js'
import { requireAuth, requirePermission, type SessionUser } from '../auth/middleware.js'
import { assertClassAccess, classScope } from '../auth/scope.js'
import { can, seesAllClasses } from '../auth/permissions.js'
import { createInvoiceForStudent, feePlanSchema, getFeePlan, periodSchema, recordPayment, upsertFeePlan } from '../fees/service.js'
import { getSetting, listEnrollmentFields, validateCustomFields } from '../settings/service.js'
import { fieldModes, FORM_FIELD_KEYS, isUnanswered, TEMPERAMENTS, type FieldMode, type FormFieldKey, type FormSectionKey } from '../../../../shared/constants.js'
import { guardianSchema } from '../guardians/routes.js'
import { photoSchema, savePhoto } from '../photos/service.js'
import { PHONE_KEY_SQL, phoneKey, upsertGuardian } from '../guardians/service.js'

export const studentsRouter = Router()
studentsRouter.use(requireAuth, requirePermission('students.read'))

const studentSchema = z.object({
  fullName: z.string().trim().min(3, 'Enter the full name').max(150),
  gender: z.enum(['male', 'female']),
  dateOfBirth: isoDate
    .nullable()
    .optional()
    .transform((v) => v ?? null)
    .refine((v) => !v || v <= todayISO(), 'Date of birth cannot be in the future'),
  classId: z.coerce.number().int().positive({ message: 'Choose a class' }),
  enrollmentDate: isoDate.optional(),
  /** Link to an existing parent (siblings). Without it, the phone number is matched. */
  guardianId: z.coerce.number().int().positive().nullable().optional(),
  guardianName: z.string().trim().min(3, 'Enter the guardian name').max(150),
  guardianRelation: optionalText(40),
  guardianPhone: phone,
  guardianPhoneAlt: z
    .union([phone, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  address: optionalText(255),
  medicalNotes: optionalText(2000),
  notes: optionalText(2000),
  customFields: z.record(z.string(), z.unknown()).optional(),

  // ── Paper form §2: Qofka cunuga keena
  pickupName: optionalText(150),
  pickupRelation: optionalText(60),
  pickupPhone: z.union([phone, z.literal(''), z.null()]).optional().transform((v) => v || null),
  emergencyContactName: optionalText(150),
  emergencyContactPhone: z.union([phone, z.literal(''), z.null()]).optional().transform((v) => v || null),
  // ── §3: Xogta barashada
  quranLevel: optionalText(150),
  currentSurahs: optionalText(255),
  canReadQuran: z.boolean().nullable().optional().transform((v) => v ?? null),
  // ── §4: Dabeecadda
  temperament: z.array(z.enum(TEMPERAMENTS)).max(TEMPERAMENTS.length).default([]),
  likes: optionalText(1000),
  dislikes: optionalText(1000),
  // ── §5: Caafimaad (medicalNotes = "Xanuun gaar ah")
  regularMedication: optionalText(1000),
  thingsToAvoid: optionalText(1000),
  allergies: optionalText(1000),
  // ── §7: Xaqiijinta waalidka
  consentInfoAccurate: z.boolean().default(false),
  consentNotifyChanges: z.boolean().default(false),
  consentDataUse: z.boolean().default(false),
  consentMedia: z.boolean().default(false),
  signedBy: optionalText(150),
  signedOn: isoDate.nullable().optional().transform((v) => v ?? null),
})
type StudentInput = z.infer<typeof studentSchema>

/** Form fields stored in their own columns (paper form §2–§7). Shared by insert, update and detail. */
const PROFILE_COLUMNS = [
  ['pickupName', 'pickup_name'],
  ['pickupRelation', 'pickup_relation'],
  ['pickupPhone', 'pickup_phone'],
  ['emergencyContactName', 'emergency_contact_name'],
  ['emergencyContactPhone', 'emergency_contact_phone'],
  ['quranLevel', 'quran_level'],
  ['currentSurahs', 'current_surahs'],
  ['canReadQuran', 'can_read_quran'],
  ['temperament', 'temperament'],
  ['likes', 'likes'],
  ['dislikes', 'dislikes'],
  ['regularMedication', 'regular_medication'],
  ['thingsToAvoid', 'things_to_avoid'],
  ['allergies', 'allergies'],
  ['consentInfoAccurate', 'consent_info_accurate'],
  ['consentNotifyChanges', 'consent_notify_changes'],
  ['consentDataUse', 'consent_data_use'],
  ['consentMedia', 'consent_media'],
  ['signedBy', 'signed_by'],
  ['signedOn', 'signed_on'],
] as const satisfies readonly (readonly [keyof StudentInput, string])[]

/** The column behind each question of the form; the parent's own details are kept on the family record instead. */
const FIELD_COLUMNS: Partial<Record<FormFieldKey, string>> = {
  ...Object.fromEntries(PROFILE_COLUMNS),
  dateOfBirth: 'date_of_birth',
  enrollmentDate: 'enrollment_date',
  medicalNotes: 'medical_notes',
  notes: 'notes',
}
const PARENT_FIELDS = ['guardianRelation', 'guardianPhoneAlt', 'address'] as const

/** Answers to questions that are not on this school's form are dropped, whoever sent them. */
function dropUnasked(s: StudentInput, modes: Record<FormFieldKey, FieldMode>): StudentInput {
  const out: Record<string, unknown> = { ...s }
  for (const key of FORM_FIELD_KEYS) {
    if (modes[key] !== 'off' || !(key in out)) continue
    const parent = (PARENT_FIELDS as readonly string[]).includes(key) || key === 'enrollmentDate'
    out[key] = parent ? undefined : key === 'temperament' ? [] : key.startsWith('consent') ? false : null
  }
  return out as StudentInput
}

/** Required questions left empty. `before` = the saved student: what was never answered does not block an edit. */
function assertAnswered(s: Record<string, unknown>, modes: Record<FormFieldKey, FieldMode>, before?: Record<string, any>) {
  const fields: Record<string, string> = {}
  for (const key of FORM_FIELD_KEYS) {
    if (modes[key] !== 'required' || !isUnanswered(key, s[key])) continue
    if (before) {
      const col = FIELD_COLUMNS[key] ?? { guardianRelation: 'guardian_relation', guardianPhoneAlt: 'guardian_phone_alt', address: 'address' }[key as string]
      if (!col || isUnanswered(key, before[col])) continue
    }
    fields[`student.${key}`] = 'This field is required'
  }
  if (Object.keys(fields).length) throw badRequest('Some required questions are not answered', { fields })
}

const profileValues = (s: StudentInput) => PROFILE_COLUMNS.map(([k]) => s[k])

const enrollSchema = z.object({
  student: studentSchema,
  photo: photoSchema.nullable().optional(),
  feePlan: feePlanSchema,
  /** One-time registration fee (Lacagta Diiwaangelinta), billed on the first invoice. 0 = none. */
  registrationFee: z.coerce.number().finite().min(0).max(1_000_000).default(0),
  invoice: z
    .object({ create: z.boolean().default(true), period: periodSchema.optional(), dueDate: isoDate.nullable().optional() })
    .default({ create: true }),
  payment: z
    .object({
      amount: z.coerce.number().finite().min(0).default(0),
      method: z.enum(['cash', 'evc_plus', 'edahab', 'zaad', 'bank', 'other']).default('cash'),
      reference: optionalText(100),
    })
    .optional(),
})

async function nextAdmissionNo(db: Queryable) {
  const r = await one<{ n: number }>(`SELECT nextval('admission_no_seq')::int AS n`, [], db)
  const school = currentSchool()
  return `${school.isDefault ? 'ITQ' : school.code.slice(0, 3).toUpperCase()}-${todayISO().slice(0, 4)}-${String(r!.n).padStart(4, '0')}`
}

async function assertActiveClass(db: Queryable, classId: number) {
  const c = await one('SELECT id, capacity, is_active, name FROM classes WHERE id = $1', [classId], db)
  if (!c || !c.is_active) throw badRequest('Choose a valid, active class', { fields: { 'student.classId': 'Invalid class' } })
  return c
}

/** Answers to the questions the school added. With `before` (an edit), answers to questions no longer asked are kept. */
async function checkCustomFields(input: Record<string, unknown> | undefined, hidden: readonly FormSectionKey[], db: Queryable, before?: Record<string, unknown>) {
  const defs = (await listEnrollmentFields(true, db)).filter((f) => f.section === 'child' || !hidden.includes(f.section))
  const { values, errors } = validateCustomFields(defs, input)
  if (before) {
    for (const f of defs) {
      // A question made required later does not block editing a child who never answered it.
      if (errors[`customFields.${f.field_key}`] && isUnanswered(f.field_key, input?.[f.field_key]) && isUnanswered(f.field_key, before[f.field_key])) delete errors[`customFields.${f.field_key}`]
    }
    const asked = new Set(defs.map((f) => f.field_key))
    for (const [k, v] of Object.entries(before)) if (!asked.has(k)) values[k] = v
  }
  if (Object.keys(errors).length) {
    throw badRequest('Some enrollment fields are invalid', {
      fields: Object.fromEntries(Object.entries(errors).map(([k, v]) => [`student.${k}`, v])),
    })
  }
  return values
}

/** A teacher who was given enrollment / editing may only work on children of their own classes. */
async function assertStudentClass(user: SessionUser, classId: number | null, db: Queryable) {
  if (seesAllClasses(user)) return
  if (classId === null) throw forbidden('This student has no class')
  await assertClassAccess(user, classId, db)
}

// ───────────── Enrollment (Diiwaangelin) ─────────────

// The fee plan and first invoice are part of enrolling; taking money at the desk needs the fees permission.
studentsRouter.post('/enroll', requirePermission('students.write'), async (req, res) => {
  const d = enrollSchema.parse(req.body)
  const form = await getSetting('enrollment')
  const { hidden } = form
  const modes = fieldModes(form)
  d.student = dropUnasked(d.student, modes)
  if (modes.photo === 'off') d.photo = null
  assertAnswered({ ...d.student, photo: d.photo }, modes)
  // A school without the finance part never bills anyone.
  if (!currentSchool().modules.includes('finance')) Object.assign(d, { invoice: { create: false }, registrationFee: 0, payment: undefined })
  if (d.payment && d.payment.amount > 0 && !can(req.user!, 'fees.write')) throw forbidden('You are not allowed to record payments')
  const result = await tx(async (c) => {
    await assertStudentClass(req.user!, d.student.classId, c)
    const cls = await assertActiveClass(c, d.student.classId)
    const customFields = await checkCustomFields(d.student.customFields, hidden, c)
    const admissionNo = await nextAdmissionNo(c)
    const s = d.student
    // Parent details live on the family (guardian) record; triggers copy them onto the child.
    const guardianId = await upsertGuardian(c, s)
    const student = await one(
      `INSERT INTO students (admission_no, full_name, gender, date_of_birth, class_id, enrollment_date, guardian_id,
                             medical_notes, notes, custom_fields, created_by, ${PROFILE_COLUMNS.map(([, col]) => col).join(', ')})
       VALUES (${Array.from({ length: 11 + PROFILE_COLUMNS.length }, (_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
      [
        admissionNo, s.fullName, s.gender, s.dateOfBirth, s.classId, s.enrollmentDate ?? todayISO(), guardianId,
        s.medicalNotes, s.notes, JSON.stringify(customFields), req.user!.id,
        // Without the confirmation part nobody signed anything, so no signature is written.
        ...profileValues(modes.signedBy === 'off' ? { ...s, signedBy: null, signedOn: null } : { ...s, signedBy: s.signedBy ?? s.guardianName, signedOn: s.signedOn ?? todayISO() }),
      ],
      c,
    )
    if (d.photo) await savePhoto(c, student.id, d.photo, req.user!.id)
    const breakdown = await upsertFeePlan(c, student.id, d.feePlan, req.user!.id)

    let invoice = null
    let payment = null
    // A registration fee must be billed, so it always creates the first invoice.
    // A free student gets no invoice.
    const owes = breakdown.total > 0 || d.registrationFee > 0
    if (!owes && d.payment && d.payment.amount > 0) throw badRequest('This student is free: there is nothing to pay')
    if (owes && (d.invoice.create || d.registrationFee > 0)) {
      const period =
        d.invoice.period ?? (d.feePlan.billingCycle === 'term' ? `${todayISO().slice(0, 4)}-T1` : todayISO().slice(0, 7))
      invoice = await createInvoiceForStudent(c, student.id, period, {
        userId: req.user!.id,
        dueDate: d.invoice.dueDate ?? addDays(todayISO(), 7),
        notes: 'Initial enrollment invoice',
        oneTime: [{ type: 'registration', amount: d.registrationFee }],
      })
      if (d.payment && d.payment.amount > 0) {
        payment = await recordPayment(
          c,
          { invoiceId: invoice.id, amount: d.payment.amount, method: d.payment.method, reference: d.payment.reference, notes: 'Paid at enrollment', paidOn: undefined },
          req.user!.id,
        )
      }
    }
    await logActivity(
      {
        userId: req.user!.id,
        action: 'student.enroll',
        entity: 'student',
        entityId: student.id,
        summary: `Enrolled ${s.fullName} (${admissionNo}) in ${cls.name}`,
        details: { total: breakdown.total },
      },
      c,
    )
    return { student, breakdown, invoice, payment }
  })
  res.status(201).json(result)
})

// ───────────── List ─────────────

const listSchema = pagination.extend({
  q: z.string().trim().max(100).optional(),
  classId: z.coerce.number().int().positive().optional(),
  status: z.enum(['active', 'inactive', 'graduated', 'withdrawn', 'all']).default('active'),
  gender: z.enum(['male', 'female']).optional(),
  /** free = pays nothing. Only for who may see fees. */
  fee: z.enum(['free', 'paying']).optional(),
})

async function teacherVisibility(user: SessionUser) {
  const financial = can(user, 'fees.read')
  const attendance = can(user, 'attendance.read')
  // Whoever edits a student must see every field of the form: a hidden field would be saved back empty.
  if (seesAllClasses(user) || can(user, 'students.write')) return { contact: true, medical: true, record: true, financial, attendance }
  const p = await getSetting('permissions')
  return { contact: p.teacherCanViewGuardianContact, medical: p.teacherCanViewMedicalNotes, record: false, financial, attendance }
}

studentsRouter.get('/', async (req, res) => {
  const f = listSchema.parse(req.query)
  const scope = await classScope(req.user!)
  const vis = await teacherVisibility(req.user!)
  const params: unknown[] = [scope, f.classId ?? null, f.status === 'all' ? null : f.status, f.q ? `%${f.q}%` : null, f.gender ?? null, vis.financial ? (f.fee ?? null) : null]
  const where = `
      WHERE ($1::int[] IS NULL OR s.class_id = ANY($1::int[]))
        AND ($2::int IS NULL OR s.class_id = $2)
        AND ($3::text IS NULL OR s.status = $3)
        AND ($4::text IS NULL OR s.full_name ILIKE $4 OR s.admission_no ILIKE $4 OR s.guardian_phone ILIKE $4 OR s.guardian_name ILIKE $4)
        AND ($5::text IS NULL OR s.gender = $5)
        AND ($6::text IS NULL OR ($6 = 'free') = COALESCE((SELECT fp.total_amount = 0 FROM student_fee_plans fp WHERE fp.student_id = s.id), false))`
  const count = await one<{ n: number }>(`SELECT count(*)::int AS n FROM students s ${where}`, params)
  const rows = await many(
    `SELECT s.id, s.admission_no, s.full_name, s.gender, s.date_of_birth, s.class_id, c.name AS class_name, s.status,
            s.enrollment_date, s.guardian_id,
            ${vis.contact ? 's.guardian_name, s.guardian_phone,' : 'NULL AS guardian_name, NULL AS guardian_phone,'}
            ${
              vis.financial
                ? `p.total_amount AS monthly_fee, p.bus_enabled, p.food_enabled, p.billing_cycle,
                   (SELECT COALESCE(sum(i.total - i.amount_paid),0) FROM invoices i
                     WHERE i.student_id = s.id AND i.status IN ('unpaid','partial')) AS balance,`
                : ''
            }
            CASE WHEN $8::boolean THEN (SELECT a.status FROM attendance_records a WHERE a.student_id = s.id AND a.attendance_date = $7) END AS today_status
       FROM students s
       LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN student_fee_plans p ON p.student_id = s.id
       ${where}
      ORDER BY c.sort_order NULLS LAST, s.full_name
      LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    [...params, todayISO(), vis.attendance],
  )
  res.json({ rows, total: count?.n ?? 0, page: f.page, pageSize: f.pageSize })
})

// ───────────── Detail ─────────────

studentsRouter.get('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const s = await one(
    `SELECT s.*, c.name AS class_name, u.full_name AS created_by_name
       FROM students s LEFT JOIN classes c ON c.id = s.class_id LEFT JOIN users u ON u.id = s.created_by
      WHERE s.id = $1`,
    [id],
  )
  if (!s) throw notFound('Student')
  const scope = await classScope(req.user!)
  if (scope && !scope.includes(s.class_id)) throw forbidden('This student is not in your classes')
  const vis = await teacherVisibility(req.user!)

  const attendance = await one(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE status = 'present')::int AS present,
            count(*) FILTER (WHERE status = 'absent')::int AS absent,
            count(*) FILTER (WHERE status = 'late')::int AS late,
            count(*) FILTER (WHERE status = 'excused')::int AS excused
       FROM attendance_records WHERE student_id = $1 AND attendance_date >= $2`,
    [id, addDays(todayISO(), -90)],
  )
  const recentAttendance = await many(
    `SELECT attendance_date, status, note FROM attendance_records WHERE student_id = $1
      ORDER BY attendance_date DESC LIMIT 30`,
    [id],
  )

  const base = {
    id: s.id,
    admission_no: s.admission_no,
    full_name: s.full_name,
    gender: s.gender,
    date_of_birth: s.date_of_birth,
    class_id: s.class_id,
    class_name: s.class_name,
    status: s.status,
    enrollment_date: s.enrollment_date,
    guardian_name: vis.contact ? s.guardian_name : null,
    guardian_relation: vis.contact ? s.guardian_relation : null,
    guardian_phone: vis.contact ? s.guardian_phone : null,
    guardian_phone_alt: vis.contact ? s.guardian_phone_alt : null,
    medical_notes: vis.medical ? s.medical_notes : null,
    // §2 pickup & emergency contact (contact permission)
    pickup_name: vis.contact ? s.pickup_name : null,
    pickup_relation: vis.contact ? s.pickup_relation : null,
    pickup_phone: vis.contact ? s.pickup_phone : null,
    emergency_contact_name: vis.contact ? s.emergency_contact_name : null,
    emergency_contact_phone: vis.contact ? s.emergency_contact_phone : null,
    // §3–§4 learning & character — teachers need these to teach the child
    quran_level: s.quran_level,
    current_surahs: s.current_surahs,
    can_read_quran: s.can_read_quran,
    temperament: s.temperament ?? [],
    likes: s.likes,
    dislikes: s.dislikes,
    // §5 health (medical permission)
    regular_medication: vis.medical ? s.regular_medication : null,
    things_to_avoid: vis.medical ? s.things_to_avoid : null,
    allergies: vis.medical ? s.allergies : null,
    // §7 consent — media consent matters to every teacher taking photos
    consent_info_accurate: s.consent_info_accurate,
    consent_notify_changes: s.consent_notify_changes,
    consent_data_use: s.consent_data_use,
    consent_media: s.consent_media,
    signed_by: s.signed_by,
    signed_on: s.signed_on,
    guardian_id: s.guardian_id,
    // Brothers & sisters registered under the same parent (within the user's class scope).
    siblings: await many(
      `SELECT s2.id, s2.full_name, s2.admission_no, c2.name AS class_name, s2.status
         FROM students s2 LEFT JOIN classes c2 ON c2.id = s2.class_id
        WHERE s2.guardian_id = $1 AND s2.id <> $2 AND ($3::int[] IS NULL OR s2.class_id = ANY($3::int[]))
        ORDER BY s2.date_of_birth NULLS LAST, s2.full_name`,
      [s.guardian_id, s.id, scope],
    ),
    // Closed area = not sent at all, not just hidden in the browser.
    attendance: vis.attendance ? attendance : null,
    recentAttendance: vis.attendance ? recentAttendance : [],
    ...(vis.record
      ? { address: s.address, notes: s.notes, custom_fields: s.custom_fields, created_by_name: s.created_by_name, created_at: s.created_at }
      : {}),
  }
  if (!vis.financial) {
    res.json(base)
    return
  }
  const [feePlan, invoices] = await Promise.all([
    getFeePlan(pool, id),
    many(
      `SELECT id, invoice_no, period, issue_date, due_date, total, amount_paid, (total - amount_paid) AS balance, status
         FROM invoices WHERE student_id = $1 ORDER BY issue_date DESC, id DESC`,
      [id],
    ),
  ])
  res.json({
    ...base,
    feePlan,
    invoices,
  })
})

// ───────────── Update ─────────────

studentsRouter.put('/:id', requirePermission('students.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const input = studentSchema.parse(req.body)
  const row = await tx(async (c) => {
    const existing = await one('SELECT * FROM students WHERE id = $1', [id], c)
    if (!existing) throw notFound('Student')
    await assertStudentClass(req.user!, existing.class_id, c)
    const form = await getSetting('enrollment', c)
    const modes = fieldModes(form)
    const s = dropUnasked(input, modes)
    assertAnswered(s, modes, existing)
    if (existing.class_id !== s.classId) {
      await assertStudentClass(req.user!, s.classId, c)
      await assertActiveClass(c, s.classId)
    }
    const customFields = await checkCustomFields(s.customFields, form.hidden, c, existing.custom_fields ?? {})
    // Editing the parent here updates the family record, so every sibling shows the same details.
    const guardianId = await upsertGuardian(c, { ...s, guardianId: s.guardianId ?? existing.guardian_id })
    const r = await one(
      `UPDATE students SET full_name=$1, gender=$2, date_of_birth=$3, class_id=$4, enrollment_date=COALESCE($5, enrollment_date),
              guardian_id=$6, medical_notes=$7, notes=$8, custom_fields=$9,
              ${PROFILE_COLUMNS.map(([, col], i) => (col === 'signed_on' ? `${col}=COALESCE($${11 + i}, signed_on)` : `${col}=$${11 + i}`)).join(', ')}, updated_at=now()
        WHERE id=$10 RETURNING *`,
      [
        s.fullName, s.gender, s.dateOfBirth, s.classId, s.enrollmentDate ?? null, guardianId,
        s.medicalNotes, s.notes, JSON.stringify(customFields), id,
        ...profileValues(s),
      ],
      c,
    )
    // Questions this school left out are not on the form, so what they held stays as it was.
    const keep = FORM_FIELD_KEYS.filter((k) => modes[k] === 'off' && FIELD_COLUMNS[k]).map((k) => FIELD_COLUMNS[k]!)
    if (keep.length) {
      await c.query(`UPDATE students SET ${keep.map((col, i) => `${col}=$${i + 2}`).join(', ')} WHERE id=$1`, [id, ...keep.map((col) => existing[col])])
    }
    // A family left without children (child moved to another parent) is removed.
    if (existing.guardian_id !== guardianId) {
      await c.query('DELETE FROM guardians g WHERE g.id = $1 AND NOT EXISTS (SELECT 1 FROM students WHERE guardian_id = g.id)', [existing.guardian_id])
    }
    await logActivity({ userId: req.user!.id, action: 'student.update', entity: 'student', entityId: id, summary: `Updated ${s.fullName}` }, c)
    return r
  })
  res.json(row)
})

/**
 * Take a child out of this family and put them under another parent: one already registered, or a new one.
 * A new parent is always a new record, even with a phone number that another parent has.
 */
studentsRouter.post('/:id/family', requirePermission('students.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const d = z.union([z.object({ guardianId: z.coerce.number().int().positive() }), z.object({ guardian: guardianSchema })]).parse(req.body)
  const guardianId = await tx(async (c) => {
    const s = await one('SELECT full_name, class_id, guardian_id FROM students WHERE id = $1 FOR UPDATE', [id], c)
    if (!s) throw notFound('Student')
    await assertStudentClass(req.user!, s.class_id, c)
    let to: { id: number; full_name: string } | null
    if ('guardianId' in d) {
      to = await one<{ id: number; full_name: string }>('SELECT id, full_name FROM guardians WHERE id = $1 FOR UPDATE', [d.guardianId], c)
      if (!to) throw notFound('Parent')
      if (to.id === s.guardian_id) throw conflict('The child is already under this parent')
    } else {
      const g = d.guardian
      const same = await one(`SELECT 1 FROM guardians WHERE lower(full_name) = lower($1) AND ${PHONE_KEY_SQL('phone')} = $2`, [g.fullName, phoneKey(g.phone)], c)
      if (same) throw conflict('This parent is already registered. Choose them from the list.')
      to = await one<{ id: number; full_name: string }>('INSERT INTO guardians (full_name, relation, phone, phone_alt, address, notes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, full_name', [g.fullName, g.relation, g.phone, g.phoneAlt, g.address, g.notes], c)
    }
    await c.query('UPDATE students SET guardian_id = $1, updated_at = now() WHERE id = $2', [to!.id, id])
    await c.query('DELETE FROM guardians g WHERE g.id = $1 AND NOT EXISTS (SELECT 1 FROM students WHERE guardian_id = g.id)', [s.guardian_id])
    await logActivity({ userId: req.user!.id, action: 'student.family', entity: 'student', entityId: id, summary: `${s.full_name} → ${to!.full_name}` }, c)
    return to!.id
  })
  res.json({ guardianId })
})

studentsRouter.patch('/:id/status', requirePermission('students.write'), async (req, res) => {
  const id = parseId(req.params.id)
  const { status } = z.object({ status: z.enum(['active', 'inactive', 'graduated', 'withdrawn']) }).parse(req.body)
  const cur = await one<{ class_id: number | null }>('SELECT class_id FROM students WHERE id = $1', [id])
  if (!cur) throw notFound('Student')
  await assertStudentClass(req.user!, cur.class_id, pool)
  const r = await one('UPDATE students SET status=$1, updated_at=now() WHERE id=$2 RETURNING full_name', [status, id])
  if (!r) throw notFound('Student')
  await logActivity({ userId: req.user!.id, action: 'student.status', entity: 'student', entityId: id, summary: `${r.full_name} → ${status}` })
  res.json({ ok: true })
})
