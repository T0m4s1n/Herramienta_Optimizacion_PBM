import type { OAuthProvider } from '@/lib/oauthRedirect'
import { ApiError, pbmFetch } from '@/lib/pbmApi'

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000

export type PublicUser = {
  email: string
  name: string
  phone?: string | null
  organization?: string | null
  avatarUrl?: string | null
  socialProviders?: Array<'google' | 'github'>
  githubLogin?: string | null
  emailEditable?: boolean
  totpEnabled?: boolean
}

export async function registerStoredAccount(input: {
  email: string
  name: string
  password: string
}): Promise<{ ok: true; user: PublicUser; token: string } | { ok: false; reason: 'EMAIL_TAKEN' | 'UNKNOWN' }> {
  try {
    const data = await pbmFetch<{ user: PublicUser; token: string }>('/api/auth/register', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(input),
    })
    return { ok: true, user: data.user, token: data.token }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'EMAIL_TAKEN') return { ok: false, reason: 'EMAIL_TAKEN' }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

type AuthLoginPayload =
  | { user: PublicUser; token: string }
  | { requires_2fa: true; pendingToken: string; expiresAt: number }

export type LoginResult =
  | { ok: true; kind: 'session'; user: PublicUser; token: string }
  | { ok: true; kind: 'requires_2fa'; pendingToken: string; expiresAt: number }
  | { ok: false; reason: 'INVALID_CREDENTIALS' | 'ACCOUNT_EXISTS_WITH_OAUTH' | 'UNKNOWN'; providers?: Array<'google' | 'github'> }

function parseAuthLoginPayload(data: AuthLoginPayload): LoginResult {
  if ('requires_2fa' in data && data.requires_2fa) {
    return { ok: true, kind: 'requires_2fa', pendingToken: data.pendingToken, expiresAt: data.expiresAt }
  }
  const session = data as { user: PublicUser; token: string }
  return { ok: true, kind: 'session', user: session.user, token: session.token }
}

export type OAuthExchangeResult =
  | { ok: true; kind: 'session'; user: PublicUser; token: string }
  | { ok: true; kind: 'requires_2fa'; pendingToken: string; expiresAt: number }
  | { ok: false; reason: 'SOCIAL_AUTH_FAILED' | 'PROVIDER_NOT_ENABLED' | 'UNKNOWN' }

export type OAuthLinkProviderResult =
  | { ok: true; user: PublicUser }
  | {
      ok: false
      reason:
        | 'SOCIAL_AUTH_FAILED'
        | 'PROVIDER_NOT_ENABLED'
        | 'OAUTH_EMAIL_MISMATCH'
        | 'EMAIL_TAKEN'
        | 'INVALID_REDIRECT'
        | 'UNAUTHORIZED'
        | 'UNKNOWN'
      oauthEmail?: string
      expectedEmail?: string
    }

export async function linkOAuthProviderToAccount(input: {
  provider: 'google' | 'github'
  code: string
  redirectUri: string
}): Promise<OAuthLinkProviderResult> {
  try {
    const data = await pbmFetch<{ user: PublicUser }>('/api/account/oauth/link', {
      method: 'POST',
      body: JSON.stringify({
        provider: input.provider,
        code: input.code,
        redirectUri: input.redirectUri,
      }),
    })
    return { ok: true, user: data.user }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'OAUTH_EMAIL_MISMATCH') {
      return {
        ok: false,
        reason: 'OAUTH_EMAIL_MISMATCH',
        oauthEmail:
          typeof err.details?.oauthEmail === 'string' ? err.details.oauthEmail : undefined,
        expectedEmail:
          typeof err.details?.expectedEmail === 'string' ? err.details.expectedEmail : undefined,
      }
    }
    if (err instanceof ApiError && err.code === 'EMAIL_TAKEN') {
      return { ok: false, reason: 'EMAIL_TAKEN' }
    }
    if (err instanceof ApiError && err.code === 'INVALID_REDIRECT') {
      return { ok: false, reason: 'INVALID_REDIRECT' }
    }
    if (err instanceof ApiError && err.code === 'PROVIDER_NOT_ENABLED') {
      return { ok: false, reason: 'PROVIDER_NOT_ENABLED' }
    }
    if (err instanceof ApiError && err.code === 'SOCIAL_AUTH_FAILED') {
      return { ok: false, reason: 'SOCIAL_AUTH_FAILED' }
    }
    if (err instanceof ApiError && err.code === 'UNAUTHORIZED') {
      return { ok: false, reason: 'UNAUTHORIZED' }
    }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function exchangeOAuthCode(input: {
  provider: 'google' | 'github'
  code: string
  redirectUri: string
}): Promise<OAuthExchangeResult> {
  try {
    const data = await pbmFetch<AuthLoginPayload>('/api/auth/oauth/exchange', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({
        provider: input.provider,
        code: input.code,
        redirectUri: input.redirectUri,
      }),
    })
    const parsed = parseAuthLoginPayload(data)
    if (parsed.ok && parsed.kind === 'requires_2fa') {
      return {
        ok: true,
        kind: 'requires_2fa',
        pendingToken: parsed.pendingToken,
        expiresAt: parsed.expiresAt,
      }
    }
    if (parsed.ok && parsed.kind === 'session') {
      return { ok: true, kind: 'session', user: parsed.user, token: parsed.token }
    }
    return { ok: false, reason: 'UNKNOWN' }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'PROVIDER_NOT_ENABLED') {
      return { ok: false, reason: 'PROVIDER_NOT_ENABLED' }
    }
    if (err instanceof ApiError && err.code === 'SOCIAL_AUTH_FAILED') {
      return { ok: false, reason: 'SOCIAL_AUTH_FAILED' }
    }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function loginWithPassword(input: {
  email: string
  password: string
}): Promise<LoginResult> {
  try {
    const data = await pbmFetch<AuthLoginPayload>('/api/auth/login', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(input),
    })
    return parseAuthLoginPayload(data)
  } catch (err) {
    if (err instanceof ApiError && err.code === 'INVALID_CREDENTIALS') {
      return { ok: false, reason: 'INVALID_CREDENTIALS' }
    }
    if (err instanceof ApiError && err.code === 'ACCOUNT_EXISTS_WITH_OAUTH') {
      const raw = err.details?.providers
      const providers = Array.isArray(raw)
        ? raw.filter((p): p is 'google' | 'github' => p === 'google' || p === 'github')
        : []
      return { ok: false, reason: 'ACCOUNT_EXISTS_WITH_OAUTH', providers }
    }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function initiateOAuthLinkPassword(input: {
  provider: OAuthProvider
  email: string
  code: string
  redirectUri: string
}): Promise<
  | { ok: true; linkToken: string }
  | {
      ok: false
      reason:
        | 'SOCIAL_AUTH_FAILED'
        | 'PROVIDER_NOT_ENABLED'
        | 'OAUTH_EMAIL_MISMATCH'
        | 'USER_NOT_FOUND'
        | 'OAUTH_PROVIDER_NOT_LINKED'
        | 'METHOD_ALREADY_EXISTS'
        | 'UNKNOWN'
      oauthEmail?: string
      expectedEmail?: string
    }
> {
  try {
    const data = await pbmFetch<{ linkToken: string }>('/api/auth/link/initiate', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({
        provider: input.provider,
        email: input.email,
        code: input.code,
        redirectUri: input.redirectUri,
      }),
    })
    return { ok: true, linkToken: data.linkToken }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'OAUTH_EMAIL_MISMATCH') {
      return {
        ok: false,
        reason: 'OAUTH_EMAIL_MISMATCH',
        oauthEmail:
          typeof err.details?.oauthEmail === 'string' ? err.details.oauthEmail : undefined,
        expectedEmail:
          typeof err.details?.expectedEmail === 'string' ? err.details.expectedEmail : undefined,
      }
    }
    if (err instanceof ApiError && err.code === 'PROVIDER_NOT_ENABLED') {
      return { ok: false, reason: 'PROVIDER_NOT_ENABLED' }
    }
    if (err instanceof ApiError && err.code === 'SOCIAL_AUTH_FAILED') {
      return { ok: false, reason: 'SOCIAL_AUTH_FAILED' }
    }
    if (err instanceof ApiError && err.code === 'USER_NOT_FOUND') {
      return { ok: false, reason: 'USER_NOT_FOUND' }
    }
    if (err instanceof ApiError && err.code === 'METHOD_ALREADY_EXISTS') {
      return { ok: false, reason: 'METHOD_ALREADY_EXISTS' }
    }
    if (err instanceof ApiError && err.code === 'OAUTH_PROVIDER_NOT_LINKED') {
      return { ok: false, reason: 'OAUTH_PROVIDER_NOT_LINKED' }
    }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export type AccountLinkCompleteResult =
  | { ok: true; kind: 'session'; user: PublicUser; token: string }
  | { ok: true; kind: 'requires_2fa'; pendingToken: string; expiresAt: number }
  | { ok: false; reason: 'INVALID_OR_EXPIRED_LINK_TOKEN' | 'METHOD_ALREADY_EXISTS' | 'VALIDATION_ERROR' | 'UNKNOWN' }

export async function completeAccountLinkPassword(input: {
  linkToken: string
  newPassword: string
}): Promise<AccountLinkCompleteResult> {
  try {
    const data = await pbmFetch<AuthLoginPayload>('/api/auth/link/complete', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({
        linkToken: input.linkToken,
        newPassword: input.newPassword,
      }),
    })
    const parsed = parseAuthLoginPayload(data)
    if (parsed.ok && parsed.kind === 'requires_2fa') {
      return {
        ok: true,
        kind: 'requires_2fa',
        pendingToken: parsed.pendingToken,
        expiresAt: parsed.expiresAt,
      }
    }
    if (parsed.ok && parsed.kind === 'session') {
      return { ok: true, kind: 'session', user: parsed.user, token: parsed.token }
    }
    return { ok: false, reason: 'UNKNOWN' }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'INVALID_OR_EXPIRED_LINK_TOKEN') {
      return { ok: false, reason: 'INVALID_OR_EXPIRED_LINK_TOKEN' }
    }
    if (err instanceof ApiError && err.code === 'METHOD_ALREADY_EXISTS') {
      return { ok: false, reason: 'METHOD_ALREADY_EXISTS' }
    }
    if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
      return { ok: false, reason: 'VALIDATION_ERROR' }
    }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function changeStoredPasswordWithCurrent(opts: {
  currentPlain: string
  newPlain: string
}): Promise<{ ok: true } | { ok: false; reason: 'NO_ACCOUNT' | 'BAD_CURRENT' | 'SAME_PASSWORD' | 'UNKNOWN' }> {
  try {
    await pbmFetch('/api/account/password/change', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword: opts.currentPlain,
        newPassword: opts.newPlain,
      }),
    })
    return { ok: true }
  } catch (err) {
    if (err instanceof ApiError && ['NO_ACCOUNT', 'BAD_CURRENT', 'SAME_PASSWORD'].includes(err.code)) {
      return { ok: false, reason: err.code as 'NO_ACCOUNT' | 'BAD_CURRENT' | 'SAME_PASSWORD' }
    }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function createPasswordResetRequest(
  email: string
): Promise<{ ok: true; token?: string; expiresAt?: number } | { ok: false; reason: 'NOT_FOUND' | 'UNKNOWN' }> {
  try {
    const data = await pbmFetch<{ token?: string; expiresAt?: number }>('/api/auth/password/reset-request', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ email }),
    })
    return { ok: true, token: data.token, expiresAt: data.expiresAt }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'NOT_FOUND') return { ok: false, reason: 'NOT_FOUND' }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function validatePasswordResetToken(
  token: string
): Promise<{ ok: true; email: string } | { ok: false; reason: 'INVALID' | 'EXPIRED' | 'UNKNOWN' }> {
  try {
    const data = await pbmFetch<{ email: string }>(
      `/api/auth/password/reset-validate?token=${encodeURIComponent(token)}`,
      { auth: false }
    )
    return { ok: true, email: data.email }
  } catch (err) {
    if (err instanceof ApiError && (err.code === 'INVALID' || err.code === 'EXPIRED')) {
      return { ok: false, reason: err.code }
    }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function consumePasswordResetToken(
  token: string,
  newPlain: string
): Promise<{ ok: true } | { ok: false; reason: 'INVALID' | 'EXPIRED' | 'UPDATE_FAILED' | 'UNKNOWN' }> {
  try {
    await pbmFetch('/api/auth/password/reset-consume', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ token, newPassword: newPlain }),
    })
    return { ok: true }
  } catch (err) {
    if (err instanceof ApiError && ['INVALID', 'EXPIRED', 'UPDATE_FAILED'].includes(err.code)) {
      return { ok: false, reason: err.code as 'INVALID' | 'EXPIRED' | 'UPDATE_FAILED' }
    }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export function resetLinkFromToken(token: string): string {
  if (typeof window === 'undefined') return `/reset-password?token=${encodeURIComponent(token)}`
  return `${window.location.origin}/reset-password?token=${encodeURIComponent(token)}`
}

export async function deleteStoredAccount(): Promise<{ ok: true; deletedProjects: number } | { ok: false }> {
  try {
    const data = await pbmFetch<{ ok: boolean; deletedProjects?: number }>('/api/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirmText: 'ELIMINAR' }),
    })
    return { ok: !!data.ok, deletedProjects: data.deletedProjects ?? 0 }
  } catch {
    return { ok: false }
  }
}
