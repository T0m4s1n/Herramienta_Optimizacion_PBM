'use client'

import { useCallback, useMemo, useState } from 'react'
import type { MutableRefObject } from 'react'

import type { AIContextPayload } from '@/lib/ai/editorChatTypes'
import { buildSectionContextEntry, wc } from '@/lib/ai/editorChatTypes'
import type { PaperSizeId } from '@/lib/editor/paperSizes'
import type { ProjectSavedCitation, ProjectSection } from '@/lib/projectTypes'

type Options = {
  sections: ProjectSection[]
  documentName: string
  paperSize: PaperSizeId
  selectedIdRef: MutableRefObject<string | null>
  selectedRangeSectionIdRef: MutableRefObject<string | null>
  selectedRangeBlockIndexRef: MutableRefObject<number | null>
  activeSectionIdRef: MutableRefObject<string | null>
  selectedTextOverride: string | null
  sectionBlockDrafts: Record<string, string[]>
  conversationMessages: Array<{ role: 'user' | 'assistant'; content: string }>
  historyLimit?: number
  savedCitations: ProjectSavedCitation[]
}

export function useAIChatContext(opts: Options) {
  const [includedSectionIds, setIncludedSectionIds] = useState<string[]>([])

  const toggleSectionContext = useCallback((sectionId: string) => {
   setIncludedSectionIds((prev) =>
    prev.includes(sectionId) ? prev.filter((id) => id !== sectionId) : [...prev, sectionId]
   )
  }, [])

  const setIncludedSections = useCallback((ids: string[]) => {
   setIncludedSectionIds(ids)
  }, [])

  const buildContextPayload = useCallback((): AIContextPayload => {
   const focused =
    opts.selectedIdRef.current ?? opts.activeSectionIdRef.current ?? opts.sections[0]?.id ?? ''
   const activeId = focused
   const active = opts.sections.find((s) => s.id === activeId) ?? opts.sections[0]
   const activeSection = active
    ? buildSectionContextEntry(active)
    : { id: '', title: '', content: '', wordCount: 0 }

   const selSecId = opts.selectedRangeSectionIdRef.current
   let selectedText =
    opts.selectedTextOverride?.trim() || null

   let before = ''
   let after = ''
   if (!selectedText && typeof window !== 'undefined') {
    const sel = window.getSelection()
    const t = sel?.toString().trim() ?? ''
    if (t) selectedText = t
   }

   if (selectedText && selSecId) {
    const sec = opts.sections.find((s) => s.id === selSecId)
    const bi = opts.selectedRangeBlockIndexRef.current ?? 0
    const blocks =
     sec && opts.sectionBlockDrafts[sec.id]
      ? opts.sectionBlockDrafts[sec.id]
      : sec
       ? sec.body.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean)
       : []
    const blockBody = blocks[bi] ?? blocks[0] ?? ''
    const idx = blockBody.indexOf(selectedText)
    if (idx >= 0) {
     before = blockBody.slice(Math.max(0, idx - 300), idx)
     after = blockBody.slice(idx + selectedText.length, idx + selectedText.length + 300)
    }
   }

   const effectiveIncluded =
    includedSectionIds.length > 0
     ? includedSectionIds
     : active?.id
       ? [active.id]
       : opts.sections.map((s) => s.id)

   const includedSections = opts.sections
    .filter((s) => effectiveIncluded.includes(s.id))
    .map((s) => buildSectionContextEntry(s))

   const totalWords = opts.sections.reduce((a, s) => a + wc(s.body ?? ''), 0)
   const limit = opts.historyLimit ?? 12
   const conversationHistory = opts.conversationMessages.slice(-limit)

   return {
    activeSection: activeSection,
    selectedText,
    surroundingContext: { before, after },
    includedSections,
    documentMeta: {
     title: opts.documentName.trim() || 'Documento',
     totalSections: opts.sections.length,
     paperSize: opts.paperSize,
     totalWords,
    },
    conversationHistory,
    savedCitations: (opts.savedCitations ?? []).map((c) => ({ id: c.id, apa: c.apa })),
   }
  }, [
   opts.sections,
   opts.documentName,
   opts.paperSize,
   opts.selectedIdRef,
   opts.selectedRangeSectionIdRef,
   opts.selectedRangeBlockIndexRef,
   opts.activeSectionIdRef,
   opts.selectedTextOverride,
   opts.sectionBlockDrafts,
   opts.conversationMessages,
   opts.historyLimit,
   opts.savedCitations,
   includedSectionIds,
  ])

  const contextSummary = useMemo(() => {
   const p = buildContextPayload()
   const sec = p.activeSection
   const word = sec.wordCount
   const bri = opts.selectedRangeBlockIndexRef.current
   const blockNote =
    bri != null && bri >= 0
     ? ` · bloque ${bri + 1}`
     : ''
   if (!sec.id) return 'Sin sección activa'
   return `📄 ${sec.title} · ${word} palabras${blockNote}`
  }, [buildContextPayload, opts.selectedRangeBlockIndexRef])

  return {
   buildContextPayload,
   contextSummary,
   includedSectionIds,
   toggleSectionContext,
   setIncludedSections,
  }
}
