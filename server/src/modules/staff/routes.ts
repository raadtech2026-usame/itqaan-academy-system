import { Router } from 'express'
import { z } from 'zod'
import { ROLES, STAFF_POSITIONS } from '../../../../shared/constants.js'
import { many, one, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { todayISO } from '../../lib/dates.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { isoDate, money, optionalText, parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { hashPassword, passwordSchema } from '../auth/routes.js'
import { assertMayAssign, assertSelfUnchanged, permissionsInput, setClasses, storedPermissions } from '../users/routes.js'

/**
 * Staff (Shaqaalaha): every employee — teachers, admin, cook, driver, cleaner, guard…
 * Each has a monthly salary (used by payroll) and, optionally, a login account.
 */
export const staffRouter = Router()
staffRouter.use(requireAuth, requirePermission('staff.manage'))

const loginSchema = z.object({
  enabled: z.boolean().default(false),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(50)
    .regex(/^[a-zA-Z0-9._@+-]+$/, 'Use letters, numbers and . _ - @ + only (no spaces)')
    .optional(),
  role: z.enum(ROLES).default('teacher'),
  /** Ticked pages for a teacher or manager (null / missing = the role's default). */
  permissions: permissionsInput,
  password: passwordSchema.optional(),
  mustChangePassword: z.boolean().default(true),
  classIds: z.array(z.coerce.number().int().positive()).max(50).default([]),
})

const staffSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  position: z.enum(STAFF_POSITIONS),
  phone: optionalText(30),
  monthlySalary: money.default(0),
  startDate: isoDate.nullable().optional().transform((v) => v ?? null),
  isActive: z.boolean().default(true),
  notes: optionalText(1000),
  login: loginSchema.default({ enabled: false }),
})

const LIST_SQL = `
  SELECT st.id, st.full_name, st.position, st.phone, st.monthly_salary, st.start_date, st.is_active, st.notes,
         st.user_id, u.username, u.role, u.permissions, u.is_active AS login_active, u.last_login_at, u.must_change_password,
         COALESCE((SELECT json_agg(json_build_object('id', c.id, 'name', c.name) ORDER BY c.sort_order)
                     FROM class_teachers ct JOIN classes c ON c.id = ct.class_id WHERE ct.teacher_id = u.id), '[]') AS classes,
         (SELECT json_build_object('id', e.id, 'amount', e.amount, 'expense_date', e.expense_date)
            FROM expenses e WHERE e.staff_id = st.id AND e.category = 'salary' AND e.status = 'posted'
             AND e.salary_period = $1) AS paid_this_month
    FROM staff st
    LEFT JOIN users u ON u.id = st.user_id`

staffRouter.get('/', async (_req, res) => {
  const period = todayISO().slice(0, 7)
  const rows = await many(`${LIST_SQL} ORDER BY st.is_active DESC, st.position = 'admin' DESC, st.full_name`, [period])
  const active = rows.filter((r) => r.is_active)
  res.json({
    rows,
    period,
    totals: {
      active: active.length,
      monthlyPayroll: active.reduce((s, r) => s + r.monthly_salary, 0),
      withLogin: rows.filter((r) => r.user_id && r.login_active).length,
    },
  })
})

async function usernameFree(username: string, exceptUserId: number | null, db: Parameters<Parameters<typeof tx>[0]>[0]) {
  const clash = await one('SELECT 1 FROM users WHERE lower(username) = lower($1) AND ($2::int IS NULL OR id <> $2)', [username, exceptUserId], db)
  if (clash) throw conflict('This username is already taken')
}

async function insertLogin(c: Parameters<Parameters<typeof tx>[0]>[0], d: z.infer<typeof staffSchema>, perms: string[] | null) {
  const u = await one<{ id: number }>(
    `INSERT INTO users (username, password_hash, full_name, role, phone, is_active, must_change_password, permissions)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [d.login.username, await hashPassword(d.login.password!), d.fullName, d.login.role, d.phone, d.isActive, d.login.mustChangePassword, perms],
    c,
  )
  return u!.id
}

staffRouter.post('/', async (req, res) => {
  const d = staffSchema.parse(req.body)
  const id = await tx(async (c) => {
    let userId: number | null = null
    if (d.login.enabled) {
      if (!d.login.username) throw badRequest('Enter a username', { fields: { 'login.username': 'Required' } })
      if (!d.login.password) throw badRequest('Enter an initial password', { fields: { 'login.password': 'Required' } })
      const perms = storedPermissions(d.login.role, d.login.permissions)
      assertMayAssign(req.user!, { role: d.login.role, permissions: perms })
      await usernameFree(d.login.username, null, c)
      userId = await insertLogin(c, d, perms)
      await setClasses(c, userId, d.login.role === 'teacher' ? d.login.classIds : [])
    }
    const st = await one<{ id: number }>(
      `INSERT INTO staff (full_name, position, phone, monthly_salary, start_date, is_active, notes, user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [d.fullName, d.position, d.phone, d.monthlySalary, d.startDate, d.isActive, d.notes, userId],
      c,
    )
    await logActivity({ userId: req.user!.id, action: 'staff.create', entity: 'staff', entityId: st!.id, summary: `Added staff ${d.fullName} (${d.position})` }, c)
    return st!.id
  })
  res.status(201).json(await one(`${LIST_SQL} WHERE st.id = $2`, [todayISO().slice(0, 7), id]))
})

staffRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const d = staffSchema.parse(req.body)
  await tx(async (c) => {
    const st = await one('SELECT * FROM staff WHERE id = $1 FOR UPDATE', [id], c)
    if (!st) throw notFound('Staff member')
    const isSelf = st.user_id && st.user_id === req.user!.id
    if (isSelf && (!d.isActive || !d.login.enabled)) {
      throw badRequest('You cannot deactivate or remove the login of your own account')
    }
    const before = st.user_id ? await one('SELECT username, is_active, role, permissions FROM users WHERE id = $1 FOR UPDATE', [st.user_id], c) : null
    // Switching a login off (or touching an admin) still counts as changing that account.
    if (before && !d.login.enabled) assertMayAssign(req.user!, { role: before.role, permissions: before.permissions }, before)
    let userId: number | null = st.user_id
    if (d.login.enabled) {
      if (!d.login.username) throw badRequest('Enter a username', { fields: { 'login.username': 'Required' } })
      if (userId && before) {
        const perms = storedPermissions(d.login.role, d.login.permissions === undefined && d.login.role === before.role ? before.permissions : d.login.permissions)
        if (isSelf) assertSelfUnchanged({ role: d.login.role, permissions: perms }, before)
        // Editing only the salary etc. of an administrator's staff record leaves their login alone.
        const loginChanged =
          before.username !== d.login.username || before.is_active !== d.isActive || before.role !== d.login.role ||
          JSON.stringify(before.permissions) !== JSON.stringify(perms)
        if (loginChanged) assertMayAssign(req.user!, { role: d.login.role, permissions: perms }, before)
        await usernameFree(d.login.username, userId, c)
        const bump = before.is_active !== d.isActive || before.role !== d.login.role ? 1 : 0
        await c.query(
          `UPDATE users SET username=$1, full_name=$2, role=$3, phone=$4, is_active=$5, token_version = token_version + $6, permissions=$8, updated_at=now()
            WHERE id=$7`,
          [d.login.username, d.fullName, d.login.role, d.phone, d.isActive, bump, userId, perms],
        )
      } else {
        if (!d.login.password) throw badRequest('Enter an initial password', { fields: { 'login.password': 'Required' } })
        const perms = storedPermissions(d.login.role, d.login.permissions)
        assertMayAssign(req.user!, { role: d.login.role, permissions: perms })
        await usernameFree(d.login.username, null, c)
        userId = await insertLogin(c, d, perms)
      }
      await setClasses(c, userId!, d.login.role === 'teacher' ? d.login.classIds : [])
    } else if (userId) {
      // Login switched off: disable the account (kept for history) and sign it out everywhere.
      await c.query('UPDATE users SET is_active = FALSE, token_version = token_version + 1, updated_at = now() WHERE id = $1', [userId])
      await setClasses(c, userId, [])
    }
    await c.query(
      `UPDATE staff SET full_name=$1, position=$2, phone=$3, monthly_salary=$4, start_date=$5, is_active=$6, notes=$7,
              user_id=$8, updated_at=now() WHERE id=$9`,
      [d.fullName, d.position, d.phone, d.monthlySalary, d.startDate, d.isActive, d.notes, userId, id],
    )
    await logActivity({ userId: req.user!.id, action: 'staff.update', entity: 'staff', entityId: id, summary: `Updated staff ${d.fullName}` }, c)
  })
  res.json(await one(`${LIST_SQL} WHERE st.id = $2`, [todayISO().slice(0, 7), id]))
})
