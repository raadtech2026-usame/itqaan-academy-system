import { AlertTriangle, CheckCircle2, CircleDashed, Sparkles, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import type { SubacMode, HifdhStatus, JuzOrder, LineRange, PaceRow, Position } from '@shared/hifdh'
import { SURAHS } from '@shared/quran'
import { Badge, type Tone } from '../components/ui'
import { useT, type TKey } from './i18n'
import { SERIES } from './colors'

export type Result = 'excellent' | 'good' | 'weak' | 'not_done'
export const RESULTS: Result[] = ['excellent', 'good', 'weak', 'not_done']
export const RESULT_COLORS: Record<Result, string> = {
  excellent: SERIES.s3,
  good: SERIES.s4,
  weak: SERIES.s2,
  not_done: SERIES.s1,
}

export interface ExamPartCfg {
  key: string
  so: string
  en: string
  max: number
}

export interface HifdhConfig {
  scoring: { marks: { sabaq: number; murajaca: number; subacAm: number; subacPm: number }; examParts: ExamPartCfg[] }
  pace: PaceRow[]
  newDays: number[]
  examDay: number
  juzOrder: JuzOrder
  canManage: boolean
  teacherEditDays: number
  /** Morning and afternoon subac apart, one a day, or the teacher picks the time. */
  subacMode: SubacMode
}

export interface LastSabaq {
  date: string
  surahFrom: number
  ayahFrom: number
  surahTo: number
  ayahTo: number
  lines: number
}

export interface Duration {
  days: number
  weeks: number
  months: number
}

export interface LevelInfo {
  id: number
  name: string
  juzFrom: number
  juzTo: number
  juzCount: number
  totalLines: number
  doneLines: number
  percent: number
  state: 'not_started' | 'in_progress' | 'done'
  duration: Duration | null
  remaining: Duration | null
}

export interface Level {
  id: number
  name: string
  juzFrom: number
  juzTo: number
  dailyLines: number
  dailyLinesMax: number
  days: number[]
  notes: string | null
  juzCount: number
  totalLines: number
  duration: Duration
  classes: number
  groups: number
  students: number
}

export interface Group {
  id: number
  classId: number
  name: string
  levelId: number | null
  level: { id: number; name: string; juzFrom: number; juzTo: number } | null
  dailyLines: number | null
  dailyLinesMax: number | null
  days: number[] | null
  quota: LineRange | null
  effectiveDays: number[]
  members: number
  memberIds: number[]
  levelPercent: number
  onTrack: number
  behind: number
}

export interface Progress {
  studentId: number
  hasPlan: boolean
  group: { id: number; name: string } | null
  level: LevelInfo | null
  ownLevelId: number | null
  ownDays: number[] | null
  quota: LineRange | null
  quotaSource: 'student' | 'group' | 'level' | 'pace'
  days: number[]
  baseDate: string | null
  baseLines: number
  startDate: string | null
  startLines: number
  dailyTarget: LineRange | null
  planNotes: string | null
  lines: number
  position: Position & { juzDone: number; juzLen: number }
  average: number | null
  pace: { min: number; max: number }
  expected: { min: number; max: number } | null
  status: HifdhStatus
  gapLines: number
  countedDays: number
  lastSabaq: LastSabaq | null
  nextFrom: { surah: number; ayah: number } | null
  weekLines: number
  juzCover: number[]
  projection: { from: string; to: string } | null
}

export interface EntryOut {
  surahFrom: number | null
  ayahFrom: number | null
  surahTo: number | null
  ayahTo: number | null
  lines: number
  result: Result
  note: string | null
}

export const surahName = (n: number | null | undefined) => (n ? SURAHS[n - 1]?.name ?? String(n) : '—')

/** "An-Naba' 1 – An-Naazi'aat 6" or "An-Naba' 1–10" when it stays in one surah. */
export function rangeText(e: { surahFrom: number | null; ayahFrom: number | null; surahTo: number | null; ayahTo: number | null }): string {
  if (!e.surahFrom || !e.surahTo) return '—'
  return e.surahFrom === e.surahTo
    ? `${surahName(e.surahFrom)} ${e.ayahFrom}–${e.ayahTo}`
    : `${surahName(e.surahFrom)} ${e.ayahFrom} → ${surahName(e.surahTo)} ${e.ayahTo}`
}

export function useJuzLabel() {
  const { t } = useT()
  return (n: number) => (n === 30 ? t('hif.juzAmma', { n }) : t('hif.juzN', { n }))
}

export function useDayNames(): string[] {
  const { t } = useT()
  return t('hif.dayNames').split(',')
}

export function paceText(t: (k: TKey, v?: Record<string, string | number>) => string, p: { min: number; max: number }) {
  return p.min === p.max ? t('hif.linesPerDay1', { a: p.min }) : t('hif.linesPerDay', { a: p.min, b: p.max })
}

export function averageText(t: (k: TKey, v?: Record<string, string | number>) => string, n: number) {
  return t('hif.average', { n })
}

const STATUS_META: Record<HifdhStatus, { tone: Tone; icon: ReactNode }> = {
  on_track: { tone: 'green', icon: <CheckCircle2 className="h-3 w-3" /> },
  ahead: { tone: 'blue', icon: <TrendingUp className="h-3 w-3" /> },
  behind: { tone: 'red', icon: <AlertTriangle className="h-3 w-3" /> },
  new: { tone: 'gray', icon: <Sparkles className="h-3 w-3" /> },
  complete: { tone: 'green', icon: <CheckCircle2 className="h-3 w-3" /> },
  no_plan: { tone: 'gray', icon: <CircleDashed className="h-3 w-3" /> },
}

export function StatusBadge({ status }: { status: HifdhStatus }) {
  const { t } = useT()
  const m = STATUS_META[status]
  return (
    <Badge tone={m.tone} icon={m.icon}>
      {t(`hif.status.${status}` as TKey)}
    </Badge>
  )
}

/** How much of the juz the child is in has been memorised. */
export function JuzBar({ progress }: { progress: Progress }) {
  const { juzDone, juzLen } = progress.position
  return <LevelBar percent={juzLen ? Math.min(100, (juzDone / juzLen) * 100) : 0} state={juzDone >= juzLen - 1 ? 'done' : 'in_progress'} />
}

/** Weekday order shown to the academy: Saturday first (the week starts on Saturday). */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5]

export function useDaysText() {
  const names = useDayNames()
  return (days: readonly number[]) => WEEK_ORDER.filter((d) => days.includes(d)).map((d) => names[d]).join(' · ')
}

export function durationText(t: (k: TKey, v?: Record<string, string | number>) => string, d: Duration) {
  return t('lv.duration', { days: d.days, weeks: d.weeks, months: d.months })
}

/** Plain progress bar for a level (0–100). */
export function LevelBar({ percent, state }: { percent: number; state: LevelInfo['state'] }) {
  return (
    <div className="h-2.5 w-full min-w-[90px] overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${Math.round(percent)}%`}>
      <div className="h-full rounded-full" style={{ width: `${percent}%`, background: state === 'done' ? SERIES.s3 : SERIES.s2 }} />
    </div>
  )
}

/** Weekday toggles (Saturday first). */
export function DayChips({ value, onChange, disabled }: { value: number[]; onChange: (v: number[]) => void; disabled?: boolean }) {
  const names = useDayNames()
  return (
    <div className="flex flex-wrap gap-1.5">
      {WEEK_ORDER.map((d) => {
        const on = value.includes(d)
        return (
          <button
            key={d}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d])}
            className={`h-9 rounded-xl border px-3 text-xs font-bold transition ${on ? 'border-burgundy-800 bg-burgundy-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
          >
            {names[d]}
          </button>
        )
      })}
    </div>
  )
}

/** Where a subac went: "An-Naas → Al-Fiil" (older subacs were by juz). */
export function subacRangeText(
  x: { surahFrom?: number | null; surahTo?: number | null; juzFrom: number; juzTo: number },
  juzLabel: (n: number) => string,
): string {
  if (x.surahFrom && x.surahTo) {
    return x.surahFrom === x.surahTo ? SURAHS[x.surahFrom - 1].name : `${SURAHS[x.surahFrom - 1].name} → ${SURAHS[x.surahTo - 1].name}`
  }
  return x.juzFrom === x.juzTo ? juzLabel(x.juzFrom) : `${juzLabel(x.juzFrom)} → ${juzLabel(x.juzTo)}`
}
