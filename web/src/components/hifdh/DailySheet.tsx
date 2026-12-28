import { CheckCircle2, Lock, Minus, Plus, Save } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { gradeLines, surahChoices } from '@shared/hifdh'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, Spinner } from '../ui'
import { draftLines, emptyDraft, FormRow, hasRange, RangePicker, ResultChips, type Draft } from './EntryEditor'
import { api, ApiError } from '../../lib/api'
import { todayISO } from '../../lib/format'
import { SubacSurahs } from './SubacSurahs'
import { averageText, paceText, rangeText, StatusBadge, subacRangeText, useJuzLabel, type EntryOut, type HifdhConfig, type Progress, type Result } from '../../lib/hifdh'
import { useApi } from '../../lib/hooks'
import { useT, type TKey } from '../../lib/i18n'
import { useToast } from '../../lib/toast'

type Slot = 'am' | 'pm'
const SLOTS: Slot[] = ['am', 'pm']
/** A subac not recorded yet: recited from one surah to another; mistakes null = not taken. */
interface SubacDraft { surahFrom: number | ''; surahTo: number | ''; mistakes: number | null }
interface SubacOut {
  juzFrom: number
  juzTo: number
  surahFrom: number | null
  surahTo: number | null
  mistakes: number
  points: number
  basePoints: number
}
interface SheetStudent {
  studentId: number
  fullName: string
  admissionNo: string
  gender: string
  attendance: 'present' | 'absent' | 'late' | 'excused' | null
  progress: Progress
  scheduled: boolean
  sabaq: EntryOut | null
  murajaca: EntryOut | null
  subac: Record<Slot, SubacOut | null>
}
interface Sheet {
  class: { id: number; name: string; level: string | null }
  date: string
  dayType: 'new' | 'exam' | 'off'
  editable: boolean
  students: SheetStudent[]
}
type Kind = 'sabaq' | 'murajaca'
interface RowState {
  sabaq: Draft
  murajaca: Draft
  /** What to do with each part on save. */
  change: Record<Kind, 'none' | 'save' | 'remove'>
  /** `slot` = the one shown where the teacher picks the time. */
  subac: Record<Slot, SubacDraft> & { slot: Slot }
}

const toDraft = (e: EntryOut): Draft => ({
  surahFrom: e.surahFrom ?? '',
  ayahFrom: e.ayahFrom ?? '',
  surahTo: e.surahTo ?? '',
  ayahTo: e.ayahTo ?? '',
  result: e.result,
  note: e.note ?? '',
  savedLines: e.surahFrom ? 0 : e.lines,
})

/** Subac starts where memorising starts (An-Naas) and, by default, ends with the surah of the last lesson. */
function subacDefault(s: SheetStudent, order: number[]): SubacDraft {
  const from = order[0] ?? ''
  const last = s.progress.lastSabaq?.surahTo
  const to = last && order.indexOf(last) >= 0 ? last : from
  return { surahFrom: from, surahTo: to, mistakes: null }
}

const freshRow = (s: SheetStudent, order: number[]): RowState => ({
  sabaq: s.sabaq ? toDraft(s.sabaq) : emptyDraft(s.progress.nextFrom),
  murajaca: s.murajaca ? toDraft(s.murajaca) : emptyDraft(),
  change: { sabaq: 'none', murajaca: 'none' },
  subac: { slot: s.subac.am ? 'pm' : 'am', am: subacDefault(s, order), pm: subacDefault(s, order) },
})

const isDirty = (r: RowState) => r.change.sabaq !== 'none' || r.change.murajaca !== 'none' || SLOTS.some((x) => r.subac[x].mistakes !== null)


/** The daily form: for each child the lesson, the revision and the subac together, with one Save for the class. */
export function DailySheet({ classId, groupId, config, canWrite }: { classId: string; groupId: string; config: HifdhConfig; canWrite: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const [day, setDay] = useState(todayISO())
  const sheet = useApi<Sheet>('/hifdh/sheet', { classId, date: day, groupId: groupId || undefined })
  const [rows, setRows] = useState<Record<number, RowState>>({})
  const [saving, setSaving] = useState(false)
  /** Every surah in memorisation order (An-Naas first), for the subac. */
  const surahOrder = useMemo(() => surahChoices(config.juzOrder, null).map((c) => c.surah), [config.juzOrder])

  useEffect(() => {
    if (sheet.data) setRows(Object.fromEntries(sheet.data.students.map((s) => [s.studentId, freshRow(s, surahOrder)])))
  }, [sheet.data, surahOrder])

  const dirty = useMemo(() => Object.values(rows).some(isDirty), [rows])
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const editable = (sheet.data?.editable ?? false) && canWrite
  const patch = (id: number, p: Partial<RowState>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }))
  const recorded =
    sheet.data?.students.filter((s) => {
      const r = rows[s.studentId]
      return r && r.change.sabaq !== 'remove' && (s.sabaq || (r.change.sabaq === 'save' && (r.sabaq.result || hasRange(r.sabaq))))
    }).length ?? 0

  /** Undefined = nothing to send. The server works out the lines (and a lesson's grade) itself. */
  function payload(d: Draft, kind: Kind, name: string) {
    const note = d.note.trim() || null
    if (d.result === 'not_done') return { result: 'not_done', note }
    if (hasRange(d)) {
      if (kind === 'murajaca' && !d.result) throw new Error(t('hif.needResult', { name }))
      return { result: d.result ?? undefined, note, surahFrom: d.surahFrom, ayahFrom: d.ayahFrom, surahTo: d.surahTo, ayahTo: d.ayahTo }
    }
    // Revision may be graded without saying where; an old tick keeps its lines.
    if (d.result && ((kind === 'murajaca' && !d.surahFrom) || d.savedLines)) return { result: d.result, note, quick: true, lines: d.savedLines }
    if (!d.result && !d.surahFrom) return undefined
    throw new Error(t('hif.needRange', { name }))
  }

  async function save() {
    if (!sheet.data) return
    const records: Record<string, unknown>[] = []
    try {
      for (const s of sheet.data.students) {
        const r = rows[s.studentId]
        if (!r || !isDirty(r)) continue
        const rec: Record<string, unknown> = { studentId: s.studentId }
        for (const kind of ['sabaq', 'murajaca'] as const) {
          if (r.change[kind] === 'remove') rec[kind] = null
          else if (r.change[kind] === 'save') rec[kind] = payload(r[kind], kind, s.fullName)
        }
        const subacs = SLOTS.filter((x) => r.subac[x].mistakes !== null).map((x) => ({ slot: x, ...r.subac[x] }))
        if (subacs.some((x) => !x.surahFrom || !x.surahTo)) throw new Error(t('sb.needSurahs', { name: s.fullName }))
        if (subacs.length) rec.subacs = subacs
        if (rec.sabaq !== undefined || rec.murajaca !== undefined || rec.subacs) records.push(rec)
      }
    } catch (e) {
      toast((e as Error).message, 'error')
      return
    }
    if (!records.length) return
    setSaving(true)
    try {
      await api.put('/hifdh/sheet', { classId: Number(classId), date: day, records })
      toast(t('hif.saved'))
      sheet.reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const dayTone = { new: 'green', exam: 'amber', off: 'gray' } as const

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input type="date" className="input w-auto" value={day} max={todayISO()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        {sheet.data && <Badge tone={dayTone[sheet.data.dayType]}>{t(`hif.day${sheet.data.dayType[0].toUpperCase()}${sheet.data.dayType.slice(1)}` as never)}</Badge>}
      </div>

      {sheet.data && !sheet.data.editable && (
        <Alert tone="amber" icon={<Lock className="mt-0.5 h-4 w-4 shrink-0" />}>
          {t('hif.locked', { n: config.teacherEditDays })}
        </Alert>
      )}

      {sheet.error ? (
        <ErrorState message={sheet.error.message} onRetry={sheet.reload} />
      ) : sheet.loading && !sheet.data ? (
        <Spinner />
      ) : sheet.data && !sheet.data.students.length ? (
        <Card><EmptyState title={t('hif.noStudents')} /></Card>
      ) : sheet.data ? (
        <div className="space-y-3">
          {sheet.data.students.map((s) => {
            const r = rows[s.studentId]
            return r ? <StudentForm key={s.studentId} s={s} r={r} config={config} surahOrder={surahOrder} disabled={!editable} patch={(p) => patch(s.studentId, p)} /> : null
          })}
        </div>
      ) : null}

      {sheet.data && editable && sheet.data.students.length > 0 && (
        <div className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur lg:left-64" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
          <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex flex-1 items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-sage-600" />
              <span className="tabular font-semibold text-charcoal-900">{t('hif.recorded', { n: recorded, total: sheet.data.students.length })}</span>
              {dirty && <span className="text-slate-500">· {t('att.unsaved')}</span>}
            </div>
            <Button size="lg" onClick={save} loading={saving} disabled={!dirty} icon={<Save className="h-4 w-4" />}>
              {t('hif.save')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function StudentForm({ s, r, config, surahOrder, disabled, patch }: { s: SheetStudent; r: RowState; config: HifdhConfig; surahOrder: number[]; disabled: boolean; patch: (p: Partial<RowState>) => void }) {
  const { t } = useT()
  const juzLabel = useJuzLabel()
  const p = s.progress
  const absent = s.attendance === 'absent' || s.attendance === 'excused'
  const lessonChoices = useMemo(() => surahChoices(config.juzOrder, p.level), [config.juzOrder, p.level])
  const allSurahs = useMemo(() => surahChoices(config.juzOrder, null), [config.juzOrder])

  const lines = draftLines(r.sabaq)
  const auto: Result | null = hasRange(r.sabaq) && lines ? gradeLines(lines, p.pace) : null
  const edit = (kind: Kind, d: Draft) => patch({ [kind]: d, change: { ...r.change, [kind]: 'save' } } as Partial<RowState>)
  const clear = (kind: Kind) =>
    patch({ [kind]: kind === 'sabaq' ? emptyDraft(p.nextFrom) : emptyDraft(), change: { ...r.change, [kind]: s[kind] ? 'remove' : 'none' } } as Partial<RowState>)
  const clearable = (kind: Kind) => !disabled && (r.change[kind] === 'save' || (!!s[kind] && r.change[kind] !== 'remove'))
  const subacLines: { label: TKey; slots: Slot[] }[] =
    config.subacMode === 'two'
      ? [{ label: 'wk.subacAm', slots: ['am'] }, { label: 'wk.subacPm', slots: ['pm'] }]
      : // One a day: it is kept as the morning's, unless an afternoon one was already taken that day.
        [{ label: 'hif.tab.subac', slots: config.subacMode === 'choice' || (s.subac.am && s.subac.pm) ? SLOTS : [s.subac.pm ? 'pm' : 'am'] }]
  const tapped = (cur: Result | null, x: Result) => (cur === x ? null : x)

  return (
    <div className={`card p-4 sm:p-5 ${absent ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Avatar student={s.studentId} name={s.fullName} size="sm" tone={s.gender === 'female' ? 'amber' : 'burgundy'} />
        <div className="min-w-0 flex-1">
          <Link to={`/hifdh/student/${s.studentId}`} className="block truncate text-sm font-semibold text-charcoal-900 hover:text-burgundy-800">{s.fullName}</Link>
          <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-500">
            <span>{p.level?.name ?? juzLabel(p.position.quranJuz)}</span>
            <span>· {paceText(t, p.pace)}</span>
            {p.average !== null && <span>· {averageText(t, p.average)}</span>}
            {p.lastSabaq && <span>· {t('hif.lastSabaq')}: {rangeText(p.lastSabaq)}</span>}
          </div>
        </div>
        {absent ? <Badge tone="red">{t('hif.absentToday')}</Badge> : !s.scheduled ? <Badge tone="gray">{t('hq.notScheduled')}</Badge> : null}
        {p.hasPlan && <StatusBadge status={p.status} />}
      </div>

      {!absent && (
        <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
          <FormRow label={t('hif.sabaqShort')} onClear={clearable('sabaq') ? () => clear('sabaq') : undefined}>
            {r.sabaq.result !== 'not_done' && (
              // Changing the ayahs always goes back to the automatic grade.
              <RangePicker label={t('hif.sabaqShort')} draft={r.sabaq} choices={lessonChoices} disabled={disabled} onChange={(d) => edit('sabaq', { ...d, result: null })} />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <ResultChips
                value={r.sabaq.result ?? auto}
                disabled={disabled}
                onChange={(x) => edit('sabaq', { ...r.sabaq, result: x === auto ? null : tapped(r.sabaq.result, x) })}
              />
              {lines > 0 && r.sabaq.result !== 'not_done' && (
                <span className="text-sm text-slate-600">
                  <strong className="tabular text-charcoal-900">{t('hif.nLines', { n: lines })}</strong> · {t('hif.asked', { a: p.pace.min === p.pace.max ? p.pace.min : `${p.pace.min}–${p.pace.max}` })}
                </span>
              )}
            </div>
          </FormRow>

          <FormRow label={t('hif.murajaca')} onClear={clearable('murajaca') ? () => clear('murajaca') : undefined}>
            {r.murajaca.result !== 'not_done' && (
              <RangePicker label={t('hif.murajaca')} draft={r.murajaca} choices={allSurahs} disabled={disabled} onChange={(d) => edit('murajaca', d)} />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <ResultChips value={r.murajaca.result} disabled={disabled} onChange={(x) => edit('murajaca', { ...r.murajaca, result: tapped(r.murajaca.result, x) })} />
              {draftLines(r.murajaca) > 0 && r.murajaca.result !== 'not_done' && (
                <span className="tabular text-sm font-bold text-charcoal-900">{t('hif.nLines', { n: draftLines(r.murajaca) })}</span>
              )}
            </div>
          </FormRow>

          {subacLines.map((l) => {
            const typed = l.slots.filter((x) => r.subac[x].mistakes !== null)
            const clearSubac = () => patch({ subac: { ...r.subac, ...Object.fromEntries(typed.map((x) => [x, { ...r.subac[x], mistakes: null }])) } })
            return (
              <FormRow key={l.label} label={t(l.label)} onClear={typed.length ? clearSubac : undefined}>
                <SubacFields s={s} slots={l.slots} pick={config.subacMode === 'choice'} value={r.subac} order={surahOrder} disabled={disabled} onChange={(subac) => patch({ subac })} />
              </FormRow>
            )
          })}
        </div>
      )}
    </div>
  )
}

/**
 * The subac of the day. Recorded ones are shown as they are; only one not taken yet asks for anything.
 * `slots` = the ones this line is about; with `pick` the teacher chooses which of them is being entered.
 */
function SubacFields({ s, slots, pick, value, order, disabled, onChange }: { s: SheetStudent; slots: Slot[]; pick: boolean; value: RowState['subac']; order: number[]; disabled: boolean; onChange: (v: RowState['subac']) => void }) {
  const { t } = useT()
  const juzLabel = useJuzLabel()
  const done = SLOTS.filter((x) => slots.includes(x) && s.subac[x])
  const open = slots.filter((x) => !s.subac[x])
  const slot = pick && open.includes(value.slot) ? value.slot : open[0]
  const draft = slot && value[slot]
  const set = (p: Partial<SubacDraft>) => onChange({ ...value, [slot!]: { ...draft, ...p } })
  const step = 'flex h-10 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-charcoal-900 hover:border-slate-300 disabled:opacity-40'
  return (
    <div className="flex flex-wrap items-center gap-2">
      {done.map((x) => {
        const d = s.subac[x]!
        return (
          <Badge key={x} tone={d.mistakes ? 'amber' : 'green'}>
            {pick || done.length > 1 ? `${t(`sb.slot.${x}`)} · ` : ''}{subacRangeText(d, juzLabel)}: {d.points}/{d.basePoints} · {d.mistakes ? t('sb.mistakesN', { n: d.mistakes }) : t('sb.noMistakes')}
          </Badge>
        )
      })}
      {!disabled && draft && (
        <>
          {pick && (
            <select className="input w-auto py-2 text-sm" aria-label={t('sb.slot')} value={slot} onChange={(e) => onChange({ ...value, slot: e.target.value as Slot })}>
              {open.map((x) => <option key={x} value={x}>{t(`sb.slot.${x}`)}</option>)}
            </select>
          )}
          <SubacSurahs compact order={order} from={draft.surahFrom} to={draft.surahTo} onChange={(v) => set({ surahFrom: v.from, surahTo: v.to })} />
          {draft.mistakes === null ? (
            <Button variant="secondary" size="sm" onClick={() => set({ mistakes: 0 })}>{t('sb.enter')}</Button>
          ) : (
            <>
              <button type="button" className={step} aria-label={t('sb.minus')} disabled={!draft.mistakes} onClick={() => set({ mistakes: draft.mistakes! - 1 })}><Minus className="h-4 w-4" /></button>
              <span className="tabular min-w-[4.5rem] text-center text-sm font-bold text-charcoal-900" aria-live="polite">{t('sb.mistakesN', { n: draft.mistakes })}</span>
              <button type="button" className={step} aria-label={t('sb.plus')} disabled={draft.mistakes >= 100} onClick={() => set({ mistakes: draft.mistakes! + 1 })}><Plus className="h-4 w-4" /></button>
            </>
          )}
        </>
      )}
      {disabled && !done.length && <span className="text-sm text-slate-400">—</span>}
    </div>
  )
}
