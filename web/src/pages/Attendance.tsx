import { CheckCheck, CheckCircle2, ClipboardCheck, Clock3, Info, Lock, MessageSquarePlus, Save, XCircle, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Avatar, Button, Card, EmptyState, ErrorState, PageHeader, Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { todayISO } from '../lib/format'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { STATUS_COLORS } from '../lib/colors'

type Status = 'present' | 'absent' | 'late' | 'excused'
interface SheetRow {
  student_id: number
  full_name: string
  admission_no: string
  gender: string
  status: Status | null
  note: string | null
  marked_by_name: string | null
}
interface Sheet {
  class: { id: number; name: string; level: string | null }
  date: string
  isWorkingDay: boolean
  editable: boolean
  students: SheetRow[]
}

const STATUS_META: { key: Status; icon: LucideIcon; short: string }[] = [
  { key: 'present', icon: CheckCircle2, short: 'P' },
  { key: 'late', icon: Clock3, short: 'L' },
  { key: 'absent', icon: XCircle, short: 'A' },
  { key: 'excused', icon: Info, short: 'E' },
]

export default function Attendance() {
  const { t } = useT()
  const { app, can } = useAuth()
  const canWrite = can('attendance.write')
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const classes = useApi<{ id: number; name: string; student_count: number; marked_today: number }[]>('/classes')
  const classId = params.get('classId') ?? ''
  const [day, setDay] = useState(params.get('date') ?? todayISO())
  const sheet = useApi<Sheet>(classId ? '/attendance/sheet' : null, { classId, date: day })
  const [marks, setMarks] = useState<Record<number, { status: Status | null; note: string }>>({})
  const [noteOpen, setNoteOpen] = useState<Record<number, boolean>>({})
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  // Default to the first class once loaded.
  useEffect(() => {
    if (!classId && classes.data?.length) setParams({ classId: String(classes.data[0].id) }, { replace: true })
  }, [classId, classes.data, setParams])

  useEffect(() => {
    if (!sheet.data) return
    setMarks(Object.fromEntries(sheet.data.students.map((s) => [s.student_id, { status: s.status, note: s.note ?? '' }])))
    setNoteOpen(Object.fromEntries(sheet.data.students.filter((s) => s.note).map((s) => [s.student_id, true])))
    setDirty(false)
  }, [sheet.data])

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 }
    for (const m of Object.values(marks)) {
      if (m.status) c[m.status]++
      else c.unmarked++
    }
    return c
  }, [marks])

  const editable = sheet.data?.editable ?? false

  function mark(id: number, status: Status) {
    if (!editable) return
    setMarks((m) => ({ ...m, [id]: { ...m[id], status } }))
    setDirty(true)
  }

  function markAll() {
    setMarks((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, status: v.status ?? 'present' }])))
    setDirty(true)
  }

  async function save() {
    const records = Object.entries(marks)
      .filter(([, v]) => v.status)
      .map(([k, v]) => ({ studentId: Number(k), status: v.status, note: v.note.trim() || null }))
    if (!records.length) return
    setSaving(true)
    try {
      await api.put('/attendance/sheet', { classId: Number(classId), date: day, records })
      toast(counts.unmarked ? `${t('att.saved')} · ${t('att.incomplete', { n: counts.unmarked })}` : t('att.saved'))
      setDirty(false)
      sheet.reload()
      classes.reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  function switchClass(id: number) {
    if (dirty && !window.confirm(t('att.unsaved'))) return
    setParams({ classId: String(id) })
  }

  const marked = sheet.data ? sheet.data.students.length - counts.unmarked : 0

  return (
    <div className="pb-28">
      <PageHeader
        icon={<ClipboardCheck className="h-5 w-5" />}
        title={t('att.title')}
        subtitle={t('att.subtitle')}
        actions={
          <input
            type="date"
            className="input w-auto"
            value={day}
            max={todayISO()}
            onChange={(e) => {
              setDay(e.target.value)
              setParams({ classId, date: e.target.value })
            }}
          />
        }
      />

      {classes.error ? (
        <ErrorState message={classes.error.message} onRetry={classes.reload} />
      ) : !classes.data ? (
        <Spinner />
      ) : !classes.data.length ? (
        <Card><EmptyState title={t('dash.teacher.noClasses')} /></Card>
      ) : (
        <>
          {/* Class tabs */}
          <div className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
            {classes.data.map((c) => {
              const active = String(c.id) === classId
              const done = c.student_count > 0 && c.marked_today >= c.student_count
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => switchClass(c.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                    active ? 'border-burgundy-800 bg-burgundy-800 text-white shadow-sm' : 'border-slate-200 bg-white text-charcoal-800 hover:border-burgundy-300'
                  }`}
                >
                  {done && <CheckCircle2 className={`h-4 w-4 ${active ? 'text-amberGold-300' : 'text-sage-500'}`} />}
                  {c.name}
                  <span className={`rounded-md px-1.5 text-[11px] ${active ? 'bg-white/15' : 'bg-slate-100 text-slate-500'}`}>{c.student_count}</span>
                </button>
              )
            })}
          </div>

          {sheet.error ? (
            <ErrorState message={sheet.error.message} onRetry={sheet.reload} />
          ) : sheet.loading && !sheet.data ? (
            <Spinner />
          ) : sheet.data ? (
            <div className="space-y-4">
              {!sheet.data.editable && (
                <Alert tone="amber" icon={<Lock className="mt-0.5 h-4 w-4 shrink-0" />}>
                  {canWrite ? t('att.locked', { n: app?.teacherAttendanceEditDays ?? 7 }) : t('perm.viewOnly')}
                </Alert>
              )}
              {!sheet.data.isWorkingDay && <Alert tone="blue">{t('att.notWorking')}</Alert>}

              {/* Summary chips */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {STATUS_META.map((m) => (
                  <div key={m.key} className="card flex items-center gap-2.5 px-4 py-3">
                    <m.icon className="h-5 w-5" style={{ color: STATUS_COLORS[m.key] }} />
                    <div>
                      <div className="tabular text-lg font-bold leading-none text-charcoal-900">{counts[m.key]}</div>
                      <div className="text-[11px] text-slate-500">{t(`att.${m.key}`)}</div>
                    </div>
                  </div>
                ))}
                <div className="card col-span-2 flex items-center gap-2.5 px-4 py-3 sm:col-span-1">
                  <span className="h-5 w-5 rounded-full border-2 border-dashed border-slate-300" />
                  <div>
                    <div className="tabular text-lg font-bold leading-none text-charcoal-900">{counts.unmarked}</div>
                    <div className="text-[11px] text-slate-500">{t('att.unmarked')}</div>
                  </div>
                </div>
              </div>

              <Card
                padded={false}
                title={sheet.data.class.name}
                subtitle={sheet.data.class.level ?? undefined}
                actions={
                  editable && sheet.data.students.length ? (
                    <Button size="sm" variant="secondary" icon={<CheckCheck className="h-4 w-4" />} onClick={markAll}>
                      {t('att.markAll')}
                    </Button>
                  ) : undefined
                }
              >
                {!sheet.data.students.length ? (
                  <EmptyState title={t('att.noStudents')} />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {sheet.data.students.map((s, i) => {
                      const m = marks[s.student_id] ?? { status: null, note: '' }
                      return (
                        <li key={s.student_id} className="px-4 py-3 sm:px-5">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <span className="tabular w-5 text-right text-xs text-slate-400">{i + 1}</span>
                              <Avatar student={s.student_id} name={s.full_name} size="sm" tone={s.gender === 'female' ? 'amber' : 'burgundy'} />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-semibold text-charcoal-900">{s.full_name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {s.admission_no}
                                  {s.marked_by_name && ` · ${t('att.markedBy', { name: s.marked_by_name })}`}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 pl-8 sm:pl-0">
                              {STATUS_META.map((sm) => {
                                const on = m.status === sm.key
                                return (
                                  <button
                                    key={sm.key}
                                    type="button"
                                    disabled={!editable}
                                    onClick={() => mark(s.student_id, sm.key)}
                                    aria-pressed={on}
                                    title={t(`att.${sm.key}`)}
                                    className={`flex h-10 min-w-[2.75rem] items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition disabled:cursor-not-allowed sm:min-w-[5.5rem] ${
                                      on ? 'border-transparent text-white shadow-sm' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-charcoal-900'
                                    }`}
                                    style={on ? { background: STATUS_COLORS[sm.key] } : undefined}
                                  >
                                    <sm.icon className="h-4 w-4" />
                                    <span className="hidden sm:inline">{t(`att.${sm.key}`)}</span>
                                    <span className="sm:hidden">{sm.short}</span>
                                  </button>
                                )
                              })}
                              <button
                                type="button"
                                disabled={!editable}
                                onClick={() => setNoteOpen((n) => ({ ...n, [s.student_id]: !n[s.student_id] }))}
                                className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${m.note ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-400 hover:text-charcoal-900'}`}
                                title={t('common.notes')}
                                aria-label={t('common.notes')}
                              >
                                <MessageSquarePlus className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                          {noteOpen[s.student_id] && (
                            <input
                              className="input mt-2.5 sm:ml-[4.25rem] sm:w-[calc(100%-4.25rem)]"
                              placeholder={t('att.addNote')}
                              value={m.note}
                              disabled={!editable}
                              maxLength={255}
                              onChange={(e) => {
                                setMarks((x) => ({ ...x, [s.student_id]: { ...m, note: e.target.value } }))
                                setDirty(true)
                              }}
                            />
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Card>
            </div>
          ) : null}
        </>
      )}

      {/* Sticky save bar */}
      {sheet.data && editable && sheet.data.students.length > 0 && (
        <div className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur lg:left-64" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
          <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex-1 text-sm">
              <span className="tabular font-semibold text-charcoal-900">
                {marked}/{sheet.data.students.length}
              </span>{' '}
              <span className="text-slate-500">{dirty ? `· ${t('att.unsaved')}` : ''}</span>
            </div>
            <Button size="lg" onClick={save} loading={saving} disabled={!marked} icon={<Save className="h-4 w-4" />}>
              {t('att.save')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
