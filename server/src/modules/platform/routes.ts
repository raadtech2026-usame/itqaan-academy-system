import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { Router, type Request, type RequestHandler, type Response } from 'express'
import rateLimit from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { FORM_SECTIONS } from '../../../../shared/constants.js'
import { DEFAULT_SCHOOL_CODE, HEX_COLOR, OFFERED_MODULES, SCHOOL_CODE, SCHOOL_MODULES, type SchoolModule } from '../../../../shared/schools.js'
import { config } from '../../config.js'
import { badRequest, HttpError, notFound, unauthorized } from '../../lib/errors.js'
import { platformPool, platformReady, reloadSchools, schoolRow } from '../../schools/registry.js'
import { DUMMY_HASH, hashPassword, passwordSchema } from '../auth/routes.js'
import { createSchool, listSchools, ownerActivity, ownerLog, resetSchoolAdmin, setFormSections, setSchoolName } from './service.js'

/**
 * The owner's panel: registers and looks after schools. Its accounts, cookie and signing key are separate from
 * the schools', so a school login never opens it and an owner login never opens a school.
 */
export const platformRouter = Router()

const COOKIE = 'itq_owner'
const KEY = crypto.createHmac('sha256', config.jwtSecret).update('platform-owner').digest('hex')

platformRouter.use((_req, _res, next) => next(platformReady() ? undefined : new HttpError(503, 'starting', 'The system is starting. Please try again in a moment.')))

interface Owner { id: number; username: string; must_change_password: boolean; token_version: number; password_hash: string }
const owners = new WeakMap<Request, Owner>()

function signIn(req: Request, res: Response, o: Owner) {
  const token = jwt.sign({ tv: o.token_version }, KEY, { subject: String(o.id), expiresIn: `${config.sessionTtlHours}h` })
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: config.sessionTtlHours * 3600_000, path: '/api/platform' })
}
const view = (o: Owner) => ({ owner: { username: o.username, mustChangePassword: o.must_change_password } })

platformRouter.post(
  '/login',
  rateLimit({ windowMs: 15 * 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'rate_limited', message: 'Too many sign-in attempts. Please wait 15 minutes and try again.' } } }),
  async (req, res) => {
    const d = z.object({ username: z.string().trim().min(1).max(50), password: z.string().min(1).max(128) }).parse(req.body)
    const o = (await platformPool.query<Owner>('SELECT * FROM owners WHERE lower(username) = lower($1)', [d.username])).rows[0]
    if (!(await bcrypt.compare(d.password, o?.password_hash ?? DUMMY_HASH)) || !o) throw unauthorized('Incorrect username or password')
    await platformPool.query('UPDATE owners SET last_login_at = now() WHERE id = $1', [o.id])
    signIn(req, res, o)
    res.json(view(o))
  },
)

platformRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { path: '/api/platform' }).status(204).end()
})

const requireOwner: RequestHandler = async (req, _res, next) => {
  let p: { sub: string; tv: number }
  try {
    p = jwt.verify(req.cookies?.[COOKIE] ?? '', KEY) as typeof p
  } catch {
    throw unauthorized()
  }
  const o = (await platformPool.query<Owner>('SELECT * FROM owners WHERE id = $1', [Number(p.sub)])).rows[0]
  if (!o || o.token_version !== p.tv) throw unauthorized()
  if (o.must_change_password && !['/me', '/change-password'].includes(req.path)) throw new HttpError(403, 'forbidden', 'You must change your password before continuing.')
  owners.set(req, o)
  next()
}
platformRouter.use(requireOwner)

platformRouter.get('/me', (req, res) => {
  res.json(view(owners.get(req)!))
})

platformRouter.post('/change-password', async (req, res) => {
  const d = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema }).parse(req.body)
  const o = owners.get(req)!
  if (!(await bcrypt.compare(d.currentPassword, o.password_hash))) throw badRequest('Current password is incorrect')
  if (d.currentPassword === d.newPassword) throw badRequest('New password must be different')
  const n = (await platformPool.query<Owner>(
    'UPDATE owners SET password_hash = $1, must_change_password = FALSE, token_version = token_version + 1 WHERE id = $2 RETURNING *',
    [await hashPassword(d.newPassword), o.id],
  )).rows[0]
  signIn(req, res, n)
  res.json(view(n))
})

const text = (max: number) => z.string().trim().max(max).default('')
const color = z.string().regex(HEX_COLOR).nullable().default(null)
const look = {
  name: z.string().trim().min(2).max(120),
  modules: z.array(z.enum(OFFERED_MODULES as unknown as [SchoolModule, ...SchoolModule[]])).max(20).transform((m) => [...new Set(m)]),
  color,
  accent: color,
  contactName: text(120),
  contactPhone: text(40),
}
const createSchema = z.object({
  ...look,
  code: z.string().trim().toLowerCase().regex(SCHOOL_CODE, 'Use 3–20 small letters or numbers, starting with a letter'),
  nameAr: text(120),
  tagline: text(200),
  phone: text(40),
  address: text(200),
  currency: z.string().trim().min(1).max(8).default('USD'),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  classes: z.array(z.string().trim().min(1).max(80)).min(1, 'Add at least one class').max(40),
  adminName: z.string().trim().min(2).max(120),
  adminUsername: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers and . _ - only'),
})

platformRouter.get('/schools', async (_req, res) => {
  res.json(await listSchools())
})

platformRouter.post('/schools', async (req, res) => {
  const d = createSchema.parse(req.body)
  if (new Set(d.classes.map((c) => c.toLowerCase())).size !== d.classes.length) throw badRequest('Two classes have the same name')
  const { password } = await createSchool(d)
  await ownerLog(owners.get(req)!.id, 'school.create', d.code)
  res.status(201).json({ code: d.code, username: `${d.adminUsername}@${d.code}`, password })
})

function known(req: Request): string {
  const code = String(req.params.code)
  if (!schoolRow(code)) throw notFound('School')
  return code
}

platformRouter.put('/schools/:code', async (req, res) => {
  const code = known(req)
  const d = z.object({ ...look, modules: z.array(z.enum(SCHOOL_MODULES)).max(20).transform((m) => [...new Set(m)]) }).parse(req.body)
  if (d.modules.includes('website') && code !== DEFAULT_SCHOOL_CODE) throw badRequest('The public website belongs to the first school only')
  if (d.name !== schoolRow(code)!.name) await setSchoolName(code, d.name)
  await platformPool.query('UPDATE schools SET name=$2, modules=$3, color=$4, accent=$5, contact_name=$6, contact_phone=$7, updated_at=now() WHERE code=$1', [
    code, d.name, d.modules, d.color, d.accent, d.contactName, d.contactPhone,
  ])
  await reloadSchools()
  await ownerLog(owners.get(req)!.id, 'school.update', code)
  res.status(204).end()
})

platformRouter.put('/schools/:code/status', async (req, res) => {
  const code = known(req)
  const { status } = z.object({ status: z.enum(['active', 'paused']) }).parse(req.body)
  await platformPool.query(`UPDATE schools SET status = $2, updated_at = now() WHERE code = $1 AND status <> 'creating'`, [code, status])
  await reloadSchools()
  await ownerLog(owners.get(req)!.id, `school.${status}`, code)
  res.status(204).end()
})

platformRouter.put('/schools/:code/logo', async (req, res) => {
  const code = known(req)
  const { data } = z.object({ data: z.string().max(900_000) }).parse(req.body)
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(data)
  const buf = m && Buffer.from(m[1], 'base64')
  if (!buf || !(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) throw badRequest('The file is not a valid picture')
  await platformPool.query(`UPDATE schools SET logo = $2, logo_mime = 'image/jpeg', logo_version = logo_version + 1, updated_at = now() WHERE code = $1`, [code, buf])
  await reloadSchools()
  await ownerLog(owners.get(req)!.id, 'school.logo', code)
  res.status(204).end()
})

/** Back to the built-in logo (the first school) or the badge with initials (the others). */
platformRouter.delete('/schools/:code/logo', async (req, res) => {
  const code = known(req)
  await platformPool.query('UPDATE schools SET logo = NULL, logo_mime = NULL, updated_at = now() WHERE code = $1', [code])
  await reloadSchools()
  await ownerLog(owners.get(req)!.id, 'school.logo_removed', code)
  res.status(204).end()
})

platformRouter.put('/schools/:code/form', async (req, res) => {
  const code = known(req)
  const { hidden } = z.object({ hidden: z.array(z.enum(FORM_SECTIONS)).max(FORM_SECTIONS.length) }).parse(req.body)
  await setFormSections(code, hidden)
  await ownerLog(owners.get(req)!.id, 'school.form', code)
  res.status(204).end()
})

platformRouter.get('/activity', async (_req, res) => {
  res.json(await ownerActivity())
})

platformRouter.post('/schools/:code/reset-admin', async (req, res) => {
  const code = known(req)
  const r = await resetSchoolAdmin(code)
  await ownerLog(owners.get(req)!.id, 'school.reset_admin', code)
  res.json(r)
})
