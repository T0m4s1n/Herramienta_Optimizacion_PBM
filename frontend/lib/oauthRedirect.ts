/** Session storage keys for OAuth redirect flow (/auth/callback). */
const STATE_KEY = 'wordy_oauth_state'
const PROVIDER_KEY = 'wordy_oauth_provider'
const NEXT_KEY = 'wordy_oauth_next'

/** Flujo “vincular contraseña” tras colisión login email/OAuth */
export const WORDY_LINK_EMAIL_KEY = 'wordy_oauth_link_email'
export const WORDY_AFTER_LINK_LOGIN_NEXT_KEY = 'wordy_after_link_login_next'

/** Vincular Google/GitHub a la cuenta ya autenticada (ajustes), sin cambiar de usuario. */
export const WORDY_LINK_PROVIDER_KEY = 'wordy_oauth_link_provider'

export type OAuthProvider = 'google' | 'github'

export function peekLinkPasswordEmail(): string | null {
  if (typeof window === 'undefined') return null
  return sessionStorage.getItem(WORDY_LINK_EMAIL_KEY)
}

export function clearLinkPasswordOAuthContext(): void {
  if (typeof window === 'undefined') return
  sessionStorage.removeItem(WORDY_LINK_EMAIL_KEY)
  sessionStorage.removeItem(WORDY_AFTER_LINK_LOGIN_NEXT_KEY)
}

/** Quita solo el email marcado como flujo link (deja intacto WHERE ir tras crear contraseña). */
export function clearLinkIntentEmailFlag(): void {
  if (typeof window === 'undefined') return
  sessionStorage.removeItem(WORDY_LINK_EMAIL_KEY)
}

export function setLinkPasswordOAuthContext(email: string, loginNext?: string | null): void {
  if (typeof window === 'undefined') return
  sessionStorage.setItem(WORDY_LINK_EMAIL_KEY, email.trim().toLowerCase())
  if (loginNext?.trim()) {
    sessionStorage.setItem(WORDY_AFTER_LINK_LOGIN_NEXT_KEY, loginNext.trim())
  } else {
    sessionStorage.removeItem(WORDY_AFTER_LINK_LOGIN_NEXT_KEY)
  }
}

export function consumeAfterLinkLoginNext(): string | null {
  if (typeof window === 'undefined') return null
  const v = sessionStorage.getItem(WORDY_AFTER_LINK_LOGIN_NEXT_KEY)
  sessionStorage.removeItem(WORDY_AFTER_LINK_LOGIN_NEXT_KEY)
  return v
}

export function getOAuthRedirectUri(): string {
  if (typeof window === 'undefined') return ''
  const configured = process.env.NEXT_PUBLIC_OAUTH_REDIRECT_URI?.trim()
  if (configured) return configured
  return `${window.location.origin}/auth/callback`
}

export function startGoogleOAuth(nextPath?: string | null): boolean {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID?.trim()
  if (!clientId) return false

  const redirectUri = getOAuthRedirectUri()
  const state = crypto.randomUUID()
  sessionStorage.setItem(STATE_KEY, state)
  sessionStorage.setItem(PROVIDER_KEY, 'google')
  if (nextPath) {
    sessionStorage.setItem(NEXT_KEY, nextPath)
  } else {
    sessionStorage.removeItem(NEXT_KEY)
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
  })
  window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  return true
}

export function startGithubOAuth(nextPath?: string | null): boolean {
  const clientId = process.env.NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID?.trim()
  if (!clientId) return false

  const redirectUri = getOAuthRedirectUri()
  const state = crypto.randomUUID()
  sessionStorage.setItem(STATE_KEY, state)
  sessionStorage.setItem(PROVIDER_KEY, 'github')
  if (nextPath) {
    sessionStorage.setItem(NEXT_KEY, nextPath)
  } else {
    sessionStorage.removeItem(NEXT_KEY)
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'user:email',
    state,
  })
  window.location.href = `https://github.com/login/oauth/authorize?${params.toString()}`
  return true
}

/** OAuth para verificar identidad y obtener linkToken (no inicia sesión hasta crear contraseña). */
export function startGoogleOAuthLinkPassword(email: string, loginNext?: string | null): boolean {
  setLinkPasswordOAuthContext(email, loginNext)
  return startGoogleOAuth(null)
}

export function startGithubOAuthLinkPassword(email: string, loginNext?: string | null): boolean {
  setLinkPasswordOAuthContext(email, loginNext)
  return startGithubOAuth(null)
}

export function readOAuthSession(): {
  state: string | null
  provider: OAuthProvider | null
  nextPath: string | null
} {
  if (typeof window === 'undefined') {
    return { state: null, provider: null, nextPath: null }
  }
  const state = sessionStorage.getItem(STATE_KEY)
  const p = sessionStorage.getItem(PROVIDER_KEY) as OAuthProvider | null
  const provider = p === 'google' || p === 'github' ? p : null
  const nextPath = sessionStorage.getItem(NEXT_KEY)
  return { state, provider, nextPath }
}

export function clearOAuthSession(): void {
  if (typeof window === 'undefined') return
  sessionStorage.removeItem(STATE_KEY)
  sessionStorage.removeItem(PROVIDER_KEY)
  sessionStorage.removeItem(NEXT_KEY)
  sessionStorage.removeItem(WORDY_LINK_PROVIDER_KEY)
}

export function peekOAuthLinkProviderMode(): boolean {
  if (typeof window === 'undefined') return false
  return sessionStorage.getItem(WORDY_LINK_PROVIDER_KEY) === '1'
}

/** OAuth autorizado: fusiona el proveedor con la sesión actual (mismo correo). */
export function startOAuthLinkProvider(provider: OAuthProvider, nextPath?: string | null): boolean {
  if (typeof window === 'undefined') return false
  sessionStorage.setItem(WORDY_LINK_PROVIDER_KEY, '1')
  return provider === 'google' ? startGoogleOAuth(nextPath) : startGithubOAuth(nextPath)
}
