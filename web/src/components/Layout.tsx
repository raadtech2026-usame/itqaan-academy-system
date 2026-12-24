import {
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  ClipboardCheck,
  Contact,
  Globe,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { date } from '../lib/format'
import { useT, type TKey } from '../lib/i18n'
import { todayISO } from '../lib/format'
import { Avatar } from './ui'
import { ChangePasswordModal } from './ChangePassword'
import { REPORT_PERMISSIONS } from '../lib/permissions'

interface NavItem {
  to: string
  label: TKey
  icon: LucideIcon
  /** A list means "any of these". */
  permission: string | readonly string[]
}
interface NavSection {
  label: TKey
  items: NavItem[]
}

/** Navigation registry — new modules add an entry here (gated by permission). */
const NAV: NavSection[] = [
  {
    label: 'nav.section.main',
    items: [{ to: '/', label: 'nav.dashboard', icon: LayoutDashboard, permission: 'dashboard.teacher' }],
  },
  {
    label: 'nav.section.academics',
    items: [
      { to: '/students', label: 'nav.students', icon: Users, permission: 'students.read' },
      { to: '/enroll', label: 'nav.enroll', icon: UserPlus, permission: 'students.write' },
      { to: '/families', label: 'nav.families', icon: Contact, permission: 'students.write' },
      { to: '/attendance', label: 'nav.attendance', icon: ClipboardCheck, permission: 'attendance.write' },
      { to: '/hifdh', label: 'nav.hifdh', icon: BookOpenCheck, permission: 'hifdh.read' },
      { to: '/schedule', label: 'nav.schedule', icon: CalendarClock, permission: 'schedule.read' },
      { to: '/classes', label: 'nav.classes', icon: BookOpen, permission: 'classes.write' },
    ],
  },
  {
    label: 'nav.section.finance',
    items: [
      { to: '/fees', label: 'nav.fees', icon: Wallet, permission: 'fees.read' },
      { to: '/reports', label: 'nav.reports', icon: BarChart3, permission: REPORT_PERMISSIONS },
    ],
  },
  {
    label: 'nav.section.help',
    items: [{ to: '/guide', label: 'nav.guide', icon: HelpCircle, permission: 'dashboard.teacher' }],
  },
  {
    label: 'nav.section.admin',
    items: [
      { to: '/staff', label: 'nav.teachers', icon: UsersRound, permission: 'staff.manage' },
      { to: '/website', label: 'nav.website', icon: Globe, permission: 'website.manage' },
      { to: '/settings', label: 'nav.settings', icon: Settings, permission: 'settings.manage' },
    ],
  },
]

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useT()
  const { can, app } = useAuth()
  return (
    <div className="flex h-full flex-col bg-burgundy-950 text-cream-100">
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <img src="/logo.jpg" alt="" className="h-11 w-11 rounded-full border-2 border-amberGold-400/70 bg-white object-cover" />
        <div className="min-w-0">
          <div className="truncate font-heading text-[15px] font-bold tracking-tight text-white">
            ITQAAN <span className="font-medium text-amberGold-400">ACADEMY</span>
          </div>
          <div className="truncate text-[11px] text-cream-300/70">{app?.school.nameAr || t('app.system')}</div>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6" aria-label="Main">
        {NAV.map((section) => {
          const items = section.items.filter((i) => can(i.permission))
          if (!items.length) return null
          return (
            <div key={section.label}>
              <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-cream-300/45">{t(section.label)}</div>
              <div className="space-y-0.5">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        isActive ? 'bg-white/10 text-white' : 'text-cream-200/75 hover:bg-white/5 hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-amberGold-400" />}
                        <item.icon className={`h-[18px] w-[18px] ${isActive ? 'text-amberGold-400' : 'text-cream-300/60 group-hover:text-cream-100'}`} />
                        {t(item.label)}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          )
        })}
      </nav>
      <div className="border-t border-white/10 px-5 py-4 text-[11px] leading-relaxed text-cream-300/55">
        {app?.school.address}
        <br />
        {app?.school.phone}
      </div>
    </div>
  )
}

export default function Layout() {
  const { t, lang, setLang } = useT()
  const { user, logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setMobileOpen(false)
    setMenuOpen(false)
  }, [location.pathname])

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <Sidebar />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-charcoal-900/50" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85%] animate-fade-up shadow-elevated">
            <button
              type="button"
              className="absolute right-3 top-5 z-10 rounded-lg p-1.5 text-cream-200 hover:bg-white/10"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      {/* Top bar */}
      <header className="no-print sticky top-0 z-20 border-b border-slate-200/70 bg-cream-50/85 backdrop-blur-md">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            className="rounded-xl border border-slate-200 bg-white p-2 text-charcoal-800 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden text-sm text-slate-500 sm:block">
            <span className="font-semibold text-charcoal-800">{t('common.today')}</span> · {date(todayISO(), lang)}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-bold" role="group" aria-label="Language">
              {(['so', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLang(l)}
                  aria-pressed={lang === l}
                  className={`rounded-lg px-2.5 py-1.5 transition ${lang === l ? 'bg-burgundy-800 text-white' : 'text-slate-500 hover:text-charcoal-900'}`}
                >
                  {l === 'so' ? 'SO' : 'EN'}
                </button>
              ))}
            </div>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2.5 rounded-xl border border-transparent py-1 pl-1 pr-2 transition hover:border-slate-200 hover:bg-white"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <Avatar name={user?.fullName ?? '?'} size="sm" tone={user?.role === 'admin' ? 'burgundy' : user?.role === 'manager' ? 'amber' : 'sage'} />
                <div className="hidden text-left sm:block">
                  <div className="max-w-[140px] truncate text-sm font-semibold leading-tight text-charcoal-900">{user?.fullName}</div>
                  <div className="text-[11px] leading-tight text-slate-500">{t(`role.${user?.role ?? 'teacher'}`)}</div>
                </div>
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                  <div role="menu" className="absolute right-0 z-20 mt-2 w-56 animate-scale-in overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-elevated">
                    <div className="border-b border-slate-100 px-4 py-2.5">
                      <div className="text-sm font-semibold text-charcoal-900">{user?.fullName}</div>
                      <div className="text-xs text-slate-500">@{user?.username}</div>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        setPwOpen(true)
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-charcoal-800 hover:bg-cream-50"
                    >
                      <KeyRound className="h-4 w-4 text-slate-500" /> {t('auth.changePassword')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={logout}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" /> {t('auth.logout')}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Outlet />
      </main>

      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </div>
  )
}
