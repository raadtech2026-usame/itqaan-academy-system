import { Menu } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { menuFor } from '../lib/nav'

/** The pages people open most, in order; the first four this person may open are shown. */
const FIRST = ['/', '/attendance', '/hifdh', '/students', '/fees', '/schedule', '/reports']

/** Thumb-reach menu of the phone app. Everything else is behind "Menu". */
export function BottomNav({ onMenu }: { onMenu: () => void }) {
  const { t } = useT()
  const { user } = useAuth()
  const open = menuFor(user?.permissions ?? [])
  const items = FIRST.flatMap((to) => open.filter((i) => i.to === to)).slice(0, 4)
  const cell = 'flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold'
  return (
    <nav className="app-nav no-print fixed inset-x-0 z-30 flex border-t border-slate-200 bg-white lg:hidden" aria-label={t('app.menu')}>
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => `${cell} ${isActive ? 'text-burgundy-800' : 'text-slate-500'}`}>
          <i.icon className="h-[22px] w-[22px]" />
          <span className="max-w-full truncate px-0.5">{t(i.label)}</span>
        </NavLink>
      ))}
      <button type="button" className={`${cell} text-slate-500`} onClick={onMenu}>
        <Menu className="h-[22px] w-[22px]" />
        <span>{t('app.menu')}</span>
      </button>
    </nav>
  )
}
