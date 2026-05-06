import { ApiError, pbmFetch } from '@/lib/pbmApi'

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000

export type PublicUser = {
  email: string
  name: string
  phone?: string | null
  organization?: string | null
  avatarUrl?: string | null
  socialProviders?: Array<'google' | 'github'>
  emailEditable?: boolean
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

export async function exchangeOAuthCode(input: {
  provider: 'google' | 'github'
  code: string
  redirectUri: string
}): Promise<{ ok: true; user: PublicUser; token: string } | { ok: false; reason: 'SOCIAL_AUTH_FAILED' | 'PROVIDER_NOT_ENABLED' | 'UNKNOWN' }> {
  try {
    const data = await pbmFetch<{ user: PublicUser; token: string }>('/api/auth/oauth/exchange', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({
        provider: input.provider,
        code: input.code,
        redirectUri: input.redirectUri,
      }),
    })
    return { ok: true, user: data.user, token: data.token }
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
}): Promise<{ ok: true; user: PublicUser; token: string } | { ok: false; reason: 'INVALID_CREDENTIALS' | 'UNKNOWN' }> {
  try {
    const data = await pbmFetch<{ user: PublicUser; token: string }>('/api/auth/login', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(input),
    })
    return { ok: true, user: data.user, token: data.token }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'INVALID_CREDENTIALS') {
      return { ok: false, reason: 'INVALID_CREDENTIALS' }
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
