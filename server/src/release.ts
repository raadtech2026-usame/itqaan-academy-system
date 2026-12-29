import fs from 'node:fs/promises'
import path from 'node:path'
import type pg from 'pg'

/** The system had been changed 31 times before versions were counted, so the first counted one is 1.32. */
const FIRST = 32

let current: { version: string; releasedAt: string } | null = null
/** The version people see, e.g. 1.32. Null in development, and for the first moments after a start. */
export const release = () => current

/** Gives a build the next number the first time it runs. A restart, or going back to an older build, keeps its number. */
export async function numberFor(pool: Pick<pg.Pool, 'connect'>, build: string) {
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    await c.query('LOCK TABLE releases IN EXCLUSIVE MODE')
    await c.query('INSERT INTO releases (number, build) SELECT COALESCE(max(number) + 1, $2::int), $1::text FROM releases ON CONFLICT (build) DO NOTHING', [build, FIRST])
    const r = await c.query<{ number: number; released_at: Date }>('SELECT number, released_at FROM releases WHERE build = $1', [build])
    await c.query('COMMIT')
    return r.rows[0]
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

/** Called at each start, once the owner's database is ready. The build's value is written by scripts/build-id.mjs. */
export async function recordRelease(pool: Pick<pg.Pool, 'connect'>, serverDir: string) {
  const build = await fs.readFile(path.join(serverDir, 'build-id'), 'utf8').catch(() => '')
  // Running from the sources (npm run dev) is not a release.
  if (!build) return
  const r = await numberFor(pool, build.trim())
  current = { version: `1.${r.number}`, releasedAt: r.released_at.toISOString() }
  console.log(`[itqaan] version ${current.version}`)
}
