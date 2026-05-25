'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import type { ChangeHistoryEntry } from '@/lib/editor/editorTypes'
import {
  normalizeChangeHistoryList,
  prependHistoryEntry,
} from '@/lib/editor/changeHistory'
import { updateProject } from '@/lib/projectsStorage'

const PERSIST_DEBOUNCE_MS = 1500

export function useEditorChangeHistory(projectId: string, initial: ChangeHistoryEntry[] = []) {
  const [entries, setEntries] = useState<ChangeHistoryEntry[]>(() =>
    normalizeChangeHistoryList(initial)
  )
  const entriesRef = useRef(entries)
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastAutosaveHistoryRef = useRef(0)

  useEffect(() => {
    const normalized = normalizeChangeHistoryList(initial)
    entriesRef.current = normalized
    setEntries(normalized)
  }, [projectId, initial])

  useEffect(() => {
    entriesRef.current = entries
  }, [entries])

  const persist = useCallback(async () => {
    const snapshot = entriesRef.current
    try {
      const updated = await updateProject(projectId, { editorChangeHistory: snapshot })
      if (updated?.editorChangeHistory) {
        const fromServer = normalizeChangeHistoryList(updated.editorChangeHistory)
        entriesRef.current = fromServer
        setEntries(fromServer)
      }
    } catch {
      /* el estado local sigue visible; reintento en el próximo push */
    }
  }, [projectId])

  const schedulePersist = useCallback(() => {
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current)
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null
      void persist()
    }, PERSIST_DEBOUNCE_MS)
  }, [persist])

  const pushHistory = useCallback(
    (text: string) => {
      const trimmed = text.trim()
      if (!trimmed) return
      setEntries((prev) => {
        const next = prependHistoryEntry(prev, trimmed)
        entriesRef.current = next
        return next
      })
      schedulePersist()
    },
    [schedulePersist]
  )

  /** Registra guardado automático sin inundar el historial (máx. una vez cada 2 min). */
  const pushAutosaveHistory = useCallback(() => {
    const now = Date.now()
    if (now - lastAutosaveHistoryRef.current < 120_000) return
    lastAutosaveHistoryRef.current = now
    pushHistory('Documento guardado automáticamente')
  }, [pushHistory])

  const clearHistory = useCallback(() => {
    setEntries([])
    entriesRef.current = []
    schedulePersist()
  }, [schedulePersist])

  useEffect(() => {
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current)
    }
  }, [])

  return {
    entries,
    pushHistory,
    pushAutosaveHistory,
    clearHistory,
  }
}
