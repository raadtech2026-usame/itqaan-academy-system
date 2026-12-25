import crypto from 'node:crypto'
import path from 'node:path'
import pg from 'pg'
import { DEFAULT_SCHOOL_CODE, SCHOOL_CODE, SCHOOL_MODULES, type SchoolModule } from '../../../shared/schools.js'
import { config } from '../config.js'
import { newPool } from '../db.js'
import { HttpError } from '../lib/errors.js'
import { migrate } from '../migrate.js'
import type { School } from './context.js'

const mainUrl = new URL(config.databaseUrl)
const mainDb = decodeURIComponent(mainUrl.pathname.slice(1))

export const defaultSchool: School = {
  code: DEFAULT_SCHOOL_CODE,
  name: 'Itqaan Academy',
  isDefault: true,
  modules: SCHOOL_MODULES,
  color: null,
  accent: null,
  logoVersion: 0,
  pool: newPool(config.databaseUrl, 10),
}

function urlFor(db: string, user?: string, password?: string): string {
  const u = new URL(config.databaseUrl)
  u.pathname = `/${encodeURIComponent(db)}`
  if (user) u.username = encodeURIComponent(user)
  if (password) u.password = encodeURIComponent(password)
  return u.toString()
}

/** The owner's database (list of schools, owner accounts), beside the main one. */
const platformDb = `${mainDb}_platform`
export const platformPool = newPool(urlFor(platformDb), 3)

export interface SchoolRow {
  code: string
  name: string
  status: 'creating' | 'active' | 'paused'
  modules: SchoolModule[]
  color: string | null
  accent: string | null
  logo_version: number
  contact_name: string
  contact_phone: string
  created_at: string
}
// The version only ever grows, so a logo's address is never reused; without a logo it counts as 0.
export const SCHOOL_COLUMNS =
  'code, name, status, modules, color, accent, CASE WHEN logo IS NULL THEN 0 ELSE logo_version END AS logo_version, contact_name, contact_phone, created_at'

const rows = new Map<string, SchoolRow>()
const open = new Map<string, Promise<School>>()
let ready = false
export const platformReady = () => ready

export const isKnownSchool = (code: string) => code === DEFAULT_SCHOOL_CODE || rows.has(code)
export const schoolRow = (code: string) => rows.get(code) ?? null

const ident = (s: string) => `"${s.replace(/"/g, '""')}"`
const dbNameFor = (code: string) => `${mainDb}_s_${code}`
/** Each school's database has its own login, which cannot open any other database. Derived, so never stored. */
const dbPasswordFor = (code: string) => crypto.createHmac('sha256', config.jwtSecret).update(`school-db:${code}`).digest('hex')

async function databaseExists(name: string) {
  return Boolean((await defaultSchool.pool.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount)
}

/** Reads the list of schools again (after the owner changes something). */
export async function reloadSchools() {
  const r = await platformPool.query<SchoolRow>(`SELECT ${SCHOOL_COLUMNS} FROM schools`)
  rows.clear()
  for (const row of r.rows) rows.set(row.code, row)
}

export async function renameSchool(code: string, name: string) {
  await platformPool.query('UPDATE schools SET name = $2, updated_at = now() WHERE code = $1 AND name <> $2', [code, name])
  await reloadSchools()
}

/** Prepares the owner's database. The first school does not depend on it: if this fails, it keeps running. */
export async function startPlatform() {
  if (!(await databaseExists(platformDb))) await defaultSchool.pool.query(`CREATE DATABASE ${ident(platformDb)}`)
  for (const db of [mainDb, platformDb]) await defaultSchool.pool.query(`REVOKE CONNECT ON DATABASE ${ident(db)} FROM PUBLIC`)
  await migrate(platformPool, path.join(config.migrationsDir, 'platform'))
  await reloadSchools()
  ready = true
  // Bring every school's tables up to date. One that fails is closed on its own; the others carry on.
  for (const row of rows.values()) {
    if (row.status !== 'creating' && row.code !== DEFAULT_SCHOOL_CODE) await openPool(row.code).catch((e) => console.error(`[school ${row.code}] could not be opened:`, (e as Error).message))
  }
}

/** Connects to a school's own database and brings its tables up to date (once). */
function openPool(code: string): Promise<School> {
  let p = open.get(code)
  if (!p) {
    p = (async () => {
      const role = dbNameFor(code)
      await defaultSchool.pool.query(`ALTER ROLE ${ident(role)} PASSWORD '${dbPasswordFor(code)}'`)
      const pool = newPool(urlFor(role, role, dbPasswordFor(code)), 4)
      try {
        await migrate(pool)
      } catch (e) {
        await pool.end().catch(() => {})
        throw e
      }
      return { code, name: code, isDefault: false, modules: [], color: null, accent: null, logoVersion: 0, pool }
    })()
    open.set(code, p)
    p.catch(() => open.delete(code))
  }
  return p
}

const look = (r: SchoolRow) => ({ name: r.name, modules: r.modules, color: r.color, accent: r.accent, logoVersion: r.logo_version })
const paused = () => new HttpError(401, 'school_paused', 'This school\'s account is paused. Contact the system owner.')

/** A school ready for use, with its current name, look and modules. */
export async function getSchool(code: string, allowPaused = false): Promise<School> {
  if (code === DEFAULT_SCHOOL_CODE) {
    // Without the owner's list the first school simply runs as it always has.
    const own = rows.get(code)
    if (!own) return defaultSchool
    if (own.status === 'paused' && !allowPaused) throw paused()
    return { ...defaultSchool, ...look(own) }
  }
  if (!ready) throw new HttpError(503, 'starting', 'The system is starting. Please try again in a moment.')
  const row = rows.get(code)
  if (!row || row.status === 'creating') throw new HttpError(401, 'unauthorized', 'Please sign in again.')
  if (row.status === 'paused' && !allowPaused) throw paused()
  let base: School
  try {
    base = await openPool(code)
  } catch (e) {
    console.error(`[school ${code}] could not be opened:`, (e as Error).message)
    throw new HttpError(503, 'school_unavailable', 'This school is temporarily unavailable. Please try again shortly.')
  }
  return { ...base, ...look(row) }
}

/** Makes the login and the empty database of a new school. */
export async function createSchoolDatabase(code: string) {
  if (!SCHOOL_CODE.test(code)) throw new Error('Bad school code')
  const name = dbNameFor(code)
  const admin = defaultSchool.pool
  // Never adopt a database that is already there: it may hold another school's data.
  if (await databaseExists(name)) throw new HttpError(409, 'conflict', 'A database for this school code already exists')
  await admin.query(`CREATE ROLE ${ident(name)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${dbPasswordFor(code)}'`)
  try {
    await admin.query(`CREATE DATABASE ${ident(name)} OWNER ${ident(name)}`)
  } catch (e) {
    await admin.query(`DROP ROLE ${ident(name)}`).catch(() => {})
    throw e
  }
  await admin.query(`REVOKE CONNECT ON DATABASE ${ident(name)} FROM PUBLIC`)
}

/** Undo for a school whose creation failed half-way. Refuses once the school has been in use. */
export async function discardFailedSchool(code: string) {
  if (rows.get(code) && rows.get(code)!.status !== 'creating') throw new Error('Only an unfinished school can be discarded')
  const p = open.get(code)
  open.delete(code)
  if (p) await p.then((s) => s.pool.end()).catch(() => {})
  const name = ident(dbNameFor(code))
  await defaultSchool.pool.query(`DROP DATABASE IF EXISTS ${name}`)
  await defaultSchool.pool.query(`DROP ROLE IF EXISTS ${name}`)
}

/** During creation the school is not open to anyone yet, but its tables must be made and filled. */
export const openUnfinished = (code: string) => openPool(code)

export async function closeAll() {
  const pools: pg.Pool[] = [platformPool, defaultSchool.pool]
  for (const p of open.values()) await p.then((s) => pools.push(s.pool)).catch(() => {})
  await Promise.allSettled(pools.map((p) => p.end()))
}
