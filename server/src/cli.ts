import { pool } from './db.js'
import { migrate } from './migrate.js'
import { ensureBaseData } from './seed.js'

const cmd = process.argv[2]

async function run() {
  if (cmd === 'migrate') {
    const applied = await migrate()
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.')
  } else if (cmd === 'seed') {
    await migrate()
    await ensureBaseData()
  } else {
    console.log('Usage: tsx src/cli.ts <migrate|seed>')
    process.exitCode = 1
  }
}

run()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => pool.end())
