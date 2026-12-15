import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { clearCache, setAuthToken, setUnauthorizedHandler } from '../api/client'
import { api } from '../api/endpoints'

const STORAGE_KEY = 'cms.session'

export interface SessionUser {
  email: string
  name: string
  role?: string
}

interface Session {
  token: string
  user: SessionUser
  expiresAt: number | null
}

interface AuthValue {
  user: SessionUser | null
  token: string | null
  isAuthenticated: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split('.')[1]
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    return JSON.parse(json)
  } catch {
    return null
  }
}

function sessionFromToken(token: string, fallbackEmail = ''): Session {
  const claims = decodeJwt(token) ?? {}
  const email = (claims.email as string) || fallbackEmail
  return {
    token,
    user: { email, name: (claims.name as string) || email.split('@')[0], role: claims.role as string | undefined },
    expiresAt: typeof claims.exp === 'number' ? claims.exp * 1000 : null,
  }
}

function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Session
    if (s.expiresAt && s.expiresAt <= Date.now()) {
      sessionStorage.removeItem(STORAGE_KEY)
      clearCache()
      return null
    }
    return s
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => {
    const s = loadSession()
    setAuthToken(s?.token ?? null)
    return s
  })

  const logout = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY)
    setAuthToken(null)
    clearCache()
    setSession(null)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const { token } = await api.login(email, password)
    if (!token) throw new Error('Login failed: no token returned')
    const s = sessionFromToken(token, email)
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s))
    setAuthToken(token)
    setSession(s)
  }, [])

  // Any 401 from a protected endpoint ends the session.
  useEffect(() => {
    setUnauthorizedHandler(logout)
    return () => setUnauthorizedHandler(null)
  }, [logout])

  // Log out when the JWT expires.
  useEffect(() => {
    if (!session?.expiresAt) return
    const ms = session.expiresAt - Date.now()
    const t = window.setTimeout(logout, Math.max(ms, 0))
    return () => window.clearTimeout(t)
  }, [session, logout])

  const value = useMemo<AuthValue>(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      isAuthenticated: !!session,
      login,
      logout,
    }),
    [session, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
