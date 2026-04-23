'use client'

import { createContext, useContext, useEffect, useState } from 'react'

const SESSION_KEY = 'wordy_session'

export interface User {
  email: string
  name: string
  phone?: string
  organization?: string
  /** Data URL de imagen (sesión local); no usar en producción sin optimizar. */
  avatarUrl?: string
}

function normalizeUser(raw: unknown): User | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const email = typeof o.email === 'string' ? o.email : ''
  if (!email) return null
  const name =
    typeof o.name === 'string' && o.name.trim() ? o.name.trim() : email.split('@')[0] || 'Usuario'
  const avatarUrl =
    typeof o.avatarUrl === 'string' && o.avatarUrl.startsWith('data:image/') ? o.avatarUrl : undefined
  return {
    email,
    name,
    phone: typeof o.phone === 'string' ? o.phone : undefined,
    organization: typeof o.organization === 'string' ? o.organization : undefined,
    avatarUrl,
  }
}

function loadSession(): User | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    return normalizeUser(JSON.parse(raw))
  } catch {
    return null
  }
}

function persistUser(u: User) {
  if (typeof window === 'undefined') return
  localStorage.setItem(SESSION_KEY, JSON.stringify(u))
}

interface AuthContextType {
  user: User | null
  /** `false` hasta leer `localStorage` en el cliente; evita redirigir a login antes de hidratar la sesión. */
  sessionReady: boolean
  login: (email: string, name?: string) => void
  logout: () => void
  updateProfile: (data: User) => void
  isAuthenticated: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  /** Siempre null en el primer render (SSR + hidratación) para evitar mismatch con localStorage. */
  const [user, setUser] = useState<User | null>(null)
  const [sessionReady, setSessionReady] = useState(false)

  useEffect(() => {
    setUser(loadSession())
    setSessionReady(true)
  }, [])

  const login = (email: string, name?: string) => {
    const display = name?.trim() || email.split('@')[0] || 'Usuario'
    const newUser: User = { email, name: display }
    setUser(newUser)
    persistUser(newUser)
  }

  const logout = () => {
    setUser(null)
    setSessionReady(true)
    if (typeof window !== 'undefined') {
      localStorage.removeItem(SESSION_KEY)
    }
  }

  const updateProfile = (data: User) => {
    setUser(data)
    persistUser(data)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionReady,
        login,
        logout,
        updateProfile,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
