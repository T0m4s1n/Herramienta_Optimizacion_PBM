import { ApiError, pbmFetch } from '@/lib/pbmApi'
import type { PublicUser } from '@/lib/authAccounts'

export const PENDING_2FA_KEY = 'wordy_pending_2fa_v1'

export interface Pending2FAState {
  pendingToken: string
  expiresAt: number
}

export function storePending2FA(state: Pending2FAState) {
  if (typeof window === 'undefined') return
  sessionStorage.setItem(PENDING_2FA_KEY, JSON.stringify(state))
}

export function loadPending2FA(): Pending2FAState | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(PENDING_2FA_KEY)
    if (!raw) return null
    const state = JSON.parse(raw) as Pending2FAState
    if (Date.now() > state.expiresAt) {
      sessionStorage.removeItem(PENDING_2FA_KEY)
      return null
    }
    return state
  } catch {
    return null
  }
}

export function clearPending2FA() {
  if (typeof window === 'undefined') return
  sessionStorage.removeItem(PENDING_2FA_KEY)
}

export async function verifyTwoFactor(
  pendingToken: string,
  code: string,
): Promise<{ ok: true; user: PublicUser; token: string } | { ok: false; reason: 'INVALID_2FA_CODE' | 'PENDING_2FA_EXPIRED' | 'UNKNOWN' }> {
  try {
    const data = await pbmFetch<{ user: PublicUser; token: string }>('/api/auth/2fa/verify', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ pendingToken, code }),
    })
    return { ok: true, user: data.user, token: data.token }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'INVALID_2FA_CODE') return { ok: false, reason: 'INVALID_2FA_CODE' }
    if (err instanceof ApiError && err.code === 'PENDING_2FA_EXPIRED') return { ok: false, reason: 'PENDING_2FA_EXPIRED' }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function enrollTwoFactor(): Promise<
  | { ok: true; secret: string; qrDataUrl: string; otpauthUri: string }
  | { ok: false; reason: '2FA_ALREADY_ENABLED' | 'UNKNOWN' }
> {
  try {
    const data = await pbmFetch<{ secret: string; qrDataUrl: string; otpauthUri: string }>('/api/auth/2fa/enroll', {
      method: 'POST',
    })
    return { ok: true, ...data }
  } catch (err) {
    if (err instanceof ApiError && err.code === '2FA_ALREADY_ENABLED') return { ok: false, reason: '2FA_ALREADY_ENABLED' }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function confirmTwoFactor(
  code: string,
): Promise<{ ok: true; backupCodes: string[] } | { ok: false; reason: 'INVALID_2FA_CODE' | 'UNKNOWN' }> {
  try {
    const data = await pbmFetch<{ ok: boolean; backupCodes: string[] }>('/api/auth/2fa/confirm', {
      method: 'POST',
      body: JSON.stringify({ code }),
    })
    return { ok: true, backupCodes: data.backupCodes }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'INVALID_2FA_CODE') return { ok: false, reason: 'INVALID_2FA_CODE' }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function recoverWithBackupCode(
  email: string,
  password: string,
  backupCode: string,
): Promise<
  | { ok: true; user: PublicUser; token: string; remainingBackupCodes: number }
  | { ok: false; reason: 'INVALID_CREDENTIALS' | 'INVALID_BACKUP_CODE' | '2FA_NOT_ENABLED' | 'UNKNOWN' }
> {
  try {
    const data = await pbmFetch<{ user: PublicUser; token: string; remainingBackupCodes: number }>(
      '/api/auth/2fa/recover',
      {
        method: 'POST',
        auth: false,
        body: JSON.stringify({ email, password, backupCode }),
      },
    )
    return { ok: true, ...data }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'INVALID_CREDENTIALS') return { ok: false, reason: 'INVALID_CREDENTIALS' }
    if (err instanceof ApiError && err.code === 'INVALID_BACKUP_CODE') return { ok: false, reason: 'INVALID_BACKUP_CODE' }
    if (err instanceof ApiError && err.code === '2FA_NOT_ENABLED') return { ok: false, reason: '2FA_NOT_ENABLED' }
    return { ok: false, reason: 'UNKNOWN' }
  }
}

export async function disableTwoFactor(
  password: string,
  code: string,
): Promise<{ ok: true } | { ok: false; reason: 'INVALID_CREDENTIALS' | 'INVALID_2FA_CODE' | 'UNKNOWN' }> {
  try {
    await pbmFetch('/api/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ password, code }),
    })
    return { ok: true }
  } catch (err) {
    if (err instanceof ApiError && err.code === 'INVALID_CREDENTIALS') return { ok: false, reason: 'INVALID_CREDENTIALS' }
    if (err instanceof ApiError && err.code === 'INVALID_2FA_CODE') return { ok: false, reason: 'INVALID_2FA_CODE' }
    return { ok: false, reason: 'UNKNOWN' }
  }
}
