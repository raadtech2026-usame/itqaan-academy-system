import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, setUnauthorizedHandler } from './api'

export interface User {
  id: number
  username: string
  fullName: string
  role: 'admin' | 'manager' | 'teacher'
  phone: string | null
  mustChangePassword: boolean
  permissions: string[]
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
      setApp(await api.get<AppSettings>('/settings/app'))
    } catch {
      /* not signed in or forced password change */
    }
  }, [])

  const setUser = useCallback(
    (u: User) => {
      setUserState(u)
      if (!u.mustChangePassword) refreshApp()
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

  const login = useCallback(
    async (username: string, password: string) => {
      const r = await api.post<{ user: User }>('/auth/login', { username, password })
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
    () => ({ user, app, ready, login, logout, setUser, refreshApp, can }),
    [user, app, ready, login, logout, setUser, refreshApp, can],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
