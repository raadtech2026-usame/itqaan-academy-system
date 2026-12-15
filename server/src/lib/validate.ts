import { z } from 'zod'
import { badRequest } from './errors.js'

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use format YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'Invalid date')

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null))

export const phone = z
  .string()
  .trim()
  .min(6, 'Phone number is too short')
  .max(30)
  .regex(/^[+\d][\d\s-]{5,}$/, 'Invalid phone number')

export const money = z.coerce.number().finite().min(0).max(1_000_000)

export const idParam = z.coerce.number().int().positive()

export function parseId(value: unknown, what = 'id'): number {
  const r = idParam.safeParse(value)
  if (!r.success) throw badRequest(`Invalid ${what}`)
  return r.data
}

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
})
