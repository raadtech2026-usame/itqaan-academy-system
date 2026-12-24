import { BookOpen, DoorOpen, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Field, Modal, PageHeader, Spinner, Switch } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money } from '../lib/format'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'

interface ClassRow {
  id: number
  name: string
  level: string | null
  age_range: string | null
  room: string | null
  capacity: number | null
  default_tuition: number | null
  is_active: boolean
  hifdh_enabled: boolean
  sort_order: number
  student_count: number
  teachers: { id: number; fullName: string }[]
}

export default function Classes() {
  const { t } = useT()
  const { app } = useAuth()
  const { data, error, loading, reload } = useApi<ClassRow[]>('/classes', { all: 1 })
  const [editing, setEditing] = useState<ClassRow | 'new' | null>(null)

  return (
    <div>
      <PageHeader
        icon={<BookOpen className="h-5 w-5" />}
        title={t('classes.title')}
        subtitle={t('classes.subtitle')}
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>{t('classes.new')}</Button>}
      />
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Card><EmptyState title={t('common.none')} action={<Button onClick={() => setEditing('new')}>{t('classes.new')}</Button>} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((c) => {
            const fill = c.capacity ? Math.min(100, (c.student_count / c.capacity) * 100) : null
            return (
              <div key={c.id} className={`card flex flex-col p-5 ${c.is_active ? '' : 'opacity-60'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-heading text-lg font-semibold text-charcoal-900">{c.name}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">{c.level}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {!c.is_active ? <Badge>{t('common.inactive')}</Badge> : c.age_range ? <Badge tone="amber">{c.age_range} {t('students.years')}</Badge> : null}
                    <Badge tone={c.hifdh_enabled ? 'green' : 'blue'}>{t(c.hifdh_enabled ? 'classes.program.quran' : 'classes.program.foundation')}</Badge>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                  <Link to={`/students?classId=${c.id}`} className="inline-flex items-center gap-1.5 hover:text-burgundy-800">
                    <Users className="h-4 w-4 text-slate-400" />
                    <span className="tabular font-semibold">{c.student_count}{c.capacity ? `/${c.capacity}` : ''}</span> {t('classes.students')}
                  </Link>
                  {c.room && <span className="inline-flex items-center gap-1.5"><DoorOpen className="h-4 w-4 text-slate-400" />{c.room}</span>}
                </div>
                {fill !== null && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${fill >= 100 ? 'bg-red-500' : 'bg-burgundy-600'}`} style={{ width: `${fill}%` }} />
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {c.teachers.length ? c.teachers.map((x) => <Badge key={x.id} tone="green">{x.fullName}</Badge>) : <span className="text-xs text-slate-400">— {t('classes.teachers')}</span>}
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                  <span>{t('classes.defaultTuition')}: <strong className="tabular text-charcoal-800">{c.default_tuition != null ? money(c.default_tuition, app?.currency) : '—'}</strong></span>
                  <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(c)}>{t('common.edit')}</Button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {editing && <ClassModal cls={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
    </div>
  )
}

function ClassModal({ cls, onClose, onSaved }: { cls: ClassRow | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const { app } = useAuth()
  const hifdh = app?.modules.includes('hifdh') ?? true
  const teachers = useApi<{ id: number; full_name: string; is_active: boolean }[]>('/users', { role: 'teacher' })
  const [f, setF] = useState({
    name: cls?.name ?? '',
    level: cls?.level ?? '',
    ageRange: cls?.age_range ?? '',
    room: cls?.room ?? '',
    capacity: cls?.capacity ? String(cls.capacity) : '',
    defaultTuition: cls?.default_tuition != null ? String(cls.default_tuition) : '',
    isActive: cls?.is_active ?? true,
    hifdhEnabled: cls?.hifdh_enabled ?? hifdh,
    sortOrder: String(cls?.sort_order ?? 0),
    teacherIds: cls?.teachers.map((x) => x.id) ?? [],
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }))

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    setErrors({})
    const body = {
      ...f,
      capacity: f.capacity ? Number(f.capacity) : null,
      defaultTuition: f.defaultTuition ? Number(f.defaultTuition) : null,
      sortOrder: Number(f.sortOrder) || 0,
    }
    try {
      if (cls) await api.put(`/classes/${cls.id}`, body)
      else await api.post('/classes', body)
      toast(t('classes.saved'))
      onSaved()
    } catch (err) {
      setErrors((err as ApiError).fields ?? {})
      setMsg((err as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!cls || !window.confirm(`${t('common.delete')} ${cls.name}?`)) return
    try {
      await api.del(`/classes/${cls.id}`)
      toast(t('classes.deleted'))
      onSaved()
    } catch (err) {
      setMsg((err as ApiError).message)
    }
  }

  return (
    <Modal open onClose={onClose} title={cls ? `${t('common.edit')} — ${cls.name}` : t('classes.new')} size="lg">
      <form onSubmit={save} className="space-y-4">
        {msg && <Alert tone="red">{msg}</Alert>}
        {/* Only a choice where the school has the Qur'an part */}
        {hifdh && <Field label={t('classes.program')} required>
          <div className="grid gap-2 sm:grid-cols-2">
            {([true, false] as const).map((q) => {
              const on = f.hifdhEnabled === q
              return (
                <button
                  key={String(q)}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set('hifdhEnabled', q)}
                  className={`rounded-xl border p-3 text-left transition ${on ? 'border-burgundy-700 bg-burgundy-50 ring-1 ring-burgundy-700' : 'border-slate-200 bg-white hover:border-burgundy-300'}`}
                >
                  <div className="text-sm font-bold text-charcoal-900">{t(q ? 'classes.program.quran' : 'classes.program.foundation')}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{t(q ? 'classes.program.quranHint' : 'classes.program.foundationHint')}</div>
                </button>
              )
            })}
          </div>
        </Field>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.name')} required error={errors.name}>
            <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} required />
          </Field>
          <Field label={t('classes.ageRange')}>
            <input className="input" value={f.ageRange} onChange={(e) => set('ageRange', e.target.value)} placeholder="3 – 6" />
          </Field>
          <Field label={t('classes.level')} className="sm:col-span-2">
            <input className="input" value={f.level} onChange={(e) => set('level', e.target.value)} />
          </Field>
          <Field label={t('classes.room')}>
            <input className="input" value={f.room} onChange={(e) => set('room', e.target.value)} />
          </Field>
          <Field label={t('classes.capacity')} error={errors.capacity}>
            <input type="number" min={1} className="input tabular" value={f.capacity} onChange={(e) => set('capacity', e.target.value)} />
          </Field>
          <Field label={t('classes.defaultTuition')} error={errors.defaultTuition}>
            <input type="number" min={0} step="0.01" className="input tabular" value={f.defaultTuition} onChange={(e) => set('defaultTuition', e.target.value)} />
          </Field>
          <Field label={t('classes.order')}>
            <input type="number" min={0} className="input tabular" value={f.sortOrder} onChange={(e) => set('sortOrder', e.target.value)} />
          </Field>
        </div>
        <Field label={t('classes.teachers')}>
          <div className="flex flex-wrap gap-2">
            {teachers.data?.filter((x) => x.is_active).map((x) => {
              const on = f.teacherIds.includes(x.id)
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set('teacherIds', on ? f.teacherIds.filter((y) => y !== x.id) : [...f.teacherIds, x.id])}
                  className={`rounded-xl border px-3 py-1.5 text-sm font-semibold transition ${on ? 'border-sage-700 bg-sage-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-sage-300'}`}
                >
                  {x.full_name}
                </button>
              )
            })}
          </div>
        </Field>
        <Switch checked={f.isActive} onChange={(v) => set('isActive', v)} label={t('common.active')} />
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          {cls && (
            <Button variant="ghost" className="mr-auto text-red-600 hover:bg-red-50" icon={<Trash2 className="h-4 w-4" />} onClick={remove}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={busy}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
