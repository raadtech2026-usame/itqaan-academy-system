import { one, type Queryable } from '../../db.js'
import { badRequest } from '../../lib/errors.js'

export interface GuardianInput {
  guardianId?: number | null
  guardianName: string
  /** undefined = not asked on this school's form: what the parent's record holds stays. */
  guardianRelation: string | null | undefined
  guardianPhone: string
  guardianPhoneAlt: string | null | undefined
  address: string | null | undefined
}

/**
 * Phone identity = its last 9 digits, so "+252 61 511 1222", "252615111222" and
 * "0615111222" are the same parent. Mirrored in SQL by PHONE_KEY_SQL (and its index).
 */
export const phoneKey = (p: string) => p.replace(/\D/g, '').slice(-9)
export const PHONE_KEY_SQL = (col: string) => `right(regexp_replace(${col}, '\\D', '', 'g'), 9)`
export const phoneDigits = (p: string) => p.replace(/\D/g, '')

/**
 * One family record per parent. Resolution order:
 *  1. an explicit guardianId (e.g. "add another child" for this parent),
 *  2. an existing guardian with the same phone number (siblings are never split),
 *  3. otherwise a new guardian.
 * The guardian's details are updated to the latest values; triggers copy them to every child.
 */
export async function upsertGuardian(db: Queryable, g: GuardianInput): Promise<number> {
  let id: number | null = null
  if (g.guardianId) {
    const found = await one<{ id: number }>('SELECT id FROM guardians WHERE id = $1', [g.guardianId], db)
    if (!found) throw badRequest('This parent record no longer exists', { fields: { 'student.guardianId': 'Unknown parent' } })
    id = found.id
  } else {
    const match = await one<{ id: number }>(
      `SELECT id FROM guardians WHERE ${PHONE_KEY_SQL('phone')} = $1 ORDER BY id LIMIT 1`,
      [phoneKey(g.guardianPhone)],
      db,
    )
    id = match?.id ?? null
  }
  if (id) {
    await db.query(
      `UPDATE guardians SET full_name=$1, relation=CASE WHEN $7 THEN $2 ELSE relation END, phone=$3, phone_alt=CASE WHEN $8 THEN $4 ELSE phone_alt END, address=COALESCE($5, address), updated_at=now()
        WHERE id=$6`,
      [g.guardianName, g.guardianRelation ?? null, g.guardianPhone, g.guardianPhoneAlt ?? null, g.address ?? null, id, g.guardianRelation !== undefined, g.guardianPhoneAlt !== undefined],
    )
    return id
  }
  const created = await one<{ id: number }>(
    `INSERT INTO guardians (full_name, relation, phone, phone_alt, address) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [g.guardianName, g.guardianRelation ?? null, g.guardianPhone, g.guardianPhoneAlt ?? null, g.address ?? null],
    db,
  )
  return created!.id
}
