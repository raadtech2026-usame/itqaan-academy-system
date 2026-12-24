import pg from 'pg'
import { config } from './config.js'
import { currentSchool } from './schools/context.js'

// Return NUMERIC as JS numbers (amounts are NUMERIC(12,2), well within double precision),
// BIGINT counts as numbers, and DATE columns as plain 'YYYY-MM-DD' strings (no TZ shifting).
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => (v === null ? null : Number(v)))
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => (v === null ? null : Number(v)))
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v)

export function newPool(connectionString: string, max: number): pg.Pool {
  const p = new pg.Pool({
    connectionString,
    ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
    max,
    idleTimeoutMillis: 30_000,
  })
  p.on('error', (err) => console.error('[db] idle client error', err))
  return p
}

/** The current school's database. Everything in modules/ goes through this, so it can only reach that school. */
export const pool = {
  query: (...args: unknown[]) => {
    const p = currentSchool().pool
    return (p.query as (...a: unknown[]) => unknown).apply(p, args)
  },
  connect: () => currentSchool().pool.connect(),
} as unknown as Pick<pg.Pool, 'query' | 'connect'>

export type Queryable = Pick<pg.PoolClient, 'query'>

export async function query<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = [], db: Queryable = pool) {
  return db.query<T>(text, params)
}

export async function one<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = [], db: Queryable = pool) {
  const r = await db.query<T>(text, params)
  return r.rows[0] ?? null
}

export async function many<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = [], db: Queryable = pool) {
  const r = await db.query<T>(text, params)
  return r.rows
}

/** Run fn inside a transaction; rolls back on any thrown error. */
export async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    client.release()
  }
}
