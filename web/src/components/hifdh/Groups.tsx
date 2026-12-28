import { Pencil, Plus, Trash2, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, Modal, Spinner } from '../ui'
import { api, ApiError } from '../../lib/api'
import { RangeInput, rangeBody, rangeOk, toRangeText } from './RangeInput'
import { DayChips, LevelBar, paceText, useDaysText, useJuzLabel, type Group, type Level } from '../../lib/hifdh'
import { useApi } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import { useToast } from '../../lib/toast'

interface ClassStudent {
  id: number
  fullName: string
  admissionNo: string
  groupId: number | null
}

/** Groups (qoobab) inside one class: each has a level, and may have its own quota and days. */
export function Groups({ classId, canWrite }: { classId: string; canWrite: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const daysText = useDaysText()
  const juzLabel = useJuzLabel()
  const { data, error, loading, reload } = useApi<Group[]>('/hifdh/groups', { classId })
  const [form, setForm] = useState<Group | 'new' | null>(null)
  const [members, setMembers] = useState<Group | null>(null)

  async function remove(g: Group) {
    if (!window.confirm(t('hg.deleteConfirm', { name: g.name }))) return
    try {
      await api.del(`/hifdh/groups/${g.id}`)
      reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (loading && !data) return <Spinner />

  return (
    <div className="space-y-4">
      <ClassLevel key={classId} classId={classId} canWrite={canWrite} onSaved={reload} />
      {canWrite && (
        <div className="flex justify-end">
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setForm('new')}>{t('hg.new')}</Button>
        </div>
      )}
      {!data?.length ? (
        <Card><EmptyState title={t('hg.empty')} description={t('hg.emptyHint')} icon={<Users className="h-6 w-6" />} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((g) => (
            <div key={g.id} className="card p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-heading text-lg font-bold text-charcoal-900">{g.name}</h3>
                  <div className="text-sm text-slate-600">
                    {g.level ? `${g.level.name} · ${g.level.juzFrom === g.level.juzTo ? juzLabel(g.level.juzFrom) : `${juzLabel(g.level.juzFrom)} → ${juzLabel(g.level.juzTo)}`}` : t('hg.noLevel')}
                    {g.level && !g.levelId && <span className="text-xs text-slate-400"> · {t('hg.fromClass')}</span>}
                  </div>
                </div>
                <Badge tone="gray">{t('hg.membersN', { n: g.members })}</Badge>
              </div>
              <div className="mt-3 space-y-1 text-sm text-slate-600">
                <div>
                  {t('hg.quota')}: <span className="font-semibold text-charcoal-900">{g.quota ? paceText(t, g.quota) : '—'}</span>
                  {g.dailyLines && g.levelId ? <span className="text-xs text-slate-400"> · {t('hg.source.group')}</span> : null}
                </div>
                <div>{t('hg.days')}: <span className="font-semibold text-charcoal-900">{daysText(g.effectiveDays)}</span></div>
              </div>
              {g.level && g.members > 0 && (
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-xs text-slate-500">
                    <span>{t('hg.levelProgress')}</span>
                    <span className="tabular font-semibold">{g.levelPercent}%</span>
                  </div>
                  <LevelBar percent={g.levelPercent} state={g.levelPercent >= 100 ? 'done' : 'in_progress'} />
                </div>
              )}
              {g.members > 0 && <div className="mt-2 text-xs text-slate-500">{t('hg.groupStatus', { a: g.onTrack, b: g.behind })}</div>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to={`/hifdh?tab=board&classId=${classId}&groupId=${g.id}`}>
                  <Button variant="secondary" size="sm">{t('hif.tab.board')}</Button>
                </Link>
                {canWrite && (
                  <>
                    <Button variant="secondary" size="sm" icon={<Users className="h-3.5 w-3.5" />} onClick={() => setMembers(g)}>{t('hg.manageMembers')}</Button>
                    <Button variant="secondary" size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setForm(g)}>{t('common.edit')}</Button>
                    <Button variant="ghost" size="sm" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => remove(g)}>{t('common.delete')}</Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {form && <GroupForm classId={classId} group={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload() }} />}
      {members && <MembersModal classId={classId} group={members} onClose={() => setMembers(null)} onSaved={() => { setMembers(null); reload() }} />}
    </div>
  )
}

const levelLabel = (l: Level, juzLabel: (j: number) => string, t: ReturnType<typeof useT>['t']) =>
  `${l.name} — ${l.juzFrom === l.juzTo ? juzLabel(l.juzFrom) : `${juzLabel(l.juzFrom)} → ${juzLabel(l.juzTo)}`} · ${paceText(t, { min: l.dailyLines, max: l.dailyLinesMax })}`

/** One level for every child of the class who has none of their own (or through a group). */
function ClassLevel({ classId, canWrite, onSaved }: { classId: string; canWrite: boolean; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const juzLabel = useJuzLabel()
  const levels = useApi<Level[]>('/hifdh/levels')
  const current = useApi<{ levelId: number | null }>('/hifdh/class-level', { classId })
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const saved = current.data?.levelId ? String(current.data.levelId) : ''
  const value = picked ?? saved

  async function save() {
    setBusy(true)
    try {
      await api.put('/hifdh/class-level', { classId: Number(classId), levelId: value ? Number(value) : null })
      toast(t('hg.classLevelSaved'))
      await current.reload()
      setPicked(null)
      onSaved()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  if (current.error) return <ErrorState message={current.error.message} onRetry={current.reload} />
  return (
    <Card>
      <Field label={t('hg.classLevel')} hint={t('hg.classLevelHint')}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select className="input" aria-label={t('hg.classLevel')} value={value} disabled={!canWrite || !levels.data || !current.data} onChange={(e) => setPicked(e.target.value)}>
            <option value="">{t('hg.classLevelNone')}</option>
            {levels.data?.map((l) => <option key={l.id} value={l.id}>{levelLabel(l, juzLabel, t)}</option>)}
          </select>
          {canWrite && <Button onClick={save} loading={busy} disabled={value === saved}>{t('common.save')}</Button>}
        </div>
      </Field>
    </Card>
  )
}

function GroupForm({ classId, group, onClose, onSaved }: { classId: string; group: Group | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const juzLabel = useJuzLabel()
  const levels = useApi<Level[]>('/hifdh/levels')
  const [name, setName] = useState(group?.name ?? '')
  const [levelId, setLevelId] = useState(group?.levelId ? String(group.levelId) : '')
  const [lines, setLines] = useState(toRangeText(group?.dailyLines, group?.dailyLinesMax))
  const [days, setDays] = useState<number[] | null>(group?.days ?? null)
  const [busy, setBusy] = useState(false)
  const cls = useApi<{ levelId: number | null }>('/hifdh/class-level', { classId })
  const classLevel = levels.data?.find((l) => l.id === cls.data?.levelId)
  const level = levels.data?.find((l) => String(l.id) === levelId) ?? classLevel

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const body = { name: name.trim(), levelId: levelId ? Number(levelId) : null, dailyLines: rangeBody(lines).min, dailyLinesMax: rangeBody(lines).max, days }
      if (group) await api.put(`/hifdh/groups/${group.id}`, body)
      else await api.post('/hifdh/groups', { ...body, classId: Number(classId) })
      toast(t('hg.saved'))
      onSaved()
    } catch (err) {
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={group ? t('hg.edit') : t('hg.new')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form="group-form" loading={busy} disabled={!name.trim() || !rangeOk(lines)}>{t('common.save')}</Button>
        </>
      }
    >
      <form id="group-form" onSubmit={submit} className="space-y-4">
        <Field label={t('hg.name')} required>
          <input className="input" value={name} maxLength={80} placeholder={t('hg.namePh')} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label={t('hg.level')}>
          <select className="input" value={levelId} onChange={(e) => setLevelId(e.target.value)}>
            <option value="">{classLevel ? t('hg.followClass', { name: classLevel.name }) : t('hg.noLevel')}</option>
            {levels.data?.map((l) => <option key={l.id} value={l.id}>{levelLabel(l, juzLabel, t)}</option>)}
          </select>
        </Field>
        <Field label={t('hg.quotaOverride')} hint={level ? `${t('hg.quotaOverrideHint')} (${paceText(t, { min: level.dailyLines, max: level.dailyLinesMax })})` : t('hg.quotaOverrideHint')}>
          <RangeInput value={lines} onChange={setLines} />
        </Field>
        <Field label={t('hg.daysOverride')} hint={t('hg.daysHint')}>
          <DayChips value={days ?? level?.days ?? [6, 0, 1, 2]} onChange={(v) => setDays(v.length ? v : null)} />
          {days && <button type="button" onClick={() => setDays(null)} className="mt-2 text-xs font-semibold text-burgundy-800 hover:underline">{t('hg.resetDays')}</button>}
        </Field>
        {group && <Alert tone="blue">{t('hg.changeNote')}</Alert>}
      </form>
    </Modal>
  )
}

function MembersModal({ classId, group, onClose, onSaved }: { classId: string; group: Group; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const students = useApi<ClassStudent[]>('/hifdh/subac/students', { classId })
  const groups = useApi<Group[]>('/hifdh/groups', { classId })
  const [picked, setPicked] = useState<Set<number>>(new Set(group.memberIds))
  const [busy, setBusy] = useState(false)
  const groupName = (id: number | null) => groups.data?.find((g) => g.id === id)?.name

  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  async function save() {
    setBusy(true)
    try {
      await api.put(`/hifdh/groups/${group.id}/members`, { studentIds: [...picked] })
      toast(t('hg.membersSaved'))
      onSaved()
    } catch (err) {
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${t('hg.members')} — ${group.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={save} loading={busy}>{t('common.save')} ({picked.size})</Button>
        </>
      }
    >
      {!students.data ? (
        <Spinner />
      ) : (
        <div className="space-y-1.5">
          {students.data.map((s) => {
            const other = s.groupId && s.groupId !== group.id ? groupName(s.groupId) : null
            return (
              <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 hover:bg-cream-50">
                <input type="checkbox" className="h-4 w-4 accent-burgundy-800" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                <Avatar student={s.id} name={s.fullName} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-charcoal-900">{s.fullName}</span>
                  <span className="block text-[11px] text-slate-500">{s.admissionNo}</span>
                </span>
                {other && picked.has(s.id) && <Badge tone="amber">{t('hg.inOther', { name: other })}</Badge>}
              </label>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
