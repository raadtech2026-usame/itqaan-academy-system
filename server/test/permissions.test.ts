import { describe, expect, it } from 'vitest'
import {
  ACCESS_AREAS, areaLevel, BASE_PERMISSIONS, effectivePermissions, MANAGER_PRESETS, normalizePermissions, PERMISSIONS,
  presetPermissions, setAreaLevel, TEACHER_DEFAULT_PERMISSIONS,
} from '../../shared/constants.js'

const area = (key: string) => ACCESS_AREAS.find((a) => a.key === key)!

describe('access areas', () => {
  it('every permission belongs to exactly one area, or to everyone', () => {
    for (const p of PERMISSIONS) {
      const owners = ACCESS_AREAS.filter((a) => a.levels.some((l) => (l.grants as readonly string[]).includes(p)))
      expect(owners.length, p).toBe(BASE_PERMISSIONS.includes(p) ? 0 : 1)
    }
  })

  it('every level survives saving, and closing it leaves nothing behind', () => {
    for (const a of ACCESS_AREAS)
      for (const l of a.levels) {
        const on = setAreaLevel([], a, l.key)
        expect(areaLevel(on, a)).toBe(l.key)
        expect(normalizePermissions(on)).toEqual(on)
        expect(setAreaLevel(on, a, null)).toEqual(normalizePermissions([]))
      }
  })

  it('changing one area never touches another', () => {
    const before = presetPermissions('operations')
    const after = setAreaLevel(before, area('finance'), 'full')
    for (const a of ACCESS_AREAS) if (a.key !== 'finance') expect(areaLevel(after, a)).toBe(areaLevel(before, a))
  })

  it('a list saved by the old version opens no money it did not have', () => {
    const p = effectivePermissions('manager', ['dashboard.executive', 'students.read', 'students.write', 'classes.read', 'attendance.read', 'reports.read'])
    expect(p).toEqual(['dashboard.teacher', 'students.read', 'students.write', 'classes.read', 'attendance.read'])
  })

  it('half a level is dropped, never rounded up', () => {
    expect(areaLevel(['fees.read'], area('finance'))).toBeNull()
    expect(normalizePermissions(['fees.read', 'students.write'])).toEqual(normalizePermissions([]))
  })

  it('presets and the teacher default are whole levels', () => {
    for (const p of MANAGER_PRESETS) expect(normalizePermissions(presetPermissions(p))).toEqual(presetPermissions(p))
    expect(new Set(normalizePermissions(TEACHER_DEFAULT_PERMISSIONS))).toEqual(new Set(TEACHER_DEFAULT_PERMISSIONS))
    expect(areaLevel(presetPermissions('cashier'), area('finance'))).toBe('cashier')
  })
})
