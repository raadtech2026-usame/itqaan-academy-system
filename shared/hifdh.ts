/**
 * Hifdh (Qur'an memorisation) rules and the progress engine.
 *
 * Source: "Jadwalka Xifdinta Qur'aanka". A juz is 300 lines (20 pages × 15 lines, Madina
 * mushaf), so the pace table is expressed in lines (sadar) per day. "Juz 1" in the table is the
 * FIRST juz the child memorises (Camma, juz 30) — see JUZ_ORDERS for how the sequence maps to the
 * Qur'an's juz numbers.
 *
 * Everything here is pure (no I/O) so it can be unit-tested and shared by server and web.
 */

export const LINES_PER_JUZ = 300
export const LINES_PER_PAGE = 15
export const TOTAL_JUZ = 30
export const TOTAL_LINES = LINES_PER_JUZ * TOTAL_JUZ

/** Daily entry kinds: sabaq = new memorisation, murajaca = review. */
export const HIFDH_KINDS = ['sabaq', 'murajaca'] as const
export type HifdhKind = (typeof HIFDH_KINDS)[number]

export const HIFDH_RESULTS = ['excellent', 'good', 'weak', 'not_done'] as const
export type HifdhResult = (typeof HIFDH_RESULTS)[number]

export type HifdhStatus = 'on_track' | 'ahead' | 'behind' | 'new' | 'complete' | 'no_plan'

/**
 * How the child's n-th juz maps to the Qur'an's juz number.
 *  - desc:       30, 29, 28 … 1   (Camma, then Tabaarak, working backwards)
 *  - amma_first: 30, 1, 2 … 29    (Camma, then from the start of the Qur'an)
 */
export const JUZ_ORDERS = ['desc', 'amma_first'] as const
export type JuzOrder = (typeof JUZ_ORDERS)[number]

export interface PaceRow {
  /** First/last juz in the child's own sequence (1 = Camma). */
  fromJuz: number
  toJuz: number
  minLines: number
  maxLines: number
}

/** Default pace — straight from the academy's schedule. */
export const DEFAULT_PACE: PaceRow[] = [
  { fromJuz: 1, toJuz: 1, minLines: 3, maxLines: 5 },
  { fromJuz: 2, toJuz: 2, minLines: 7, maxLines: 10 },
  { fromJuz: 3, toJuz: 3, minLines: 10, maxLines: 12 },
  { fromJuz: 4, toJuz: 4, minLines: 12, maxLines: 14 },
  { fromJuz: 5, toJuz: 5, minLines: 15, maxLines: 15 },
  { fromJuz: 6, toJuz: 6, minLines: 15, maxLines: 17 },
  { fromJuz: 7, toJuz: 7, minLines: 18, maxLines: 20 },
  { fromJuz: 8, toJuz: 8, minLines: 20, maxLines: 22 },
  { fromJuz: 9, toJuz: 9, minLines: 23, maxLines: 25 },
  { fromJuz: 10, toJuz: 10, minLines: 25, maxLines: 30 },
  { fromJuz: 11, toJuz: 20, minLines: 30, maxLines: 30 },
  { fromJuz: 21, toJuz: 30, minLines: 40, maxLines: 45 },
]

/** Sat, Sun, Mon, Tue (JS weekdays) = new memorisation + review. */
export const DEFAULT_NEW_DAYS = [6, 0, 1, 2]
/** Wednesday = exam & competition. */
export const DEFAULT_EXAM_DAY = 3

/** True when the rows cover juz 1–30 exactly once, in order. */
export function paceCoversAllJuz(rows: readonly PaceRow[]): boolean {
  let next = 1
  for (const r of rows) {
    if (r.fromJuz !== next || r.toJuz < r.fromJuz) return false
    next = r.toJuz + 1
  }
  return next === TOTAL_JUZ + 1
}

/** Lines/day for the child's n-th juz (1..30). */
export function paceForJuz(pace: readonly PaceRow[], seqJuz: number): { min: number; max: number } {
  const row = pace.find((r) => seqJuz >= r.fromJuz && seqJuz <= r.toJuz) ?? pace[pace.length - 1]
  return { min: row.minLines, max: row.maxLines }
}

/** Days needed to finish one juz at a given pace (rounded up). */
export function daysPerJuz(linesPerDay: number): number {
  return Math.ceil(LINES_PER_JUZ / Math.max(1, linesPerDay))
}

/** The child's n-th juz (1..30) for a cumulative line count. */
export function seqJuzOf(lines: number): number {
  return Math.min(TOTAL_JUZ, Math.floor(Math.max(0, lines) / LINES_PER_JUZ) + 1)
}

/** Qur'an juz number (1..30) for the child's n-th juz. */
export function quranJuzOf(seqJuz: number, order: JuzOrder): number {
  if (order === 'amma_first') return seqJuz === 1 ? 30 : seqJuz - 1
  return TOTAL_JUZ + 1 - seqJuz
}

export interface Position {
  seqJuz: number
  quranJuz: number
  /** Whole juz finished. */
  completedJuz: number
  /** Page (1..20) within the current juz and line (1..15) within that page. */
  page: number
  lineOnPage: number
  /** 0..100, whole Qur'an. */
  percent: number
  complete: boolean
}

export function positionOf(lines: number, order: JuzOrder): Position {
  const l = Math.min(TOTAL_LINES, Math.max(0, Math.floor(lines)))
  const complete = l >= TOTAL_LINES
  const seqJuz = seqJuzOf(l)
  const inJuz = complete ? LINES_PER_JUZ : l % LINES_PER_JUZ
  return {
    seqJuz,
    quranJuz: quranJuzOf(seqJuz, order),
    completedJuz: Math.floor(l / LINES_PER_JUZ),
    page: Math.min(20, Math.floor(inJuz / LINES_PER_PAGE) + 1),
    lineOnPage: (inJuz % LINES_PER_PAGE) + 1,
    percent: Math.round((l / TOTAL_LINES) * 1000) / 10,
    complete,
  }
}

/**
 * Cumulative expected lines after each day. `flags[i]` says whether day i is a memorisation day
 * for the child (a scheduled day on which they were not absent). With a personal daily target the
 * band collapses to one line.
 */
export function expectedSeries(pace: readonly PaceRow[], startLines: number, flags: readonly boolean[], override: number | null) {
  let lo = startLines
  let hi = startLines
  const min: number[] = []
  const max: number[] = []
  for (const counted of flags) {
    if (counted) {
      lo = Math.min(TOTAL_LINES, lo + (override ?? paceForJuz(pace, seqJuzOf(lo)).min))
      hi = Math.min(TOTAL_LINES, hi + (override ?? paceForJuz(pace, seqJuzOf(hi)).max))
    }
    min.push(lo)
    max.push(hi)
  }
  return { min, max }
}

/** Memorisation days still needed from `fromLines` at the slowest (`min`) or fastest (`max`) pace. */
export function daysToFinish(pace: readonly PaceRow[], fromLines: number, override: number | null, which: 'min' | 'max'): number {
  let lines = fromLines
  let days = 0
  while (lines < TOTAL_LINES && days < 20_000) {
    lines = Math.min(TOTAL_LINES, lines + (override ?? paceForJuz(pace, seqJuzOf(lines))[which]))
    days++
  }
  return days
}

/** Below 90% of the minimum expected = behind; above 105% of the maximum = ahead. */
export const BEHIND_TOLERANCE = 0.9
export const AHEAD_TOLERANCE = 1.05

export interface Assessment {
  expMin: number
  expMax: number
  status: Extract<HifdhStatus, 'on_track' | 'ahead' | 'behind' | 'new' | 'complete'>
  /** actual − expMin when behind (negative), actual − expMax when ahead (positive), else 0. */
  gapLines: number
}

export function assess(actual: number, expMin: number, expMax: number, countedDays: number): Assessment {
  if (actual >= TOTAL_LINES) return { expMin, expMax, status: 'complete', gapLines: 0 }
  if (countedDays === 0) return { expMin, expMax, status: 'new', gapLines: 0 }
  if (actual < expMin * BEHIND_TOLERANCE) return { expMin, expMax, status: 'behind', gapLines: actual - expMin }
  if (actual > expMax * AHEAD_TOLERANCE) return { expMin, expMax, status: 'ahead', gapLines: actual - expMax }
  return { expMin, expMax, status: 'on_track', gapLines: 0 }
}

/** Lines → "x pages y lines" helper for compact display. */
export function linesToPages(lines: number): { pages: number; lines: number } {
  return { pages: Math.floor(lines / LINES_PER_PAGE), lines: lines % LINES_PER_PAGE }
}
