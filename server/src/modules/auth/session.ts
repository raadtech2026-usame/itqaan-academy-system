import type { Request } from 'express'
import jwt from 'jsonwebtoken'
import { config } from '../../config.js'

export const SESSION_COOKIE = 'itq_session'

/** The phone app cannot use cookies; it says so and gets its session as a token instead. */
export const isAppClient = (req: Request) => req.get('X-Client') === 'app'

export interface TokenPayload {
  sub: string
  tv: number
  /** School code; absent for the first school. */
  sch?: string
}

/** The verified session of a request, or null (missing, expired or tampered with). */
export function readSession(req: Request): TokenPayload | null {
  const bearer = /^Bearer (\S+)$/.exec(req.get('Authorization') ?? '')?.[1]
  const token = bearer ?? req.cookies?.[SESSION_COOKIE]
  if (!token) return null
  try {
    return jwt.verify(token, config.jwtSecret) as TokenPayload
  } catch {
    return null
  }
}
