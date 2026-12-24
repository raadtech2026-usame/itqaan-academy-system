import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { setToken } from '../lib/app'
import { useAuth, type User } from '../lib/auth'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { Alert, Button, Field, Modal } from './ui'

export function ChangePasswordForm({ onDone, forced }: { onDone?: () => void; forced?: boolean }) {
  const { t } = useT()
  const { setUser } = useAuth()
  const toast = useToast()
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErrors({})
    setMessage(null)
    if (form.newPassword !== form.confirm) {
      setErrors({ confirm: t('pw.mismatch') })
      return
    }
    setBusy(true)
    try {
      const r = await api.post<{ user: User; token?: string }>('/auth/change-password', {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      })
      if (r.token) setToken(r.token)
      setUser(r.user)
      toast(t('pw.saved'))
      setForm({ currentPassword: '', newPassword: '', confirm: '' })
      onDone?.()
    } catch (err) {
      const e2 = err as ApiError
      setErrors(e2.fields ?? {})
      setMessage(e2.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {forced && <Alert tone="blue">{t('pw.forced')}</Alert>}
      {message && !Object.keys(errors).length && <Alert tone="red">{message}</Alert>}
      <Field label={t('pw.current')} error={errors.currentPassword} required>
        <input
          type="password"
          autoComplete="current-password"
          className={`input ${errors.currentPassword ? 'input-error' : ''}`}
          value={form.currentPassword}
          onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
          required
        />
      </Field>
      <Field label={t('pw.new')} error={errors.newPassword} hint={t('pw.rules')} required>
        <input
          type="password"
          autoComplete="new-password"
          className={`input ${errors.newPassword ? 'input-error' : ''}`}
          value={form.newPassword}
          onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
          minLength={8}
          required
        />
      </Field>
      <Field label={t('pw.confirm')} error={errors.confirm} required>
        <input
          type="password"
          autoComplete="new-password"
          className={`input ${errors.confirm ? 'input-error' : ''}`}
          value={form.confirm}
          onChange={(e) => setForm({ ...form, confirm: e.target.value })}
          required
        />
      </Field>
      <Button type="submit" loading={busy} className="w-full">
        {t('common.save')}
      </Button>
    </form>
  )
}

export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT()
  return (
    <Modal open={open} onClose={onClose} title={t('pw.title')} size="sm">
      <ChangePasswordForm onDone={onClose} />
    </Modal>
  )
}
