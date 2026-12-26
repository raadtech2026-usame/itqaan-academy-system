import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SummaryFacts, type TrashSummary } from '../components/DeleteDialog'
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { dateTime } from '../lib/format'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'

interface Entry {
  id: number
  kind: 'student' | 'family'
  label: string
  summary: TrashSummary
  deleted_at: string
  deleted_by_name: string | null
}

/** La tirtiray (draft): what was deleted, and the way to bring it back. */
export default function Trash() {
  const { t, lang } = useT()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useApi<Entry[]>('/trash')
  const [busy, setBusy] = useState<number | null>(null)
  const [purge, setPurge] = useState<Entry | null>(null)

  async function restore(e: Entry) {
    setBusy(e.id)
    try {
      const r = await api.post<{ studentIds: number[]; withoutClass: number }>(`/trash/${e.id}/restore`)
      toast(r.withoutClass ? t('trash.restoredNoClass', { name: e.label }) : t('trash.restored', { name: e.label }))
      if (e.kind === 'student') navigate(`/students/${r.studentIds[0]}`)
      else reload()
    } catch (err) {
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  async function removeForGood() {
    if (!purge) return
    setBusy(purge.id)
    try {
      await api.del(`/trash/${purge.id}`)
      toast(t('trash.purged'))
      setPurge(null)
      reload()
    } catch (err) {
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <Link to="/students" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-charcoal-900"><ArrowLeft className="h-4 w-4" /> {t('nav.students')}</Link>
      <PageHeader icon={<Trash2 className="h-5 w-5" />} title={t('trash.title')} subtitle={t('trash.subtitle')} />
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Card><EmptyState icon={<Trash2 className="h-6 w-6" />} title={t('trash.empty')} /></Card>
      ) : (
        <ul className="space-y-3">
          {data.map((e) => (
            <li key={e.id} className="card flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-base font-semibold text-charcoal-900">{e.label}</h2>
                  <Badge tone={e.kind === 'family' ? 'burgundy' : 'gray'}>{e.kind === 'family' ? t('trash.kindFamily', { n: e.summary.students.length }) : t('trash.kindStudent')}</Badge>
                </div>
                <p className="text-xs text-slate-500">
                  {e.kind === 'student'
                    ? `${e.summary.students[0]?.admissionNo} · ${e.summary.students[0]?.className ?? '—'} · ${e.summary.guardian.name} (${e.summary.guardian.phone})`
                    : `${e.summary.guardian.phone} · ${e.summary.students.map((s) => s.name).join(', ')}`}
                </p>
                <SummaryFacts s={e.summary} />
                <p className="text-xs text-slate-500">{t('trash.when', { date: dateTime(e.deleted_at, lang), name: e.deleted_by_name ?? '—' })}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} loading={busy === e.id && !purge} onClick={() => restore(e)}>{t('trash.restore')}</Button>
                {user?.role === 'admin' && <Button size="sm" variant="ghost" className="!text-red-600 hover:!bg-red-50" onClick={() => setPurge(e)}>{t('trash.purge')}</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {purge && (
        <Modal
          open
          onClose={() => setPurge(null)}
          title={`${t('trash.purge')} — ${purge.label}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPurge(null)}>{t('common.cancel')}</Button>
              <Button variant="danger" loading={busy === purge.id} onClick={removeForGood}>{t('trash.purge')}</Button>
            </>
          }
        >
          <Alert tone="red">{t('trash.purgeWarn')}</Alert>
        </Modal>
      )}
    </div>
  )
}
