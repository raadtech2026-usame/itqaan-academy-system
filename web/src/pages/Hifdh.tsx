import { BookOpenCheck, Check, CheckCircle2, ClipboardList, Lock, Mic, Plus, Save, Trophy, Users, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Spinner, Tabs } from '../components/ui'
import { Board } from '../components/hifdh/Board'
import { emptyDraft, EntryEditor, type Draft } from '../components/hifdh/EntryEditor'
import { Exams } from '../components/hifdh/Exams'
import { GroupChips } from '../components/hifdh/GroupChips'
import { Groups } from '../components/hifdh/Groups'
import { Levels } from '../components/hifdh/Levels'
import { Scoring } from '../components/hifdh/Scoring'
import { Subac } from '../components/hifdh/Subac'
import { Weekly } from '../components/hifdh/Weekly'
import { PaceTable } from '../components/hifdh/PaceTable'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { todayISO } from '../lib/format'
import { paceText, rangeText, StatusBadge, useJuzLabel, type EntryOut, type HifdhConfig, type Progress } from '../lib/hifdh'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'

type Tab = 'daily' | 'groups' | 'board' | 'week' | 'exams' | 'subac' | 'pace'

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
}
interface Sheet {
  class: { id: number; name: string; level: string | null }
  date: string
  dayType: 'new' | 'exam' | 'off'
  editable: boolean
  students: SheetStudent[]
}

interface RowState {
  sabaq: Draft
  murajaca: Draft
  showMurajaca: boolean
  /** Show the full surah/ayah editor instead of the quick ✓/✗ buttons. */
  detail: boolean
  dirtySabaq: boolean
  dirtyMurajaca: boolean
  clearSabaq: boolean
  clearMurajaca: boolean
}

const toDraft = (e: EntryOut): Draft => ({
  surahFrom: e.surahFrom ?? '',
  ayahFrom: e.ayahFrom ? String(e.ayahFrom) : '',
  surahTo: e.surahTo ?? '',
  ayahTo: e.ayahTo ? String(e.ayahTo) : '',
  lines: e.lines ? String(e.lines) : '',
  result: e.result,
  note: e.note ?? '',
  quick: !e.surahFrom,
})

const initialRow = (s: SheetStudent): RowState => ({
  sabaq: s.sabaq ? toDraft(s.sabaq) : emptyDraft(s.progress.nextFrom),
  murajaca: s.murajaca ? toDraft(s.murajaca) : emptyDraft(s.progress.lastSabaq ? { surah: s.progress.lastSabaq.surahFrom, ayah: s.progress.lastSabaq.ayahFrom } : null),
  showMurajaca: !!s.murajaca?.surahFrom,
  detail: !!s.sabaq?.surahFrom || !!s.murajaca?.surahFrom,
  dirtySabaq: false,
  dirtyMurajaca: false,
  clearSabaq: false,
  clearMurajaca: false,
})

export default function Hifdh() {
  const { t } = useT()
  const { can } = useAuth()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'daily'
  const classes = useApi<{ id: number; name: string; student_count: number; hifdh_enabled: boolean }[]>('/classes')
  const config = useApi<HifdhConfig>('/hifdh/config')
  // Only Qur'an classes (Xanaano / Higgaad are kept out of this section).
  const hifdhClasses = classes.data?.filter((c) => c.hifdh_enabled)
  const classId = params.get('classId') ?? ''
  const groupId = params.get('groupId') ?? ''

  useEffect(() => {
    if (!classId && hifdhClasses?.length) {
      const next = new URLSearchParams(params)
      next.set('classId', String(hifdhClasses[0].id))
      setParams(next, { replace: true })
    }
  }, [classId, hifdhClasses, params, setParams])

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    next.set(k, v)
    setParams(next)
  }

  const tabs: { value: Tab; label: string; icon: ReactNode }[] = [
    { value: 'daily', label: t('hif.tab.daily'), icon: <ClipboardList className="h-4 w-4" /> },
    { value: 'groups', label: t('hif.tab.groups'), icon: <Users className="h-4 w-4" /> },
    { value: 'board', label: t('hif.tab.board'), icon: <BookOpenCheck className="h-4 w-4" /> },
    { value: 'week', label: t('hif.tab.week'), icon: <ClipboardList className="h-4 w-4" /> },
    { value: 'exams', label: t('hif.tab.exams'), icon: <Trophy className="h-4 w-4" /> },
    { value: 'subac', label: t('hif.tab.subac'), icon: <Mic className="h-4 w-4" /> },
    { value: 'pace', label: t('hif.tab.pace'), icon: <ClipboardList className="h-4 w-4" /> },
  ]

  const needsClass = tab !== 'pace'

  return (
    <div className="pb-28">
      <PageHeader icon={<BookOpenCheck className="h-5 w-5" />} title={t('hif.title')} subtitle={t('hif.subtitle')} />
      <Tabs value={tab} onChange={(v) => setParam('tab', v)} tabs={tabs} />

      {config.error ? (
        <ErrorState message={config.error.message} onRetry={config.reload} />
      ) : !config.data || !hifdhClasses ? (
        <Spinner />
      ) : tab === 'pace' ? (
        <div className="space-y-6">
          <Levels canManage={config.data.canManage} />
          <Scoring config={config.data} onSaved={config.reload} />
          <PaceTable config={config.data} onSaved={config.reload} />
        </div>
      ) : !hifdhClasses.length ? (
        <Card><EmptyState title={t('dash.teacher.noClasses')} /></Card>
      ) : (
        <>
          <div className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
            {hifdhClasses.map((c) => {
              const active = String(c.id) === classId
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    const next = new URLSearchParams(params)
                    next.set('classId', String(c.id))
                    next.delete('groupId')
                    setParams(next)
                  }}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                    active ? 'border-burgundy-800 bg-burgundy-800 text-white shadow-sm' : 'border-slate-200 bg-white text-charcoal-800 hover:border-burgundy-300'
                  }`}
                >
                  {c.name}
                  <span className={`rounded-md px-1.5 text-[11px] ${active ? 'bg-white/15' : 'bg-slate-100 text-slate-500'}`}>{c.student_count}</span>
                </button>
              )
            })}
          </div>
          {classId && (tab === 'daily' || tab === 'board' || tab === 'subac' || tab === 'week') && (
            <div className="mb-4">
              <GroupChips classId={classId} value={groupId} includeNone={tab !== 'subac'} onChange={(v) => { const next = new URLSearchParams(params); if (v) next.set('groupId', v); else next.delete('groupId'); setParams(next) }} />
            </div>
          )}
          {needsClass && classId && tab === 'daily' && <DailySheet classId={classId} groupId={groupId} config={config.data} canWrite={can('hifdh.write')} />}
          {tab === 'groups' && classId && <Groups classId={classId} canWrite={can('hifdh.write')} />}
          {tab === 'board' && classId && <Board classId={classId} groupId={groupId} />}
          {tab === 'week' && classId && <Weekly classId={classId} groupId={groupId} />}
          {tab === 'subac' && classId && <Subac classId={classId} groupId={groupId} canWrite={can('hifdh.write')} />}
          {tab === 'exams' && classId && <Exams classId={classId} config={config.data} canWrite={can('hifdh.write')} />}
        </>
      )}
    </div>
  )
}

// ───────────────────────── Daily sheet ─────────────────────────

function DailySheet({ classId, groupId, config, canWrite }: { classId: string; groupId: string; config: HifdhConfig; canWrite: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const juzLabel = useJuzLabel()
  const [day, setDay] = useState(todayISO())
  const sheet = useApi<Sheet>('/hifdh/sheet', { classId, date: day, groupId: groupId || undefined })
  const [rows, setRows] = useState<Record<number, RowState>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!sheet.data) return
    setRows(Object.fromEntries(sheet.data.students.map((s) => [s.studentId, initialRow(s)])))
  }, [sheet.data])

  const dirty = useMemo(() => Object.values(rows).some((r) => r.dirtySabaq || r.dirtyMurajaca), [rows])
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const editable = (sheet.data?.editable ?? false) && canWrite

  function patch(id: number, p: Partial<RowState>) {
    setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }))
  }

  const quickSabaq = (id: number, lines: number, ok: boolean) =>
    patch(id, { sabaq: { ...emptyDraft(), result: ok ? 'excellent' : 'not_done', lines: ok ? String(lines) : '', quick: true }, dirtySabaq: true, clearSabaq: false })
  const quickMurajaca = (id: number, ok: boolean) =>
    patch(id, { murajaca: { ...emptyDraft(), result: ok ? 'excellent' : 'not_done', lines: '0', quick: true }, dirtyMurajaca: true, clearMurajaca: false })
  function markAll() {
    if (!sheet.data) return
    for (const s of sheet.data.students) {
      const absent = s.attendance === 'absent' || s.attendance === 'excused'
      if (absent || !s.scheduled || !s.progress.quota || rows[s.studentId]?.sabaq.result) continue
      quickSabaq(s.studentId, s.progress.quota, true)
    }
  }

  const recorded = Object.values(rows).filter((r) => r.sabaq.result && !r.clearSabaq).length

  function payloadEntry(d: Draft, kind: 'sabaq' | 'murajaca', name: string) {
    if (!d.result) return undefined
    const base = { result: d.result, note: d.note.trim() || null, lines: Number(d.lines || 0) }
    if (d.result === 'not_done') return base
    if (d.quick) return { ...base, quick: true }
    if (!d.surahFrom || !d.surahTo || !d.ayahFrom || !d.ayahTo) throw new Error(t('hif.needRange', { name }))
    if (kind === 'sabaq' && !base.lines) throw new Error(t('hif.needLines', { name }))
    return { ...base, surahFrom: d.surahFrom, ayahFrom: Number(d.ayahFrom), surahTo: d.surahTo, ayahTo: Number(d.ayahTo) }
  }

  async function save() {
    if (!sheet.data) return
    const records: Record<string, unknown>[] = []
    try {
      for (const s of sheet.data.students) {
        const r = rows[s.studentId]
        if (!r || !(r.dirtySabaq || r.dirtyMurajaca)) continue
        const rec: Record<string, unknown> = { studentId: s.studentId }
        if (r.dirtySabaq) rec.sabaq = r.clearSabaq ? null : (payloadEntry(r.sabaq, 'sabaq', s.fullName) ?? undefined)
        if (r.dirtyMurajaca) rec.murajaca = r.clearMurajaca ? null : (payloadEntry(r.murajaca, 'murajaca', s.fullName) ?? undefined)
        if (rec.sabaq !== undefined || rec.murajaca !== undefined) records.push(rec)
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
        {editable && sheet.data?.students.some((x) => x.progress.quota) && (
          <Button variant="secondary" size="sm" icon={<Check className="h-4 w-4" />} onClick={markAll}>{t('hq.markAll')}</Button>
        )}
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
          {sheet.data.students.map((s, i) => {
            const r = rows[s.studentId]
            if (!r) return null
            const p = s.progress
            const absent = s.attendance === 'absent' || s.attendance === 'excused'
            return (
              <div key={s.studentId} className={`card p-4 sm:p-5 ${absent ? 'opacity-70' : ''}`}>
                <div className="flex flex-wrap items-start gap-3">
                  <span className="tabular w-5 pt-2 text-right text-xs text-slate-400">{i + 1}</span>
                  <Avatar name={s.fullName} size="sm" tone={s.gender === 'female' ? 'amber' : 'burgundy'} />
                  <div className="min-w-0 flex-1">
                    <Link to={`/hifdh/student/${s.studentId}`} className="block truncate text-sm font-semibold text-charcoal-900 hover:text-burgundy-800">
                      {s.fullName}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>{s.admissionNo}</span>
                      {(
                        <>
                          <span>{juzLabel(p.position.quranJuz)}</span>
                          <span>{t('hif.target')}: {paceText(t, p.pace)}</span>
                        </>
                      )}
                      {p.lastSabaq && (
                        <span>
                          {t('hif.lastSabaq')}: {rangeText(p.lastSabaq)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {absent && <Badge tone="red">{t('hif.absentToday')}</Badge>}
                    {!absent && !s.attendance && <Badge tone="gray">{t('hif.noAttendance')}</Badge>}
                    {p.hasPlan && <StatusBadge status={p.status} />}
                  </div>
                </div>

                {absent ? null : (
                  <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
                    {p.quota && !r.detail ? (
                      <QuickRow
                        quota={p.quota}
                        scheduled={s.scheduled}
                        disabled={!editable}
                        sabaq={r.sabaq}
                        murajaca={r.murajaca}
                        onSabaq={(ok) => quickSabaq(s.studentId, p.quota!, ok)}
                        onMurajaca={(ok) => quickMurajaca(s.studentId, ok)}
                        onDetail={() => patch(s.studentId, { detail: true, sabaq: r.sabaq.quick ? emptyDraft(p.nextFrom) : r.sabaq, dirtySabaq: r.sabaq.quick ? false : r.dirtySabaq })}
                        onClear={() => patch(s.studentId, { sabaq: emptyDraft(p.nextFrom), murajaca: emptyDraft(), dirtySabaq: !!s.sabaq, clearSabaq: !!s.sabaq, dirtyMurajaca: !!s.murajaca, clearMurajaca: !!s.murajaca })}
                        hasRecord={!!(r.sabaq.result || r.murajaca.result)}
                      />
                    ) : (
                      <>
                        <EntryEditor
                          kind="sabaq"
                          draft={r.sabaq}
                          disabled={!editable}
                          targetHint={String(p.pace.min)}
                          onChange={(d) => patch(s.studentId, { sabaq: d, dirtySabaq: true, clearSabaq: false })}
                          onClear={
                            s.sabaq || r.sabaq.result
                              ? () => patch(s.studentId, { sabaq: emptyDraft(p.nextFrom), dirtySabaq: !!s.sabaq, clearSabaq: !!s.sabaq })
                              : undefined
                          }
                        />
                        {r.showMurajaca ? (
                          <EntryEditor
                            kind="murajaca"
                            draft={r.murajaca}
                            disabled={!editable}
                            onChange={(d) => patch(s.studentId, { murajaca: d, dirtyMurajaca: true, clearMurajaca: false })}
                            onClear={() =>
                              patch(s.studentId, { murajaca: emptyDraft(), showMurajaca: false, dirtyMurajaca: !!s.murajaca, clearMurajaca: !!s.murajaca })
                            }
                          />
                        ) : (
                          editable && (
                            <button
                              type="button"
                              onClick={() => patch(s.studentId, { showMurajaca: true })}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-burgundy-800 hover:underline"
                            >
                              <Plus className="h-3.5 w-3.5" /> {t('hif.murajaca')}
                            </button>
                          )
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )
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

/** Quick ✓ / ✗ for a child who has a quota (group / level / personal): one tap each for cashar and revision. */
function QuickRow({
  quota,
  scheduled,
  disabled,
  sabaq,
  murajaca,
  onSabaq,
  onMurajaca,
  onDetail,
  onClear,
  hasRecord,
}: {
  quota: number
  scheduled: boolean
  disabled: boolean
  sabaq: Draft
  murajaca: Draft
  onSabaq: (ok: boolean) => void
  onMurajaca: (ok: boolean) => void
  onDetail: () => void
  onClear: () => void
  hasRecord: boolean
}) {
  const { t } = useT()
  const btn = (on: boolean, tone: 'ok' | 'no') =>
    `inline-flex h-10 items-center gap-1.5 rounded-xl border px-4 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
      on
        ? tone === 'ok'
          ? 'border-transparent bg-sage-600 text-white shadow-sm'
          : 'border-transparent bg-red-600 text-white shadow-sm'
        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
    }`
  const sOk = sabaq.result === 'good' || sabaq.result === 'excellent' || sabaq.result === 'weak'
  const sNo = sabaq.result === 'not_done'
  const mOk = !!murajaca.result && murajaca.result !== 'not_done'
  const mNo = murajaca.result === 'not_done'
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[8rem] text-[11px] font-bold uppercase tracking-wider text-burgundy-800">
          {t('hif.sabaq')}
          <div className="mt-0.5 text-[11px] font-semibold normal-case tracking-normal text-slate-500">{t('hq.quotaToday', { n: quota })}</div>
        </div>
        <button type="button" disabled={disabled} className={btn(sOk, 'ok')} onClick={() => onSabaq(true)}>
          <Check className="h-4 w-4" /> {t('hq.done')}{sOk && sabaq.lines ? ` · ${sabaq.lines}` : ''}
        </button>
        <button type="button" disabled={disabled} className={btn(sNo, 'no')} onClick={() => onSabaq(false)}>
          <X className="h-4 w-4" /> {t('hq.missed')}
        </button>
        {!scheduled && <Badge tone="gray">{t('hq.notScheduled')}</Badge>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[8rem] text-[11px] font-bold uppercase tracking-wider text-burgundy-800">{t('hif.murajaca')}</div>
        <button type="button" disabled={disabled} className={btn(mOk, 'ok')} onClick={() => onMurajaca(true)}>
          <Check className="h-4 w-4" /> {t('hq.done')}
        </button>
        <button type="button" disabled={disabled} className={btn(mNo, 'no')} onClick={() => onMurajaca(false)}>
          <X className="h-4 w-4" /> {t('hq.missed')}
        </button>
      </div>
      {!disabled && (
        <div className="flex gap-4">
          <button type="button" onClick={onDetail} className="text-xs font-semibold text-burgundy-800 hover:underline">{t('hq.details')}</button>
          {hasRecord && <button type="button" onClick={onClear} className="text-xs font-semibold text-slate-500 hover:underline">{t('common.delete')}</button>}
        </div>
      )}
    </div>
  )
}
