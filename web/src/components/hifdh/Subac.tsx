import { Frown, Medal, Minus, Pencil, Play, Plus, Save, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, Spinner } from '../ui'
import { api, ApiError } from '../../lib/api'
import { date, todayISO } from '../../lib/format'
import { useJuzLabel } from '../../lib/hifdh'
import { useApi } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import { useToast } from '../../lib/toast'

interface SubacResult {
  studentId: number
  fullName: string
  admissionNo: string
  mistakes: number
  points: number
  rank: number
  worst: boolean
}
interface SubacSession {
  id: number
  groupId: number | null
  groupName: string | null
  date: string
  juzFrom: number
  juzTo: number
  basePoints: number
  slot: 'am' | 'pm'
  note: string | null
  createdBy: string | null
  results: SubacResult[]
}
interface ClassStudent {
  id: number
  fullName: string
  admissionNo: string
  groupId: number | null
}

/**
 * Subac: the children recite an ayah each in turn; the teacher taps "+ Mistake" on a child's name
 * for every error, then saves. The results show the best and the weakest.
 */
export function Subac({ classId, groupId, canWrite }: { classId: string; groupId: string; canWrite: boolean }) {
  const { t, lang } = useT()
  const toast = useToast()
  const juzLabel = useJuzLabel()
  const gid = groupId && groupId !== 'none' ? groupId : undefined
  const sessions = useApi<SubacSession[]>('/hifdh/subac', { classId, groupId: gid })
  const [running, setRunning] = useState<SubacSession | 'new' | null>(null)

  async function remove(s: SubacSession) {
    if (!window.confirm(t('sb.deleteConfirm'))) return
    try {
      await api.del(`/hifdh/subac/${s.id}`)
      sessions.reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  if (running) {
    return (
      <Runner
        classId={classId}
        groupId={gid}
        session={running === 'new' ? null : running}
        onClose={() => setRunning(null)}
        onSaved={() => { setRunning(null); sessions.reload() }}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-slate-600">{t('sb.hint')}</p>
        {canWrite && <Button icon={<Play className="h-4 w-4" />} onClick={() => setRunning('new')}>{t('sb.new')}</Button>}
      </div>

      {sessions.error ? (
        <ErrorState message={sessions.error.message} onRetry={sessions.reload} />
      ) : sessions.loading && !sessions.data ? (
        <Spinner />
      ) : !sessions.data?.length ? (
        <Card><EmptyState title={t('sb.empty')} /></Card>
      ) : (
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('sb.history')}</h3>
          {sessions.data.map((s) => (
            <Card
              key={s.id}
              title={`${date(s.date, lang)} · ${t(`sb.slot.${s.slot}` as never)} · ${s.juzFrom === s.juzTo ? juzLabel(s.juzFrom) : `${juzLabel(s.juzFrom)} → ${juzLabel(s.juzTo)}`}`}
              subtitle={[s.groupName, s.createdBy].filter(Boolean).join(' · ') || undefined}
              actions={
                canWrite ? (
                  <div className="flex gap-1">
                    <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setRunning(s)}>{t('common.edit')}</Button>
                    <Button variant="ghost" size="sm" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => remove(s)} aria-label={t('common.delete')} />
                  </div>
                ) : undefined
              }
            >
              <ol className="space-y-1.5">
                {s.results.map((r) => (
                  <li key={r.studentId} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${r.rank === 1 ? 'bg-sage-50' : r.worst ? 'bg-red-50' : 'bg-slate-50/60'}`}>
                    <span className="tabular w-6 text-center text-sm font-bold text-slate-500">{r.rank}</span>
                    <Avatar name={r.fullName} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-charcoal-900">{r.fullName}</span>
                    {r.rank === 1 && <Badge tone="green" icon={<Medal className="h-3 w-3" />}>{t('sb.best')}</Badge>}
                    {r.worst && <Badge tone="red" icon={<Frown className="h-3 w-3" />}>{t('sb.worst')}</Badge>}
                    <span className="tabular text-sm text-slate-600">{r.mistakes ? t('sb.mistakesN', { n: r.mistakes }) : t('sb.noMistakes')}</span>
                    <span className="tabular w-16 text-right text-sm font-bold text-charcoal-900">{t('sb.points', { n: r.points })}</span>
                  </li>
                ))}
              </ol>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

function Runner({ classId, groupId, session, onClose, onSaved }: { classId: string; groupId?: string; session: SubacSession | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const juzLabel = useJuzLabel()
  const students = useApi<ClassStudent[]>('/hifdh/subac/students', { classId, groupId })
  const [day, setDay] = useState(session?.date ?? todayISO())
  const [juzFrom, setJuzFrom] = useState(session?.juzFrom ?? 30)
  const [juzTo, setJuzTo] = useState(session?.juzTo ?? 30)
  const [base, setBase] = useState(String(session?.basePoints ?? 5))
  const [slot, setSlot] = useState<'am' | 'pm'>(session?.slot ?? 'am')
  const [picked, setPicked] = useState<Set<number>>(new Set(session?.results.map((r) => r.studentId) ?? []))
  const [mistakes, setMistakes] = useState<Record<number, number>>(Object.fromEntries(session?.results.map((r) => [r.studentId, r.mistakes]) ?? []))
  const [started, setStarted] = useState(!!session)
  const [busy, setBusy] = useState(false)

  // New subac: everyone in the chosen group/class is in by default.
  useEffect(() => {
    if (session || !students.data) return
    setPicked(new Set(students.data.map((s) => s.id)))
  }, [students.data, session])

  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const lo = Math.min(juzFrom, juzTo)
  const hi = Math.max(juzFrom, juzTo)
  const basePts = Number(base) || 5
  const list = (students.data ?? []).filter((s) => picked.has(s.id))
  const juzOptions = Array.from({ length: 30 }, (_, i) => 30 - i)

  async function save() {
    if (!list.length) return toast(t('sb.pickStudents'), 'error')
    setBusy(true)
    try {
      const body = {
        classId: Number(classId),
        groupId: groupId ? Number(groupId) : null,
        date: day,
        juzFrom: lo,
        juzTo: hi,
        basePoints: basePts,
        slot,
        results: list.map((s) => ({ studentId: s.id, mistakes: mistakes[s.id] ?? 0 })),
      }
      if (session) await api.put(`/hifdh/subac/${session.id}`, body)
      else await api.post('/hifdh/subac', body)
      toast(t('sb.saved'))
      onSaved()
    } catch (err) {
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!started) {
    return (
      <Card title={t('sb.new')} actions={<Button variant="ghost" size="sm" icon={<X className="h-4 w-4" />} onClick={onClose}>{t('sb.cancel')}</Button>}>
        <div className="grid gap-4 sm:grid-cols-5">
          <Field label={t('common.date')}>
            <input type="date" className="input" value={day} max={todayISO()} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </Field>
          <Field label={t('sb.slot')}>
            <select className="input" value={slot} onChange={(e) => setSlot(e.target.value as 'am' | 'pm')}>
              <option value="am">{t('sb.slot.am')}</option>
              <option value="pm">{t('sb.slot.pm')}</option>
            </select>
          </Field>
          <Field label={t('lv.juzFrom')}>
            <select className="input" value={juzFrom} onChange={(e) => setJuzFrom(Number(e.target.value))}>
              {juzOptions.map((j) => <option key={j} value={j}>{juzLabel(j)}</option>)}
            </select>
          </Field>
          <Field label={t('lv.juzTo')}>
            <select className="input" value={juzTo} onChange={(e) => setJuzTo(Number(e.target.value))}>
              {juzOptions.map((j) => <option key={j} value={j}>{juzLabel(j)}</option>)}
            </select>
          </Field>
          <Field label={t('sb.base')}>
            <input className="input" inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </Field>
        </div>
        <div className="mt-5 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-charcoal-900">{t('sb.students')}</h4>
          {students.data && (
            <button type="button" className="text-xs font-semibold text-burgundy-800 hover:underline" onClick={() => setPicked(new Set(students.data!.map((s) => s.id)))}>
              {t('sb.selectAll')}
            </button>
          )}
        </div>
        {!students.data ? (
          <Spinner />
        ) : (
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {students.data.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 hover:bg-cream-50">
                <input type="checkbox" className="h-4 w-4 accent-burgundy-800" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                <span className="truncate text-sm font-semibold text-charcoal-900">{s.fullName}</span>
              </label>
            ))}
          </div>
        )}
        <div className="mt-5 flex justify-end">
          <Button icon={<Play className="h-4 w-4" />} disabled={!picked.size} onClick={() => setStarted(true)}>{t('sb.start')}</Button>
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-4 pb-24">
      <Card
        title={`${juzLo(lo, hi, juzLabel)} · ${day}`}
        subtitle={t('sb.running')}
        actions={<Button variant="ghost" size="sm" icon={<X className="h-4 w-4" />} onClick={onClose}>{t('sb.cancel')}</Button>}
      >
        <ul className="space-y-2">
          {list.map((s) => {
            const m = mistakes[s.id] ?? 0
            const pts = Math.max(0, basePts - m)
            return (
              <li key={s.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <Avatar name={s.fullName} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-charcoal-900">{s.fullName}</span>
                <span className={`tabular w-20 text-right text-sm ${m ? 'font-bold text-red-600' : 'text-slate-400'}`}>{m ? t('sb.mistakesN', { n: m }) : '—'}</span>
                <span className="tabular w-16 text-right text-sm font-bold text-charcoal-900">{t('sb.points', { n: pts })}</span>
                <Button variant="secondary" size="sm" aria-label={t('sb.undo')} disabled={!m} icon={<Minus className="h-4 w-4" />} onClick={() => setMistakes((x) => ({ ...x, [s.id]: Math.max(0, (x[s.id] ?? 0) - 1) }))} />
                <Button size="sm" className="min-w-[88px]" icon={<Plus className="h-4 w-4" />} onClick={() => setMistakes((x) => ({ ...x, [s.id]: Math.min(100, (x[s.id] ?? 0) + 1) }))}>{t('sb.mistake').replace('+ ', '')}</Button>
              </li>
            )
          })}
        </ul>
      </Card>
      <div className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur lg:left-64" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <div className="mx-auto flex max-w-[1400px] items-center justify-end gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Button size="lg" onClick={save} loading={busy} icon={<Save className="h-4 w-4" />}>{t('sb.save')}</Button>
        </div>
      </div>
    </div>
  )
}

const juzLo = (lo: number, hi: number, label: (n: number) => string) => (lo === hi ? label(lo) : `${label(lo)} → ${label(hi)}`)
