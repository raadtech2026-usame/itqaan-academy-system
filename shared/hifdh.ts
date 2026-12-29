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

import { ayahSpan, juzOfAyah, juzSpan, MUSHAF_LINES, rangeRuns, runSpan, type AyahRun } from './mushaf'
import { SURAHS } from './quran'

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

/** Lines per memorisation day a child is held to, e.g. 5–7. */
export interface LineRange {
  min: number
  max: number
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
  /** 0..100, whole Qur'an. */
  percent: number
  complete: boolean
}

export function positionOf(lines: number, order: JuzOrder): Position {
  const l = Math.min(TOTAL_LINES, Math.max(0, Math.floor(lines)))
  const complete = l >= TOTAL_LINES
  const seqJuz = seqJuzOf(l)
  return {
    seqJuz,
    quranJuz: quranJuzOf(seqJuz, order),
    completedJuz: Math.floor(l / LINES_PER_JUZ),
    percent: Math.round((l / TOTAL_LINES) * 1000) / 10,
    complete,
  }
}

/**
 * Cumulative expected lines after each day. `flags[i]` says whether day i is a memorisation day
 * for the child (a scheduled day on which they were not absent). `override` is the range of the child's
 * level / group / own plan; without one the academy pace table is used.
 */
export function expectedSeries(pace: readonly PaceRow[], startLines: number, flags: readonly boolean[], override: LineRange | null) {
  let lo = startLines
  let hi = startLines
  const min: number[] = []
  const max: number[] = []
  for (const counted of flags) {
    if (counted) {
      lo = Math.min(TOTAL_LINES, lo + (override ?? paceForJuz(pace, seqJuzOf(lo))).min)
      hi = Math.min(TOTAL_LINES, hi + (override ?? paceForJuz(pace, seqJuzOf(hi))).max)
    }
    min.push(lo)
    max.push(hi)
  }
  return { min, max }
}

/** Memorisation days still needed from `fromLines` at the slowest (`min`) or fastest (`max`) pace. */
export function daysToFinish(pace: readonly PaceRow[], fromLines: number, override: LineRange | null, which: 'min' | 'max'): number {
  let lines = fromLines
  let days = 0
  while (lines < TOTAL_LINES && days < 20_000) {
    lines = Math.min(TOTAL_LINES, lines + (override ?? paceForJuz(pace, seqJuzOf(lines)))[which])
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

/** Grades a day's lesson or revision by its lines: below the range = weak, inside = good, above = excellent. */
export function gradeLines(lines: number, range: LineRange): HifdhResult {
  if (lines <= 0) return 'not_done'
  const n = Math.round(lines)
  return n < range.min ? 'weak' : n > range.max ? 'excellent' : 'good'
}

/** The same rule for the child's average lines per memorisation day. */
export function statusOfAverage(average: number, range: LineRange): 'behind' | 'on_track' | 'ahead' {
  const n = Math.round(average)
  return n < range.min ? 'behind' : n > range.max ? 'ahead' : 'on_track'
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

/** A surah (or the part of it inside one juz) in memorisation order. */
export interface SeqRun extends AyahRun {
  juz: number
  seqStart: number
  len: number
}

export interface SeqJuz {
  juz: number
  /** Where this juz starts in the child's own sequence (everything laid end to end in their order). */
  seqStart: number
  len: number
}

const runCache = new Map<JuzOrder, SeqRun[]>()

/**
 * The whole Qur'an in the order children memorise it, surah by surah. Juz Camma always goes from An-Naas up to
 * An-Naba'. 'desc' keeps going up the same way; 'amma_first' then reads on from the start of the Qur'an.
 */
export function seqRuns(order: JuzOrder): SeqRun[] {
  const hit = runCache.get(order)
  if (hit) return hit
  const byJuz: AyahRun[][] = Array.from({ length: 30 }, () => [])
  for (const s of SURAHS) {
    let from = 1
    while (from <= s.ayahs) {
      const juz = juzOfAyah(s.n, from)
      let to = s.ayahs
      if (juzOfAyah(s.n, to) !== juz) {
        to = from
        while (juzOfAyah(s.n, to + 1) === juz) to++
      }
      byJuz[juz - 1].push({ surah: s.n, from, to })
      from = to + 1
    }
  }
  const juzList = order === 'amma_first' ? [30, ...Array.from({ length: 29 }, (_, i) => i + 1)] : Array.from({ length: 30 }, (_, i) => 30 - i)
  let at = 0
  const out: SeqRun[] = []
  for (const juz of juzList) {
    const runs = juz === 30 || order === 'desc' ? [...byJuz[juz - 1]].reverse() : byJuz[juz - 1]
    for (const r of runs) {
      const [a, b] = runSpan(r)
      out.push({ ...r, juz, seqStart: at, len: b - a })
      at += b - a
    }
  }
  runCache.set(order, out)
  return out
}

/** The 30 juz in the order the child memorises them, with their real (Madina mushaf) lengths. */
export function seqLayout(order: JuzOrder): SeqJuz[] {
  const out: SeqJuz[] = []
  for (const r of seqRuns(order)) {
    const last = out[out.length - 1]
    if (last?.juz === r.juz) last.len += r.len
    else out.push({ juz: r.juz, seqStart: r.seqStart, len: r.len })
  }
  return out
}

/** Surahs a level (or the whole Qur'an) offers, in memorisation order, with the ayahs that belong to it. */
export function surahChoices(order: JuzOrder, level: { juzFrom: number; juzTo: number } | null): AyahRun[] {
  const lo = level ? Math.min(level.juzFrom, level.juzTo) : 1
  const hi = level ? Math.max(level.juzFrom, level.juzTo) : 30
  const out = new Map<number, AyahRun>()
  for (const r of seqRuns(order)) {
    if (r.juz < lo || r.juz > hi) continue
    const had = out.get(r.surah)
    out.set(r.surah, had ? { surah: r.surah, from: Math.min(had.from, r.from), to: Math.max(had.to, r.to) } : { surah: r.surah, from: r.from, to: r.to })
  }
  return [...out.values()]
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

/** Mushaf line interval → the child's sequence space (one piece per surah/juz it touches). */
export function mushafToSeq(iv: Interval, order: JuzOrder): Interval[] {
  const out: Interval[] = []
  for (const r of seqRuns(order)) {
    const [a, b] = runSpan(r)
    const lo = Math.max(iv[0], a)
    const hi = Math.min(iv[1], b)
    if (hi > lo + 1e-9) out.push([r.seqStart + (lo - a), r.seqStart + (hi - a)])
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
}

/** "Lines already memorised" are entered as 300 per juz; this finds the same point on the real mushaf. */
function startToSeq(layout: readonly SeqJuz[], startLines: number): number {
  const n = Math.min(TOTAL_LINES, Math.max(0, startLines))
  const i = Math.floor(n / LINES_PER_JUZ)
  if (i >= layout.length) return MUSHAF_LINES
  return layout[i].seqStart + ((n % LINES_PER_JUZ) / LINES_PER_JUZ) * layout[i].len
}

/**
 * Builds what the child has memorised from the plan's starting lines and the entries in date order.
 *  - Entries with a surah/ayah range sit exactly where they were recited (Nuh is juz 29, whatever the order).
 *  - An old quick tick (no range) is placed on from the end of the previous one, starting at the level's first juz.
 *  - "Lines already memorised" at the start are the first lines of the sequence.
 */
export function buildCoverage(order: JuzOrder, startLines: number, entries: readonly CoverageEntry[], levelFirstJuz: number | null): Coverage {
  const layout = seqLayout(order)
  const raw: Interval[] = []
  const start = startToSeq(layout, startLines)
  if (start > 0) raw.push([0, start])
  let pointer = levelFirstJuz ? Math.max(start, layout.find((j) => j.juz === levelFirstJuz)?.seqStart ?? start) : start
  for (const e of entries) {
    if (e.surahFrom && e.ayahFrom && e.surahTo && e.ayahTo) {
      for (const r of rangeRuns(e.surahFrom, e.ayahFrom, e.surahTo, e.ayahTo)) raw.push(...mushafToSeq(runSpan(r), order))
      const end = mushafToSeq(ayahSpan(e.surahTo, e.ayahTo), order)
      if (end.length) pointer = end[end.length - 1][1]
    } else if (e.lines > 0) {
      const to = Math.min(MUSHAF_LINES, pointer + e.lines)
      raw.push([pointer, to])
      pointer = to
    }
  }
  return { merged: mergeIntervals(raw), pointer }
}

/** First ayah that starts at or after a point of the child's sequence. */
function ayahAtSeq(order: JuzOrder, seq: number): (AyahRun & { juz: number }) | null {
  for (const r of seqRuns(order)) {
    if (seq >= r.seqStart + r.len - 0.02) continue
    const base = runSpan(r)[0]
    for (let a = r.from; a <= r.to; a++) if (r.seqStart + (ayahSpan(r.surah, a)[0] - base) >= seq - 0.02) return { ...r, from: a }
  }
  return null
}

/**
 * Where the next lesson starts: right after the last one. If that is outside the child's level, the first
 * part of the level not memorised yet (null when the level is finished).
 */
export function nextLesson(cov: Coverage, order: JuzOrder, level: { juzFrom: number; juzTo: number } | null): { surah: number; ayah: number } | null {
  const inLevel = (juz: number) => !level || (juz >= Math.min(level.juzFrom, level.juzTo) && juz <= Math.max(level.juzFrom, level.juzTo))
  const next = ayahAtSeq(order, cov.pointer)
  if (next && inLevel(next.juz)) return { surah: next.surah, ayah: next.from }
  if (!level) return null
  for (const r of seqRuns(order)) {
    if (!inLevel(r.juz)) continue
    const base = runSpan(r)[0]
    for (let a = r.from; a <= r.to; a++) {
      const [x, y] = ayahSpan(r.surah, a)
      const s = r.seqStart + (x - base)
      if (coverageIn(cov.merged, s, s + (y - x)) < (y - x) * 0.5) return { surah: r.surah, ayah: a }
    }
  }
  return null
}

/** Covered lines per Qur'an juz (index 0 = juz 1). */
export function juzCoverage(merged: readonly Interval[], order: JuzOrder): number[] {
  const out = new Array<number>(30).fill(0)
  for (const j of seqLayout(order)) out[j.juz - 1] = coverageIn(merged, j.seqStart, j.seqStart + j.len)
  return out
}

export interface PositionNow {
  quranJuz: number
  completedJuz: number
  /** Lines memorised in that juz, and how long it is. */
  juzDone: number
  juzLen: number
  /** 0..100 of the whole Qur'an. */
  percent: number
}

export function positionFromCoverage(cov: Coverage, order: JuzOrder): PositionNow {
  const layout = seqLayout(order)
  // The juz of the last thing memorised; before anything is memorised there, the juz about to start.
  const ended = cov.merged.some(([a, b]) => a < cov.pointer - 0.01 && b >= cov.pointer - 0.01)
  const at = ended ? cov.pointer - 0.01 : cov.pointer + 0.01
  const j = layout.find((x) => at >= x.seqStart && at < x.seqStart + x.len) ?? layout[layout.length - 1]
  const done = cov.merged.reduce((n, [a, b]) => n + (b - a), 0)
  return {
    quranJuz: j.juz,
    completedJuz: layout.filter((x) => coverageIn(cov.merged, x.seqStart, x.seqStart + x.len) >= x.len - 1).length,
    juzDone: Math.round(coverageIn(cov.merged, j.seqStart, j.seqStart + j.len)),
    juzLen: Math.round(j.len),
    percent: Math.round((done / MUSHAF_LINES) * 1000) / 10,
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

/**
 * Share of the marks earned for each result. A lesson inside the child's range (good) earns everything:
 * the child did what was asked. Revision inside the range earns 80%, above it everything.
 */
export const GRADE_FACTOR: Record<HifdhKind, Record<HifdhResult, number>> = {
  sabaq: { excellent: 1, good: 1, weak: 0.5, not_done: 0 },
  murajaca: { excellent: 1, good: 0.8, weak: 0.5, not_done: 0 },
}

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
export const entryMark = (kind: HifdhKind, max: number, result: HifdhResult | null | undefined): number => (result ? round1(max * GRADE_FACTOR[kind][result]) : 0)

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

/** The juz a subac over whole surahs touches (the surahs may be given in either order). */
export function subacJuz(surahFrom: number, surahTo: number): { juzFrom: number; juzTo: number } {
  const lo = Math.min(surahFrom, surahTo)
  const hi = Math.max(surahFrom, surahTo)
  return { juzFrom: juzOfAyah(lo, 1), juzTo: juzOfAyah(hi, SURAHS[hi - 1].ayahs) }
}

/** two = a morning and an afternoon subac, each on its own; one = one subac a day; choice = the teacher picks the time. */
export const SUBAC_MODES = ['two', 'one', 'choice'] as const
export type SubacMode = (typeof SUBAC_MODES)[number]
