import express, { Router, type Response } from 'express'
import { z } from 'zod'
import { VIDEO_MAX_BYTES, mergeWebsite } from '../../../../shared/website.js'
import { many, one, query } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { parseByteRange } from '../../lib/range.js'
import { parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { websiteSchema } from './schema.js'

const KEY = 'website'
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

async function loadContent() {
  const row = await one<{ value: unknown; updated_at: string }>('SELECT value, updated_at FROM app_settings WHERE key = $1', [KEY])
  return { content: mergeWebsite(row?.value), updatedAt: row?.updated_at ?? null }
}

/** Lets the public website (another origin) read content and pictures. */
function allowPublic(res: Response) {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Cross-Origin-Resource-Policy', 'cross-origin')
}

// ───────────── Public (no sign-in) ─────────────

export const publicRouter = Router()

publicRouter.get('/website', async (_req, res) => {
  allowPublic(res)
  const { content, updatedAt } = await loadContent()
  // Short cache: edits show within a minute, and repeat visits stay fast.
  res.set('Cache-Control', 'public, max-age=60')
  res.json({ content, updatedAt })
})

publicRouter.get('/media/:id', async (req, res) => {
  allowPublic(res)
  const id = parseId(req.params.id)
  const row = await one<{ mime: string; bytes: number }>('SELECT mime, bytes FROM website_media WHERE id = $1', [id])
  if (!row) throw notFound('Image')
  res.set('Accept-Ranges', 'bytes')
  const range = parseByteRange(req.get('range'), row.bytes)
  if (range === 'invalid') {
    res.status(416).set('Content-Range', `bytes */${row.bytes}`).end()
    return
  }
  const { start, end } = range ?? { start: 0, end: row.bytes - 1 }
  const part = await one<{ data: Buffer }>('SELECT substring(data FROM $2::int FOR $3::int) AS data FROM website_media WHERE id = $1', [
    id,
    start + 1,
    end - start + 1,
  ])
  if (!part) throw notFound('Image')
  // An id never changes its picture (a new upload gets a new id), so it can be cached for good.
  res.set('Cache-Control', 'public, max-age=31536000, immutable')
  res.type(row.mime)
  if (range) {
    // end() rather than send(): send() could turn a partial answer into a 304.
    res.status(206).set({ 'Content-Range': `bytes ${start}-${end}/${row.bytes}`, 'Content-Length': String(part.data.length) }).end(part.data)
    return
  }
  res.send(part.data)
})

// ───────────── Admin (Website page) ─────────────

export const websiteRouter = Router()
websiteRouter.use(requireAuth, requirePermission('website.manage'))

websiteRouter.get('/', async (_req, res) => {
  res.json(await loadContent())
})

websiteRouter.put('/', async (req, res) => {
  const value = websiteSchema.parse(req.body)
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [KEY, JSON.stringify(value), req.user!.id],
  )
  await logActivity({ userId: req.user!.id, action: 'website.update', entity: 'website', summary: 'Updated the public website' })
  res.json(await loadContent())
})

websiteRouter.get('/media', async (_req, res) => {
  const rows = await many<{ id: number; mime: string; bytes: number; width: number | null; height: number | null; name: string; created_at: string }>(
    'SELECT id, mime, bytes, width, height, name, created_at FROM website_media ORDER BY id DESC LIMIT 500',
  )
  res.json(rows.map((r) => ({ id: r.id, ref: `media:${r.id}`, mime: r.mime, bytes: r.bytes, width: r.width, height: r.height, name: r.name, createdAt: r.created_at })))
})

const uploadSchema = z.object({
  /** data:image/jpeg;base64,… (the browser resizes the picture first). */
  data: z.string().max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 100),
  name: z.string().trim().max(200).default(''),
  width: z.number().int().positive().max(10000).optional(),
  height: z.number().int().positive().max(10000).optional(),
})

const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
}

websiteRouter.post('/media', express.json({ limit: '8mb' }), async (req, res) => {
  const body = uploadSchema.parse(req.body)
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(body.data)
  if (!m) throw badRequest('Only JPEG, PNG or WebP pictures can be uploaded')
  const mime = m[1]
  const buf = Buffer.from(m[2], 'base64')
  if (!buf.length || buf.length > MAX_IMAGE_BYTES) throw badRequest('The picture must be smaller than 5 MB')
  // Trust the bytes, not the label.
  if (!SIGNATURES[mime](buf)) throw badRequest('The file is not a valid picture')
  const row = await one<{ id: number }>(
    'INSERT INTO website_media (mime, data, bytes, width, height, name, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
    [mime, buf, buf.length, body.width ?? null, body.height ?? null, body.name, req.user!.id],
  )
  await logActivity({ userId: req.user!.id, action: 'website.media.upload', entity: 'website', summary: `Uploaded picture ${body.name || row!.id}` })
  res.status(201).json({ id: row!.id, ref: `media:${row!.id}` })
})

const VIDEO_SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'video/mp4': (b) => b.subarray(4, 8).toString('ascii') === 'ftyp',
  'video/webm': (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
}

const videoQuery = z.object({
  name: z.string().trim().max(200).default(''),
  width: z.coerce.number().int().positive().max(10000).optional(),
  height: z.coerce.number().int().positive().max(10000).optional(),
})

/** The body is the video file itself (base64 JSON would add a third to an already large upload). */
websiteRouter.post('/media/video', express.raw({ type: Object.keys(VIDEO_SIGNATURES), limit: VIDEO_MAX_BYTES }), async (req, res) => {
  const { name, width, height } = videoQuery.parse(req.query)
  const mime = (req.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  const buf: unknown = req.body
  if (!VIDEO_SIGNATURES[mime] || !Buffer.isBuffer(buf)) throw badRequest('Only MP4 or WebM videos can be uploaded')
  if (!VIDEO_SIGNATURES[mime](buf)) throw badRequest('The file is not a valid video')
  const row = await one<{ id: number }>(
    'INSERT INTO website_media (mime, data, bytes, width, height, name, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
    [mime, buf, buf.length, width ?? null, height ?? null, name, req.user!.id],
  )
  await logActivity({ userId: req.user!.id, action: 'website.media.upload', entity: 'website', summary: `Uploaded video ${name || row!.id}` })
  res.status(201).json({ id: row!.id, ref: `media:${row!.id}` })
})

websiteRouter.delete('/media/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const { content } = await loadContent()
  if (JSON.stringify(content).includes(`"media:${id}"`)) throw badRequest('This file is used on the website. Replace it there first.')
  const r = await query('DELETE FROM website_media WHERE id = $1', [id])
  if (!r.rowCount) throw notFound('Image')
  res.status(204).end()
})
