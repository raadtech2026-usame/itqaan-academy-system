import { z } from 'zod'
import { many, one, pool, type Queryable } from '../../db.js'
import { DEFAULT_EXAM_DAY, DEFAULT_EXAM_PARTS, DEFAULT_MARKS, DEFAULT_NEW_DAYS, DEFAULT_PACE, JUZ_ORDERS, paceCoversAllJuz, SUBAC_MODES } from '../../../../shared/hifdh.js'
import { FIELD_MODES, FORM_FIELD_KEYS, FORM_SECTIONS, type FieldSection } from '../../../../shared/constants.js'
import { money } from '../../lib/validate.js'

/** Each settings key has a schema + defaults. Adding a module? Add its key here. */
export const settingsSchemas = {
  school: z.object({
    name: z.string().trim().min(2).max(120),
    nameAr: z.string().trim().max(120).default(''),
    tagline: z.string().trim().max(200).default(''),
    phone: z.string().trim().max(40).default(''),
    phoneAlt: z.string().trim().max(40).default(''),
    address: z.string().trim().max(200).default(''),
    hours: z.string().trim().max(80).default(''),
    /** JS weekday numbers: 0=Sunday … 6=Saturday */
    workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  }),
  fees: z.object({
    currency: z.string().trim().min(1).max(8),
    tuitionDefault: money.refine((n) => n > 0, 'Tuition default must be greater than 0'),
    busDefault: money,
    foodDefault: money,
    /** One-time fee charged on the first invoice at enrollment (0 = none). */
    registrationDefault: money.default(0),
    billingCycleDefault: z.enum(['monthly', 'term']),
    dueDayOfMonth: z.coerce.number().int().min(1).max(28),
  }),
  permissions: z.object({
    teacherCanViewGuardianContact: z.boolean(),
    teacherCanViewMedicalNotes: z.boolean(),
    teacherAttendanceEditDays: z.coerce.number().int().min(0).max(60),
  }),
  /** Parts of the enrollment form this school does not use. What was saved in them before is kept. */
  enrollment: z.object({
    hidden: z.array(z.enum(FORM_SECTIONS)).max(FORM_SECTIONS.length).transform((h) => [...new Set(h)]),
    /** Built-in questions asked differently from usual: required, optional or off. */
    fields: z.partialRecord(z.enum(FORM_FIELD_KEYS), z.enum(FIELD_MODES)).default({}),
  }),
  /** How the daily subac is taken: morning and afternoon apart, one a day, or the time is chosen. */
  subac: z.object({ mode: z.enum(SUBAC_MODES) }),
  /** Qur'an memorisation rules (Jadwalka Xifdinta): pace table, schedule days, juz order. */
  hifdh: z.object({
    pace: z
      .array(
        z
          .object({
            fromJuz: z.coerce.number().int().min(1).max(30),
            toJuz: z.coerce.number().int().min(1).max(30),
            minLines: z.coerce.number().int().min(1).max(300),
            maxLines: z.coerce.number().int().min(1).max(300),
          })
          .refine((r) => r.maxLines >= r.minLines, { message: 'Max lines must be at least min lines', path: ['maxLines'] }),
      )
      .min(1)
      .max(30)
      .refine(paceCoversAllJuz, { message: 'The pace table must cover juz 1 to 30 with no gaps' }),
    /** JS weekdays on which new memorisation + review happen. */
    newDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    /** JS weekday of the weekly exam & competition. */
    examDay: z.number().int().min(0).max(6),
    juzOrder: z.enum(JUZ_ORDERS),
  }),
  /** Marks per day and the parts of the weekly competition (see the weekly card). */
  hifdhScoring: z.object({
    marks: z.object({
      sabaq: z.coerce.number().int().min(0).max(100),
      murajaca: z.coerce.number().int().min(0).max(100),
      subacAm: z.coerce.number().int().min(0).max(100),
      subacPm: z.coerce.number().int().min(0).max(100),
    }),
    examParts: z
      .array(
        z.object({
          key: z.string().trim().regex(/^[a-z0-9_]{1,30}$/),
          so: z.string().trim().min(1).max(60),
          en: z.string().trim().min(1).max(60),
          max: z.coerce.number().int().min(1).max(100),
        }),
      )
      .min(1)
      .max(10)
      .refine((p) => new Set(p.map((x) => x.key)).size === p.length, { message: 'Part keys must be unique' })
      .refine((p) => p.reduce((a, x) => a + x.max, 0) <= 100, { message: 'The exam parts cannot add up to more than 100' }),
  }),
} as const

export type SettingsKey = keyof typeof settingsSchemas
export type Settings = { [K in SettingsKey]: z.infer<(typeof settingsSchemas)[K]> }

export const settingsDefaults: Settings = {
  school: {
    name: 'Itqaan Academy',
    nameAr: 'أكاديمية إتقان',
    tagline: "Barashada Qur'aanka & Tarbiyada Carruurta",
    phone: '+252 610 646 540',
    phoneAlt: '+252 610 646 550',
    address: 'Suuq Liif, Madiino — Muqdisho, Soomaaliya',
    hours: '7:00 AM – 4:00 PM (Sabti – Arbaco)',
    workingDays: [6, 0, 1, 2, 3],
  },
  fees: {
    currency: 'USD',
    tuitionDefault: 30,
    busDefault: 15,
    foodDefault: 20,
    registrationDefault: 0,
    billingCycleDefault: 'monthly',
    dueDayOfMonth: 10,
  },
  permissions: {
    teacherCanViewGuardianContact: true,
    teacherCanViewMedicalNotes: true,
    teacherAttendanceEditDays: 7,
  },
  enrollment: { hidden: [], fields: {} },
  subac: { mode: 'two' },
  hifdh: {
    pace: DEFAULT_PACE,
    newDays: DEFAULT_NEW_DAYS,
    examDay: DEFAULT_EXAM_DAY,
    juzOrder: 'desc',
  },
  hifdhScoring: { marks: DEFAULT_MARKS, examParts: DEFAULT_EXAM_PARTS },
}

export const isSettingsKey = (k: string): k is SettingsKey => k in settingsSchemas

export async function getSetting<K extends SettingsKey>(key: K, db: Queryable = pool): Promise<Settings[K]> {
  const row = await one<{ value: unknown }>('SELECT value FROM app_settings WHERE key = $1', [key], db)
  const merged = { ...settingsDefaults[key], ...((row?.value as object) ?? {}) }
  const parsed = settingsSchemas[key].safeParse(merged)
  return (parsed.success ? parsed.data : settingsDefaults[key]) as Settings[K]
}

export async function getAllSettings(db: Queryable = pool): Promise<Settings> {
  const rows = await many<{ key: string; value: object }>('SELECT key, value FROM app_settings', [], db)
  const out = {} as Record<string, unknown>
  for (const key of Object.keys(settingsSchemas) as SettingsKey[]) {
    const stored = rows.find((r) => r.key === key)?.value ?? {}
    const parsed = settingsSchemas[key].safeParse({ ...settingsDefaults[key], ...stored })
    out[key] = parsed.success ? parsed.data : settingsDefaults[key]
  }
  return out as Settings
}

export async function setSetting<K extends SettingsKey>(key: K, value: unknown, userId: number | null, db: Queryable = pool) {
  const parsed = settingsSchemas[key].parse(value)
  await db.query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [key, JSON.stringify(parsed), userId],
  )
  return parsed as Settings[K]
}

// ───────────── Configurable enrollment form fields ─────────────

export interface EnrollmentField {
  id: number
  field_key: string
  label_so: string
  label_en: string
  field_type: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox' | 'phone'
  options: string[]
  is_required: boolean
  is_active: boolean
  sort_order: number
  section: FieldSection
}

export async function listEnrollmentFields(activeOnly = false, db: Queryable = pool): Promise<EnrollmentField[]> {
  return many<EnrollmentField>(
    `SELECT id, field_key, label_so, label_en, field_type, options, is_required, is_active, sort_order, section
       FROM enrollment_fields ${activeOnly ? 'WHERE is_active' : ''}
      ORDER BY sort_order, id`,
    [],
    db,
  )
}

/** Validate & normalise submitted custom field values against the active field definitions. */
export function validateCustomFields(fields: EnrollmentField[], input: Record<string, unknown> | undefined) {
  const values = input ?? {}
  const out: Record<string, unknown> = {}
  const errors: Record<string, string> = {}
  for (const f of fields) {
    if (!f.is_active) continue
    const raw = values[f.field_key]
    const empty = raw === undefined || raw === null || raw === '' || (f.field_type === 'checkbox' && raw === false)
    if (empty) {
      if (f.is_required) errors[`customFields.${f.field_key}`] = 'This field is required'
      else if (f.field_type === 'checkbox') out[f.field_key] = false
      continue
    }
    switch (f.field_type) {
      case 'number': {
        const n = Number(raw)
        if (!Number.isFinite(n)) errors[`customFields.${f.field_key}`] = 'Must be a number'
        else out[f.field_key] = n
        break
      }
      case 'checkbox':
        out[f.field_key] = raw === true || raw === 'true'
        break
      case 'date':
        if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) errors[`customFields.${f.field_key}`] = 'Invalid date'
        else out[f.field_key] = raw
        break
      case 'select':
        if (!f.options.includes(String(raw))) errors[`customFields.${f.field_key}`] = 'Choose one of the options'
        else out[f.field_key] = String(raw)
        break
      default:
        out[f.field_key] = String(raw).trim().slice(0, 1000)
    }
  }
  return { values: out, errors }
}
