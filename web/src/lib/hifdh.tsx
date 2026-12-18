import { AlertTriangle, CheckCircle2, CircleDashed, Sparkles, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import type { HifdhStatus, JuzOrder, PaceRow, Position } from '@shared/hifdh'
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

export interface HifdhConfig {
  pace: PaceRow[]
  newDays: number[]
  examDay: number
  juzOrder: JuzOrder
  canManage: boolean
  teacherEditDays: number
}

export interface LastSabaq {
  date: string
  surahFrom: number
  ayahFrom: number
  surahTo: number
  ayahTo: number
  lines: number
}

export interface Progress {
  studentId: number
  hasPlan: boolean
  startDate: string | null
  startLines: number
  dailyTarget: number | null
  planNotes: string | null
  lines: number
  position: Position
  pace: { min: number; max: number }
  expected: { min: number; max: number } | null
  status: HifdhStatus
  gapLines: number
  countedDays: number
  lastSabaq: LastSabaq | null
  nextFrom: { surah: number; ayah: number } | null
  weekLines: number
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

/** Bar for the juz the child is in: solid = actual, shaded band = where they should be. */
export function JuzBar({ progress }: { progress: Progress }) {
  const base = (progress.position.seqJuz - 1) * 300
  const pct = (lines: number) => Math.max(0, Math.min(100, ((lines - base) / 300) * 100))
  const actual = progress.position.complete ? 100 : pct(progress.lines)
  const exp = progress.expected
  const color = progress.status === 'behind' ? SERIES.s1 : progress.status === 'ahead' ? SERIES.s4 : SERIES.s3
  return (
    <div className="relative h-2.5 w-full min-w-[90px] overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${Math.round(actual)}%`}>
      {exp && (
        <div className="absolute inset-y-0 bg-amberGold-200/80" style={{ left: `${pct(exp.min)}%`, width: `${Math.max(1.5, pct(exp.max) - pct(exp.min))}%` }} />
      )}
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${actual}%`, background: color }} />
    </div>
  )
}
