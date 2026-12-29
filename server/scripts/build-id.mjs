// The last step of the build: writes server/dist/build-id, one value for everything the system is made of.
// The same code always gives the same value and any change a new one; release.ts gives each new value a number.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function buildId(parts) {
  const hash = crypto.createHash('sha256')
  for (const part of parts) {
    const names = fs.statSync(part).isDirectory() ? fs.readdirSync(part, { recursive: true }).map(String) : ['']
    const files = names.map((n) => ({ file: path.join(part, n), name: `${path.basename(part)}/${n.split(path.sep).join('/')}` }))
    for (const { file, name } of files.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (fs.statSync(file).isDirectory()) continue
      const body = fs.readFileSync(file)
      hash.update(`${name}\0${body.length}\0`).update(body)
    }
  }
  return hash.digest('hex')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const web = path.resolve(server, '..', 'web', 'dist')
  // The server can be built alone; the web pages then do not count.
  const id = buildId([path.join(server, 'dist', 'index.js'), path.join(server, 'migrations'), ...(fs.existsSync(web) ? [web] : [])])
  fs.writeFileSync(path.join(server, 'dist', 'build-id'), id)
  console.log(`build ${id.slice(0, 12)}`)
}
