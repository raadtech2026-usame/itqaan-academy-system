import type { Request, RequestHandler, Response } from 'express'
import jwt from 'jsonwebtoken'
import { type Permission, type Role } from '../../../../shared/constants.js'
import { config } from '../../config.js'
import { one } from '../../db.js'
import { forbidden, unauthorized } from '../../lib/errors.js'
import { currentSchool } from '../../schools/context.js'
import { can, permissionsOf } from './permissions.js'
import { isAppClient, readSession, SESSION_COOKIE, type TokenPayload } from './session.js'

export interface SessionUser {
  id: number
  username: string
  fullName: string
  role: Role
  /** Effective permissions ('*' = admin). */
  permissions: Permission[] | '*'
  mustChangePassword: boolean
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser
    }
  }
}

/** Signs the person in. Returns the token for the phone app; a browser gets a cookie its scripts cannot read. */
export function issueSession(req: Request, res: Response, userId: number, tokenVersion: number): string | undefined {
  const school = currentSchool()
  const app = isAppClient(req)
  const token = jwt.sign({ tv: tokenVersion, ...(school.isDefault ? {} : { sch: school.code }) } satisfies Omit<TokenPayload, 'sub'>, config.jwtSecret, {
    subject: String(userId),
    // A phone belongs to one person, who should not type a password every day. Every request still checks the
    // account, so disabling it or changing the password signs the phone out at once.
    expiresIn: app ? '30d' : `${config.sessionTtlHours}h`,
  })
  if (app) return token
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Behind Coolify/Traefik `trust proxy` makes req.secure reflect the original HTTPS request.
    secure: req.secure,
    maxAge: config.sessionTtlHours * 3600_000,
    path: '/',
  })
}

export function clearSession(req: Request, res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' })
}

/**
 * Verifies the session cookie and re-loads the user on every request so that
 * deactivation or a password reset (token_version bump) takes effect immediately.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const payload = readSession(req)
  if (!payload) return next(unauthorized('Your session has expired. Please sign in again.'))
  // User numbers repeat between schools: a session only counts inside the school that issued it.
  const school = currentSchool()
  if ((payload.sch ?? null) !== (school.isDefault ? null : school.code)) return next(unauthorized())
  const user = await one<{
    id: number
    username: string
    full_name: string
    role: Role
    is_active: boolean
    token_version: number
    must_change_password: boolean
    permissions: string[] | null
  }>('SELECT id, username, full_name, role, is_active, token_version, must_change_password, permissions FROM users WHERE id = $1', [
    Number(payload.sub),
  ])
  if (!user || !user.is_active || user.token_version !== payload.tv) {
    return next(unauthorized('Your session is no longer valid. Please sign in again.'))
  }
  req.user = {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
    permissions: permissionsOf(user.role, user.permissions),
    mustChangePassword: user.must_change_password,
  }
  // Until a forced password change is done, only auth endpoints are usable.
  if (user.must_change_password && !req.originalUrl.startsWith('/api/auth/')) {
    return next(forbidden('You must change your password before continuing.'))
  }
  next()
}

export const requirePermission =
  (...perms: Permission[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized())
    if (!perms.every((p) => can(req.user!, p))) return next(forbidden())
    next()
  }

/** Passes if the user has at least one of the permissions. */
export const requireAnyPermission =
  (...perms: Permission[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized())
    if (!perms.some((p) => can(req.user!, p))) return next(forbidden())
    next()
  }

/**
 * CSRF guard: state-changing API calls must carry a custom header, which
 * browsers will not attach to cross-site form posts without a CORS preflight
 * (and we expose no CORS). Combined with SameSite=Lax cookies.
 */
export const csrfGuard: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  if (req.get('X-Requested-With') !== 'itqaan') return next(forbidden('Missing request header'))
  next()
}
