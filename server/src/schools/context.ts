import { AsyncLocalStorage } from 'node:async_hooks'
import type pg from 'pg'
import type { SchoolModule } from '../../../shared/schools.js'

export interface School {
  code: string
  name: string
  /** The first school (Itqaan): own database from DATABASE_URL. It works even without the owner's database. */
  isDefault: boolean
  modules: readonly SchoolModule[]
  color: string | null
  accent: string | null
  /** 0 = the built-in logo. */
  logoVersion: number
  pool: pg.Pool
}

const store = new AsyncLocalStorage<School>()

/** Runs fn (and everything it awaits) for one school. */
export const inSchool = <T>(school: School, fn: () => T): T => store.run(school, fn)

/**
 * The school the current request belongs to. There is deliberately no fallback: code that reaches the
 * database without a school must fail, never quietly open somebody else's data.
 */
export function currentSchool(): School {
  const s = store.getStore()
  if (!s) throw new Error('No school in this context')
  return s
}
