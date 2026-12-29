import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ChangePasswordForm } from './components/ChangePassword'
import Layout from './components/Layout'
import { ErrorState, Spinner } from './components/ui'
import { useAuth } from './lib/auth'
import { logoUrl } from './lib/brand'
import { useFreshVersion } from './lib/fresh'
import { useT } from './lib/i18n'
import Login from './pages/Login'
import { REPORT_PERMISSIONS } from './lib/permissions'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Students = lazy(() => import('./pages/Students'))
const StudentDetail = lazy(() => import('./pages/StudentDetail'))
const Enroll = lazy(() => import('./pages/Enroll'))
const Attendance = lazy(() => import('./pages/Attendance'))
const Fees = lazy(() => import('./pages/Fees'))
const Staff = lazy(() => import('./pages/Staff'))
const Families = lazy(() => import('./pages/Families'))
const Trash = lazy(() => import('./pages/Trash'))
const Classes = lazy(() => import('./pages/Classes'))
const Schedule = lazy(() => import('./pages/Schedule'))
const Hifdh = lazy(() => import('./pages/Hifdh'))
const HifdhStudent = lazy(() => import('./pages/HifdhStudent'))
const HifdhWeek = lazy(() => import('./pages/HifdhWeek'))
const Guide = lazy(() => import('./pages/Guide'))
const Reports = lazy(() => import('./pages/Reports'))
const SettingsPage = lazy(() => import('./pages/Settings'))
const WebsitePage = lazy(() => import('./pages/Website'))

function Guard({ permission, children }: { permission: string | readonly string[]; children: ReactNode }) {
  const { can } = useAuth()
  return can(permission) ? <>{children}</> : <Navigate to="/" replace />
}

function ForcedPasswordChange() {
  const { t } = useT()
  const { logout } = useAuth()
  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-50 p-4">
      <div className="card w-full max-w-md p-7">
        <img src={logoUrl()} alt="" className="mx-auto mb-4 h-16 w-16 rounded-full border-2 border-amberGold-400 object-cover" />
        <h1 className="mb-5 text-center font-heading text-xl font-bold text-charcoal-900">{t('pw.title')}</h1>
        <ChangePasswordForm forced />
        <button type="button" onClick={logout} className="mt-4 w-full text-center text-sm text-slate-500 hover:text-charcoal-900">
          {t('auth.logout')}
        </button>
      </div>
    </div>
  )
}

export default function App() {
  const { user, ready, offline, retry } = useAuth()
  const { t } = useT()
  useFreshVersion()
  if (!ready) return <Spinner />
  if (offline) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-cream-50 p-6 text-center">
        <img src={logoUrl()} alt="" className="h-20 w-20 rounded-full border border-slate-200 bg-white object-cover" />
        <ErrorState message={t('app.offline')} onRetry={retry} />
      </div>
    )
  }
  if (!user) return <Login />
  if (user.mustChangePassword) return <ForcedPasswordChange />

  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="students" element={<Guard permission="students.read"><Students /></Guard>} />
          <Route path="students/:id" element={<Guard permission="students.read"><StudentDetail /></Guard>} />
          <Route path="enroll" element={<Guard permission="students.write"><Enroll /></Guard>} />
          <Route path="attendance" element={<Guard permission="attendance.read"><Attendance /></Guard>} />
          <Route path="guide" element={<Guide />} />
          <Route path="schedule" element={<Guard permission="schedule.read"><Schedule /></Guard>} />
          <Route path="hifdh" element={<Guard permission="hifdh.read"><Hifdh /></Guard>} />
          <Route path="hifdh/student/:id/week" element={<Guard permission="hifdh.read"><HifdhWeek /></Guard>} />
          <Route path="hifdh/student/:id" element={<Guard permission="hifdh.read"><HifdhStudent /></Guard>} />
          <Route path="fees" element={<Guard permission="fees.read"><Fees /></Guard>} />
          <Route path="fees/invoices/:id" element={<Guard permission="fees.read"><Fees /></Guard>} />
          <Route path="staff" element={<Guard permission="staff.manage"><Staff /></Guard>} />
          <Route path="teachers" element={<Navigate to="/staff" replace />} />
          <Route path="families" element={<Guard permission="students.write"><Families /></Guard>} />
          <Route path="trash" element={<Guard permission="students.write"><Trash /></Guard>} />
          <Route path="classes" element={<Guard permission="classes.write"><Classes /></Guard>} />
          <Route path="reports" element={<Guard permission={REPORT_PERMISSIONS}><Reports /></Guard>} />
          <Route path="website" element={<Guard permission="website.manage"><WebsitePage /></Guard>} />
          <Route path="settings" element={<Guard permission="settings.manage"><SettingsPage /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
