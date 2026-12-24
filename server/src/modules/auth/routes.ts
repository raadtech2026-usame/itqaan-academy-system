import bcrypt from 'bcryptjs'
import { Router, type Request, type Response } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { one, query } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { badRequest, unauthorized } from '../../lib/errors.js'
import { clearSession, issueSession, requireAuth } from './middleware.js'
import type { Role } from '../../../../shared/constants.js'
import { DEFAULT_SCHOOL_CODE, splitLogin } from '../../../../shared/schools.js'
import { currentSchool, inSchool } from '../../schools/context.js'
import { getSchool, isKnownSchool } from '../../schools/registry.js'
import { permissionsFor } from './permissions.js'

export const authRouter = Router()

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain letters and numbers')

export const hashPassword = (p: string) => bcrypt.hash(p, 12)

// A valid bcrypt hash used to keep timing constant when the username doesn't exist.
export const DUMMY_HASH = bcrypt.hashSync('itqaan-timing-equaliser', 12)

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.school ?? '')}:${String(req.body?.username ?? '').toLowerCase()}`,
  message: { error: { code: 'rate_limited', message: 'Too many sign-in attempts. Please wait 15 minutes and try again.' } },
})

const loginSchema = z.object({
  username: z.string().trim().min(1).max(75),
  password: z.string().min(1).max(128),
  /** The school this device used last; a school typed after the username wins. */
  school: z.string().max(20).optional(),
})

function publicUser(u: { id: number; username: string; full_name: string; role: Role; must_change_password: boolean; phone?: string | null; permissions?: string[] | null }) {
  return {
    id: u.id,
    username: u.username,
    fullName: u.full_name,
    role: u.role,
    phone: u.phone ?? null,
    mustChangePassword: u.must_change_password,
    permissions: permissionsFor(u.role, u.permissions),
    school: currentSchool().code,
  }
}

authRouter.post('/login', loginLimiter, async (req, res) => {
  const d = loginSchema.parse(req.body)
  const typed = splitLogin(d.username, isKnownSchool)
  const code = typed.school ?? (d.school && isKnownSchool(d.school) ? d.school : DEFAULT_SCHOOL_CODE)
  const school = await getSchool(code)
  await inSchool(school, () => signIn(req, res, typed.username, d.password))
})

async function signIn(req: Request, res: Response, username: string, password: string) {
  const user = await one(
    `SELECT id, username, full_name, role, phone, password_hash, is_active, token_version, must_change_password, permissions
       FROM users WHERE lower(username) = lower($1)`,
    [username],
  )
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH)
  if (!user || !ok || !user.is_active) {
    throw unauthorized(user && ok && !user.is_active ? 'This account is disabled. Contact the administrator.' : 'Incorrect username or password')
  }
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id])
  await logActivity({ userId: user.id, action: 'auth.login', entity: 'user', entityId: user.id, summary: `${user.full_name} signed in` })
  const token = issueSession(req, res, user.id, user.token_version)
  res.json({ user: publicUser(user), token })
}

authRouter.post('/logout', (req, res) => {
  clearSession(req, res)
  res.status(204).end()
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const u = await one('SELECT id, username, full_name, role, phone, must_change_password, permissions FROM users WHERE id = $1', [req.user!.id])
  res.json({ user: publicUser(u) })
})

const changeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
})

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = changeSchema.parse(req.body)
  const u = await one('SELECT password_hash FROM users WHERE id = $1', [req.user!.id])
  if (!(await bcrypt.compare(currentPassword, u.password_hash))) {
    throw badRequest('Current password is incorrect', { fields: { currentPassword: 'Incorrect password' } })
  }
  if (currentPassword === newPassword) throw badRequest('New password must be different')
  const updated = await one(
    `UPDATE users SET password_hash = $1, must_change_password = FALSE, token_version = token_version + 1, updated_at = now()
      WHERE id = $2 RETURNING id, username, full_name, role, phone, token_version, must_change_password, permissions`,
    [await hashPassword(newPassword), req.user!.id],
  )
  await logActivity({ userId: req.user!.id, action: 'auth.password_change', entity: 'user', entityId: req.user!.id, summary: 'Changed own password' })
  // Re-issue the session with the new token version (old sessions elsewhere are invalidated).
  const token = issueSession(req, res, updated.id, updated.token_version)
  res.json({ user: publicUser(updated), token })
})
