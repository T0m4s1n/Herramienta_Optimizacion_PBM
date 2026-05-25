import type { ChangeHistoryEntry } from '@/lib/editor/editorTypes'

export const MAX_CHANGE_HISTORY_ENTRIES = 100

export function normalizeChangeHistoryEntry(raw: unknown): ChangeHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const text = typeof o.text === 'string' ? o.text.trim() : ''
  if (!text) return null
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : crypto.randomUUID()
  const createdAt =
    typeof o.createdAt === 'string' && o.createdAt.trim()
      ? o.createdAt.trim()
      : new Date().toISOString()
  return {
    id,
    text: text.slice(0, 500),
    createdAt,
  }
}

export function normalizeChangeHistoryList(raw: unknown): ChangeHistoryEntry[] {
  if (!Array.isArray(raw)) return []
  const out: ChangeHistoryEntry[] = []
  for (const item of raw) {
    const entry = normalizeChangeHistoryEntry(item)
    if (entry) out.push(entry)
    if (out.length >= MAX_CHANGE_HISTORY_ENTRIES) break
  }
  return out
}

export function createHistoryEntry(text: string): ChangeHistoryEntry {
  return {
    id: crypto.randomUUID(),
    text: text.trim().slice(0, 500),
    createdAt: new Date().toISOString(),
  }
}

export function prependHistoryEntry(
  entries: ChangeHistoryEntry[],
  text: string
): ChangeHistoryEntry[] {
  const entry = createHistoryEntry(text)
  return [entry, ...entries].slice(0, MAX_CHANGE_HISTORY_ENTRIES)
}
