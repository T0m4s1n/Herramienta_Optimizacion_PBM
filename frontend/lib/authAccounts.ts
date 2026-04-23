/**
 * Cuentas y recuperación de contraseña en localStorage (demo local).
 * En producción sustituir por API + correo real.
 */

const ACCOUNTS_KEY = 'wordy_accounts_v1'
const RESET_TOKENS_KEY = 'wordy_password_reset_v1'

/** Duración del enlace de recuperación . */
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000 // 60 minutos

const RESET_TTL_MS = PASSWORD_RESET_TTL_MS

export type StoredAccount = {
 email: string
 name: string
 passwordHash: string
}

export type ResetTokenRecord = {
 token: string
 email: string
 expiresAt: number
}

function normEmail(email: string) {
 return email.trim().toLowerCase()
}

export async function hashPassword(plain: string): Promise<string> {
 const enc = new TextEncoder().encode(plain)
 const buf = await crypto.subtle.digest('SHA-256', enc)
 return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function readAccounts(): StoredAccount[] {
 if (typeof window === 'undefined') return []
 try {
  const raw = localStorage.getItem(ACCOUNTS_KEY)
  if (!raw) return []
  const parsed = JSON.parse(raw) as unknown
  if (!Array.isArray(parsed)) return []
  return parsed.filter(
   (x): x is StoredAccount =>
    !!x &&
    typeof x === 'object' &&
    typeof (x as StoredAccount).email === 'string' &&
    typeof (x as StoredAccount).name === 'string' &&
    typeof (x as StoredAccount).passwordHash === 'string'
  )
 } catch {
  return []
 }
}

function writeAccounts(list: StoredAccount[]) {
 localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list))
}

function readResetTokens(): ResetTokenRecord[] {
 if (typeof window === 'undefined') return []
 try {
  const raw = localStorage.getItem(RESET_TOKENS_KEY)
  if (!raw) return []
  const parsed = JSON.parse(raw) as unknown
  if (!Array.isArray(parsed)) return []
  return parsed.filter(
   (x): x is ResetTokenRecord =>
    !!x &&
    typeof x === 'object' &&
    typeof (x as ResetTokenRecord).token === 'string' &&
    typeof (x as ResetTokenRecord).email === 'string' &&
    typeof (x as ResetTokenRecord).expiresAt === 'number'
  )
 } catch {
  return []
 }
}

function writeResetTokens(list: ResetTokenRecord[]) {
 localStorage.setItem(RESET_TOKENS_KEY, JSON.stringify(list))
}

export function getStoredAccountByEmail(email: string): StoredAccount | null {
 const e = normEmail(email)
 return readAccounts().find((a) => normEmail(a.email) === e) ?? null
}

export function emailHasStoredAccount(email: string): boolean {
 return getStoredAccountByEmail(email) !== null
}

export async function registerStoredAccount(input: {
 email: string
 name: string
 password: string
}): Promise<{ ok: true } | { ok: false; reason: 'EMAIL_TAKEN' }> {
 const email = normEmail(input.email)
 if (getStoredAccountByEmail(email)) return { ok: false, reason: 'EMAIL_TAKEN' }
 const passwordHash = await hashPassword(input.password)
 const list = readAccounts()
 list.push({ email: input.email.trim(), name: input.name.trim(), passwordHash })
 writeAccounts(list)
 return { ok: true }
}

export async function verifyStoredPassword(email: string, plain: string): Promise<boolean> {
 const acc = getStoredAccountByEmail(email)
 if (!acc) return false
 const h = await hashPassword(plain)
 return h === acc.passwordHash
}

export async function updateStoredAccountPassword(email: string, newPlain: string): Promise<boolean> {
 const e = normEmail(email)
 const list = readAccounts()
 const i = list.findIndex((a) => normEmail(a.email) === e)
 if (i < 0) return false
 list[i] = { ...list[i], passwordHash: await hashPassword(newPlain) }
 writeAccounts(list)
 /** cualquier cambio de contraseña invalida tokens de recuperación pendientes. */
 writeResetTokens(readResetTokens().filter((t) => normEmail(t.email) !== e))
 return true
}

/**
 * Cambio de contraseña desde perfil/ajustes: exige contraseña actual.
 */
export async function changeStoredPasswordWithCurrent(opts: {
 email: string
 currentPlain: string
 newPlain: string
}): Promise<{ ok: true } | { ok: false; reason: 'NO_ACCOUNT' | 'BAD_CURRENT' | 'SAME_PASSWORD' }> {
 const acc = getStoredAccountByEmail(opts.email)
 if (!acc) return { ok: false, reason: 'NO_ACCOUNT' }
 if (!(await verifyStoredPassword(opts.email, opts.currentPlain))) {
  return { ok: false, reason: 'BAD_CURRENT' }
 }
 if (opts.currentPlain === opts.newPlain) return { ok: false, reason: 'SAME_PASSWORD' }
 const ok = await updateStoredAccountPassword(opts.email, opts.newPlain)
 return ok ? { ok: true } : { ok: false, reason: 'NO_ACCOUNT' }
}

/** Crea token único y lo guarda. Devuelve NOT_FOUND si el correo no está registrado. */
export function createPasswordResetRequest(email: string):
 | { ok: true; token: string; expiresAt: number }
 | { ok: false; reason: 'NOT_FOUND' } {
 const acc = getStoredAccountByEmail(email)
 if (!acc) return { ok: false, reason: 'NOT_FOUND' }

 const token =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
   ? crypto.randomUUID()
   : `rt_${Date.now()}_${Math.random().toString(36).slice(2, 16)}`

 const expiresAt = Date.now() + RESET_TTL_MS
 const others = readResetTokens().filter((t) => normEmail(t.email) !== normEmail(email))
 others.push({ token, email: acc.email, expiresAt })
 writeResetTokens(others)
 return { ok: true, token, expiresAt }
}

export function validatePasswordResetToken(token: string):
 | { ok: true; email: string }
 | { ok: false; reason: 'INVALID' | 'EXPIRED' } {
 const t = token.trim()
 if (!t) return { ok: false, reason: 'INVALID' }
 const now = Date.now()
 const list = readResetTokens()
 const rec = list.find((x) => x.token === t)
 if (!rec) return { ok: false, reason: 'INVALID' }
 if (rec.expiresAt <= now) return { ok: false, reason: 'EXPIRED' }
 return { ok: true, email: rec.email }
}

export async function consumePasswordResetToken(
 token: string,
 newPlain: string
): Promise<{ ok: true } | { ok: false; reason: 'INVALID' | 'EXPIRED' | 'UPDATE_FAILED' }> {
 const v = validatePasswordResetToken(token)
 if (!v.ok) return v
 const ok = await updateStoredAccountPassword(v.email, newPlain)
 if (!ok) return { ok: false, reason: 'UPDATE_FAILED' }
 const list = readResetTokens().filter((x) => x.token !== token.trim())
 writeResetTokens(list)
 return { ok: true }
}

export function resetLinkFromToken(token: string): string {
 if (typeof window === 'undefined') return `/reset-password?token=${encodeURIComponent(token)}`
 const origin = window.location.origin
 return `${origin}/reset-password?token=${encodeURIComponent(token)}`
}
