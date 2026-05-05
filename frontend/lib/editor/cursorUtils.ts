import type { EditorCursorSnapshot } from '@/lib/editor/editorTypes'

export function readEditorScrollRoot(): HTMLElement | null {
  return document.querySelector('[data-editor-scroll-root]')
}

export function getCaretOffsetInElement(el: HTMLElement): number {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return 0
  const range = selection.getRangeAt(0)
  const pre = range.cloneRange()
  pre.selectNodeContents(el)
  pre.setEnd(range.endContainer, range.endOffset)
  return pre.toString().length
}

export function setCaretOffsetInElement(el: HTMLElement, targetOffset: number) {
  const selection = window.getSelection()
  if (!selection) return
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let current = 0
  let textNode: Node | null = walker.nextNode()
  while (textNode) {
    const len = textNode.textContent?.length ?? 0
    if (current + len >= targetOffset) {
      const range = document.createRange()
      range.setStart(textNode, Math.max(0, targetOffset - current))
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
      return
    }
    current += len
    textNode = walker.nextNode()
  }
  const fallback = document.createRange()
  fallback.selectNodeContents(el)
  fallback.collapse(false)
  selection.removeAllRanges()
  selection.addRange(fallback)
}

/** Cuando existe `lastCursor`, preferir ese foco estable (evita depender sólo del rango DOM). */
export function buildCursorSnapshotFromSelection(opts: {
  lastCursor:
    | {
        sectionId: string
        blockIndex: number
        offset: number
      }
    | null
}): EditorCursorSnapshot | null {
  const lc = opts.lastCursor
  const root = readEditorScrollRoot()
  const scrollTop = root?.scrollTop ?? 0
  if (lc?.sectionId && Number.isFinite(lc.blockIndex)) {
    return {
      sectionId: lc.sectionId,
      blockIndex: lc.blockIndex,
      offset: Math.max(0, lc.offset ?? 0),
      scrollTop,
    }
  }
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  const ancestor =
    range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : (range.startContainer as Element | null)
  const editorRoot = ancestor?.closest('[data-section-editor="true"]') as HTMLElement | null
  if (!editorRoot) return null
  const sectionId = editorRoot.getAttribute('data-section-id')
  const blockIndex = Number.parseInt(editorRoot.getAttribute('data-block-index') ?? '-1', 10)
  if (!sectionId || blockIndex < 0) return null
  const preCaret = range.cloneRange()
  preCaret.selectNodeContents(editorRoot)
  preCaret.setEnd(range.startContainer, range.startOffset)
  return {
    sectionId,
    blockIndex,
    offset: preCaret.toString().length,
    scrollTop,
  }
}

export function restoreCursorPosition(snapshot: EditorCursorSnapshot | null, opts: { readOnlyMode: boolean }) {
  if (!snapshot || opts.readOnlyMode) return
  requestAnimationFrame(() => {
    const found = [...document.querySelectorAll('[data-section-editor="true"]')].find((node) => {
      const el = node as HTMLElement
      return (
        el.getAttribute('data-section-id') === snapshot.sectionId &&
        el.getAttribute('data-block-index') === String(snapshot.blockIndex)
      )
    }) as HTMLElement | undefined
    if (!found) return
    found.focus({ preventScroll: true })
    setCaretOffsetInElement(found, snapshot.offset)
    const rootEl = readEditorScrollRoot()
    if (rootEl) rootEl.scrollTop = snapshot.scrollTop
  })
}
