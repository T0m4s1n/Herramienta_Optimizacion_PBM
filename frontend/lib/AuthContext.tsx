'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { pbmFetch, setStoredToken, getStoredToken, resetSessionExpiredGuard } from '@/lib/pbmApi'

export interface User {
  email: string
  name: string
  phone?: string | null
  organization?: string | null
  /** Foto de perfil: `data:image/...` (subida local) o `https://…` (ej. GitHub, Google). */
  avatarUrl?: string | null
  socialProviders?: Array<'google' | 'github'>
  /** Usuario de GitHub (@login) cuando está vinculado; lo envía la API. */
  githubLogin?: string | null
  emailEditable?: boolean
  totpEnabled?: boolean
}

function normalizeUser(raw: unknown): User | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const email = typeof o.email === 'string' ? o.email : ''
  if (!email) return null
  const name =
    typeof o.name === 'string' && o.name.trim() ? o.name.trim() : email.split('@')[0] || 'Usuario'
  const rawAvatar = typeof o.avatarUrl === 'string' ? o.avatarUrl.trim() : ''
  const avatarUrl =
    rawAvatar &&
    (rawAvatar.startsWith('data:image/') || /^https?:\/\//i.test(rawAvatar))
      ? rawAvatar
      : undefined
  return {
    email,
    name,
    phone: typeof o.phone === 'string' ? o.phone : undefined,
    organization: typeof o.organization === 'string' ? o.organization : undefined,
    avatarUrl,
    socialProviders: Array.isArray(o.socialProviders)
      ? o.socialProviders.filter((p): p is 'google' | 'github' => p === 'google' || p === 'github')
      : [],
    githubLogin:
      typeof o.githubLogin === 'string' && o.githubLogin.trim() ? o.githubLogin.trim() : null,
    emailEditable: typeof o.emailEditable === 'boolean' ? o.emailEditable : true,
    totpEnabled: typeof o.totpEnabled === 'boolean' ? o.totpEnabled : false,
  }
}

interface AuthContextType {
  user: User | null
  /** `false` hasta leer `localStorage` en el cliente; evita redirigir a login antes de hidratar la sesión. */
  sessionReady: boolean
  login: (user: User, token: string) => void
  logout: () => Promise<void>
  updateProfile: (data: User) => Promise<boolean>
  isAuthenticated: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  /** Siempre null en el primer render (SSR + hidratación) para evitar mismatch con localStorage. */
  const [user, setUser] = useState<User | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    const handle2faRequired = () => {
      if (!pathname?.startsWith('/login')) {
        router.push('/login/verify?reason=verify_required')
      }
    }
    window.addEventListener('pbm:2fa_required', handle2faRequired)
    return () => window.removeEventListener('pbm:2fa_required', handle2faRequired)
  }, [router, pathname])

  useEffect(() => {
    const handleSessionExpired = () => {
      setStoredToken(null)
      setUser(null)
      setSessionReady(true)
      if (pathname?.startsWith('/login')) return
      const nextPath = pathname || '/proyectos'
      router.replace(`/login?reason=session_expired&next=${encodeURIComponent(nextPath)}`)
    }
    window.addEventListener('pbm:session_expired', handleSessionExpired)
    return () => window.removeEventListener('pbm:session_expired', handleSessionExpired)
  }, [router, pathname])

  useEffect(() => {
    const bootstrap = async () => {
      const token = getStoredToken()
      if (!token) {
        setUser(null)
        setSessionReady(true)
        return
      }
      try {
        const data = await pbmFetch<{ user: User }>('/api/auth/me')
        setUser(normalizeUser(data.user))
      } catch {
        setStoredToken(null)
        setUser(null)
      } finally {
        setSessionReady(true)
      }
    }
    void bootstrap()
  }, [])

  const login = (inputUser: User, token: string) => {
    const newUser = normalizeUser(inputUser)
    if (!newUser) return
    resetSessionExpiredGuard()
    setUser(newUser)
    setStoredToken(token)
  }

  const logout = async () => {
    try {
      await pbmFetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // ignore logout errors and clear local session anyway
    }
    setUser(null)
    setSessionReady(true)
    setStoredToken(null)
  }

  const updateProfile = async (data: User) => {
    try {
      const payload = {
        email: data.email,
        name: data.name,
        phone: data.phone ?? null,
        organization: data.organization ?? null,
        avatarUrl: data.avatarUrl ?? null,
      }
      const res = await pbmFetch<{ user: User }>('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
      const normalized = normalizeUser(res.user)
      if (!normalized) return false
      setUser(normalized)
      return true
    } catch {
      return false
    }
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
