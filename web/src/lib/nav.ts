import { BarChart3, BookOpen, BookOpenCheck, CalendarClock, ClipboardCheck, Contact, Globe, HelpCircle, LayoutDashboard, Settings, UserPlus, Users, UsersRound, Wallet, type LucideIcon } from 'lucide-react'
import type { TKey } from './i18n'
import { REPORT_PERMISSIONS } from './permissions'

export interface NavItem {
  to: string
  label: TKey
  icon: LucideIcon
  /** A list means "any of these". */
  permission: string | readonly string[]
}
export interface NavSection {
  label: TKey
  items: NavItem[]
}

/** Navigation registry — new modules add an entry here (gated by permission). */
export const NAV: NavSection[] = [
  {
    label: 'nav.section.main',
    items: [
      { to: '/', label: 'nav.dashboard', icon: LayoutDashboard, permission: 'dashboard.teacher' },
      // Not under Finance: every area brings its own reports.
      { to: '/reports', label: 'nav.reports', icon: BarChart3, permission: REPORT_PERMISSIONS },
    ],
  },
  {
    label: 'nav.section.academics',
    items: [
      { to: '/students', label: 'nav.students', icon: Users, permission: 'students.read' },
      { to: '/enroll', label: 'nav.enroll', icon: UserPlus, permission: 'students.write' },
      { to: '/families', label: 'nav.families', icon: Contact, permission: 'students.write' },
      { to: '/attendance', label: 'nav.attendance', icon: ClipboardCheck, permission: 'attendance.read' },
      { to: '/hifdh', label: 'nav.hifdh', icon: BookOpenCheck, permission: 'hifdh.read' },
      { to: '/schedule', label: 'nav.schedule', icon: CalendarClock, permission: 'schedule.read' },
      { to: '/classes', label: 'nav.classes', icon: BookOpen, permission: 'classes.write' },
    ],
  },
  {
    label: 'nav.section.finance',
    items: [
      { to: '/fees', label: 'nav.fees', icon: Wallet, permission: 'fees.read' },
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

export const allows = (perms: readonly string[], p: string | readonly string[]) =>
  perms.includes('*') || (typeof p === 'string' ? [p] : p).some((x) => perms.includes(x))

/** The menu items someone with these permissions gets (also the preview on the Staff page). */
export const menuFor = (perms: readonly string[]) => NAV.flatMap((s) => s.items).filter((i) => allows(perms, i.permission))
