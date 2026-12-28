import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Queryable } from '../../db.js'
import { badRequest } from '../../lib/errors.js'
import { decodePicture } from '../../lib/images.js'

const MAX_PHOTO = 600 * 1024
const MAX_THUMB = 100 * 1024
const dataUrl = (bytes: number) => z.string().max(Math.ceil((bytes * 4) / 3) + 100)

/** The browser crops the picture square and sends it twice: for the profile and, small, for lists. */
export const photoSchema = z.object({ photo: dataUrl(MAX_PHOTO), thumb: dataUrl(MAX_THUMB) })
export type PhotoInput = z.infer<typeof photoSchema>

export async function savePhoto(db: Queryable, studentId: number, input: PhotoInput, userId: number): Promise<string> {
  const photo = decodePicture(input.photo, MAX_PHOTO, 'The picture is too large')
  const thumb = decodePicture(input.thumb, MAX_THUMB, 'The picture is too large')
  if (photo.mime !== thumb.mime) throw badRequest('The file is not a valid picture')
  const key = randomBytes(12).toString('hex')
  await db.query(
    `INSERT INTO student_photos (student_id, photo_key, mime, photo, thumb, updated_by) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (student_id) DO UPDATE SET photo_key = EXCLUDED.photo_key, mime = EXCLUDED.mime, photo = EXCLUDED.photo,
       thumb = EXCLUDED.thumb, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [studentId, key, photo.mime, photo.data, thumb.data, userId],
  )
  return key
}
