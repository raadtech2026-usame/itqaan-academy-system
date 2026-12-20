import { describe, expect, it } from 'vitest'
import {
  assess,
  gradeLines,
  nextLesson,
  seqRuns,
  statusOfAverage,
  surahChoices,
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
import { countLines, exactLines, JUZ_START_PAGE, juzLines, juzOfAyah, juzSpan, MUSHAF_LINES, MUSHAF_PAGES } from '../../shared/mushaf.js'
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
  it('locates the juz', () => {
    const p = positionOf(0, 'desc')
    expect(p).toMatchObject({ seqJuz: 1, quranJuz: 30, completedJuz: 0 })
    expect(positionOf(300, 'desc')).toMatchObject({ seqJuz: 2, quranJuz: 29 })
    expect(positionOf(317, 'desc')).toMatchObject({ seqJuz: 2 })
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
    const s = expectedSeries(DEFAULT_PACE, 0, [true, true], { min: 6, max: 6 })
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
    expect(MUSHAF_LINES).toBeCloseTo(8817, 0)
  })
  it('knows the juz of an ayah, also where a juz starts mid-surah', () => {
    expect(juzOfAyah(78, 1)).toBe(30)
    expect(juzOfAyah(77, 50)).toBe(29)
    expect(juzOfAyah(2, 141)).toBe(1)
    expect(juzOfAyah(2, 142)).toBe(2)
    expect(juzSpan(4, 6)).toEqual([juzLines(4)[0], juzLines(6)[1]])
  })
  it('counts the real lines of a lesson', () => {
    expect(countLines(1, 1, 1, 7)).toBe(7)
    expect(exactLines(2, 282, 2, 282)).toBeCloseTo(15, 1) // a whole page
    expect(countLines(78, 1, 78, 30)).toBe(13)
    expect(countLines(112, 1, 112, 4)).toBe(2)
  })
  it('lets a lesson run upwards over surahs (An-Naas → Al-Falaq)', () => {
    expect(countLines(114, 1, 113, 5)).toBe(7)
    expect(exactLines(114, 1, 113, 5)).toBeCloseTo(exactLines(113, 1, 114, 6), 5)
    expect(exactLines(86, 10, 86, 2)).toBe(0)
  })
})

describe('memorisation order and the next lesson', () => {
  const e = (surahFrom: number, ayahFrom: number, surahTo: number, ayahTo: number) => ({ surahFrom, ayahFrom, surahTo, ayahTo, lines: 5 })
  const amma = { juzFrom: 30, juzTo: 30 }
  it('covers every ayah once, An-Naas first', () => {
    for (const order of ['desc', 'amma_first'] as const) {
      expect(seqRuns(order).reduce((n, r) => n + r.to - r.from + 1, 0)).toBe(6236)
      expect(seqRuns(order)[0]).toMatchObject({ surah: 114, from: 1 })
      expect(seqRuns(order)[36]).toMatchObject({ surah: 78 })
    }
    expect(seqRuns('amma_first')[37]).toMatchObject({ surah: 1, from: 1 })
  })
  it('starts juz Camma at An-Naas and goes up surah by surah', () => {
    expect(nextLesson(buildCoverage('desc', 0, [], 30), 'desc', amma)).toEqual({ surah: 114, ayah: 1 })
    expect(nextLesson(buildCoverage('desc', 0, [e(114, 1, 113, 5)], 30), 'desc', amma)).toEqual({ surah: 112, ayah: 1 })
    expect(nextLesson(buildCoverage('desc', 0, [e(86, 2, 86, 15)], 30), 'desc', amma)).toEqual({ surah: 86, ayah: 16 })
    expect(nextLesson(buildCoverage('desc', 0, [e(86, 2, 86, 17)], 30), 'desc', amma)).toEqual({ surah: 85, ayah: 1 })
  })
  it('comes back to the level when the last lesson was outside it', () => {
    expect(nextLesson(buildCoverage('desc', 0, [e(71, 20, 71, 28)], 30), 'desc', amma)).toEqual({ surah: 114, ayah: 1 })
    expect(nextLesson(buildCoverage('desc', 0, [e(114, 1, 78, 40)], 30), 'desc', amma)).toBeNull()
  })
  it('a whole level recited = 100%', () => {
    const cov = buildCoverage('desc', 0, [e(114, 1, 78, 40)], 30)
    expect(levelProgress(cov.merged, 30, 30, 'desc')).toMatchObject({ percent: 100, state: 'done' })
    expect(positionFromCoverage(cov, 'desc')).toMatchObject({ quranJuz: 30, completedJuz: 1 })
  })
  it('"300 lines already memorised" is exactly one juz', () => {
    const cov = buildCoverage('desc', 300, [], null)
    expect(levelProgress(cov.merged, 30, 30, 'desc').state).toBe('done')
    expect(levelProgress(cov.merged, 29, 29, 'desc').doneLines).toBe(0)
  })
  it('a child who has not begun a juz 29 level is shown in juz 29', () => {
    expect(positionFromCoverage(buildCoverage('desc', 0, [], 29), 'desc').quranJuz).toBe(29)
  })
  it('offers only the surahs of the level, in order', () => {
    expect(surahChoices('desc', amma).map((r) => r.surah)).toEqual(Array.from({ length: 37 }, (_, i) => 114 - i))
    expect(surahChoices('desc', { juzFrom: 1, juzTo: 1 })).toEqual([{ surah: 2, from: 1, to: 141 }, { surah: 1, from: 1, to: 7 }])
  })
})

describe('automatic grade (5–7 lines)', () => {
  const r = { min: 5, max: 7 }
  it('grades a lesson by its lines', () => expect([0, 4, 5, 7, 8].map((n) => gradeLines(n, r))).toEqual(['not_done', 'weak', 'good', 'good', 'excellent']))
  it('grades the average by the same rule', () => expect([3.2, 4.6, 6.2, 7.4, 7.5].map((n) => statusOfAverage(n, r))).toEqual(['behind', 'on_track', 'on_track', 'on_track', 'ahead']))
})

describe('marks and the weekly card', () => {
  it('turns a result into marks', () => {
    expect(entryMark('sabaq', 10, 'excellent')).toBe(10)
    expect(entryMark('sabaq', 10, 'good')).toBe(10) // inside the range = everything
    expect(entryMark('murajaca', 5, 'good')).toBe(4)
    expect(entryMark('murajaca', 5, 'weak')).toBe(2.5)
    expect(entryMark('sabaq', 10, 'not_done')).toBe(0)
    expect(entryMark('sabaq', 10, null)).toBe(0)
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
