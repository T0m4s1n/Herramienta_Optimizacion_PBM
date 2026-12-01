const TOKEN_KEY = 'wordy_api_token_v1'

/** Used when `NEXT_PUBLIC_PBM_API_BASE` is unset (e.g. preview/prod without .env). */
export const DEFAULT_PBM_API_BASE = 'https://impartial-cooperation-production-3e2b.up.railway.app'

export function getPbmApiBaseUrl(): string {
  const env = process.env.NEXT_PUBLIC_PBM_API_BASE?.trim()
  return env ? env.replace(/\/+$/, '') : DEFAULT_PBM_API_BASE
}

export type ApiErrorCode =
  | 'EMAIL_TAKEN'
  | 'EMAIL_LOCKED'
  | 'ACCOUNT_EXISTS_WITH_OAUTH'
  | 'OAUTH_EMAIL_MISMATCH'
  | 'OAUTH_PROVIDER_NOT_LINKED'
  | 'METHOD_ALREADY_EXISTS'
  | 'INVALID_OR_EXPIRED_LINK_TOKEN'
  | 'USER_NOT_FOUND'
  | 'INVALID_CREDENTIALS'
  | 'INVALID_REDIRECT'
  | 'PROVIDER_NOT_ENABLED'
  | 'SOCIAL_AUTH_FAILED'
  | 'SOCIAL_PROVIDER_UNAVAILABLE'
  | 'UNAUTHORIZED'
  | 'REQUIREMENTS_REQUIRED'
  | 'REQUIREMENTS_NOT_FOUND'
  | 'NO_ACCOUNT'
  | 'BAD_CURRENT'
  | 'SAME_PASSWORD'
  | 'NOT_FOUND'
  | 'INVALID'
  | 'EXPIRED'
  | 'UPDATE_FAILED'
  | 'VALIDATION_ERROR'
  | 'AI_PROVIDER_TIMEOUT'
  | 'AI_PROVIDER_ERROR'
  | 'AI_MESSAGE_INVALID_SCOPE'
  | 'PROCESSING_NOT_FOUND'
  | 'PROCESSING_FAILED'
  | '2FA_VERIFICATION_REQUIRED'
  | '2FA_ALREADY_ENABLED'
  | '2FA_NOT_ENABLED'
  | '2FA_NOT_ENROLLED'
  | 'INVALID_2FA_CODE'
  | 'INVALID_BACKUP_CODE'
  | 'PENDING_2FA_EXPIRED'
  | 'RATE_LIMITED'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA'
  | 'DB_UNAVAILABLE'
  | 'NETWORK'
  | 'TIMEOUT'
  | 'UNKNOWN'

export class ApiError extends Error {
  code: ApiErrorCode
  status: number
  /** Extra fields from the JSON `error` (e.g. `providers`). */
  details?: Record<string, unknown>

  constructor(message: string, code: ApiErrorCode = 'UNKNOWN', status = 500, details?: Record<string, unknown>) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    if (details && Object.keys(details).length > 0) {
      this.details = details
    }
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string | null) {
  if (typeof window === 'undefined') return
  if (!token) {
    localStorage.removeItem(TOKEN_KEY)
    return
  }
  localStorage.setItem(TOKEN_KEY, token)
}

let sessionExpiredNotified = false

/** Call after successful login to allow a new session-expired notice. */
export function resetSessionExpiredGuard() {
  sessionExpiredNotified = false
}

function notifySessionExpired() {
  if (sessionExpiredNotified || typeof window === 'undefined') return
  sessionExpiredNotified = true
  setStoredToken(null)
  window.dispatchEvent(new CustomEvent('pbm:session_expired'))
}

export async function pbmFetch<T>(
  path: string,
  init?: RequestInit & { auth?: boolean; timeoutMs?: number }
): Promise<T> {
  const url = `${getPbmApiBaseUrl()}${path}`
  const headers = new Headers(init?.headers ?? {})
  headers.set('Accept', 'application/json')
  if (init?.body && !headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  let sentAuthToken = false
  if (init?.auth !== false) {
    const token = getStoredToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
      sentAuthToken = true
    }
  }

  const controller = new AbortController()
  const timeoutMs = init?.timeoutMs ?? 15000
  const timeout = globalThis.setTimeout(() => controller.abort('timeout'), timeoutMs)
  let res: Response
  try {
    res = await fetch(url, {
      ...init,
      headers,
      signal: init?.signal ?? controller.signal,
    })
  } catch (error) {
    if (controller.signal.aborted && error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('La solicitud tardó demasiado en responder. Intenta de nuevo.', 'TIMEOUT', 408, undefined)
    }
    if (error instanceof TypeError) {
      throw new ApiError(
        'No pudimos conectarnos. Revisa tu conexión a internet e intenta de nuevo.',
        'NETWORK',
        0,
        undefined
      )
    }
    throw error instanceof ApiError
      ? error
      : new ApiError(error instanceof Error ? error.message : 'Ocurrió un error de conexión inesperado.', 'UNKNOWN', 0, undefined)
  } finally {
    globalThis.clearTimeout(timeout)
  }

  const text = await res.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text) as unknown
    } catch {
      data = null
    }
  }
  if (!res.ok) {
    const errorObj =
      data && typeof data === 'object' && 'error' in data
        ? (data as { error?: Record<string, unknown> & { code?: string; message?: string } }).error
        : undefined
    const code = (errorObj?.code as ApiErrorCode | undefined) ?? 'UNKNOWN'
    const message = (typeof errorObj?.message === 'string' ? errorObj.message : null) ?? 'Algo salió mal. Intenta de nuevo.'
    const details: Record<string, unknown> = {}
    if (errorObj) {
      for (const [key, val] of Object.entries(errorObj)) {
        if (key !== 'code' && key !== 'message') {
          details[key] = val
        }
      }
    }
    const err = new ApiError(message, code, res.status, Object.keys(details).length ? details : undefined)
    if (res.status === 401 && sentAuthToken) {
      notifySessionExpired()
    }
    if (code === '2FA_VERIFICATION_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pbm:2fa_required'))
    }
    throw err
  }
  return data as T
}
