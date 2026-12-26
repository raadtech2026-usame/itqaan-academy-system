import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money } from '../lib/format'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { Alert, Button, ErrorState, Modal, Spinner } from './ui'

export interface TrashSummary {
  students: { id: number; name: string; admissionNo: string; className: string | null }[]
  guardian: { id: number; name: string; phone: string }
  guardianLeaves: boolean
  attendance: number
  hifdh: number
  invoices: number | null
  paid: number | null
  balance: number | null
}

/** What goes (or went) with a deletion: attendance days, lessons, invoices, money. Zeros are left out. */
export function SummaryFacts({ s }: { s: TrashSummary }) {
  const { t } = useT()
  const { app } = useAuth()
  const cur = app?.currency ?? 'USD'
  const facts = [
    s.attendance && t('trash.attendance', { n: s.attendance }),
    s.hifdh && t('trash.hifdh', { n: s.hifdh }),
    s.invoices && t('trash.invoices', { n: s.invoices }),
    s.paid && t('trash.paid', { amount: money(s.paid, cur) }),
    s.balance && t('trash.balance', { amount: money(s.balance, cur) }),
  ].filter(Boolean) as string[]
  if (!facts.length) return null
  return (
    <ul className="flex flex-wrap gap-1.5">
      {facts.map((f) => <li key={f} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">{f}</li>)}
    </ul>
  )
}

/** Deletes a student, or a parent with all of their children. Both can be brought back from "La tirtiray". */
export function DeleteDialog({ kind, id, onClose, onDeleted }: { kind: 'student' | 'family'; id: number; onClose: () => void; onDeleted: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const { data: s, error, reload } = useApi<TrashSummary & { allowed: boolean }>('/trash/preview', { kind, id })
  const [busy, setBusy] = useState(false)
  const name = s && (kind === 'family' ? s.guardian.name : s.students[0]?.name)

  async function run() {
    setBusy(true)
    try {
      await api.post('/trash', { kind, id })
      toast(t('trash.deleted', { name: name ?? '' }))
      onDeleted()
    } catch (e) {
      toast((e as ApiError).message, 'error')
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(kind === 'family' ? 'trash.deleteFamily' : 'trash.deleteStudent')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} loading={busy} disabled={!s?.allowed} onClick={run}>{t('common.delete')}</Button>
        </>
      }
    >
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : !s ? (
        <Spinner />
      ) : (
        <div className="space-y-4 text-sm text-charcoal-800">
          <div>
            <div className="font-heading text-lg font-semibold text-charcoal-900">{name}</div>
            {kind === 'student' && <div className="text-xs text-slate-500">{s.students[0]?.admissionNo} · {s.students[0]?.className ?? '—'}</div>}
          </div>
          {kind === 'family' && s.students.length > 0 && (
            <div>
              <p className="mb-2 font-semibold">{t('trash.withChildren', { n: s.students.length })}</p>
              <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {s.students.map((k) => (
                  <li key={k.id} className="flex justify-between gap-3 px-3 py-2"><span className="truncate">{k.name}</span><span className="shrink-0 text-xs text-slate-500">{k.className ?? '—'}</span></li>
                ))}
              </ul>
            </div>
          )}
          {kind === 'student' && s.guardianLeaves && <p>{t('trash.lastChild', { name: s.guardian.name })}</p>}
          <SummaryFacts s={s} />
          {s.allowed ? <p className="text-slate-600">{t('trash.explain')}</p> : <Alert tone="red">{t('trash.needsFees')}</Alert>}
        </div>
      )}
    </Modal>
  )
}
