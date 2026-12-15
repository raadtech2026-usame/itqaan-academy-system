import { pool, type Queryable } from '../db.js'

export async function logActivity(
  entry: {
    userId: number | null
    action: string
    entity: string
    entityId?: number | null
    summary?: string
    details?: unknown
  },
  db: Queryable = pool,
): Promise<void> {
  await db.query(
    `INSERT INTO activity_log (user_id, action, entity, entity_id, summary, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      entry.userId,
      entry.action,
      entry.entity,
      entry.entityId ?? null,
      entry.summary?.slice(0, 255) ?? null,
      entry.details === undefined ? null : JSON.stringify(entry.details),
    ],
  )
}
