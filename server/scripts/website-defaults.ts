/**
 * Writes WEBSITE_DEFAULTS (shared/website.ts) as JSON for the public website repo, so the site shows the
 * same text the system's Website page starts from when the API cannot be reached.
 * Usage: npm run website:defaults (from the repo root or server/)
 */
import fs from 'node:fs'
import path from 'node:path'
import { WEBSITE_DEFAULTS } from '../../shared/website.js'

const out = path.resolve(process.argv[2] ?? '../../itqaan kids academy/src/content-defaults.json')
fs.writeFileSync(out, JSON.stringify(WEBSITE_DEFAULTS, null, 2) + '\n')
console.log(`Wrote ${out}`)
