import { many, type Queryable, pool } from '../../db.js'
import { forbidden } from '../../lib/errors.js'
import type { SessionUser } from './middleware.js'
import { seesAllClasses } from './permissions.js'

/**
 * Data scope for the current user.
 *  - admin / manager: everything (classIds = null)
 *  - teacher: only the classes assigned in class_teachers
 */
export async function classScope(user: SessionUser, db: Queryable = pool): Promise<number[] | null> {
  if (seesAllClasses(user)) return null
  const rows = await many<{ class_id: number }>('SELECT class_id FROM class_teachers WHERE teacher_id = $1', [user.id], db)
  return rows.map((r) => r.class_id)
}

export async function assertClassAccess(user: SessionUser, classId: number, db: Queryable = pool) {
  const scope = await classScope(user, db)
  if (scope && !scope.includes(classId)) throw forbidden('This class is not assigned to you')
}
