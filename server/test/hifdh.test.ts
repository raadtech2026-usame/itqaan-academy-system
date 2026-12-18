import { describe, expect, it } from 'vitest'
import {
  assess,
  DEFAULT_PACE,
  daysPerJuz,
  daysToFinish,
  expectedSeries,
  paceCoversAllJuz,
  paceForJuz,
  positionOf,
  quranJuzOf,
  TOTAL_LINES,
} from '../../shared/hifdh.js'
import { SURAHS, TOTAL_AYAHS, validAyah } from '../../shared/quran.js'
import { scheduleProblem } from '../../shared/schedule.js'

describe('quran data', () => {
  it('has 114 surahs and 6236 ayahs', () => {
    expect(SURAHS).toHaveLength(114)
    expect(SURAHS.every((s, i) => s.n === i + 1)).toBe(true)
    expect(SURAHS.reduce((n, s) => n + s.ayahs, 0)).toBe(TOTAL_AYAHS)
  })
  it('validates ayah numbers', () => {
    expect(validAyah(1, 7)).toBe(true)
    expect(validAyah(1, 8)).toBe(false)
    expect(validAyah(115, 1)).toBe(false)
  })
})

describe('pace table (Jadwalka Xifdinta)', () => {
  it('covers juz 1-30 and matches the academy PDF', () => {
    expect(paceCoversAllJuz(DEFAULT_PACE)).toBe(true)
    expect(paceForJuz(DEFAULT_PACE, 1)).toEqual({ min: 3, max: 5 })
    expect(paceForJuz(DEFAULT_PACE, 15)).toEqual({ min: 30, max: 30 })
    expect(paceForJuz(DEFAULT_PACE, 25)).toEqual({ min: 40, max: 45 })
  })
  it('derives the days per juz shown in the PDF', () => {
    expect(daysPerJuz(5)).toBe(60)
    expect(daysPerJuz(3)).toBe(100)
    expect(daysPerJuz(10)).toBe(30)
    expect(daysPerJuz(30)).toBe(10)
  })
  it('rejects gaps', () => {
    expect(paceCoversAllJuz([{ fromJuz: 1, toJuz: 5, minLines: 3, maxLines: 5 }])).toBe(false)
  })
})

describe('positions', () => {
  it('maps juz 1 to Camma (30) in both orders', () => {
    expect(quranJuzOf(1, 'desc')).toBe(30)
    expect(quranJuzOf(2, 'desc')).toBe(29)
    expect(quranJuzOf(2, 'amma_first')).toBe(1)
    expect(quranJuzOf(30, 'desc')).toBe(1)
  })
  it('locates page and line', () => {
    const p = positionOf(0, 'desc')
    expect(p).toMatchObject({ seqJuz: 1, quranJuz: 30, page: 1, lineOnPage: 1, completedJuz: 0 })
    expect(positionOf(300, 'desc')).toMatchObject({ seqJuz: 2, quranJuz: 29, page: 1 })
    expect(positionOf(317, 'desc')).toMatchObject({ page: 2, lineOnPage: 3 })
    expect(positionOf(TOTAL_LINES, 'desc').complete).toBe(true)
  })
})

describe('expected progress', () => {
  it('juz 1 for 60 days at the top pace finishes the juz', () => {
    const flags = Array(60).fill(true)
    const s = expectedSeries(DEFAULT_PACE, 0, flags, null)
    expect(s.max.at(-1)).toBe(300)
    expect(s.min.at(-1)).toBe(180)
  })
  it('skips non-memorisation days', () => {
    const s = expectedSeries(DEFAULT_PACE, 0, [true, false, true], null)
    expect(s.min).toEqual([3, 3, 6])
  })
  it('a personal target collapses the band', () => {
    const s = expectedSeries(DEFAULT_PACE, 0, [true, true], 6)
    expect(s.min).toEqual(s.max)
    expect(s.min.at(-1)).toBe(12)
  })
  it('finishing the Qur’an takes 24-30 months at 16 days a month', () => {
    const fast = daysToFinish(DEFAULT_PACE, 0, null, 'max')
    const slow = daysToFinish(DEFAULT_PACE, 0, null, 'min')
    expect(fast / 16).toBeGreaterThan(22)
    expect(slow / 16).toBeLessThan(31)
    expect(fast).toBeLessThan(slow)
  })
})

describe('status', () => {
  it('is new before any scheduled day', () => expect(assess(0, 0, 0, 0).status).toBe('new'))
  it('flags behind, on track and ahead', () => {
    expect(assess(50, 100, 150, 20).status).toBe('behind')
    expect(assess(95, 100, 150, 20).status).toBe('on_track')
    expect(assess(120, 100, 150, 20).status).toBe('on_track')
    expect(assess(170, 100, 150, 20).status).toBe('ahead')
  })
})

describe('timetable', () => {
  it('detects overlaps and bad ranges', () => {
    expect(scheduleProblem([{ startTime: '08:00', endTime: '09:00' }, { startTime: '08:30', endTime: '09:30' }])?.reason).toBe('overlap')
    expect(scheduleProblem([{ startTime: '09:00', endTime: '09:00' }])?.reason).toBe('range')
  })
})
