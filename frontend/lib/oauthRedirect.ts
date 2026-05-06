/** Session storage keys for OAuth redirect flow (/auth/callback). */
const STATE_KEY = 'wordy_oauth_state'
const PROVIDER_KEY = 'wordy_oauth_provider'
const NEXT_KEY = 'wordy_oauth_next'

export type OAuthProvider = 'google' | 'github'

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
}
