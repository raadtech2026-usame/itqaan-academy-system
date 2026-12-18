/**
 * Daily timetable (Jadwalka maalinlaha ah). Every class has its own timetable, editable by
 * the class teacher. Timetables start empty. Times are 24-hour "HH:MM".
 */
export const SCHEDULE_KINDS = ['lesson', 'hifdh', 'meal', 'rest', 'play', 'prayer', 'other'] as const
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number]

export interface ScheduleSlotInput {
  startTime: string
  endTime: string
  title: string
  titleEn?: string | null
  kind: ScheduleKind
  note?: string | null
}

export const timeToMinutes = (t: string): number => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/** Slot length in minutes. */
export const slotMinutes = (s: { startTime: string; endTime: string }): number => timeToMinutes(s.endTime) - timeToMinutes(s.startTime)

/** First problem found in a list of slots (overlap / bad range), or null. */
export function scheduleProblem(slots: readonly { startTime: string; endTime: string }[]): { index: number; reason: 'range' | 'overlap' } | null {
  const sorted = slots.map((s, index) => ({ ...s, index })).sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))
  for (let i = 0; i < sorted.length; i++) {
    if (slotMinutes(sorted[i]) <= 0) return { index: sorted[i].index, reason: 'range' }
    if (i > 0 && timeToMinutes(sorted[i].startTime) < timeToMinutes(sorted[i - 1].endTime)) return { index: sorted[i].index, reason: 'overlap' }
  }
  return null
}
