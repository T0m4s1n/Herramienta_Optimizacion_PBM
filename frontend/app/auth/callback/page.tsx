'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'

import { useAuth } from '@/lib/AuthContext'
import { exchangeOAuthCode } from '@/lib/authAccounts'
import { clearOAuthSession, getOAuthRedirectUri, readOAuthSession } from '@/lib/oauthRedirect'

type OAuthExchangeResult =
  | { ok: true; user: { email: string; name: string; phone?: string | null; organization?: string | null; avatarUrl?: string | null }; token: string }
  | { ok: false; reason: 'SOCIAL_AUTH_FAILED' | 'PROVIDER_NOT_ENABLED' | 'UNKNOWN' }

// Prevent duplicate code exchange in development Strict Mode by sharing the same in-flight promise.
const oauthExchangeInFlight = new Map<string, Promise<OAuthExchangeResult>>()

export default function AuthCallbackPage() {
  const router = useRouter()
  const { login } = useAuth()
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    const finish = async () => {
      const params = new URLSearchParams(window.location.search)
      const oauthError = params.get('error')
      if (oauthError) {
        clearOAuthSession()
        if (!cancelled) {
          setMessage(
            oauthError === 'access_denied'
              ? 'Inicio de sesión cancelado.'
              : 'No se pudo completar el inicio de sesión con el proveedor.'
          )
        }
        window.history.replaceState({}, '', '/auth/callback')
        return
      }

      const code = params.get('code')
      const state = params.get('state')
      const { state: savedState, provider, nextPath } = readOAuthSession()

      if (!code || !state) {
        if (!cancelled) setMessage('Este enlace no es válido o ya fue usado.')
        return
      }

      if (!savedState || state !== savedState || !provider) {
        clearOAuthSession()
        if (!cancelled) {
          setMessage('La sesión de OAuth expiró. Vuelve a iniciar sesión desde la página de login.')
        }
        return
      }

      const redirectUri = getOAuthRedirectUri()
      const cacheKey = `${provider}:${code}:${redirectUri}`
      let exchangePromise = oauthExchangeInFlight.get(cacheKey)
      if (!exchangePromise) {
        exchangePromise = exchangeOAuthCode({ provider, code, redirectUri }).finally(() => {
          // Keep entry briefly so immediate duplicate effects reuse the same result.
          setTimeout(() => oauthExchangeInFlight.delete(cacheKey), 60_000)
        })
        oauthExchangeInFlight.set(cacheKey, exchangePromise)
      }
      const result = await exchangePromise
      clearOAuthSession()
      window.history.replaceState({}, '', '/auth/callback')

      if (!cancelled && !result.ok) {
        setMessage(
          result.reason === 'PROVIDER_NOT_ENABLED'
            ? 'OAuth no está configurado en el servidor.'
            : 'No se pudo validar tu cuenta. Inténtalo de nuevo.'
        )
        return
      }

      if (!cancelled && result.ok) {
        login(result.user, result.token)
        router.replace(nextPath || '/proyectos/nuevo')
      }
    }

    finish().catch(() => {
      clearOAuthSession()
      if (!cancelled) setMessage('Ocurrió un error inesperado.')
    })

    return () => {
      cancelled = true
    }
  }, [login, router])

  if (message) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white px-6 font-poppins">
        <p className="mb-6 max-w-md text-center text-sm font-medium text-slate-700">{message}</p>
        <Link
          href="/login"
          className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground"
        >
          Volver al inicio de sesión
        </Link>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-white font-poppins">
      <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden />
      <p className="mt-4 text-sm font-medium text-slate-600">Completando inicio de sesión…</p>
    </div>
  )
}
