import fs from 'node:fs/promises'
import path from 'node:path'
import type pg from 'pg'
import { config } from './config.js'

/**
 * Minimal, dependable migration runner.
 * - Applies every `NNN_name.sql` file in migrations/ in lexical order, exactly once.
 * - Each file runs inside its own transaction.
 * - A Postgres advisory lock prevents two replicas migrating at the same time.
 * To add a module's tables: create the next numbered file, e.g. 002_hifdh_progress.sql.
 */
export async function migrate(pool: Pick<pg.Pool, 'connect'>, dir = config.migrationsDir): Promise<string[]> {
  const client = await pool.connect()
  const applied: string[] = []
  try {
    await client.query('SELECT pg_advisory_lock(727274)')
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id         VARCHAR(200) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`)
    const done = new Set((await client.query<{ id: string }>('SELECT id FROM schema_migrations')).rows.map((r) => r.id))
    const files = (await fs.readdir(dir)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort()

    for (const file of files) {
      if (done.has(file)) continue
      const sql = await fs.readFile(path.join(dir, file), 'utf8')
      try {
        await client.query('BEGIN')
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file])
        await client.query('COMMIT')
        applied.push(file)
        console.log(`[migrate] applied ${file}`)
      } catch (e) {
        await client.query('ROLLBACK')
        throw new Error(`Migration ${file} failed: ${(e as Error).message}`)
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(727274)').catch(() => {})
    client.release()
  }
  return applied
}
