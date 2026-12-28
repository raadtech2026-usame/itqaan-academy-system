import { badRequest } from './errors.js'

const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
}

/** A picture sent as data:image/jpeg;base64,… The bytes are trusted, not the label. */
export function decodePicture(dataUrl: string, maxBytes: number, tooBig: string): { mime: string; data: Buffer } {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!m) throw badRequest('Only JPEG, PNG or WebP pictures can be uploaded')
  const data = Buffer.from(m[2]!, 'base64')
  if (!data.length || data.length > maxBytes) throw badRequest(tooBig)
  if (!SIGNATURES[m[1]!]!(data)) throw badRequest('The file is not a valid picture')
  return { mime: m[1]!, data }
}
