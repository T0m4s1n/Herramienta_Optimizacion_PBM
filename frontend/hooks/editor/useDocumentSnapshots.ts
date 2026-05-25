'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  buildDocumentSnapshotData,
  normalizeDocumentSnapshots,
  prependDocumentSnapshot,
  type DocumentSnapshot,
  type DocumentSnapshotReason,
} from '@/lib/editor/documentSnapshots'
import type { EditorStyleProfile, ProjectSavedCitation, ProjectSection } from '@/lib/projectTypes'
import type { ThesisCoverWithConfidence } from '@/lib/thesisCoverContent'
import { updateProject } from '@/lib/projectsStorage'

const PERSIST_DEBOUNCE_MS = 800

export type CreateSnapshotInput = {
  label: string
  reason: DocumentSnapshotReason
  name: string
  sections: ProjectSection[]
  editorDocumentPm: Record<string, unknown>
  documentFormat: string
  documentFormatOverrides: Record<string, unknown>
  savedCitations: ProjectSavedCitation[]
  thesisCover: ThesisCoverWithConfidence
  editorStyleProfile: EditorStyleProfile
}

export function useDocumentSnapshots(projectId: string, initial: DocumentSnapshot[] = []) {
  const [snapshots, setSnapshots] = useState<DocumentSnapshot[]>(() =>
    normalizeDocumentSnapshots(initial)
  )
  const snapshotsRef = useRef(snapshots)
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const normalized = normalizeDocumentSnapshots(initial)
    snapshotsRef.current = normalized
    setSnapshots(normalized)
  }, [projectId, initial])

  useEffect(() => {
    snapshotsRef.current = snapshots
  }, [snapshots])

  const persist = useCallback(async () => {
    const list = snapshotsRef.current
    try {
      const updated = await updateProject(projectId, { editorDocumentSnapshots: list })
      if (updated?.editorDocumentSnapshots) {
        const fromServer = normalizeDocumentSnapshots(updated.editorDocumentSnapshots)
        snapshotsRef.current = fromServer
        setSnapshots(fromServer)
      }
    } catch {
      /* estado local visible */
    }
  }, [projectId])

  const schedulePersist = useCallback(() => {
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current)
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null
      void persist()
    }, PERSIST_DEBOUNCE_MS)
  }, [persist])

  const createSnapshot = useCallback(
    (input: CreateSnapshotInput): DocumentSnapshot => {
      const data = buildDocumentSnapshotData({
        name: input.name,
        sections: input.sections,
        editorDocumentPm: input.editorDocumentPm,
        documentFormat: input.documentFormat,
        documentFormatOverrides: input.documentFormatOverrides,
        savedCitations: input.savedCitations,
        thesisCover: input.thesisCover,
        editorStyleProfile: input.editorStyleProfile,
      })
      const next = prependDocumentSnapshot(snapshotsRef.current, {
        label: input.label,
        reason: input.reason,
        data,
      })
      snapshotsRef.current = next
      setSnapshots(next)
      schedulePersist()
      return next[0]
    },
    [schedulePersist]
  )

  useEffect(() => {
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current)
    }
  }, [])

  return { snapshots, createSnapshot, persistNow: persist }
}
