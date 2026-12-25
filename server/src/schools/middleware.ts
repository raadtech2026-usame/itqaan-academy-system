import type { RequestHandler } from 'express'
import { DEFAULT_SCHOOL_CODE } from '../../../shared/schools.js'
import { readSession } from '../modules/auth/session.js'
import { inSchool } from './context.js'
import { defaultSchool, getSchool, schoolRow } from './registry.js'

/**
 * Decides which school a request belongs to, before any module runs. Signed-in requests go by the signed
 * session cookie and nothing else, so nobody can ask for another school.
 */
export const schoolContext: RequestHandler = async (req, _res, next) => {
  const p = req.path
  // No school at all: the owner's panel and the health check never touch school data by themselves.
  if (p.startsWith('/platform/') || p === '/health' || p === '/health/') return next()
  // itqaanacademy.com reads its content without signing in; sign-in picks the school itself.
  if (p.startsWith('/public/') || p === '/auth/login' || p === '/auth/logout') return inSchool(defaultSchool, next)
  if (p === '/settings/public') {
    const code = String(req.query.school ?? '')
    const known = schoolRow(code)?.status === 'active'
    return inSchool(await getSchool(known ? code : DEFAULT_SCHOOL_CODE, true), next)
  }
  const session = readSession(req)
  // Sessions from before there were several schools carry no school: they are the first school's.
  inSchool(await getSchool(session?.sch ?? DEFAULT_SCHOOL_CODE), next)
}
