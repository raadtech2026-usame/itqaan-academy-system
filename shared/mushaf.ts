import { AYAH_LINES_X100, JUZ_START } from './mushafLines'
import { ayahIndex, surahOf, TOTAL_AYAHS } from './quran'

/**
 * Mushaf Madiina (604 pages × 15 lines) measured in lines of Qur'an text: every ayah has its real length
 * (see mushafLines.ts); surah titles and basmala lines are not counted. A "line position" runs from 0 to
 * MUSHAF_LINES over the whole Qur'an, so lesson lengths, levels and progress are all exact lines (sadar).
 */
export const MUSHAF_PAGES = 604

/** First page of each juz (index 0 = juz 1). */
export const JUZ_START_PAGE: readonly number[] = [1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502, 522, 542, 562, 582]

/** CUM[i] = line position where the (i+1)-th ayah starts; CUM[6236] = the end of the Qur'an. */
const CUM: readonly number[] = (() => {
  const out = [0]
  let n = 0
  for (const x of AYAH_LINES_X100) out.push((n += x) / 100)
  return out
})()

export const MUSHAF_LINES = CUM[TOTAL_AYAHS]

/** [start, end) line position of one ayah. */
export function ayahSpan(surah: number, ayah: number): [number, number] {
  const i = ayahIndex(surah, ayah)
  return [CUM[i - 1], CUM[i]]
}

/** [from, to) line positions of a juz (1..30). */
export function juzLines(juz: number): [number, number] {
  const from = ayahSpan(JUZ_START[juz - 1][0], JUZ_START[juz - 1][1])[0]
  const to = juz >= 30 ? MUSHAF_LINES : ayahSpan(JUZ_START[juz][0], JUZ_START[juz][1])[0]
  return [from, to]
}

/** [from, to) line positions covering juz a … b (any order). */
export function juzSpan(a: number, b: number): [number, number] {
  return [juzLines(Math.min(a, b))[0], juzLines(Math.max(a, b))[1]]
}

/** Juz (1..30) an ayah belongs to. */
export function juzOfAyah(surah: number, ayah: number): number {
  const i = ayahIndex(surah, ayah)
  let juz = 1
  for (let j = 0; j < 30; j++) if (i >= ayahIndex(JUZ_START[j][0], JUZ_START[j][1])) juz = j + 1
  return juz
}

/** A run of ayahs inside one surah (both ends included). */
export interface AyahRun {
  surah: number
  from: number
  to: number
}

/**
 * The ayahs a lesson covers. Children memorise juz Camma from An-Naas upwards, so a lesson may run "backwards"
 * over surahs: An-Naas 1 → Al-Falaq 5 means all of An-Naas and then Al-Falaq 1–5.
 */
export function rangeRuns(surahFrom: number, ayahFrom: number, surahTo: number, ayahTo: number): AyahRun[] {
  if (surahFrom === surahTo) return ayahTo >= ayahFrom ? [{ surah: surahFrom, from: ayahFrom, to: ayahTo }] : []
  const step = surahTo > surahFrom ? 1 : -1
  const out: AyahRun[] = []
  for (let s = surahFrom; s !== surahTo + step; s += step) {
    out.push({ surah: s, from: s === surahFrom ? ayahFrom : 1, to: s === surahTo ? ayahTo : surahOf(s)!.ayahs })
  }
  return out
}

/** [start, end) line positions of a run. */
export const runSpan = (r: AyahRun): [number, number] => [ayahSpan(r.surah, r.from)[0], ayahSpan(r.surah, r.to)[1]]

/** Exact lines a lesson covers. */
export function exactLines(surahFrom: number, ayahFrom: number, surahTo: number, ayahTo: number): number {
  return rangeRuns(surahFrom, ayahFrom, surahTo, ayahTo).reduce((n, r) => {
    const [a, b] = runSpan(r)
    return n + (b - a)
  }, 0)
}

/** Lines a lesson counts for: whole lines, at least 1. */
export const countLines = (surahFrom: number, ayahFrom: number, surahTo: number, ayahTo: number): number =>
  Math.max(1, Math.round(exactLines(surahFrom, ayahFrom, surahTo, ayahTo)))
