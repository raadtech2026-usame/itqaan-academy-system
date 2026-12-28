import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, X } from 'lucide-react'
import { useEffect, useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { usePhoto } from '../lib/photos'
import { initials } from '../lib/format'

// ───────────── Button ─────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
const variants: Record<Variant, string> = {
  primary: 'bg-burgundy-800 text-white hover:bg-burgundy-900 shadow-sm',
  secondary: 'bg-white text-charcoal-800 border border-slate-200 hover:bg-cream-100 hover:border-slate-300',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-charcoal-900',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  success: 'bg-sage-700 text-white hover:bg-sage-800 shadow-sm',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  icon,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
  icon?: ReactNode
}) {
  const sizes = { sm: 'px-3 py-1.5 text-xs gap-1.5', md: 'px-4 py-2.5 text-sm gap-2', lg: 'px-5 py-3 text-sm gap-2' }
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || loading}
      className={`inline-flex items-center justify-center rounded-xl font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-60 ${sizes[size]} ${variants[variant]} ${className}`}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  )
}

// ───────────── Layout primitives ─────────────
export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: string; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-start gap-3">
        {icon && (
          <div className="mt-0.5 hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-burgundy-200 bg-burgundy-50 text-burgundy-800 sm:flex">
            {icon}
          </div>
        )}
        <div>
          <h1 className="font-heading text-2xl font-bold text-charcoal-900 sm:text-[1.7rem]">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Card({ children, className = '', title, subtitle, actions, padded = true }: {
  children: ReactNode
  className?: string
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  padded?: boolean
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            {title && <h2 className="font-heading text-base font-semibold text-charcoal-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  )
}

// ───────────── Form fields ─────────────
export function Field({ label, error, hint, required, children, className = '' }: {
  label: ReactNode
  error?: string
  hint?: ReactNode
  required?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <label className="label">
        {label}
        {required && <span className="ml-0.5 text-burgundy-700">*</span>}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-xs font-medium text-red-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  )
}

export function Switch({ checked, onChange, label, description, disabled }: {
  checked: boolean
  onChange: (v: boolean) => void
  label?: ReactNode
  description?: ReactNode
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50 ${
          checked ? 'bg-sage-500' : 'bg-slate-300'
        }`}
      >
        <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </button>
      {(label || description) && (
        <label htmlFor={id} className="cursor-pointer select-none">
          {label && <span className="block text-sm font-semibold text-charcoal-900">{label}</span>}
          {description && <span className="block text-xs text-slate-500">{description}</span>}
        </label>
      )}
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md' }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  size?: 'sm' | 'md'
}) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`shrink-0 whitespace-nowrap rounded-lg font-semibold transition ${size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm'} ${
            value === o.value ? 'bg-white text-burgundy-800 shadow-sm' : 'text-slate-500 hover:text-charcoal-800'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Page-level tabs. One row on every screen size: on narrow screens the row scrolls
 * sideways instead of wrapping or overflowing the page.
 */
export function Tabs<T extends string>({ value, onChange, tabs }: {
  value: T
  onChange: (v: T) => void
  tabs: { value: T; label: ReactNode; icon?: ReactNode; count?: number }[]
}) {
  return (
    <div className="no-print -mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist">
      <div className="flex w-max min-w-full gap-1 border-b border-slate-200">
        {tabs.map((tb) => {
          const on = tb.value === value
          return (
            <button
              key={tb.value}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(tb.value)}
              className={`-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
                on ? 'border-burgundy-800 text-burgundy-800' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-charcoal-900'
              }`}
            >
              {tb.icon}
              {tb.label}
              {tb.count !== undefined && (
                <span className={`rounded-full px-1.5 text-[11px] ${on ? 'bg-burgundy-100 text-burgundy-800' : 'bg-slate-100 text-slate-500'}`}>{tb.count}</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Filter/toolbar row: inputs grow, actions stay together; stacks cleanly on phones. */
export function Toolbar({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 p-4 xl:flex-row xl:items-end">
      <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end [&>*]:min-w-0 lg:[&>*]:flex-1">{children}</div>
      {actions && <div className="flex flex-wrap items-center gap-2 xl:justify-end">{actions}</div>}
    </div>
  )
}

// ───────────── Badges ─────────────
const tones = {
  green: 'bg-sage-50 text-sage-800 border-sage-200',
  amber: 'bg-amberGold-50 text-amberGold-800 border-amberGold-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  gray: 'bg-slate-50 text-slate-600 border-slate-200',
  burgundy: 'bg-burgundy-50 text-burgundy-800 border-burgundy-200',
} as const
export type Tone = keyof typeof tones

export function Badge({ tone = 'gray', children, icon }: { tone?: Tone; children: ReactNode; icon?: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>
      {icon}
      {children}
    </span>
  )
}

export function InvoiceStatusBadge({ status, overdue }: { status: string; overdue?: boolean }) {
  const { t } = useT()
  if (overdue && status !== 'paid' && status !== 'void') return <Badge tone="red">{t('fees.overdue')}</Badge>
  const map: Record<string, Tone> = { paid: 'green', partial: 'amber', unpaid: 'gray', void: 'gray' }
  return <Badge tone={map[status] ?? 'gray'}>{t(`fees.status.${status}` as never)}</Badge>
}

// ───────────── Feedback states ─────────────
export function Spinner({ label }: { label?: string }) {
  const { t } = useT()
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
      <Loader2 className="h-5 w-5 animate-spin text-burgundy-700" />
      {label ?? t('common.loading')}
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/70 ${className}`} />
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-cream-100 text-burgundy-700">{icon ?? <Inbox className="h-6 w-6" />}</div>
      <h3 className="font-heading text-base font-semibold text-charcoal-900">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useT()
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <AlertTriangle className="h-7 w-7 text-red-500" />
      <p className="text-sm text-slate-600">{message ?? t('common.error')}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}

export function Alert({ tone = 'amber', children, icon }: { tone?: 'amber' | 'red' | 'blue' | 'green'; children: ReactNode; icon?: ReactNode }) {
  const map = {
    amber: 'border-amberGold-200 bg-amberGold-50 text-amberGold-800',
    red: 'border-red-200 bg-red-50 text-red-700',
    blue: 'border-blue-200 bg-blue-50 text-blue-800',
    green: 'border-sage-200 bg-sage-50 text-sage-800',
  }
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${map[tone]}`}>
      {icon ?? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="flex-1">{children}</div>
    </div>
  )
}

// ───────────── Modal ─────────────
export function Modal({ open, onClose, title, children, footer, size = 'md' }: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open) return null
  const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-charcoal-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative flex max-h-[92vh] w-full ${widths[size]} animate-scale-in flex-col rounded-t-2xl bg-white shadow-elevated sm:rounded-2xl`}>
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-heading text-lg font-semibold text-charcoal-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 sm:rounded-b-2xl">{footer}</footer>}
      </div>
    </div>
  )
}

// ───────────── Misc ─────────────
/** Initials, or the picture when `student` (the student's id) has one. */
export function Avatar({ name, student, size = 'md', tone = 'burgundy' }: { name: string; student?: number; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; tone?: 'burgundy' | 'amber' | 'sage' }) {
  const sizes = { xs: 'h-6 w-6 text-[9px]', sm: 'h-8 w-8 text-[11px]', md: 'h-10 w-10 text-xs', lg: 'h-14 w-14 text-base', xl: 'h-20 w-20 text-xl' }
  const photo = usePhoto(student, size === 'lg' || size === 'xl' ? 'photo' : 'thumb')
  const tonesMap = {
    burgundy: 'bg-burgundy-100 text-burgundy-800',
    amber: 'bg-amberGold-100 text-amberGold-800',
    sage: 'bg-sage-100 text-sage-800',
  }
  if (photo) return <img src={photo} alt="" className={`shrink-0 rounded-full object-cover ${sizes[size]}`} />
  return <div className={`flex shrink-0 items-center justify-center rounded-full font-bold ${sizes[size]} ${tonesMap[tone]}`}>{initials(name)}</div>
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const { t } = useT()
  if (total <= pageSize) return null
  const pages = Math.ceil(total / pageSize)
  return (
    <div className="no-print flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
      <span>{t('common.showing', { from: (page - 1) * pageSize + 1, to: Math.min(page * pageSize, total), total })}</span>
      <div className="flex items-center gap-1">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} icon={<ChevronLeft className="h-3.5 w-3.5" />}>
          {t('common.prev')}
        </Button>
        <span className="px-2 font-semibold text-charcoal-800">
          {page}/{pages}
        </span>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          {t('common.next')}
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  )
}

/** Responsive table wrapper: horizontal scroll inside the card, never the page. */
export function TableWrap({ children }: { children: ReactNode }) {
  // `relative` keeps absolutely-positioned helpers (e.g. sr-only labels) inside the scroller.
  return <div className="relative max-w-full overflow-x-auto">{children}</div>
}

export const th = 'whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500'
export const td = 'whitespace-nowrap px-4 py-3 text-sm text-charcoal-800'
