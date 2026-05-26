/**
 * DOM highlight for search matches (yellow / active orange).
 *
 * Primary path: CSS Custom Highlight API — zero DOM mutations, no normalize().
 *   Chrome 105+, Firefox 117+, Safari 17.2+.
 * Fallback: <mark> wrapping with targeted per-parent normalize() (much faster
 *   than host.normalize() on the entire document).
 */
import type { EditorSearchMatch } from '@/lib/editor/editorSearchTypes'

const HIT_CLASS = 'wordy-find-hit'
const ACTIVE_CLASS = 'wordy-find-active'
const HIT_HL = 'wordy-find-hit'
const ACTIVE_HL = 'wordy-find-active'
const HIGHLIGHT_STYLE_ID = 'wordy-find-highlight-css'
const MAX_HIGHLIGHTS = 300

/** PostCSS in globals.css cannot parse ::highlight(); inject once on the client. */
function ensureHighlightStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(HIGHLIGHT_STYLE_ID)) return
  const style = document.createElement('style')
  style.id = HIGHLIGHT_STYLE_ID
  style.textContent = `
::highlight(${HIT_HL}) {
  background-color: rgba(250, 204, 21, 0.45);
}
::highlight(${ACTIVE_HL}) {
  background-color: rgba(251, 146, 60, 0.7);
  color: #1a1a1a;
  text-decoration: underline;
  text-decoration-color: #ea580c;
  text-decoration-thickness: 2px;
}
`
  document.head.appendChild(style)
}

function editorHost(): HTMLElement | null {
  const el = document.querySelector('.editor-superdoc-editor-host')
  return el instanceof HTMLElement ? el : null
}

// ---------------------------------------------------------------------------
// CSS Custom Highlight API — no DOM mutations, no reflow
// ---------------------------------------------------------------------------

type HighlightRegistry = {
  set: (name: string, highlight: object) => void
  delete: (name: string) => void
  clear: () => void
}
type HighlightCtor = new (...ranges: Range[]) => object

function getHighlightApi(): { registry: HighlightRegistry; Ctor: HighlightCtor } | null {
  if (typeof window === 'undefined' || typeof CSS === 'undefined') return null
  const registry = (CSS as unknown as { highlights?: HighlightRegistry }).highlights
  const Ctor = (window as unknown as { Highlight?: HighlightCtor }).Highlight
  if (!registry || !Ctor) return null
  return { registry, Ctor }
}

function clearCssHighlights(): void {
  getHighlightApi()?.registry.clear()
}

function applyCssHighlights(matches: EditorSearchMatch[], activeIndex: number): void {
  ensureHighlightStyles()
  const api = getHighlightApi()
  if (!api) return
  const host = editorHost()
  if (!host) return

  api.registry.delete(HIT_HL)
  api.registry.delete(ACTIVE_HL)

  const nodes = collectTextNodes(host)
  const hitRanges: Range[] = []
  let activeRange: Range | null = null
  let cursor: TextCursor = { nodeIndex: 0, offset: 0 }
  const limit = Math.min(matches.length, MAX_HIGHLIGHTS)

  for (let mi = 0; mi < limit; mi++) {
    const hit = findFromCursor(nodes, cursor, matches[mi]!.text)
    if (!hit) { cursor = { nodeIndex: cursor.nodeIndex, offset: cursor.offset }; continue }
    if (mi === activeIndex) activeRange = hit.range
    else hitRanges.push(hit.range)
    cursor = hit.next
  }

  if (hitRanges.length > 0) api.registry.set(HIT_HL, new api.Ctor(...hitRanges))
  if (activeRange) api.registry.set(ACTIVE_HL, new api.Ctor(activeRange))
}

// ---------------------------------------------------------------------------
// DOM fallback — <mark> wrapping with targeted normalize
// ---------------------------------------------------------------------------

function clearDomHighlights(): void {
  const host = editorHost()
  if (!host) return
  const affectedParents = new Set<Node>()
  host.querySelectorAll(`mark.${HIT_CLASS}, mark.${ACTIVE_CLASS}`).forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    parent.replaceChild(document.createTextNode(mark.textContent ?? ''), mark)
    affectedParents.add(parent)
  })
  // Targeted normalize: only the direct parents of replaced marks,
  // not the entire host (which is very expensive on large documents).
  for (const p of affectedParents) p.normalize()
}

function wrapRange(range: Range, className: string): void {
  try {
    const mark = document.createElement('mark')
    mark.className = className
    mark.setAttribute('aria-hidden', 'true')
    range.surroundContents(mark)
  } catch {
    // Range crosses node boundaries: skip — no partial wrapping
  }
}

function applyDomHighlights(matches: EditorSearchMatch[], activeIndex: number): void {
  clearDomHighlights()
  const host = editorHost()
  if (!host || matches.length === 0) return

  const nodes = collectTextNodes(host)
  let cursor: TextCursor = { nodeIndex: 0, offset: 0 }
  const limit = Math.min(matches.length, MAX_HIGHLIGHTS)

  for (let mi = 0; mi < limit; mi++) {
    const hit = findFromCursor(nodes, cursor, matches[mi]!.text)
    if (!hit) continue
    wrapRange(hit.range, mi === activeIndex ? ACTIVE_CLASS : HIT_CLASS)
    cursor = hit.next
  }

  const activeMark = host.querySelector(`mark.${ACTIVE_CLASS}`)
  if (activeMark instanceof HTMLElement) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    activeMark.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center', inline: 'nearest' })
  }
}

// ---------------------------------------------------------------------------
// Shared text-node helpers
// ---------------------------------------------------------------------------

type TextCursor = { nodeIndex: number; offset: number }

function collectTextNodes(host: HTMLElement): Text[] {
  const nodes: Text[] = []
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const n = walker.currentNode as Text
    if (n.parentElement?.closest(`mark.${HIT_CLASS}, mark.${ACTIVE_CLASS}`)) continue
    if ((n.textContent ?? '').length > 0) nodes.push(n)
  }
  return nodes
}

function findFromCursor(
  nodes: Text[],
  cursor: TextCursor,
  needle: string
): { range: Range; next: TextCursor } | null {
  if (!needle) return null
  for (let ni = cursor.nodeIndex; ni < nodes.length; ni++) {
    const textNode = nodes[ni]!
    const content = textNode.textContent ?? ''
    const startAt = ni === cursor.nodeIndex ? cursor.offset : 0
    const idx = content.indexOf(needle, startAt)
    if (idx === -1) continue
    const range = document.createRange()
    range.setStart(textNode, idx)
    range.setEnd(textNode, idx + needle.length)
    return { range, next: { nodeIndex: ni, offset: idx + needle.length } }
  }
  return null
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function clearSearchHighlights(): void {
  if (getHighlightApi()) clearCssHighlights()
  else clearDomHighlights()
}

export function applySearchHighlights(matches: EditorSearchMatch[], activeIndex: number): void {
  if (getHighlightApi()) applyCssHighlights(matches, activeIndex)
  else applyDomHighlights(matches, activeIndex)
}
