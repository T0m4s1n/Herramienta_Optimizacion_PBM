import { readSelectionAnchorRect } from '@/lib/editor/readSelectionAnchorRect'
import type { ProjectSection } from '@/lib/projectTypes'

export type WordySelectionContext = {
  selectedText: string
  sectionId: string
  blockIndex: number
  sectionTitle: string
  before: string
  after: string
  anchorRect: DOMRect
}

function findSectionFromRange(
  range: Range,
  sections: ProjectSection[],
  activeSectionId: string | null
): { sectionId: string; sectionTitle: string } {
  let node: Node | null = range.commonAncestorContainer
  if (node.nodeType === Node.TEXT_NODE) {
    node = node.parentElement
  }
  if (node instanceof Element) {
    const tagged = node.closest('h2[data-section-id]')
    if (tagged instanceof HTMLElement) {
      const id = tagged.getAttribute('data-section-id')?.trim()
      const title =
        tagged.getAttribute('data-wordy-section-title')?.trim() ||
        (tagged.textContent ?? '').trim()
      if (id) return { sectionId: id, sectionTitle: title }
    }
    const host = node.closest('.editor-superdoc-editor-host')
    if (host) {
      const headings = host.querySelectorAll('h2[data-section-id]')
      const rect = range.getBoundingClientRect()
      let best: HTMLElement | null = null
      let bestDist = Infinity
      for (const h of headings) {
        if (!(h instanceof HTMLElement)) continue
        const hr = h.getBoundingClientRect()
        const dist = Math.abs(hr.top - rect.top)
        if (dist < bestDist) {
          bestDist = dist
          best = h
        }
      }
      if (best) {
        const id = best.getAttribute('data-section-id')?.trim()
        const title =
          best.getAttribute('data-wordy-section-title')?.trim() ||
          (best.textContent ?? '').trim()
        if (id) return { sectionId: id, sectionTitle: title }
      }
    }
  }
  const fallbackId = activeSectionId ?? sections[0]?.id ?? ''
  const section = sections.find((s) => s.id === fallbackId)
  return { sectionId: fallbackId, sectionTitle: section?.title ?? '' }
}

function resolveSectionForAnchor(
  anchorRect: DOMRect,
  sections: ProjectSection[],
  activeSectionId: string | null
): { sectionId: string; sectionTitle: string } {
  const host = document.querySelector('.editor-superdoc-editor-host')
  if (host) {
    const headings = host.querySelectorAll('h2[data-section-id]')
    let best: HTMLElement | null = null
    let bestDist = Infinity
    for (const h of headings) {
      if (!(h instanceof HTMLElement)) continue
      const hr = h.getBoundingClientRect()
      const dist = Math.abs(hr.top - anchorRect.top)
      if (dist < bestDist) {
        bestDist = dist
        best = h
      }
    }
    if (best) {
      const id = best.getAttribute('data-section-id')?.trim()
      const title =
        best.getAttribute('data-wordy-section-title')?.trim() ||
        (best.textContent ?? '').trim()
      if (id) return { sectionId: id, sectionTitle: title }
    }
  }
  const fallbackId = activeSectionId ?? sections[0]?.id ?? ''
  const section = sections.find((s) => s.id === fallbackId)
  return { sectionId: fallbackId, sectionTitle: section?.title ?? '' }
}

type SelectionUi = Parameters<typeof readSelectionAnchorRect>[0]

export function readWordySelectionContext(input: {
  sections: ProjectSection[]
  activeSectionId: string | null
  /** Text from `useSuperDocSelection().quotedText` when the DOM does not expose `getSelection()`. */
  selectedTextOverride?: string
  selectionUi?: SelectionUi
}): WordySelectionContext | null {
  const host = document.querySelector('.editor-superdoc-editor-host')
  if (!host) return null

  const selectedText = (input.selectedTextOverride ?? window.getSelection()?.toString() ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (selectedText.length < 2) return null

  const anchorRect = readSelectionAnchorRect(input.selectionUi)
  if (!anchorRect) return null

  const sel = window.getSelection()
  let sectionId = ''
  let sectionTitle = ''
  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
    const range = sel.getRangeAt(0)
    if (host.contains(range.commonAncestorContainer)) {
      const found = findSectionFromRange(range, input.sections, input.activeSectionId)
      sectionId = found.sectionId
      sectionTitle = found.sectionTitle
    }
  }
  if (!sectionId) {
    const found = resolveSectionForAnchor(anchorRect, input.sections, input.activeSectionId)
    sectionId = found.sectionId
    sectionTitle = found.sectionTitle
  }
  if (!sectionId) return null

  const section = input.sections.find((s) => s.id === sectionId)
  const body = section?.body ?? ''
  const idx = body.indexOf(selectedText)
  let before = ''
  let after = ''
  if (idx >= 0) {
    before = body.slice(Math.max(0, idx - 240), idx)
    after = body.slice(idx + selectedText.length, idx + selectedText.length + 240)
  }

  return {
    selectedText,
    sectionId,
    blockIndex: 0,
    sectionTitle,
    before,
    after,
    anchorRect,
  }
}
