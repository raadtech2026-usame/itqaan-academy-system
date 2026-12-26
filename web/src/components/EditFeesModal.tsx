import { useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money, periodLabel } from '../lib/format'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { emptyFeePlan, FeePlanEditor, feePlanFromServer, feePlanPayload, FeeSummary, useFeeBreakdown, type FeePlanState } from './FeePlanEditor'
import { Button, ErrorState, Modal, Spinner, Switch } from './ui'

interface EditorData {
  studentName: string
  plan: Parameters<typeof feePlanFromServer>[0] | null
  invoice: { invoice_no: string; period: string; total: number; amount_paid: number } | null
}

/** Change what a student pays; opened from the student's page and from their parent's card. */
export function EditFeesModal({ studentId, onClose, onSaved }: { studentId: number; onClose: () => void; onSaved: () => void }) {
  const { t, lang } = useT()
  const { app } = useAuth()
  const cur = app?.currency ?? 'USD'
  const toast = useToast()
  const { data, error: loadError, reload } = useApi<EditorData>(`/fees/plans/${studentId}/editor`)
  const [state, setState] = useState<FeePlanState>(() => emptyFeePlan({ tuition: 0, bus: 0, food: 0, cycle: 'monthly' }))
  const [updateInvoice, setUpdateInvoice] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const { result, error } = useFeeBreakdown(state)

  useEffect(() => {
    if (data?.plan) setState(feePlanFromServer(data.plan))
  }, [data])

  // A monthly plan cannot rewrite a term invoice, nor the other way round.
  const invoice = data?.invoice && /T/.test(data.invoice.period) === (state.billingCycle === 'term') ? data.invoice : null

  async function save() {
    setBusy(true)
    setErrors({})
    try {
      await api.put(`/fees/plans/${studentId}`, { ...feePlanPayload(state), updateInvoice: Boolean(invoice) && updateInvoice })
      toast(t('fees.planSaved'))
      onSaved()
    } catch (e) {
      setErrors((e as ApiError).fields ?? {})
      toast((e as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={data ? `${t('students.editFees')} — ${data.studentName}` : t('students.editFees')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={save} loading={busy} disabled={!result || !data}>{t('common.save')}</Button>
        </>
      }
    >
      {loadError ? (
        <ErrorState message={loadError.message} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-5">
            {invoice && (
              <div className="rounded-xl border border-slate-200 bg-cream-50 p-4">
                <Switch
                  checked={updateInvoice}
                  onChange={setUpdateInvoice}
                  label={t('fees.alsoInvoice')}
                  description={`${invoice.invoice_no} · ${periodLabel(invoice.period, lang)} · ${money(invoice.total, cur)}`}
                />
              </div>
            )}
            <FeePlanEditor value={state} onChange={setState} currency={cur} errors={errors} />
          </div>
          <div className="lg:sticky lg:top-0 lg:self-start">
            <FeeSummary result={result} error={error} currency={cur} cycle={state.billingCycle} />
          </div>
        </div>
      )}
    </Modal>
  )
}
