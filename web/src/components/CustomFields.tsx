import type { FieldSection } from '@shared/constants'
import { useT } from '../lib/i18n'

export interface EnrollmentField {
  id: number
  field_key: string
  label_so: string
  label_en: string
  field_type: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox' | 'phone'
  options: string[]
  is_required: boolean
  is_active: boolean
  sort_order: number
  /** The part of the form it belongs to. */
  section: FieldSection
}

/** Renders one admin-defined enrollment field. */
export function CustomFieldInput({ field, value, onChange, error }: {
  field: EnrollmentField
  value: unknown
  onChange: (v: unknown) => void
  error?: boolean
}) {
  const { t } = useT()
  const cls = `input ${error ? 'input-error' : ''}`
  switch (field.field_type) {
    case 'textarea':
      return <textarea rows={2} className={cls} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'number':
      return <input type="number" className={`${cls} tabular`} value={value === undefined || value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value)} />
    case 'date':
      return <input type="date" className={cls} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'phone':
      return <input type="tel" className={`${cls} tabular`} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'select':
      return (
        <select className={cls} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {field.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )
    case 'checkbox':
      return (
        <label className="flex h-[42px] cursor-pointer items-center gap-2.5 text-sm text-charcoal-800">
          <input type="checkbox" className="h-4 w-4 rounded border-slate-300 accent-burgundy-800" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          {value ? t('common.yes') : t('common.no')}
        </label>
      )
    default:
      return <input className={cls} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
  }
}
