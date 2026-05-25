type SelectionUi = {
  selection?: {
    getAnchorRect?: (options?: { placement?: 'start' | 'end' | 'union' }) => {
      top: number
      left: number
      width: number
      height: number
    } | null
  }
}

function rectFromViewportAnchor(anchor: {
  top: number
  left: number
  width: number
  height: number
}): DOMRect | null {
  if (anchor.width < 1 && anchor.height < 1) return null
  return new DOMRect(anchor.left, anchor.top, anchor.width, anchor.height)
}

function rectFromDomRange(range: Range): DOMRect | null {
  const clientRects = range.getClientRects()
  for (let i = 0; i < clientRects.length; i++) {
    const r = clientRects[i]!
    if (r.width > 1 && r.height > 1) {
      return new DOMRect(r.left, r.top, r.width, r.height)
    }
  }
  const box = range.getBoundingClientRect()
  if (box.width > 1 && box.height > 1) return box
  return null
}

/** Rectángulo de anclaje (coordenadas viewport) para la toolbar flotante. */
export function readSelectionAnchorRect(ui?: SelectionUi | null): DOMRect | null {
  const anchor = ui?.selection?.getAnchorRect?.({ placement: 'start' })
  if (anchor) {
    const fromApi = rectFromViewportAnchor(anchor)
    if (fromApi) return fromApi
  }

  const sel = window.getSelection()
  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
    const range = sel.getRangeAt(0)
    const host = document.querySelector('.editor-superdoc-editor-host')
    if (host?.contains(range.commonAncestorContainer)) {
      const fromRange = rectFromDomRange(range)
      if (fromRange) return fromRange
    }
  }

  const host = document.querySelector('.editor-superdoc-editor-host')
  if (!host) return null

  const rects = host.querySelectorAll(
    '.presentation-editor__selection-rect, .presentation-editor__cell-selection-rect'
  )
  if (rects.length === 0) return null

  let top = Infinity
  let left = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const el of rects) {
    const b = el.getBoundingClientRect()
    if (b.width < 1 && b.height < 1) continue
    top = Math.min(top, b.top)
    left = Math.min(left, b.left)
    right = Math.max(right, b.right)
    bottom = Math.max(bottom, b.bottom)
  }
  if (right <= left || bottom <= top) return null
  return new DOMRect(left, top, right - left, bottom - top)
}
