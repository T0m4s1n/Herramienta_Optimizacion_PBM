'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'

import { useAuth } from '@/lib/AuthContext'
import { getStoredToken } from '@/lib/pbmApi'
import {
  exchangeOAuthCode,
  initiateOAuthLinkPassword,
  linkOAuthProviderToAccount,
  type OAuthExchangeResult,
} from '@/lib/authAccounts'
import { storePending2FA } from '@/lib/twoFactor'
import {
  clearLinkIntentEmailFlag,
  clearLinkPasswordOAuthContext,
  clearOAuthSession,
  getOAuthRedirectUri,
  readOAuthSession,
  peekLinkPasswordEmail,
  peekOAuthLinkProviderMode,
} from '@/lib/oauthRedirect'

// Prevent duplicate OAuth code exchange / link initiate in Strict Mode.
const oauthExchangeInFlight = new Map<string, Promise<OAuthExchangeResult>>()
const linkInitiateInFlight = new Map<string, Promise<Awaited<ReturnType<typeof initiateOAuthLinkPassword>>>>()
const linkProviderInFlight = new Map<
  string,
  Promise<Awaited<ReturnType<typeof linkOAuthProviderToAccount>>>
>()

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
        clearLinkPasswordOAuthContext()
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
      const linkEmail = peekLinkPasswordEmail()

      if (!code || !state) {
        if (!cancelled) setMessage('Este enlace no es válido o ya fue usado.')
        return
      }

      if (!savedState || state !== savedState || !provider) {
        clearOAuthSession()
        clearLinkPasswordOAuthContext()
        if (!cancelled) {
          setMessage('La sesión de OAuth expiró. Vuelve a iniciar sesión desde la página de login.')
        }
        return
      }

      const redirectUri = getOAuthRedirectUri()
      const linkProviderMode = peekOAuthLinkProviderMode()

      /* ---- Vincular proveedor a cuenta autenticada (ajustes) ---- */
      if (linkProviderMode) {
        const linkProvKey = `linkprov:${provider}:${code}:${redirectUri}`
        let linkProvPromise = linkProviderInFlight.get(linkProvKey)
        if (!linkProvPromise) {
          linkProvPromise = linkOAuthProviderToAccount({
            provider,
            code,
            redirectUri,
          }).finally(() => {
            setTimeout(() => linkProviderInFlight.delete(linkProvKey), 60_000)
          })
          linkProviderInFlight.set(linkProvKey, linkProvPromise)
        }
        const linkProvResult = await linkProvPromise
        clearOAuthSession()
        window.history.replaceState({}, '', '/auth/callback')

        if (!cancelled && !linkProvResult.ok) {
          if (linkProvResult.reason === 'OAUTH_EMAIL_MISMATCH') {
            const got = linkProvResult.oauthEmail ?? 'otra cuenta'
            const want = linkProvResult.expectedEmail ?? 'tu correo de Wordy'
            setMessage(
              `El correo de ${provider === 'google' ? 'Google' : 'GitHub'} (${got}) no coincide con el de tu cuenta Wordy (${want}). Usa la misma cuenta en ambos servicios.`
            )
            return
          }
          if (linkProvResult.reason === 'UNAUTHORIZED') {
            router.replace('/login?next=' + encodeURIComponent(nextPath || '/account/settings'))
            return
          }
          setMessage(
            linkProvResult.reason === 'PROVIDER_NOT_ENABLED'
              ? 'El inicio de sesión con este proveedor no está disponible en este momento.'
              : 'No se pudo vincular el proveedor. Inténtalo de nuevo.'
          )
          return
        }

        if (!cancelled && linkProvResult.ok) {
          const token = getStoredToken()
          if (token) {
            login(linkProvResult.user, token)
          }
          router.replace(nextPath || '/account/settings?linked=ok')
        }
        return
      }

      /* ---- Vincular contraseña (flujo especial) ---- */
      if (linkEmail) {
        const linkCacheKey = `link:${provider}:${code}:${redirectUri}:${linkEmail}`
        let lp = linkInitiateInFlight.get(linkCacheKey)
        if (!lp) {
          lp = initiateOAuthLinkPassword({
            provider,
            email: linkEmail,
            code,
            redirectUri,
          }).finally(() => {
            setTimeout(() => linkInitiateInFlight.delete(linkCacheKey), 60_000)
          })
          linkInitiateInFlight.set(linkCacheKey, lp)
        }
        const linkResult = await lp
        clearOAuthSession()

        if (!cancelled && !linkResult.ok) {
          clearLinkPasswordOAuthContext()
          if (linkResult.reason === 'OAUTH_PROVIDER_NOT_LINKED') {
            setMessage(
              provider === 'google'
                ? 'Esta cuenta no tiene Google vinculado. En el paso anterior elige GitHub.'
                : 'Esta cuenta no tiene GitHub vinculado. En el paso anterior elige Google.'
            )
            return
          }
          if (linkResult.reason === 'METHOD_ALREADY_EXISTS') {
            router.replace('/login?link=already')
            return
          }
          if (linkResult.reason === 'OAUTH_EMAIL_MISMATCH') {
            const got = linkResult.oauthEmail ?? 'otra cuenta'
            const want = linkResult.expectedEmail ?? linkEmail
            setMessage(
              `La cuenta de ${provider === 'google' ? 'Google' : 'GitHub'} que usaste (${got}) no coincide con el correo que intentas vincular (${want}). Usa la cuenta correcta para continuar.`
            )
            return
          }
          setMessage(
            linkResult.reason === 'PROVIDER_NOT_ENABLED'
              ? 'El inicio de sesión con este proveedor no está disponible en este momento.'
              : 'No se pudo validar tu identidad. Inténtalo de nuevo.'
          )
          return
        }

        if (!cancelled && linkResult.ok) {
          clearLinkIntentEmailFlag()
          window.history.replaceState({}, '', '/auth/callback')
          router.replace(`/auth/link/create-password?token=${encodeURIComponent(linkResult.linkToken)}`)
        }
        return
      }

      /* ---- Login social normal ---- */
      const cacheKey = `${provider}:${code}:${redirectUri}`
      let exchangePromise = oauthExchangeInFlight.get(cacheKey)
      if (!exchangePromise) {
        exchangePromise = exchangeOAuthCode({ provider, code, redirectUri }).finally(() => {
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
            ? 'El inicio de sesión con este proveedor no está disponible en este momento.'
            : 'No se pudo validar tu cuenta. Inténtalo de nuevo.'
        )
        return
      }

      if (!cancelled && result.ok && result.kind === 'requires_2fa') {
        storePending2FA({ pendingToken: result.pendingToken, expiresAt: result.expiresAt })
        const verifyNext = nextPath || '/projects/new'
        router.replace(`/login/verify?next=${encodeURIComponent(verifyNext)}`)
        return
      }

      if (!cancelled && result.ok && result.kind === 'session') {
        login(result.user, result.token)
        const next = nextPath || '/projects/new'
        if (!result.user.totpEnabled) {
          router.replace(`/login/offer-2fa?next=${encodeURIComponent(next)}`)
          return
        }
        router.replace(next)
      }
    }

    finish().catch(() => {
      clearOAuthSession()
      clearLinkPasswordOAuthContext()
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
