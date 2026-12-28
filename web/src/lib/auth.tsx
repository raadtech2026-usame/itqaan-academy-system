import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { FieldMode, FormFieldKey, FormSectionKey } from '@shared/constants'
import type { SchoolModule } from '@shared/schools'
import { isApp, setToken } from './app'
import { applyBrand, brand } from './brand'
import { clearPhotos, loadPhotos } from './photos'
import { api, ApiError, setForbiddenHandler, setUnauthorizedHandler } from './api'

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
  /** Parts of the enrollment form this school does not use. */
  hiddenSections?: FormSectionKey[]
  /** How each built-in question of that form is asked. */
  fieldModes?: Record<FormFieldKey, FieldMode>
  currency: string
  teacherAttendanceEditDays: number
}

interface AuthState {
  user: User | null
  app: AppSettings | null
  ready: boolean
  /** The app was opened without a connection: we cannot tell yet who is signed in. */
  offline: boolean
  retry: () => void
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
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => {
    setReady(false)
    setAttempt((n) => n + 1)
  }, [])

  const refreshApp = useCallback(async () => {
    try {
      const a = await api.get<AppSettings>('/settings/app')
      applyBrand({ ...a.brand, name: a.school.name, nameAr: a.school.nameAr })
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
            applyBrand({ ...s.brand, name: s.name, nameAr: s.nameAr })
            setUserState({ ...u })
          })
          .catch(() => {})
      }
    },
    [refreshApp],
  )

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null)
      setUserState(null)
    })
    api
      .get<{ user: User }>('/auth/me')
      .then((r) => {
        setOffline(false)
        setUser(r.user)
      })
      .catch((e) => {
        setOffline(isApp && !(e instanceof ApiError && e.status < 500))
        setUserState(null)
      })
      .finally(() => setReady(true))
  }, [setUser, attempt])

  const signedIn = Boolean(user)
  const account = user && !user.mustChangePassword ? `${user.school}/${user.id}` : null
  useEffect(() => {
    if (!account) return
    loadPhotos()
    return clearPhotos
  }, [account])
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
    const check = () => {
      if (document.visibilityState !== 'visible') return
      refreshUser()
      loadPhotos(120_000)
    }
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
      const r = await api.post<{ user: User; token?: string }>('/auth/login', { username, password, school: brand.code })
      if (r.token) setToken(r.token)
      setUser(r.user)
      return r.user
    },
    [setUser],
  )

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {})
    setToken(null)
    setUserState(null)
  }, [])

  const can = useCallback(
    (p: string | readonly string[]) =>
      Boolean(user && (user.permissions.includes('*') || (typeof p === 'string' ? [p] : p).some((x) => user.permissions.includes(x)))),
    [user],
  )

  const value = useMemo(
    () => ({ user, app, ready, offline, retry, login, logout, setUser, refreshApp, refreshUser, can }),
    [user, app, ready, offline, retry, login, logout, setUser, refreshApp, refreshUser, can],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
