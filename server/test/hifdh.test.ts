import { describe, expect, it } from 'vitest'
import {
  assess,
  buildCoverage,
  juzCoverage,
  positionFromCoverage,
  DEFAULT_EXAM_PARTS,
  entryMark,
  subacMark,
  weekOffset,
  weekStartOf,
  DEFAULT_PACE,
  daysPerJuz,
  daysToFinish,
  expectedSeries,
  levelDuration,
  levelProgress,
  paceCoversAllJuz,
  paceForJuz,
  positionOf,
  quranJuzOf,
  seqOfQuranJuz,
  TOTAL_LINES,
} from '../../shared/hifdh.js'
import { JUZ_START_PAGE, juzLines, juzSpan, lineInfo, lineOf, MUSHAF_LINES, MUSHAF_PAGES } from '../../shared/mushaf.js'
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

describe('levels', () => {
  it('measures a level from what was really recited (Nuh is juz 29)', () => {
    // 6 lines of At-Tariq (86:2-15) and Nuh 71:20-28 → only the Nuh part counts for juz 29
    const cov = buildCoverage('desc', 0, [{ surahFrom: 71, ayahFrom: 20, surahTo: 71, ayahTo: 28, lines: 5 }], null)
    expect(positionFromCoverage(cov, 'desc').quranJuz).toBe(29)
    expect(levelProgress(cov.merged, 30, 30, 'desc').doneLines).toBe(0)
    expect(levelProgress(cov.merged, 29, 29, 'desc').doneLines).toBeGreaterThan(0)
    expect(juzCoverage(cov.merged, 'desc')[28]).toBeGreaterThan(0)
  })
  it('lines already memorised at the start count from the first juz; quick ticks continue from the level', () => {
    const cov = buildCoverage('desc', 150, [{ surahFrom: null, ayahFrom: null, surahTo: null, ayahTo: null, lines: 30 }], 30)
    expect(levelProgress(cov.merged, 30, 30, 'desc').percent).toBeGreaterThan(0)
    const done = buildCoverage('desc', 100000, [], null)
    expect(levelProgress(done.merged, 1, 30, 'desc').state).toBe('done')
  })
  it('works out how long a level takes from the quota', () => {
    // 3 juz = 900 lines at 15 lines/day, 4 days a week
    expect(levelDuration(900, 15, 4)).toEqual({ days: 60, weeks: 15, months: 3.8 })
    expect(levelDuration(0, 15, 4).days).toBe(0)
  })
  it('maps Qur\'an juz numbers to the child\'s sequence', () => {
    expect(seqOfQuranJuz(30, 'desc')).toBe(1)
    expect(seqOfQuranJuz(1, 'desc')).toBe(30)
    expect(seqOfQuranJuz(1, 'amma_first')).toBe(2)
    for (const order of ['desc', 'amma_first'] as const) for (let j = 1; j <= 30; j++) expect(quranJuzOf(seqOfQuranJuz(j, order), order)).toBe(j)
  })
})

describe('mushaf madiina layout', () => {
  it('has 604 pages and 30 ascending juz starts', () => {
    expect(MUSHAF_PAGES).toBe(604)
    expect(JUZ_START_PAGE).toHaveLength(30)
    expect(JUZ_START_PAGE[0]).toBe(1)
    expect(JUZ_START_PAGE[29]).toBe(582)
    for (let i = 1; i < 30; i++) expect(JUZ_START_PAGE[i]).toBeGreaterThan(JUZ_START_PAGE[i - 1])
  })
  it('covers every line exactly once', () => {
    let sum = 0
    for (let j = 1; j <= 30; j++) {
      const [a, b] = juzLines(j)
      sum += b - a
    }
    expect(sum).toBe(MUSHAF_LINES)
    expect(juzLines(30)[1]).toBe(9060)
  })
  it('finds the page, line and juz of a line', () => {
    expect(lineInfo(0)).toMatchObject({ page: 1, lineOnPage: 1, juz: 1, surah: 1, ayah: 1 })
    expect(lineInfo((582 - 1) * 15)).toMatchObject({ page: 582, juz: 30, surah: 78, ayah: 1 })
    expect(juzSpan(4, 6)).toEqual([lineOf(JUZ_START_PAGE[3]), lineOf(JUZ_START_PAGE[6])])
  })
})

describe('marks and the weekly card', () => {
  it('turns a result into marks', () => {
    expect(entryMark(10, 'excellent')).toBe(10)
    expect(entryMark(10, 'good')).toBe(8)
    expect(entryMark(5, 'weak')).toBe(2.5)
    expect(entryMark(10, 'not_done')).toBe(0)
    expect(entryMark(10, null)).toBe(0)
  })
  it('takes a mark off for each subac mistake', () => {
    expect(subacMark(5, 5, 0)).toBe(5)
    expect(subacMark(5, 5, 2)).toBe(3)
    expect(subacMark(5, 5, 9)).toBe(0)
    expect(subacMark(5, 10, 2)).toBe(4) // an old 10-point session is scaled to 5 marks
  })
  it('the wednesday exam parts add up to 100', () => {
    expect(DEFAULT_EXAM_PARTS.reduce((a, p) => a + p.max, 0)).toBe(100)
  })
  it('weeks run Saturday to Friday', () => {
    expect(weekStartOf('2026-12-12')).toBe('2026-12-12') // Saturday
    expect(weekStartOf('2026-12-16')).toBe('2026-12-12') // Wednesday
    expect(weekStartOf('2026-12-18')).toBe('2026-12-12') // Friday
    expect(weekStartOf('2026-12-19')).toBe('2026-12-19')
    expect([6, 0, 1, 2, 3].map(weekOffset)).toEqual([0, 1, 2, 3, 4])
  })
})
