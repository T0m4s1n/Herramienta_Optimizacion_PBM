/**
 * Resaltado DOM de coincidencias de búsqueda (amarillo / naranja activo).
 */
import type { EditorSearchMatch } from '@/lib/editor/editorSearchTypes'

const HIT_CLASS = 'wordy-find-hit'
const ACTIVE_CLASS = 'wordy-find-active'

function editorHost(): HTMLElement | null {
  const el = document.querySelector('.editor-superdoc-editor-host')
  return el instanceof HTMLElement ? el : null
}

/** Quita marcas previas sin romper el árbol de forma agresiva. */
export function clearSearchHighlights(): void {
  const host = editorHost()
  if (!host) return
  host.querySelectorAll(`mark.${HIT_CLASS}, mark.${ACTIVE_CLASS}`).forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    const text = mark.textContent ?? ''
    parent.replaceChild(document.createTextNode(text), mark)
  })
  host.normalize()
}

function wrapRange(range: Range, className: string): void {
  try {
    const mark = document.createElement('mark')
    mark.className = className
    mark.setAttribute('aria-hidden', 'true')
    range.surroundContents(mark)
  } catch {
    /* span cruza nodos: ignorar este match en DOM */
  }
}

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
    return {
      range,
      next: { nodeIndex: ni, offset: idx + needle.length },
    }
  }
  return null
}

/**
 * Resalta coincidencias en orden de documento (misma secuencia que `query.match`).
 */
export function applySearchHighlights(
  matches: EditorSearchMatch[],
  activeIndex: number
): void {
  clearSearchHighlights()
  const host = editorHost()
  if (!host || matches.length === 0) return

  const nodes = collectTextNodes(host)
  let cursor: TextCursor = { nodeIndex: 0, offset: 0 }

  for (let mi = 0; mi < matches.length; mi++) {
    const hit = findFromCursor(nodes, cursor, matches[mi]!.text)
    if (!hit) continue
    wrapRange(hit.range, mi === activeIndex ? ACTIVE_CLASS : HIT_CLASS)
    cursor = hit.next
  }

  const activeMark = host.querySelector(`mark.${ACTIVE_CLASS}`)
  if (activeMark instanceof HTMLElement) {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    activeMark.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'center',
      inline: 'nearest',
    })
  }
}
