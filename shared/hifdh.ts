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

import { juzAtLine, juzLines, juzSpan, ayahRangeLines } from './mushaf'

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

// ───────────────────────── Levels (mustawayaal) ─────────────────────────

/** Default memorisation weekdays (Sat, Sun, Mon, Tue). */
export const DEFAULT_LEVEL_DAYS = DEFAULT_NEW_DAYS
/** The academy counts 4 weeks a month (16 working days at 4 days a week). */
export const WEEKS_PER_MONTH = 4

/** Position (1..30) in the child's own sequence of a Qur'an juz. */
export function seqOfQuranJuz(quranJuz: number, order: JuzOrder): number {
  if (order === 'amma_first') return quranJuz === 30 ? 1 : quranJuz + 1
  return TOTAL_JUZ + 1 - quranJuz
}

export interface LevelProgress {
  juzCount: number
  totalLines: number
  doneLines: number
  percent: number
  state: 'not_started' | 'in_progress' | 'done'
}

// ───────────── Where the child actually is (mushaf lines, in memorisation order) ─────────────

/** [start, end) in lines. */
export type Interval = [number, number]

export interface SeqJuz {
  juz: number
  /** Where this juz starts in the child's own sequence (all 30 juz laid end to end in their order). */
  seqStart: number
  len: number
}

/** The 30 juz in the order the child memorises them, with their real (Madina mushaf) lengths. */
export function seqLayout(order: JuzOrder): SeqJuz[] {
  const juzList = order === 'amma_first' ? [30, ...Array.from({ length: 29 }, (_, i) => i + 1)] : Array.from({ length: 30 }, (_, i) => 30 - i)
  let at = 0
  return juzList.map((juz) => {
    const [a, b] = juzLines(juz)
    const row = { juz, seqStart: at, len: b - a }
    at += b - a
    return row
  })
}

export function mergeIntervals(iv: Interval[]): Interval[] {
  const sorted = iv.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])
  const out: Interval[] = []
  for (const [a, b] of sorted) {
    const last = out[out.length - 1]
    if (last && a <= last[1] + 1e-9) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}

export function coverageIn(merged: readonly Interval[], from: number, to: number): number {
  let n = 0
  for (const [a, b] of merged) n += Math.max(0, Math.min(b, to) - Math.max(a, from))
  return n
}

/** Mushaf line interval → the child's sequence space (an interval spanning two juz becomes two pieces). */
export function mushafToSeq(iv: Interval, layout: readonly SeqJuz[]): Interval[] {
  const out: Interval[] = []
  for (const j of layout) {
    const [a, b] = juzLines(j.juz)
    const lo = Math.max(iv[0], a)
    const hi = Math.min(iv[1], b)
    if (hi > lo) out.push([j.seqStart + (lo - a), j.seqStart + (hi - a)])
  }
  return out
}

export interface CoverageEntry {
  surahFrom: number | null
  ayahFrom: number | null
  surahTo: number | null
  ayahTo: number | null
  lines: number
}

export interface Coverage {
  /** Memorised parts, merged, in the child's sequence space. */
  merged: Interval[]
  /** Just after the last thing memorised (sequence space). */
  pointer: number
  /** Juz of the last entry that had a surah/ayah range (null if none). */
  lastRangedJuz: number | null
}

/**
 * Builds what the child has memorised from the plan's starting lines and the entries in date order.
 *  - Entries with a surah/ayah range sit exactly where they were recited (Nuh is juz 29, whatever the order).
 *  - A quick tick (no range) is placed on from the end of the previous one, starting at the level's first juz.
 *  - "Lines already memorised" at the start are the first lines of the sequence.
 */
export function buildCoverage(order: JuzOrder, startLines: number, entries: readonly CoverageEntry[], levelFirstJuz: number | null): Coverage {
  const layout = seqLayout(order)
  const total = layout[layout.length - 1].seqStart + layout[layout.length - 1].len
  const raw: Interval[] = []
  const start = Math.min(total, Math.max(0, startLines))
  if (start > 0) raw.push([0, start])
  let pointer = levelFirstJuz ? Math.max(start, layout.find((j) => j.juz === levelFirstJuz)?.seqStart ?? start) : start
  let lastRangedJuz: number | null = null
  for (const e of entries) {
    if (e.surahFrom && e.ayahFrom && e.surahTo && e.ayahTo) {
      const pieces = mushafToSeq(ayahRangeLines(e.surahFrom, e.ayahFrom, e.surahTo, e.ayahTo), layout)
      raw.push(...pieces)
      if (pieces.length) pointer = pieces[pieces.length - 1][1]
      lastRangedJuz = juzAtLine(ayahRangeLines(e.surahTo, e.ayahTo, e.surahTo, e.ayahTo)[0])
    } else if (e.lines > 0) {
      const to = Math.min(total, pointer + e.lines)
      raw.push([pointer, to])
      pointer = to
    }
  }
  return { merged: mergeIntervals(raw), pointer, lastRangedJuz }
}

/** Covered lines per Qur'an juz (index 0 = juz 1). */
export function juzCoverage(merged: readonly Interval[], order: JuzOrder): number[] {
  const out = new Array<number>(30).fill(0)
  for (const j of seqLayout(order)) out[j.juz - 1] = coverageIn(merged, j.seqStart, j.seqStart + j.len)
  return out
}

export interface PositionNow {
  quranJuz: number
  seqJuz: number
  completedJuz: number
  /** Page within the juz (1 …) and line within that page (1 … 15) of the last thing memorised. */
  page: number
  lineOnPage: number
  /** Where that juz starts in the child's sequence and how long it is — for drawing the juz bar. */
  juzSeqStart: number
  juzLen: number
}

export function positionFromCoverage(cov: Coverage, order: JuzOrder): PositionNow {
  const layout = seqLayout(order)
  const last = Math.max(0, cov.pointer - 1e-6)
  let idx = layout.findIndex((j) => last >= j.seqStart && last < j.seqStart + j.len)
  if (idx < 0) idx = layout.length - 1
  const j = layout[idx]
  const inJuz = Math.max(0, cov.pointer - j.seqStart - (cov.pointer > j.seqStart ? 1e-6 : 0))
  const completed = layout.filter((x) => coverageIn(cov.merged, x.seqStart, x.seqStart + x.len) >= x.len - 1).length
  return {
    quranJuz: j.juz,
    seqJuz: idx + 1,
    completedJuz: completed,
    page: Math.floor(inJuz / LINES_PER_PAGE) + 1,
    lineOnPage: (Math.floor(inJuz) % LINES_PER_PAGE) + 1,
    juzSeqStart: j.seqStart,
    juzLen: j.len,
  }
}

/** How much of a level (Qur'an juz from…to) is memorised, measured on the real mushaf. */
export function levelProgress(merged: readonly Interval[], juzFrom: number, juzTo: number, order: JuzOrder): LevelProgress {
  const lo = Math.min(juzFrom, juzTo)
  const hi = Math.max(juzFrom, juzTo)
  let done = 0
  let total = 0
  for (const j of seqLayout(order)) {
    if (j.juz < lo || j.juz > hi) continue
    total += j.len
    done += coverageIn(merged, j.seqStart, j.seqStart + j.len)
  }
  const d = Math.round(done * 10) / 10
  return {
    juzCount: hi - lo + 1,
    totalLines: Math.round(total),
    doneLines: Math.round(d),
    percent: total ? Math.round((done / total) * 1000) / 10 : 0,
    state: done < 0.5 ? 'not_started' : done >= total - 1 ? 'done' : 'in_progress',
  }
}

/** Real mushaf lines of a level (juz a … b). */
export function levelLines(juzFrom: number, juzTo: number): number {
  const [a, b] = juzSpan(Math.min(juzFrom, juzTo), Math.max(juzFrom, juzTo))
  return b - a
}

export interface LevelDuration {
  /** Memorisation days needed at the quota. */
  days: number
  weeks: number
  months: number
}

/** How long `lines` take at `quota` lines per memorisation day, `daysPerWeek` days a week. */
export function levelDuration(lines: number, quota: number, daysPerWeek: number): LevelDuration {
  const days = Math.ceil(Math.max(0, lines) / Math.max(1, quota))
  const perWeek = Math.max(1, daysPerWeek)
  return {
    days,
    weeks: Math.round((days / perWeek) * 10) / 10,
    months: Math.round((days / (perWeek * WEEKS_PER_MONTH)) * 10) / 10,
  }
}

// ───────────── Marks (dhibco) ─────────────

/** Share of a lesson's marks earned for each result. */
export const GRADE_FACTOR: Record<HifdhResult, number> = { excellent: 1, good: 0.8, weak: 0.5, not_done: 0 }

export interface DailyMarks {
  /** New lesson (cashar). */
  sabaq: number
  /** Revision (muraajaco / dareesi). */
  murajaca: number
  subacAm: number
  subacPm: number
}
export const DEFAULT_MARKS: DailyMarks = { sabaq: 10, murajaca: 5, subacAm: 5, subacPm: 5 }

export interface ExamPart {
  key: string
  so: string
  en: string
  max: number
}
/** The Wednesday competition sheet: six parts that add up to 100. */
export const DEFAULT_EXAM_PARTS: ExamPart[] = [
  { key: 'tafsiir', so: 'Tafsiir', en: 'Tafsir', max: 10 },
  { key: 'asma', so: 'Magacyada Alle', en: 'Names of Allah', max: 10 },
  { key: 'games', so: 'Ciyaaro cilmiyeed', en: 'Educational games', max: 10 },
  { key: 'quran', so: "Tartan Qur'aan", en: "Qur'an competition", max: 50 },
  { key: 'zaad', so: 'Zaadul Muslim', en: 'Zaadul Muslim', max: 10 },
  { key: 'xusn', so: 'Xusni Muslim', en: 'Xusni Muslim', max: 10 },
]

const round1 = (n: number) => Math.round(n * 10) / 10

/** Marks for a lesson or revision entry (no entry = 0). */
export const entryMark = (max: number, result: HifdhResult | null | undefined): number => (result ? round1(max * GRADE_FACTOR[result]) : 0)

/** Marks for a subac: the slot's marks scaled by how many of the session's points were kept. */
export const subacMark = (max: number, basePoints: number, mistakes: number): number =>
  round1((max * Math.max(0, basePoints - mistakes)) / Math.max(1, basePoints))

/** The Saturday on or before an ISO date (the academy week runs Saturday → Friday). */
export function weekStartOf(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7))
  return d.toISOString().slice(0, 10)
}
/** Days after the week's Saturday for a JS weekday (Sat = 0 … Fri = 6). */
export const weekOffset = (weekday: number): number => (weekday + 1) % 7
