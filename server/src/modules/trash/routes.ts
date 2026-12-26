import { Router } from 'express'
import { z } from 'zod'
import { many, one, pool, tx } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { forbidden, notFound } from '../../lib/errors.js'
import { idParam, parseId } from '../../lib/validate.js'
import { currentSchool } from '../../schools/context.js'
import { requireAuth, requirePermission, type SessionUser } from '../auth/middleware.js'
import { can } from '../auth/permissions.js'
import { classScope } from '../auth/scope.js'
import { moveToTrash, resolveTarget, restoreFromTrash, summarize, type Target, type TrashSummary } from './service.js'

/** Deleted students and families (La tirtiray): delete, look, bring back. */
export const trashRouter = Router()
trashRouter.use(requireAuth, requirePermission('students.write'))

const targetSchema = z.object({ kind: z.enum(['student', 'family']), id: idParam })

/** A teacher may only touch children of their own classes. */
async function assertClasses(user: SessionUser, classIds: (number | null)[]) {
  const scope = await classScope(user)
  if (scope && (!classIds.length || classIds.some((c) => c === null || !scope.includes(c)))) throw forbidden('These students are not all in your classes')
}
const assertTarget = (user: SessionUser, t: Target) => assertClasses(user, t.students.map((s) => s.class_id))

/** Whoever may not see fees does not get the amounts. */
const visible = (user: SessionUser, s: TrashSummary) => (can(user, 'fees.read') ? s : { ...s, invoices: null, paid: null, balance: null })

trashRouter.get('/preview', async (req, res) => {
  const { kind, id } = targetSchema.parse(req.query)
  const t = await resolveTarget(pool, kind, id)
  await assertTarget(req.user!, t)
  const s = await summarize(pool, t)
  res.json({ ...visible(req.user!, s), allowed: mayDelete(req.user!, s) })
})

/** Money that was received leaves the accounts with the student, so that needs the fees permission too. */
const mayDelete = (user: SessionUser, s: TrashSummary) => s.paid === 0 || !currentSchool().modules.includes('finance') || can(user, 'fees.write')

trashRouter.post('/', async (req, res) => {
  const { kind, id } = targetSchema.parse(req.body)
  const r = await tx(async (c) => {
    const t = await resolveTarget(c, kind, id)
    await assertTarget(req.user!, t)
    if (!mayDelete(req.user!, await summarize(c, t))) throw forbidden('Payments were recorded here. Deleting needs access to fees.')
    return moveToTrash(c, kind, t, req.user!.id)
  })
  res.status(201).json(r)
})

trashRouter.get('/', async (req, res) => {
  const scope = await classScope(req.user!)
  const rows = await many<{ summary: TrashSummary }>(
    `SELECT t.id, t.kind, t.label, t.summary, t.deleted_at, u.full_name AS deleted_by_name
       FROM trash t LEFT JOIN users u ON u.id = t.deleted_by
      WHERE $1::int[] IS NULL OR (t.class_ids <> '{}' AND t.class_ids <@ $1::int[])
      ORDER BY t.deleted_at DESC, t.id DESC`,
    [scope],
  )
  res.json(rows.map((r) => ({ ...r, summary: visible(req.user!, r.summary) })))
})

async function assertEntry(user: SessionUser, id: number) {
  const e = await one<{ class_ids: number[] }>('SELECT class_ids FROM trash WHERE id = $1', [id])
  if (!e) throw notFound('Deleted record')
  await assertClasses(user, e.class_ids)
}

trashRouter.post('/:id/restore', async (req, res) => {
  const id = parseId(req.params.id)
  await assertEntry(req.user!, id)
  res.json(await tx((c) => restoreFromTrash(c, id, req.user!.id)))
})

/** For good: cannot be undone, so only an administrator. */
trashRouter.delete('/:id', async (req, res) => {
  if (req.user!.role !== 'admin') throw forbidden('Only an administrator can delete for good')
  const id = parseId(req.params.id)
  await tx(async (c) => {
    const r = await one<{ kind: string; label: string }>('DELETE FROM trash WHERE id = $1 RETURNING kind, label', [id], c)
    if (!r) throw notFound('Deleted record')
    await logActivity({ userId: req.user!.id, action: `${r.kind}.purge`, entity: r.kind, summary: `Deleted ${r.label} for good` }, c)
  })
  res.json({ ok: true })
})
