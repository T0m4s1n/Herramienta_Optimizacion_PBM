'use client'

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import type { SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'
import {
  computeSectionContentStats,
  type SectionContentStat,
} from '@/lib/editor/documentSectionReadiness'
import { computeSectionContentStatsLive } from '@/lib/editor/sectionContentStatsLive'
import { tagSectionHeadingsInEditor } from '@/lib/editor/sectionScroll'
import type { ProjectSection } from '@/lib/projectTypes'

const REFRESH_DEBOUNCE_MS = 2200

type UseSectionContentStatsOptions = {
  superRef: RefObject<SuperDocWorkspaceHandle | null>
  sections: ProjectSection[]
  editorSessionKey: number
}

export function useSectionContentStats({
  superRef,
  sections,
  editorSessionKey,
}: UseSectionContentStatsOptions) {
  const [stats, setStats] = useState<SectionContentStat[]>(() =>
    computeSectionContentStats(sections)
  )
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sectionsRef = useRef(sections)
  const inflightRef = useRef(0)

  useEffect(() => {
    sectionsRef.current = sections
  }, [sections])

  useEffect(() => {
    setStats(computeSectionContentStats(sections))
  }, [sections])

  const refresh = useCallback(async () => {
    const inst = superRef.current?.getInstance() ?? null
    const id = ++inflightRef.current
    tagSectionHeadingsInEditor(
      sectionsRef.current.map((s) => ({ id: s.id, title: s.title }))
    )
    const next = await computeSectionContentStatsLive(sectionsRef.current, inst)
    if (id !== inflightRef.current) return
    setStats((prev) => {
      if (
        prev.length === next.length &&
        prev.every(
          (p, i) =>
            p.sectionId === next[i]?.sectionId &&
            p.wordCount === next[i]?.wordCount &&
            p.state === next[i]?.state
        )
      ) {
        return prev
      }
      return next
    })
  }, [superRef])

  const scheduleRefresh = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void refresh()
    }, REFRESH_DEBOUNCE_MS)
  }, [refresh])

  useEffect(() => {
    const t = window.setTimeout(() => void refresh(), 800)
    return () => window.clearTimeout(t)
  }, [editorSessionKey, refresh])

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  return { sectionContentStats: stats, scheduleSectionStatsRefresh: scheduleRefresh, refreshSectionStats: refresh }
}
