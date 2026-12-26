import { Router } from 'express'
import { z } from 'zod'
import { many, one } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { notFound } from '../../lib/errors.js'
import { optionalText, pagination, parseId, phone } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { PHONE_KEY_SQL, phoneDigits, phoneKey } from './service.js'

/** Families (Waalidiinta): one parent record with all of their children. Admin only. */
export const guardiansRouter = Router()
guardiansRouter.use(requireAuth, requirePermission('students.write'))

const CHILDREN_SQL = `
  SELECT s.id, s.full_name, s.admission_no, s.gender, s.date_of_birth, s.status, c.name AS class_name,
         p.total_amount AS monthly_fee,
         (SELECT COALESCE(sum(i.total - i.amount_paid), 0) FROM invoices i
           WHERE i.student_id = s.id AND i.status IN ('unpaid','partial')) AS balance
    FROM students s
    LEFT JOIN classes c ON c.id = s.class_id
    LEFT JOIN student_fee_plans p ON p.student_id = s.id
   WHERE s.guardian_id = $1
   ORDER BY s.date_of_birth NULLS LAST, s.full_name`

guardiansRouter.get('/', async (req, res) => {
  const f = pagination.extend({ q: z.string().trim().max(100).optional() }).parse(req.query)
  const q = f.q ? `%${f.q}%` : null
  const digits = f.q ? phoneDigits(f.q) : ''
  const where = `WHERE ($1::text IS NULL OR g.full_name ILIKE $1 OR ($2 <> '' AND regexp_replace(g.phone, '\\D', '', 'g') LIKE '%' || $2 || '%')
                 OR EXISTS (SELECT 1 FROM students sx WHERE sx.guardian_id = g.id AND sx.full_name ILIKE $1))`
  const total = await one<{ n: number }>(`SELECT count(*)::int AS n FROM guardians g ${where}`, [q, digits])
  const rows = await many(
    `SELECT g.id, g.full_name, g.relation, g.phone, g.phone_alt, g.address,
            count(s.id)::int AS children,
            count(s.id) FILTER (WHERE s.status = 'active')::int AS active_children,
            COALESCE(json_agg(json_build_object('id', s.id, 'full_name', s.full_name, 'class_name', c.name, 'status', s.status, 'free', COALESCE(p.total_amount = 0, false))
                     ORDER BY s.date_of_birth NULLS LAST) FILTER (WHERE s.id IS NOT NULL), '[]') AS kids,
            COALESCE(sum(p.total_amount) FILTER (WHERE s.status = 'active'), 0) AS monthly_total,
            (SELECT COALESCE(sum(i.total - i.amount_paid), 0) FROM invoices i JOIN students s2 ON s2.id = i.student_id
              WHERE s2.guardian_id = g.id AND i.status IN ('unpaid','partial')) AS balance
       FROM guardians g
       LEFT JOIN students s ON s.guardian_id = g.id
       LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN student_fee_plans p ON p.student_id = s.id
       ${where}
      GROUP BY g.id
      ORDER BY g.full_name
      LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    [q, digits],
  )
  res.json({ rows, total: total?.n ?? 0, page: f.page, pageSize: f.pageSize })
})

/** Used by the enrollment form: is this phone number already a registered parent? */
guardiansRouter.get('/lookup', async (req, res) => {
  const { phone: p } = z.object({ phone: z.string().trim().min(6).max(30) }).parse(req.query)
  const key = phoneKey(p)
  if (key.length < 9) {
    res.json(null)
    return
  }
  const g = await one(
    `SELECT id, full_name, relation, phone, phone_alt, address FROM guardians
      WHERE ${PHONE_KEY_SQL('phone')} = $1 ORDER BY id LIMIT 1`,
    [key],
  )
  if (!g) {
    res.json(null)
    return
  }
  res.json({ ...g, children: await many(CHILDREN_SQL, [g.id]) })
})

guardiansRouter.get('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const g = await one('SELECT * FROM guardians WHERE id = $1', [id])
  if (!g) throw notFound('Parent')
  res.json({ ...g, children: await many(CHILDREN_SQL, [id]) })
})

export const guardianSchema = z.object({
  fullName: z.string().trim().min(3).max(150),
  relation: optionalText(40),
  phone,
  phoneAlt: z.union([phone, z.literal(''), z.null()]).optional().transform((v) => v || null),
  address: optionalText(255),
  notes: optionalText(2000),
})

guardiansRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const d = guardianSchema.parse(req.body)
  const g = await one(
    `UPDATE guardians SET full_name=$1, relation=$2, phone=$3, phone_alt=$4, address=$5, notes=CASE WHEN $8 THEN $6 ELSE notes END, updated_at=now()
      WHERE id=$7 RETURNING *`,
    [d.fullName, d.relation, d.phone, d.phoneAlt, d.address, d.notes, id, req.body.notes !== undefined],
  )
  if (!g) throw notFound('Parent')
  await logActivity({ userId: req.user!.id, action: 'guardian.update', entity: 'guardian', entityId: id, summary: `Updated parent ${d.fullName}` })
  res.json({ ...g, children: await many(CHILDREN_SQL, [id]) })
})
