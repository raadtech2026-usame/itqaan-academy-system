import { inSchool } from './schools/context.js'
import { closeAll, defaultSchool } from './schools/registry.js'
import { migrate } from './migrate.js'
import { ensureBaseData } from './seed.js'

const cmd = process.argv[2]

async function run() {
  if (cmd === 'migrate') {
    const applied = await migrate(defaultSchool.pool)
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.')
  } else if (cmd === 'seed') {
    await migrate(defaultSchool.pool)
    await inSchool(defaultSchool, ensureBaseData)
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
  .finally(() => closeAll())
