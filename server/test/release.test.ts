import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
// @ts-expect-error a plain script without types
import { buildId } from '../scripts/build-id.mjs'

let dir: string
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'itq-release-'))
  await fs.mkdir(path.join(dir, 'web', 'assets'), { recursive: true })
  await fs.writeFile(path.join(dir, 'index.js'), 'server')
  await fs.writeFile(path.join(dir, 'web', 'index.html'), 'page')
  await fs.writeFile(path.join(dir, 'web', 'assets', 'a.js'), 'script')
})
afterEach(() => fs.rm(dir, { recursive: true, force: true }))
const id = (): string => buildId([path.join(dir, 'index.js'), path.join(dir, 'web')])

it('gives the same code the same value', async () => {
  const a = id()
  await fs.utimes(path.join(dir, 'index.js'), 1, 1)
  expect(id()).toBe(a)
})

it('notices a change in the server, in a page and in the name of a file', async () => {
  const seen = new Set([id()])
  await fs.writeFile(path.join(dir, 'index.js'), 'server2')
  seen.add(id())
  await fs.writeFile(path.join(dir, 'web', 'assets', 'a.js'), 'script2')
  seen.add(id())
  await fs.rename(path.join(dir, 'web', 'assets', 'a.js'), path.join(dir, 'web', 'assets', 'b.js'))
  seen.add(id())
  expect(seen.size).toBe(4)
})
