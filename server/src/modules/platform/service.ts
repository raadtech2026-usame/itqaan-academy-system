import crypto from 'node:crypto'
import { DEFAULT_SCHOOL_CODE, type SchoolModule } from '../../../../shared/schools.js'
import { one, query, tx } from '../../db.js'
import { conflict, notFound } from '../../lib/errors.js'
import { inSchool } from '../../schools/context.js'
import {
  createSchoolDatabase, defaultSchool, discardFailedSchool, getSchool, openUnfinished, platformPool, reloadSchools, SCHOOL_COLUMNS, schoolRow,
  type SchoolRow,
} from '../../schools/registry.js'
import { hashPassword } from '../auth/routes.js'
import { getSetting, settingsDefaults, setSetting } from '../settings/service.js'

// No characters that look alike (0 O 1 l I): these passwords are read out and typed by hand.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz'
const pick = (chars: string, n: number) => Array.from({ length: n }, () => chars[crypto.randomInt(chars.length)]).join('')
export const temporaryPassword = () => `${pick(LETTERS, 4)}-${pick('23456789', 4)}-${pick(LETTERS, 4)}`

export async function upsertOwner(username: string): Promise<string> {
  const password = temporaryPassword()
  await platformPool.query(
    `INSERT INTO owners (username, password_hash) VALUES ($1, $2)
     ON CONFLICT (lower(username)) DO UPDATE SET password_hash = EXCLUDED.password_hash, must_change_password = TRUE, token_version = owners.token_version + 1`,
    [username, await hashPassword(password)],
  )
  return password
}

export const ownerLog = (ownerId: number, action: string, school: string | null = null) =>
  platformPool.query('INSERT INTO owner_log (owner_id, action, school) VALUES ($1, $2, $3)', [ownerId, action, school])

export interface NewSchool {
  code: string
  name: string
  nameAr: string
  tagline: string
  phone: string
  address: string
  currency: string
  workingDays: number[]
  classes: string[]
  modules: SchoolModule[]
  color: string | null
  accent: string | null
  contactName: string
  contactPhone: string
  adminName: string
  adminUsername: string
}

/** Makes a school: its own database, settings, classes and first administrator. All of it, or nothing. */
export async function createSchool(s: NewSchool): Promise<{ password: string }> {
  if (s.code === DEFAULT_SCHOOL_CODE || schoolRow(s.code)) throw conflict('This school code is already taken')
  const clash = await defaultSchool.pool.query('SELECT 1 FROM users WHERE lower(username) LIKE $1', [`%@${s.code}`])
  if (clash.rowCount) throw conflict('An existing username ends with this school code. Choose another code.')
  await createSchoolDatabase(s.code)
  try {
    await platformPool.query(
      `INSERT INTO schools (code, name, modules, color, accent, contact_name, contact_phone) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [s.code, s.name, s.modules, s.color, s.accent, s.contactName, s.contactPhone],
    )
    const school = { ...(await openUnfinished(s.code)), name: s.name, modules: s.modules }
    const password = temporaryPassword()
    await inSchool(school, () => fillNewSchool(s, password))
    await platformPool.query(`UPDATE schools SET status = 'active' WHERE code = $1`, [s.code])
    await reloadSchools()
    return { password }
  } catch (e) {
    await platformPool.query(`DELETE FROM schools WHERE code = $1 AND status = 'creating'`, [s.code]).catch(() => {})
    await discardFailedSchool(s.code).catch((err) => console.error(`[school ${s.code}] clean-up failed:`, (err as Error).message))
    throw e
  }
}

async function fillNewSchool(s: NewSchool, password: string) {
  const hash = await hashPassword(password)
  await tx(async (c) => {
    await setSetting('school', { name: s.name, nameAr: s.nameAr, tagline: s.tagline, phone: s.phone, phoneAlt: '', address: s.address, hours: '', workingDays: s.workingDays }, null, c)
    await setSetting('fees', { ...settingsDefaults.fees, currency: s.currency }, null, c)
    for (const key of ['permissions', 'hifdh', 'hifdhScoring'] as const) await setSetting(key, settingsDefaults[key], null, c)
    for (const [i, name] of s.classes.entries()) {
      await query('INSERT INTO classes (name, capacity, sort_order, hifdh_enabled) VALUES ($1, 25, $2, $3)', [name, i + 1, s.modules.includes('hifdh')], c)
    }
    const admin = await one<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, must_change_password) VALUES ($1, $2, $3, 'admin', TRUE) RETURNING id`,
      [s.adminUsername, hash, s.adminName],
      c,
    )
    await query(`INSERT INTO staff (full_name, position, user_id) VALUES ($1, 'admin', $2)`, [s.adminName, admin!.id], c)
  })
}

/** The owner renamed a school: its own pages and reports carry the same name. */
export async function setSchoolName(code: string, name: string) {
  await inSchool(await getSchool(code, true), async () => setSetting('school', { ...(await getSetting('school')), name }, null))
}

/** What a person types to sign in. The first school's names carry no code. */
const signInName = (username: string, code: string) => (code === DEFAULT_SCHOOL_CODE ? username : `${username}@${code}`)

/** New temporary password for a school's first administrator (they lost theirs). */
export async function resetSchoolAdmin(code: string): Promise<{ username: string; password: string }> {
  const password = temporaryPassword()
  const hash = await hashPassword(password)
  const u = await inSchool(await getSchool(code, true), () =>
    one<{ username: string }>(
      `UPDATE users SET password_hash = $1, must_change_password = TRUE, is_active = TRUE, token_version = token_version + 1, updated_at = now()
        WHERE id = (SELECT id FROM users WHERE role = 'admin' ORDER BY is_active DESC, id LIMIT 1) RETURNING username`,
      [hash],
    ),
  )
  if (!u) throw notFound('Administrator')
  return { username: signInName(u.username, code), password }
}

/** Sizes only. The owner's panel never shows students' names, marks or money of a school. */
export async function schoolCounts(code: string) {
  try {
    return await inSchool(await getSchool(code, true), () =>
      one(`SELECT (SELECT count(*)::int FROM students WHERE status = 'active') AS students,
                  (SELECT count(*)::int FROM students WHERE status = 'active' AND created_at > now() - interval '30 days') AS new_students,
                  (SELECT count(*)::int FROM classes WHERE is_active) AS classes,
                  (SELECT count(*)::int FROM staff WHERE is_active) AS staff,
                  (SELECT count(*)::int FROM users WHERE is_active) AS users,
                  (SELECT count(*)::int FROM users WHERE is_active AND last_login_at > now() - interval '7 days') AS active_users,
                  (SELECT max(last_login_at) FROM users) AS last_login,
                  pg_database_size(current_database())::float8 AS bytes,
                  (SELECT username FROM users WHERE role = 'admin' ORDER BY is_active DESC, id LIMIT 1) AS admin,
                  COALESCE((SELECT value->'hidden' FROM app_settings WHERE key = 'enrollment'), '[]'::jsonb) AS hidden_sections`),
    )
  } catch {
    return null
  }
}

/** Every school, the first one on top. */
export async function listSchools() {
  const r = await platformPool.query<SchoolRow>(`SELECT ${SCHOOL_COLUMNS} FROM schools ORDER BY code <> $1, created_at`, [DEFAULT_SCHOOL_CODE])
  return Promise.all(
    r.rows.map(async (row) => {
      const counts = row.status === 'creating' ? null : await schoolCounts(row.code)
      return { ...row, isDefault: row.code === DEFAULT_SCHOOL_CODE, counts: counts && { ...counts, admin: counts.admin && signInName(counts.admin, row.code) } }
    }),
  )
}

/** Which parts of the enrollment form a school uses, set by the owner instead of the school itself. */
export async function setFormSections(code: string, hidden: string[]) {
  await inSchool(await getSchool(code, true), async () => setSetting('enrollment', { ...(await getSetting('enrollment')), hidden }, null))
}

export async function ownerActivity() {
  return (await platformPool.query(
    `SELECT l.id, l.action, l.school, s.name AS school_name, o.username, l.created_at
       FROM owner_log l LEFT JOIN owners o ON o.id = l.owner_id LEFT JOIN schools s ON s.code = l.school
      ORDER BY l.id DESC LIMIT 100`,
  )).rows
}
