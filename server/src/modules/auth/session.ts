import type { Request } from 'express'
import jwt from 'jsonwebtoken'
import { config } from '../../config.js'

export const SESSION_COOKIE = 'itq_session'

export interface TokenPayload {
  sub: string
  tv: number
  /** School code; absent for the first school. */
  sch?: string
}

/** The verified session of a request, or null (missing, expired or tampered with). */
export function readSession(req: Request): TokenPayload | null {
  const token = req.cookies?.[SESSION_COOKIE]
  if (!token) return null
  try {
    return jwt.verify(token, config.jwtSecret) as TokenPayload
  } catch {
    return null
  }
}
