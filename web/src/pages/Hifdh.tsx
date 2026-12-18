import { BookOpenCheck, CheckCircle2, ClipboardList, Lock, Plus, Save, Trophy } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Spinner, Tabs } from '../components/ui'
import { Board } from '../components/hifdh/Board'
import { emptyDraft, EntryEditor, type Draft } from '../components/hifdh/EntryEditor'
import { Exams } from '../components/hifdh/Exams'
import { PaceTable } from '../components/hifdh/PaceTable'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { todayISO } from '../lib/format'
import { paceText, rangeText, StatusBadge, useJuzLabel, type EntryOut, type HifdhConfig, type Progress } from '../lib/hifdh'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'

type Tab = 'daily' | 'board' | 'exams' | 'pace'

interface SheetStudent {
  studentId: number
  fullName: string
  admissionNo: string
  gender: string
  attendance: 'present' | 'absent' | 'late' | 'excused' | null
  progress: Progress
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
})

const initialRow = (s: SheetStudent): RowState => ({
  sabaq: s.sabaq ? toDraft(s.sabaq) : emptyDraft(s.progress.nextFrom),
  murajaca: s.murajaca ? toDraft(s.murajaca) : emptyDraft(s.progress.lastSabaq ? { surah: s.progress.lastSabaq.surahFrom, ayah: s.progress.lastSabaq.ayahFrom } : null),
  showMurajaca: !!s.murajaca,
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
    { value: 'board', label: t('hif.tab.board'), icon: <BookOpenCheck className="h-4 w-4" /> },
    { value: 'exams', label: t('hif.tab.exams'), icon: <Trophy className="h-4 w-4" /> },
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
        <PaceTable config={config.data} onSaved={config.reload} />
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
                  onClick={() => setParam('classId', String(c.id))}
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
          {needsClass && classId && tab === 'daily' && <DailySheet classId={classId} config={config.data} canWrite={can('hifdh.write')} />}
          {tab === 'board' && classId && <Board classId={classId} />}
          {tab === 'exams' && classId && <Exams classId={classId} config={config.data} canWrite={can('hifdh.write')} />}
        </>
      )}
    </div>
  )
}

// ───────────────────────── Daily sheet ─────────────────────────

function DailySheet({ classId, config, canWrite }: { classId: string; config: HifdhConfig; canWrite: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const juzLabel = useJuzLabel()
  const [day, setDay] = useState(todayISO())
  const sheet = useApi<Sheet>('/hifdh/sheet', { classId, date: day })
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

  const recorded = Object.values(rows).filter((r) => r.sabaq.result && !r.clearSabaq).length

  function payloadEntry(d: Draft, kind: 'sabaq' | 'murajaca', name: string) {
    if (!d.result) return undefined
    const base = { result: d.result, note: d.note.trim() || null, lines: Number(d.lines || 0) }
    if (d.result === 'not_done') return base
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
