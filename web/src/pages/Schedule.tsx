import { BookOpen, BookOpenCheck, CalendarClock, Circle, Gamepad2, Moon, Pencil, Plus, Printer, Save, Star, Trash2, Utensils, type LucideIcon } from 'lucide-react'
import { isApp } from '../lib/app'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SCHEDULE_KINDS, scheduleProblem, slotMinutes, timeToMinutes, type ScheduleKind } from '@shared/schedule'
import { Alert, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Spinner, type Tone } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { brand, logoUrl } from '../lib/brand'
import { useApi } from '../lib/hooks'
import { useT, type TKey } from '../lib/i18n'
import { useToast } from '../lib/toast'

interface Slot {
  id?: number
  startTime: string
  endTime: string
  title: string
  titleEn: string | null
  kind: ScheduleKind
  note: string | null
}
interface ClassSchedule {
  class: { id: number; name: string; level: string | null }
  canEdit: boolean
  slots: Slot[]
}

const KIND_META: Record<ScheduleKind, { icon: LucideIcon; tone: Tone; bg: string }> = {
  lesson: { icon: BookOpen, tone: 'burgundy', bg: 'bg-burgundy-50 text-burgundy-800' },
  hifdh: { icon: BookOpenCheck, tone: 'green', bg: 'bg-sage-50 text-sage-800' },
  meal: { icon: Utensils, tone: 'amber', bg: 'bg-amberGold-50 text-amberGold-800' },
  rest: { icon: Moon, tone: 'blue', bg: 'bg-blue-50 text-blue-700' },
  play: { icon: Gamepad2, tone: 'amber', bg: 'bg-amberGold-50 text-amberGold-800' },
  prayer: { icon: Star, tone: 'green', bg: 'bg-sage-50 text-sage-800' },
  other: { icon: Circle, tone: 'gray', bg: 'bg-slate-100 text-slate-600' },
}

const nowMinutes = () => {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

export default function Schedule() {
  const { t } = useT()
  const [params, setParams] = useSearchParams()
  const classes = useApi<{ id: number; name: string }[]>('/classes')
  const classId = params.get('classId') ?? ''

  useEffect(() => {
    if (!classId && classes.data?.length) setParams({ classId: String(classes.data[0].id) }, { replace: true })
  }, [classId, classes.data, setParams])

  return (
    <div>
      <PageHeader icon={<CalendarClock className="h-5 w-5" />} title={t('sch.title')} subtitle={t('sch.subtitle')} />
      {classes.error ? (
        <ErrorState message={classes.error.message} onRetry={classes.reload} />
      ) : !classes.data ? (
        <Spinner />
      ) : !classes.data.length ? (
        <Card><EmptyState title={t('dash.teacher.noClasses')} /></Card>
      ) : (
        <>
          <div className="no-print -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
            {classes.data.map((c) => {
              const active = String(c.id) === classId
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setParams({ classId: String(c.id) })}
                  className={`shrink-0 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                    active ? 'border-burgundy-800 bg-burgundy-800 text-white shadow-sm' : 'border-slate-200 bg-white text-charcoal-800 hover:border-burgundy-300'
                  }`}
                >
                  {c.name}
                </button>
              )
            })}
          </div>
          {classId && <ClassTimetable key={classId} classId={classId} others={classes.data.filter((c) => String(c.id) !== classId)} />}
        </>
      )}
    </div>
  )
}

function useDuration() {
  const { lang } = useT()
  return (min: number) => {
    const h = Math.floor(min / 60)
    const m = min % 60
    const [hs, ms] = lang === 'so' ? ['saac', 'daq'] : ['h', 'min']
    if (!h) return `${m} ${ms}`
    return m ? `${h} ${hs} ${m} ${ms}` : `${h} ${hs}`
  }
}

function ClassTimetable({ classId, others }: { classId: string; others: { id: number; name: string }[] }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const toast = useToast()
  const fmt = useDuration()
  const sched = useApi<ClassSchedule>(`/schedule/class/${classId}`)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Slot[]>([])
  const [saving, setSaving] = useState(false)
  const [now, setNow] = useState(nowMinutes())

  useEffect(() => {
    const id = setInterval(() => setNow(nowMinutes()), 30_000)
    return () => clearInterval(id)
  }, [])

  const titleOf = (s: Slot) => (lang === 'en' && s.titleEn ? s.titleEn : s.title)

  function startEdit() {
    setDraft((sched.data?.slots ?? []).map((s) => ({ ...s })))
    setEditing(true)
  }

  function setRow(i: number, patch: Partial<Slot>) {
    setDraft((d) => d.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  }

  function addRow() {
    const last = draft[draft.length - 1]
    const start = last ? last.endTime : '07:00'
    const end = `${String(Math.min(23, Number(start.slice(0, 2)) + 1)).padStart(2, '0')}:${start.slice(3)}`
    setDraft((d) => [...d, { startTime: start, endTime: end, title: '', titleEn: null, kind: 'lesson', note: null }])
  }

  function startNew() {
    setDraft([])
    setEditing(true)
  }

  async function copyFrom(id: string) {
    if (!id) return
    try {
      const other = await api.get<ClassSchedule>(`/schedule/class/${id}`)
      setDraft(other.slots.map((s) => ({ startTime: s.startTime, endTime: s.endTime, title: s.title, titleEn: s.titleEn, kind: s.kind, note: s.note })))
      setEditing(true)
      toast(t('sch.copyDone'))
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  async function save() {
    for (let i = 0; i < draft.length; i++) {
      if (!draft[i].title.trim()) return toast(t('sch.noTitle', { n: i + 1 }), 'error')
    }
    const problem = scheduleProblem(draft)
    if (problem) return toast(t(problem.reason === 'range' ? 'sch.badRange' : 'sch.overlap', { n: problem.index + 1 }), 'error')
    setSaving(true)
    try {
      await api.put(`/schedule/class/${classId}`, {
        slots: draft.map((s) => ({ startTime: s.startTime, endTime: s.endTime, title: s.title.trim(), titleEn: s.titleEn?.trim() || null, kind: s.kind, note: s.note?.trim() || null })),
      })
      toast(t('sch.saved'))
      setEditing(false)
      sched.reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  if (sched.error) return <ErrorState message={sched.error.message} onRetry={sched.reload} />
  if (!sched.data) return <Spinner />

  const { slots, canEdit } = sched.data
  const total = slots.reduce((n, s) => n + slotMinutes(s), 0)
  const workingToday = app?.school.workingDays.includes(new Date().getDay()) ?? true
  const current = workingToday ? slots.findIndex((s) => now >= timeToMinutes(s.startTime) && now < timeToMinutes(s.endTime)) : -1
  const nextIdx = workingToday && current === -1 ? slots.findIndex((s) => timeToMinutes(s.startTime) > now) : -1

  const actions = (
    <div className="no-print flex flex-wrap items-center gap-2">
      {!isApp && <Button variant="secondary" size="sm" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>{t('common.print')}</Button>}
      {canEdit && !editing && <Button size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={startEdit}>{t('common.edit')}</Button>}
    </div>
  )

  if (editing) {
    return (
      <Card
        title={`${sched.data.class.name} · ${t('common.edit')}`}
        subtitle={t('sch.hint')}
        actions={
          <div className="flex flex-wrap gap-2">
            {others.length > 0 && (
              <select className="input w-auto py-1.5 text-xs" value="" onChange={(e) => copyFrom(e.target.value)} aria-label={t('sch.copyFrom')}>
                <option value="">{t('sch.copyFrom')}</option>
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            )}
          </div>
        }
      >
        <div className="space-y-3">
          {draft.map((r, i) => {
            const mins = timeToMinutes(r.endTime) - timeToMinutes(r.startTime)
            return (
              <div key={i} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[auto_auto_1fr_11rem_auto] sm:items-center">
                <input type="time" className="input w-full py-2 text-sm sm:w-32" value={r.startTime} aria-label={t('sch.start')} onChange={(e) => setRow(i, { startTime: e.target.value })} />
                <input type="time" className="input w-full py-2 text-sm sm:w-32" value={r.endTime} aria-label={t('sch.end')} onChange={(e) => setRow(i, { endTime: e.target.value })} />
                <input className="input py-2 text-sm" placeholder={t('sch.titlePh')} value={r.title} maxLength={80} onChange={(e) => setRow(i, { title: e.target.value })} />
                <select className="input py-2 text-sm" value={r.kind} onChange={(e) => setRow(i, { kind: e.target.value as ScheduleKind })} aria-label={t('sch.kind')}>
                  {SCHEDULE_KINDS.map((k) => <option key={k} value={k}>{t(`sch.kind.${k}` as TKey)}</option>)}
                </select>
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular text-xs text-slate-500">{mins > 0 ? fmt(mins) : '—'}</span>
                  <button type="button" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={t('common.delete')}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )
          })}
          <Button variant="secondary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={addRow}>{t('sch.addRow')}</Button>
        </div>
        <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button variant="secondary" onClick={() => setEditing(false)}>{t('common.cancel')}</Button>
          <Button onClick={save} loading={saving} icon={<Save className="h-4 w-4" />}>{t('common.save')}</Button>
        </div>
      </Card>
    )
  }

  return (
    <div className="print-area space-y-4">
      <div className="hidden items-center gap-3 border-b border-slate-300 pb-3 print:flex">
        <img src={logoUrl()} alt="" className="h-14 w-14 rounded-full object-cover" />
        <div className="font-heading text-lg font-bold">{brand.name.toUpperCase()} · {sched.data.class.name} · {t('sch.title')}</div>
      </div>

      <Card title={sched.data.class.name} subtitle={sched.data.class.level ?? undefined} actions={actions} padded={false}>
        {!slots.length ? (
          <EmptyState
            title={t('sch.empty')}
            action={canEdit ? <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={startNew}>{t('sch.create')}</Button> : undefined}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {slots.map((s, i) => {
              const m = KIND_META[s.kind]
              const live = i === current
              return (
                <li key={s.id ?? i} className={`flex items-center gap-4 px-4 py-3.5 sm:px-5 ${live ? 'bg-amberGold-50/70' : ''}`}>
                  <div className="w-[7.5rem] shrink-0">
                    <div className="tabular text-sm font-bold text-charcoal-900">{s.startTime} – {s.endTime}</div>
                    <div className="text-[11px] text-slate-500">{fmt(slotMinutes(s))}</div>
                  </div>
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${m.bg}`}>
                    <m.icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-charcoal-900">{titleOf(s)}</div>
                    <div className="text-[11px] text-slate-500">{t(`sch.kind.${s.kind}` as TKey)}{s.note ? ` · ${s.note}` : ''}</div>
                  </div>
                  {live && <Badge tone="amber">{t('sch.now')}</Badge>}
                  {i === nextIdx && <Badge tone="gray">{t('sch.next')}</Badge>}
                </li>
              )
            })}
          </ul>
        )}
        {slots.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            {t('sch.total')}: <span className="font-semibold text-charcoal-900">{fmt(total)}</span> · {slots[0].startTime} – {slots[slots.length - 1].endTime}
          </div>
        )}
      </Card>
      {!canEdit && <Alert tone="blue">{t('sch.subtitle')}</Alert>}
    </div>
  )
}
