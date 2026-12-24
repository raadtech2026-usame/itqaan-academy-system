import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SchoolModule } from '@shared/schools'
import { applyBrand, brand } from './brand'
import { api, setForbiddenHandler, setUnauthorizedHandler } from './api'

export interface User {
  id: number
  username: string
  fullName: string
  role: 'admin' | 'manager' | 'teacher'
  phone: string | null
  mustChangePassword: boolean
  permissions: string[]
  school: string
}

export interface AppSettings {
  school: {
    name: string
    nameAr: string
    tagline: string
    phone: string
    phoneAlt: string
    address: string
    hours: string
    workingDays: number[]
  }
  brand: { code: string; isDefault: boolean; color: string | null; accent: string | null; logo: string | null }
  modules: SchoolModule[]
  currency: string
  teacherAttendanceEditDays: number
}

interface AuthState {
  user: User | null
  app: AppSettings | null
  ready: boolean
  login: (username: string, password: string) => Promise<User>
  logout: () => Promise<void>
  setUser: (u: User) => void
  refreshApp: () => Promise<void>
  /** Re-reads the account (role, permissions) so a change made by the admin shows without signing in again. */
  refreshUser: (force?: boolean) => void
  /** A list means "any of these". */
  can: (permission: string | readonly string[]) => boolean
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null)
  const [app, setApp] = useState<AppSettings | null>(null)
  const [ready, setReady] = useState(false)

  const refreshApp = useCallback(async () => {
    try {
      const a = await api.get<AppSettings>('/settings/app')
      applyBrand(a.brand.isDefault ? null : { ...a.brand, name: a.school.name, nameAr: a.school.nameAr })
      setApp(a)
    } catch {
      /* not signed in or forced password change */
    }
  }, [])

  const setUser = useCallback(
    (u: User) => {
      setUserState(u)
      if (!u.mustChangePassword) refreshApp()
      // The first password change comes before the app settings: show the right school there too.
      else if (u.school !== brand.code) {
        api
          .get<{ name: string; nameAr: string; brand: { code: string; isDefault: boolean; color: string | null; accent: string | null; logo: string | null } }>('/settings/public', { school: u.school })
          .then((s) => {
            applyBrand(s.brand.isDefault ? null : { ...s.brand, name: s.name, nameAr: s.nameAr })
            setUserState({ ...u })
          })
          .catch(() => {})
      }
    },
    [refreshApp],
  )

  useEffect(() => {
    setUnauthorizedHandler(() => setUserState(null))
    api
      .get<{ user: User }>('/auth/me')
      .then((r) => setUser(r.user))
      .catch(() => setUserState(null))
      .finally(() => setReady(true))
  }, [setUser])

  const signedIn = Boolean(user)
  const lastCheck = useRef(0)
  const refreshUser = useCallback(
    (force = false) => {
      if (!signedIn || (!force && Date.now() - lastCheck.current < 10_000)) return
      lastCheck.current = Date.now()
      api
        .get<{ user: User }>('/auth/me')
        // Keep the same object when nothing changed, so open forms are not disturbed.
        .then((r) => setUserState((u) => (u && JSON.stringify(u) !== JSON.stringify(r.user) ? r.user : u)))
        .catch(() => {})
    },
    [signedIn],
  )
  // Check on coming back to the tab, every minute while it is open, and whenever the server says "not allowed".
  useEffect(() => {
    if (!signedIn) return
    const check = () => document.visibilityState === 'visible' && refreshUser()
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    setForbiddenHandler(() => refreshUser())
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      setForbiddenHandler(null)
    }
  }, [signedIn, refreshUser])

  const login = useCallback(
    async (username: string, password: string) => {
      const r = await api.post<{ user: User }>('/auth/login', { username, password, school: brand.code })
      setUser(r.user)
      return r.user
    },
    [setUser],
  )

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {})
    setUserState(null)
  }, [])

  const can = useCallback(
    (p: string | readonly string[]) =>
      Boolean(user && (user.permissions.includes('*') || (typeof p === 'string' ? [p] : p).some((x) => user.permissions.includes(x)))),
    [user],
  )

  const value = useMemo(
    () => ({ user, app, ready, login, logout, setUser, refreshApp, refreshUser, can }),
    [user, app, ready, login, logout, setUser, refreshApp, refreshUser, can],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
