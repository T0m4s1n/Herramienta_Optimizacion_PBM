'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { tagSectionHeadingsInEditor } from '@/lib/editor/sectionScroll'
import { sectionIdAtCursor } from '@/lib/editor/superdocSearch'
import { isBriefSection } from '@/lib/projectBrief'
import type { ProjectSection } from '@/lib/projectTypes'

/** First section that is part of the document (the brief is hidden context). */
function firstDocumentSectionId(sections: ReadonlyArray<ProjectSection>): string | null {
  return (sections.find((s) => !isBriefSection(s)) ?? sections[0])?.id ?? null
}
import type { SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'

const RETAG_DEBOUNCE_MS = 2500
const SYNC_DEBOUNCE_MS = 350

type UseActiveSectionOptions = {
  superRef: React.RefObject<SuperDocWorkspaceHandle | null>
  sections: ProjectSection[]
  editorSessionKey: number
}

/** Section titles compared without Word list numbering ("4. OBJETIVOS" renders as "OBJETIVOS"). */
function normalizeTitle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^(?:\d+(?:\.\d+)*\.?|[ivxlc]+\.)\s+/, '')
}

type PmNode = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: PmNode[] }

function nodeText(n: PmNode): string {
  if (typeof n.text === 'string') return n.text
  return (n.content ?? []).map(nodeText).join('')
}

/**
 * sdBlockId → section id for the heading paragraphs that are section titles. The paged layout
 * renders each block as `.superdoc-fragment[data-block-id]` with the same id, which is what lets
 * the status bar follow the scroll (the hidden ProseMirror DOM has no on-screen position).
 */
function buildHeadingBlockMap(
  doc: PmNode | undefined,
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title'>>
): Map<string, string> {
  const byTitle = new Map(sections.map((s) => [normalizeTitle(s.title ?? ''), s.id]))
  const out = new Map<string, string>()
  const walk = (n: PmNode) => {
    if (n.type === 'paragraph' && n.attrs) {
      const props = n.attrs.paragraphProperties as { styleId?: unknown } | undefined
      const style = String(props?.styleId ?? n.attrs.styleId ?? '')
      const id = typeof n.attrs.sdBlockId === 'string' ? n.attrs.sdBlockId : ''
      if (id && /^(?:heading|t[ií]?tulo)\s*[1-6]$|^title$/i.test(style)) {
        const sectionId = byTitle.get(normalizeTitle(nodeText(n)))
        if (sectionId) out.set(id, sectionId)
      }
    }
    for (const c of n.content ?? []) walk(c)
  }
  if (doc) walk(doc)
  return out
}

function probeLineY(): number {
  const scrollRoot =
    document.querySelector('[data-editor-scroll-root="true"]') ?? document.documentElement
  return scrollRoot instanceof HTMLElement
    ? scrollRoot.getBoundingClientRect().top + Math.min(120, scrollRoot.clientHeight * 0.2)
    : 160
}

/** Last section heading above the probe line, from the paged layout. */
function findSectionIdFromLayout(
  headingBlocks: Map<string, string>,
  orderedSectionIds: ReadonlyArray<string>
): string | null {
  if (!headingBlocks.size) return null
  const host = document.querySelector('.editor-superdoc-editor-host')
  if (!host) return null
  const probeY = probeLineY()
  let bestId: string | null = null
  let bestTop = -Infinity
  let firstBelow: { id: string; top: number } | null = null
  for (const el of host.querySelectorAll<HTMLElement>('.superdoc-fragment[data-block-id]')) {
    const sectionId = headingBlocks.get(el.getAttribute('data-block-id') ?? '')
    if (!sectionId) continue
    const top = el.getBoundingClientRect().top
    if (top <= probeY) {
      if (top > bestTop) {
        bestTop = top
        bestId = sectionId
      }
    } else if (!firstBelow || top < firstBelow.top) {
      firstBelow = { id: sectionId, top }
    }
  }
  if (bestId) return bestId
  // Pages are virtualized: the heading of the section on screen may be on an unmounted page
  // above. Then it is the section right before the first heading below the probe line.
  if (!firstBelow) return null
  const idx = orderedSectionIds.indexOf(firstBelow.id)
  return idx > 0 ? orderedSectionIds[idx - 1]! : firstBelow.id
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
  const headingBlocksRef = useRef<Map<string, string>>(new Map())

  sectionsRef.current = sections

  const retag = useCallback(() => {
    // The brief is not in the document: including it shifted every heading to the previous section.
    const docSections = sectionsRef.current
      .filter((s) => !isBriefSection(s))
      .map((s) => ({ id: s.id, title: s.title }))
    tagSectionHeadingsInEditor(docSections)
    try {
      const ed = superRef.current?.getInstance()?.activeEditor as { getJSON?: () => PmNode } | undefined
      headingBlocksRef.current = buildHeadingBlockMap(ed?.getJSON?.(), docSections)
    } catch {
      headingBlocksRef.current = new Map()
    }
  }, [superRef])

  const syncFromDom = useCallback(() => {
    // Paged SuperDoc has no <h2> to tag: follow the scroll through the rendered heading
    // fragments, and fall back to the cursor only when no heading is on screen.
    const id =
      findSectionIdFromDom() ??
      findSectionIdFromLayout(
        headingBlocksRef.current,
        sectionsRef.current.filter((s) => !isBriefSection(s)).map((s) => s.id)
      ) ??
      sectionIdAtCursor(superRef.current?.getInstance() ?? null, sectionsRef.current)
    const next = id ?? firstDocumentSectionId(sectionsRef.current)
    if (next === activeIdRef.current) return next
    activeIdRef.current = next
    setActiveSectionId(next)
    return next
  }, [superRef])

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
      const first = firstDocumentSectionId(sections)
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

  // Clicking or moving the cursor changes the section without any edit or scroll.
  useEffect(() => {
    const onCursorMove = (e: Event) => {
      const target = e.target
      if (!(target instanceof Element) || !target.closest('.editor-superdoc-editor-host')) return
      scheduleSyncFromDom()
    }
    // Capture phase: SuperDoc handles pointer events itself and may stop them from bubbling.
    document.addEventListener('pointerup', onCursorMove, true)
    document.addEventListener('keyup', onCursorMove, true)
    return () => {
      document.removeEventListener('pointerup', onCursorMove, true)
      document.removeEventListener('keyup', onCursorMove, true)
    }
  }, [scheduleSyncFromDom])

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
