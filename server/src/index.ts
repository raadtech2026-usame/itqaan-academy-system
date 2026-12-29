import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { config } from './config.js'
import { migrate } from './migrate.js'
import { recordRelease } from './release.js'
import { inSchool } from './schools/context.js'
import { closeAll, defaultSchool, platformPool, startPlatform } from './schools/registry.js'
import { ensureBaseData } from './seed.js'

async function waitForDb(attempts = 30) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await defaultSchool.pool.query('SELECT 1')
      return
    } catch (e) {
      if (i === attempts) throw e
      console.log(`[db] waiting for database (${i}/${attempts})…`)
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
}

async function main() {
  await waitForDb()
  await migrate(defaultSchool.pool)
  await inSchool(defaultSchool, ensureBaseData)

  const app = createApp()
  const server = app.listen(config.port, () => {
    console.log(`[itqaan] listening on :${config.port} (${config.isProd ? 'production' : 'development'})`)
  })
  // The other schools come up after the first one is already serving, and cannot take it down.
  startPlatform().then(
    () => {
      console.log('[platform] ready')
      return recordRelease(platformPool, path.dirname(fileURLToPath(import.meta.url))).catch((e) => console.error('[itqaan] version not recorded:', (e as Error).message))
    },
    (e) => console.error('[platform] not available:', (e as Error).message),
  )

  const shutdown = (signal: string) => {
    console.log(`[itqaan] ${signal} received, shutting down…`)
    server.close(() => {
      closeAll().finally(() => process.exit(0))
    })
    setTimeout(() => process.exit(1), 10_000).unref()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

/**
 * Emergency account recovery (run inside the container):
 *   node server/dist/index.js reset-password <username> <new-password>
 */
async function resetPassword(username?: string, password?: string) {
  if (!username || !password || password.length < 8) {
    console.error('Usage: reset-password <username> <new-password (min 8 chars)>')
    process.exit(1)
  }
  await waitForDb(5)
  await migrate(defaultSchool.pool)
  const { hashPassword } = await import('./modules/auth/routes.js')
  const r = await defaultSchool.pool.query(
    `UPDATE users SET password_hash = $1, must_change_password = TRUE, is_active = TRUE,
            token_version = token_version + 1, updated_at = now()
      WHERE lower(username) = lower($2) RETURNING username, role`,
    [await hashPassword(password), username],
  )
  console.log(r.rowCount ? `Password reset for ${r.rows[0].username} (${r.rows[0].role}). They must change it at next sign-in.` : `No user named "${username}".`)
  await closeAll()
  process.exit(r.rowCount ? 0 : 1)
}

/**
 * Creates the owner of the platform, or gives an existing owner a new temporary password (run inside the container):
 *   node server/dist/index.js create-owner <username>
 */
async function createOwner(username?: string) {
  if (!username || !/^[a-z0-9._-]{3,50}$/i.test(username)) {
    console.error('Usage: create-owner <username>')
    process.exit(1)
  }
  await waitForDb(5)
  await startPlatform()
  const { upsertOwner } = await import('./modules/platform/service.js')
  console.log(`Owner "${username}" can sign in at /owner with this temporary password: ${await upsertOwner(username)}`)
  await closeAll()
  process.exit(0)
}

const entry = 
  process.argv[2] === 'reset-password' ? resetPassword(process.argv[3], process.argv[4])
  : process.argv[2] === 'create-owner' ? createOwner(process.argv[3])
  : main()
entry.catch((e) => {
  console.error('[itqaan] fatal error:', e)
  process.exit(1)
})
