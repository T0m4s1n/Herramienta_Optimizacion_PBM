'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { tagSectionHeadingsInEditor } from '@/lib/editor/sectionScroll'
import type { ProjectSection } from '@/lib/projectTypes'
import type { SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'

const RETAG_DEBOUNCE_MS = 2500
const SYNC_DEBOUNCE_MS = 350

type UseActiveSectionOptions = {
  superRef: React.RefObject<SuperDocWorkspaceHandle | null>
  sections: ProjectSection[]
  editorSessionKey: number
}

function findSectionIdFromDom(): string | null {
  const host = document.querySelector('.editor-superdoc-editor-host')
  if (!host) return null

  const tagged = host.querySelectorAll('[data-section-id]')
  if (tagged.length === 0) return null

  const scrollRoot =
    document.querySelector('[data-editor-scroll-root="true"]') ?? document.documentElement
  const probeY =
    scrollRoot instanceof HTMLElement
      ? scrollRoot.getBoundingClientRect().top + Math.min(120, scrollRoot.clientHeight * 0.2)
      : 160

  let bestId: string | null = null
  let bestTop = -Infinity
  for (const el of tagged) {
    if (!(el instanceof HTMLElement)) continue
    const rect = el.getBoundingClientRect()
    if (rect.top <= probeY && rect.top > bestTop) {
      bestTop = rect.top
      bestId = el.getAttribute('data-section-id')
    }
  }
  if (bestId) return bestId

  let nearestId: string | null = null
  let nearestDist = Infinity
  for (const el of tagged) {
    if (!(el instanceof HTMLElement)) continue
    const dist = Math.abs(el.getBoundingClientRect().top - probeY)
    if (dist < nearestDist) {
      nearestDist = dist
      nearestId = el.getAttribute('data-section-id')
    }
  }
  return nearestId
}

export function useActiveSection({ superRef, sections, editorSessionKey }: UseActiveSectionOptions) {
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null)
  const sectionsRef = useRef(sections)
  const activeIdRef = useRef<string | null>(null)
  const retagTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  sectionsRef.current = sections

  const retag = useCallback(() => {
    tagSectionHeadingsInEditor(sectionsRef.current.map((s) => ({ id: s.id, title: s.title })))
  }, [])

  const syncFromDom = useCallback(() => {
    const id = findSectionIdFromDom()
    const next = id ?? sectionsRef.current[0]?.id ?? null
    if (next === activeIdRef.current) return next
    activeIdRef.current = next
    setActiveSectionId(next)
    return next
  }, [])

  const scheduleRetag = useCallback(() => {
    if (retagTimerRef.current) clearTimeout(retagTimerRef.current)
    retagTimerRef.current = setTimeout(() => {
      retagTimerRef.current = null
      retag()
      syncFromDom()
    }, RETAG_DEBOUNCE_MS)
  }, [retag, syncFromDom])

  const scheduleSyncFromDom = useCallback(() => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null
      syncFromDom()
    }, SYNC_DEBOUNCE_MS)
  }, [syncFromDom])

  useEffect(() => {
    if (!sections.length) {
      activeIdRef.current = null
      setActiveSectionId(null)
      return
    }
    setActiveSectionId((prev) => {
      if (prev && sections.some((s) => s.id === prev)) {
        activeIdRef.current = prev
        return prev
      }
      const first = sections[0]?.id ?? null
      activeIdRef.current = first
      return first
    })
  }, [sections])

  useEffect(() => {
    const t1 = window.setTimeout(retag, 200)
    const t2 = window.setTimeout(syncFromDom, 280)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      if (retagTimerRef.current) clearTimeout(retagTimerRef.current)
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
    }
  }, [editorSessionKey, sections, retag, syncFromDom])

  useEffect(() => {
    const scrollRoot = document.querySelector('[data-editor-scroll-root="true"]')
    if (!scrollRoot) return

    let raf = 0
    const onScroll = () => {
      if (raf) cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        raf = 0
        syncFromDom()
      })
    }
    scrollRoot.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scrollRoot.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [syncFromDom, editorSessionKey])

  const setActiveSectionIdManual = useCallback((id: string) => {
    activeIdRef.current = id
    setActiveSectionId(id)
  }, [])

  return {
    activeSectionId,
    setActiveSectionId: setActiveSectionIdManual,
    scheduleRetag,
    scheduleSyncFromDom,
    retagSectionHeadings: retag,
    getSuperInstance: () => superRef.current?.getInstance() ?? null,
  }
}
