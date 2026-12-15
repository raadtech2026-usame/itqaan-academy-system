import { createApp } from './app.js'
import { config } from './config.js'
import { pool } from './db.js'
import { migrate } from './migrate.js'
import { ensureBaseData } from './seed.js'

async function waitForDb(attempts = 30) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await pool.query('SELECT 1')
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
  await migrate()
  await ensureBaseData()

  const app = createApp()
  const server = app.listen(config.port, () => {
    console.log(`[itqaan] listening on :${config.port} (${config.isProd ? 'production' : 'development'})`)
  })

  const shutdown = (signal: string) => {
    console.log(`[itqaan] ${signal} received, shutting down…`)
    server.close(() => {
      pool.end().finally(() => process.exit(0))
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
  await migrate()
  const { hashPassword } = await import('./modules/auth/routes.js')
  const r = await pool.query(
    `UPDATE users SET password_hash = $1, must_change_password = TRUE, is_active = TRUE,
            token_version = token_version + 1, updated_at = now()
      WHERE lower(username) = lower($2) RETURNING username, role`,
    [await hashPassword(password), username],
  )
  console.log(r.rowCount ? `Password reset for ${r.rows[0].username} (${r.rows[0].role}). They must change it at next sign-in.` : `No user named "${username}".`)
  await pool.end()
  process.exit(r.rowCount ? 0 : 1)
}

const entry = process.argv[2] === 'reset-password' ? resetPassword(process.argv[3], process.argv[4]) : main()
entry.catch((e) => {
  console.error('[itqaan] fatal error:', e)
  process.exit(1)
})
