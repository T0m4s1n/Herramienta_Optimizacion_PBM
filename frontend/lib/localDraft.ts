/**
 * Local drafts for forms that are not saved to the API until the user submits
 * (new project, brief, new template). Reloading, closing the tab or a failed request
 * no longer loses what the user typed. Every access is guarded: storage may be
 * unavailable (private mode, quota) and the forms must keep working without it.
 */
import { useEffect } from 'react'

const PREFIX = 'wordy_draft_v1:'
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 14 // drafts older than two weeks are dropped

type Stored<T> = { value: T; savedAt: number }

export function readDraft<T>(key: string): T | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Stored<T>
    if (!parsed || typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > MAX_AGE_MS) {
      window.localStorage.removeItem(PREFIX + key)
      return null
    }
    return parsed.value
  } catch {
    return null
  }
}

export function writeDraft<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify({ value, savedAt: Date.now() } satisfies Stored<T>))
  } catch {
    /* storage unavailable: the form still works, just without a local copy */
  }
}

export function clearDraft(key: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(PREFIX + key)
  } catch {
    /* ignore */
  }
}

/**
 * Debounced autosave of ``value`` under ``key``. Pass ``enabled=false`` until the form
 * has finished loading/restoring, so initial defaults never overwrite a stored draft.
 * ``isEmpty`` lets a form remove its draft when everything was cleared.
 */
export function useDraftAutosave<T>(
  key: string | null,
  value: T,
  enabled: boolean,
  isEmpty?: (value: T) => boolean,
  delayMs = 500
): void {
  useEffect(() => {
    if (!key || !enabled) return
    const t = window.setTimeout(() => {
      if (isEmpty?.(value)) clearDraft(key)
      else writeDraft(key, value)
    }, delayMs)
    return () => window.clearTimeout(t)
    // `isEmpty` is expected to be a stable/pure helper; re-running on its identity is unnecessary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, value, enabled, delayMs])
}
