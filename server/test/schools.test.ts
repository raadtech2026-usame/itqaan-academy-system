import { describe, expect, it } from 'vitest'
import { accentShades, contrastOnWhite, primaryShades } from '../../shared/brand.js'
import { PERMISSIONS } from '../../shared/constants.js'
import { SCHOOL_CODE, SCHOOL_MODULES, splitLogin, withinModules } from '../../shared/schools.js'
import { currentSchool, inSchool, type School } from '../src/schools/context.js'

const known = (c: string) => ['itqaan', 'alnuur'].includes(c)

describe('sign-in names', () => {
  it('finds the school after the last @', () => {
    expect(splitLogin('bahjo@alnuur', known)).toEqual({ username: 'bahjo', school: 'alnuur' })
    expect(splitLogin('bahjo@ALNUUR', known)).toEqual({ username: 'bahjo', school: 'alnuur' })
  })
  it('leaves plain names and e-mail addresses whole', () => {
    for (const u of ['bahjo', 'itqaan@gmail.com', 'bahjo@majiro', '@alnuur']) expect(splitLogin(u, known)).toEqual({ username: u, school: null })
  })
  it('accepts only simple codes', () => {
    for (const c of ['alnuur', 'nur1']) expect(SCHOOL_CODE.test(c)).toBe(true)
    for (const c of ['al', '1nur', 'al-nur', 'al nur', 'x";drop', 'gmail.com']) expect(SCHOOL_CODE.test(c)).toBe(false)
  })
})

describe('school context', () => {
  const school = (code: string) => ({ code }) as School
  it('fails without a school instead of falling back to one', () => {
    expect(() => currentSchool()).toThrow()
  })
  it('keeps overlapping work apart', async () => {
    const seen = await Promise.all(
      ['a', 'b', 'c'].map((c, i) => inSchool(school(c), async () => { await new Promise((r) => setTimeout(r, 15 - i * 5)); return currentSchool().code })),
    )
    expect(seen).toEqual(['a', 'b', 'c'])
  })
})

describe('switched-off parts', () => {
  it('changes nothing when every part is on', () => {
    expect(withinModules('*', SCHOOL_MODULES)).toBe('*')
  })
  it('closes a part for the administrator too', () => {
    const p = withinModules('*', ['attendance', 'hifdh'])
    expect(p).not.toContain('fees.read')
    expect(p).not.toContain('website.manage')
    expect(p).toContain('settings.manage')
    expect(p).toContain('hifdh.write')
    expect(PERMISSIONS).toEqual(expect.arrayContaining([...p]))
  })
})

describe('school colours', () => {
  it('keeps white text readable on any chosen colour', () => {
    for (const c of ['#ffff00', '#ffffff', '#0f766e', '#ff0000', '#000000']) {
      expect(contrastOnWhite(primaryShades(c)[800])).toBeGreaterThanOrEqual(6)
      expect(contrastOnWhite(accentShades(c)[700])).toBeGreaterThanOrEqual(5)
    }
  })
})
