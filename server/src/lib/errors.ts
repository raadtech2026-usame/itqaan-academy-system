import type { ErrorRequestHandler, RequestHandler } from 'express'
import { ZodError } from 'zod'
import { FeeError } from '../../../shared/fees.js'

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message)
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, 'bad_request', message, details)
export const unauthorized = (message = 'Authentication required') => new HttpError(401, 'unauthorized', message)
export const forbidden = (message = 'You do not have permission to do this') => new HttpError(403, 'forbidden', message)
export const notFound = (what = 'Resource') => new HttpError(404, 'not_found', `${what} not found`)
export const conflict = (message: string) => new HttpError(409, 'conflict', message)

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, 'not_found', `No route for ${req.method} ${req.path}`))
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'validation_error',
        message: 'Some fields are invalid',
        // First issue per field wins (most fundamental rule, e.g. "too short" before "needs digits").
        fields: Object.fromEntries([...err.issues].reverse().map((i) => [i.path.join('.') || '_', i.message])),
      },
    })
    return
  }
  if (err instanceof FeeError) {
    res.status(400).json({ error: { code: 'fee_error', message: err.message, fields: { [err.field]: err.message } } })
    return
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } })
    return
  }
  // Postgres constraint errors → friendly 409/400s
  const pgCode = (err as { code?: string })?.code
  if (pgCode === '23505') {
    res.status(409).json({ error: { code: 'conflict', message: 'A record with these details already exists' } })
    return
  }
  if (pgCode === '23503' || pgCode === '23514') {
    res.status(400).json({ error: { code: 'constraint', message: 'The request violates a data rule' } })
    return
  }
  if ((err as { type?: string })?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'bad_json', message: 'Malformed JSON body' } })
    return
  }
  // Errors from middleware (static files, body parser…) carry their own 4xx status.
  const status = (err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode
  if (typeof status === 'number' && status >= 400 && status < 500) {
    res.status(status).json({ error: { code: status === 404 ? 'not_found' : 'bad_request', message: status === 404 ? 'Not found' : 'Bad request' } })
    return
  }
  console.error('[error]', err)
  res.status(500).json({ error: { code: 'internal', message: 'Something went wrong. Please try again.' } })
}
