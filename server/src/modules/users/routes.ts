import { Router } from 'express'
import { z } from 'zod'
import { many, one, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { optionalText, parseId } from '../../lib/validate.js'
import { effectivePermissions, normalizePermissions, ROLES, TEACHER_DEFAULT_PERMISSIONS, type Role } from '../../../../shared/constants.js'
import { requireAnyPermission, requireAuth, requirePermission, type SessionUser } from '../auth/middleware.js'
import { can } from '../auth/permissions.js'
import { splitLogin } from '../../../../shared/schools.js'
import { currentSchool } from '../../schools/context.js'
import { isKnownSchool } from '../../schools/registry.js'
import { hashPassword, passwordSchema } from '../auth/routes.js'

export const usersRouter = Router()
// Login accounts are managed from the Staff page; the Classes page needs the list of teachers.
const listGuard = requireAnyPermission('staff.manage', 'classes.write')
const manageGuard = requirePermission('staff.manage')
usersRouter.use(requireAuth, (req, res, next) => (req.method === 'GET' && req.path === '/' ? listGuard : manageGuard)(req, res, next))

/** The ticked pages as sent by the browser (null / missing = the role's default). */
export const permissionsInput = z.array(z.string().max(40)).max(60).nullable().optional()

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** What to store in users.permissions: null = the role's default (admin: always everything). */
export function storedPermissions(role: Role, input: string[] | null | undefined): string[] | null {
  if (role === 'admin') return null
  if (input === undefined || input === null) return role === 'manager' ? normalizePermissions([]) : null
  const list = normalizePermissions(input)
  return role === 'teacher' && sameSet(list, TEACHER_DEFAULT_PERMISSIONS) ? null : list
}

/**
 * Guards for someone other than an administrator who manages staff: they never create or change an
 * administrator account, and may only hand out permissions they have themselves.
 */
export function assertMayAssign(
  actor: SessionUser,
  next: { role: Role; permissions: string[] | null },
  before?: { role: Role; permissions: string[] | null } | null,
) {
  if (actor.role === 'admin') return
  if (next.role === 'admin' || before?.role === 'admin') throw forbidden('Only an administrator can create or change administrator accounts')
  const had = before ? effectivePermissions(before.role, before.permissions) : []
  const now = effectivePermissions(next.role, next.permissions)
  const added = (now === '*' ? [] : now).filter((p) => had === '*' || !had.includes(p))
  if (added.some((p) => !can(actor, p))) throw forbidden('You cannot give permissions that you do not have yourself')
}

/** Nobody changes their own role or pages (an administrator cannot lock themselves out by mistake). */
export function assertSelfUnchanged(next: { role: Role; permissions: string[] | null }, before: { role: Role; permissions: string[] | null }) {
  const a = effectivePermissions(next.role, next.permissions)
  const b = effectivePermissions(before.role, before.permissions)
  if (next.role !== before.role || (a !== b && (a === '*' || b === '*' || !sameSet(a, b)))) {
    throw badRequest('You cannot change your own role or permissions')
  }
}

export const username = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(50)
  .regex(/^[a-zA-Z0-9._@+-]+$/, 'Use letters, numbers and . _ - @ + only (no spaces)')
  // "@school" at the end is how other schools sign in, so no username may look like that.
  .refine((u) => (currentSchool().isDefault ? !splitLogin(u, isKnownSchool).school : !u.includes('@')), 'Leave out the @ part')

const baseSchema = z.object({
  username,
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(ROLES).default('teacher'),
  permissions: permissionsInput,
  phone: optionalText(30),
  specialty: optionalText(120),
  isActive: z.boolean().default(true),
  classIds: z.array(z.coerce.number().int().positive()).max(50).default([]),
})

const createSchema = baseSchema.extend({
  password: passwordSchema,
  mustChangePassword: z.boolean().default(true),
})

const LIST_SQL = `
  SELECT u.id, u.username, u.full_name, u.role, u.permissions, u.phone, u.specialty, u.is_active, u.must_change_password,
         u.last_login_at, u.created_at,
         COALESCE(json_agg(json_build_object('id', c.id, 'name', c.name) ORDER BY c.sort_order, c.name)
                  FILTER (WHERE c.id IS NOT NULL), '[]') AS classes
    FROM users u
    LEFT JOIN class_teachers ct ON ct.teacher_id = u.id
    LEFT JOIN classes c ON c.id = ct.class_id
`

usersRouter.get('/', async (req, res) => {
  const role = (ROLES as readonly unknown[]).includes(req.query.role) ? req.query.role : null
  const rows = await many(
    `${LIST_SQL} ${role ? 'WHERE u.role = $1' : ''} GROUP BY u.id ORDER BY u.is_active DESC, u.role, u.full_name`,
    role ? [role] : [],
  )
  res.json(rows)
})

usersRouter.get('/:id', async (req, res) => {
  const row = await one(`${LIST_SQL} WHERE u.id = $1 GROUP BY u.id`, [parseId(req.params.id)])
  if (!row) throw notFound('User')
  res.json(row)
})

export async function setClasses(client: Parameters<Parameters<typeof tx>[0]>[0], userId: number, classIds: number[]) {
  await client.query('DELETE FROM class_teachers WHERE teacher_id = $1', [userId])
  if (classIds.length) {
    const valid = await many<{ id: number }>('SELECT id FROM classes WHERE id = ANY($1::int[])', [classIds], client)
    if (valid.length !== new Set(classIds).size) throw badRequest('One or more classes do not exist')
    await client.query(
      'INSERT INTO class_teachers (class_id, teacher_id) SELECT unnest($1::int[]), $2 ON CONFLICT DO NOTHING',
      [classIds, userId],
    )
  }
}

usersRouter.post('/', async (req, res) => {
  const d = createSchema.parse(req.body)
  const perms = storedPermissions(d.role, d.permissions)
  assertMayAssign(req.user!, { role: d.role, permissions: perms })
  const exists = await one('SELECT 1 FROM users WHERE lower(username) = lower($1)', [d.username])
  if (exists) throw conflict('This username is already taken')
  const hash = await hashPassword(d.password)
  const user = await tx(async (c) => {
    const u = await one(
      `INSERT INTO users (username, password_hash, full_name, role, phone, specialty, is_active, must_change_password, permissions)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, full_name`,
      [d.username, hash, d.fullName, d.role, d.phone, d.specialty, d.isActive, d.mustChangePassword, perms],
      c,
    )
    await setClasses(c, u.id, d.role === 'teacher' ? d.classIds : [])
    // Every login belongs to a staff member (salary is set on the Staff page).
    await c.query(`INSERT INTO staff (full_name, position, phone, is_active, user_id) VALUES ($1, $2, $3, $4, $5)`, [
      d.fullName, d.role === 'teacher' ? 'teacher' : 'admin', d.phone, d.isActive, u.id,
    ])
    await logActivity({ userId: req.user!.id, action: 'user.create', entity: 'user', entityId: u.id, summary: `Created ${d.role} ${d.fullName}` }, c)
    return u
  })
  res.status(201).json(await one(`${LIST_SQL} WHERE u.id = $1 GROUP BY u.id`, [user.id]))
})

usersRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const d = baseSchema.parse(req.body)
  if (id === req.user!.id && !d.isActive) throw badRequest('You cannot deactivate your own account')
  const clash = await one('SELECT 1 FROM users WHERE lower(username) = lower($1) AND id <> $2', [d.username, id])
  if (clash) throw conflict('This username is already taken')
  await tx(async (c) => {
    const before = await one('SELECT is_active, role, permissions FROM users WHERE id = $1 FOR UPDATE', [id], c)
    if (!before) throw notFound('User')
    const perms = storedPermissions(d.role, d.permissions === undefined && d.role === before.role ? before.permissions : d.permissions)
    if (id === req.user!.id) assertSelfUnchanged({ role: d.role, permissions: perms }, before)
    assertMayAssign(req.user!, { role: d.role, permissions: perms }, before)
    // Deactivating or changing role invalidates existing sessions.
    const bump = before.is_active !== d.isActive || before.role !== d.role ? 1 : 0
    await c.query(
      `UPDATE users SET username=$1, full_name=$2, role=$3, phone=$4, specialty=$5, is_active=$6,
              token_version = token_version + $7, permissions = $9, updated_at = now() WHERE id = $8`,
      [d.username, d.fullName, d.role, d.phone, d.specialty, d.isActive, bump, id, perms],
    )
    await setClasses(c, id, d.role === 'teacher' ? d.classIds : [])
    await c.query('UPDATE staff SET full_name=$1, phone=$2, is_active=$3, updated_at=now() WHERE user_id=$4', [d.fullName, d.phone, d.isActive, id])
    await logActivity({ userId: req.user!.id, action: 'user.update', entity: 'user', entityId: id, summary: `Updated ${d.fullName}` }, c)
  })
  res.json(await one(`${LIST_SQL} WHERE u.id = $1 GROUP BY u.id`, [id]))
})

const resetSchema = z.object({ password: passwordSchema, mustChangePassword: z.boolean().default(true) })

usersRouter.post('/:id/reset-password', async (req, res) => {
  const id = parseId(req.params.id)
  const { password, mustChangePassword } = resetSchema.parse(req.body)
  const target = await one<{ role: Role }>('SELECT role FROM users WHERE id = $1', [id])
  if (!target) throw notFound('User')
  if (target.role === 'admin' && req.user!.role !== 'admin') throw forbidden('Only an administrator can reset an administrator password')
  const u = await one(
    `UPDATE users SET password_hash=$1, must_change_password=$2, token_version = token_version + 1, updated_at = now()
      WHERE id=$3 RETURNING id, full_name`,
    [await hashPassword(password), mustChangePassword && id !== req.user!.id, id],
  )
  if (!u) throw notFound('User')
  await logActivity({ userId: req.user!.id, action: 'user.reset_password', entity: 'user', entityId: id, summary: `Reset password for ${u.full_name}` })
  res.json({ ok: true })
})
