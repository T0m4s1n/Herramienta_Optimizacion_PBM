import { readSelectionAnchorRect } from '@/lib/editor/readSelectionAnchorRect'

type SelectionUi = Parameters<typeof readSelectionAnchorRect>[0]

export type SelectionPanelLayout = {
  top: number
  left: number
  placement: 'above' | 'below'
}

type PanelSize = 'compact' | 'expanded'

const VIEWPORT_MARGIN = 12
const HEADER_RESERVE = 64
const STATUS_BAR_RESERVE = 44
const GAP = 10

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** Primera línea de la selección (no el bounding box gigante de varias líneas). */
export function readSelectionLineAnchorRect(ui?: SelectionUi | null): DOMRect | null {
  const start = ui?.selection?.getAnchorRect?.({ placement: 'start' })
  if (start && start.width > 0 && start.height > 0) {
    return new DOMRect(start.left, start.top, start.width, Math.max(start.height, 18))
  }
  return readSelectionAnchorRect(ui)
}

export function computeSelectionPanelPosition(
  anchorRect: DOMRect,
  size: PanelSize,
  ui?: SelectionUi | null
): SelectionPanelLayout {
  const line =
    readSelectionLineAnchorRect(ui) ??
    new DOMRect(anchorRect.left, anchorRect.top, anchorRect.width, Math.min(anchorRect.height, 28))

  const panelW = size === 'expanded' ? Math.min(352, window.innerWidth - VIEWPORT_MARGIN * 2) : 300
  const panelH = size === 'expanded' ? 200 : 40

  const centerX = line.left + line.width / 2
  const left = clamp(
    centerX,
    VIEWPORT_MARGIN + panelW / 2,
    window.innerWidth - VIEWPORT_MARGIN - panelW / 2
  )

  const viewportBottom = window.innerHeight - STATUS_BAR_RESERVE - VIEWPORT_MARGIN
  const viewportTop = HEADER_RESERVE + VIEWPORT_MARGIN

  const spaceBelow = viewportBottom - (line.bottom + GAP)
  const spaceAbove = line.top - GAP - viewportTop

  const preferBelow = spaceBelow >= panelH || spaceBelow >= spaceAbove
  const placement: 'above' | 'below' = preferBelow ? 'below' : 'above'

  if (placement === 'below') {
    const top = clamp(line.bottom + GAP, viewportTop, viewportBottom - panelH)
    return { top, left, placement }
  }

  const anchorBottom = clamp(line.top - GAP, viewportTop + panelH, viewportBottom)
  return { top: anchorBottom, left, placement: 'above' }
}
