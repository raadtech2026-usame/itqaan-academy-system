import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
// src/ (dev via tsx) and dist/ (bundled) both sit one level below the server package root.
const serverRoot = path.resolve(here, '..')

function bool(v: string | undefined, fallback: boolean): boolean {
  if (v === undefined || v === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())
}

const isProd = process.env.NODE_ENV === 'production'

let jwtSecret = process.env.JWT_SECRET ?? ''
if (!jwtSecret || jwtSecret.length < 32) {
  if (isProd) {
    throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production.')
  }
  jwtSecret = jwtSecret || crypto.randomBytes(48).toString('hex')
  console.warn('[config] JWT_SECRET not set — using an ephemeral dev secret (sessions reset on restart).')
}

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://itqaan:itqaan@localhost:5434/itqaan',
  databaseSsl: bool(process.env.DATABASE_SSL, false),
  jwtSecret,
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 12),
  adminUsername: process.env.ADMIN_USERNAME ?? 'admin',
  adminPassword: process.env.ADMIN_PASSWORD ?? '',
  adminFullName: process.env.ADMIN_FULL_NAME ?? 'Maamulka Itqaan',
  timezone: process.env.TZ ?? 'Africa/Mogadishu',
  migrationsDir: process.env.MIGRATIONS_DIR ?? path.join(serverRoot, 'migrations'),
  webDist: process.env.WEB_DIST ?? path.resolve(serverRoot, '..', 'web', 'dist'),
  appVersion: process.env.APP_VERSION ?? process.env.SOURCE_COMMIT ?? '1.0.0',
}
