/**
 * Numeración de páginas en el editor (overlay) y en export .docx (campo PAGE).
 * SuperDoc Document API: headers/footers en https://docs.superdoc.dev/document-api/available-operations
 */
import type { SuperDoc } from 'superdoc'

import type { PageNumbersConfig } from '@/lib/editor/pageNumberTypes'
import { PAPER_SIZES, type PaperSizeId } from '@/lib/editor/paperSizes'
import { injectPageNumbersInDocxBlob } from '@/lib/editor/superdocPageNumbersDocx'

const OVERLAY_CLASS = 'wordy-page-number-overlay'
const OVERLAY_LAYER_CLASS = 'wordy-page-numbers-layer'
const OVERLAY_SLOT_CLASS = 'wordy-page-number-slot'

function formatPageLabel(pageNum: number, cfg: PageNumbersConfig): string {
  const n = Math.max(1, pageNum + cfg.start_at - 1)
  let core = String(n)
  if (cfg.format === 'i' || cfg.format === 'I') {
    core = toRoman(n, cfg.format === 'I')
  }
  return `${cfg.prefix}${core}${cfg.suffix}`
}

function toRoman(num: number, upper: boolean): string {
  if (num <= 0) return upper ? 'I' : 'i'
  const map: [number, string][] = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let n = num
  let out = ''
  for (const [v, sym] of map) {
    while (n >= v) {
      out += sym
      n -= v
    }
  }
  return upper ? out : out.toLowerCase()
}

function resolvePageFrame(shell: HTMLElement): HTMLElement {
  const fromShell = shell.closest('.editor-superdoc-page')
  if (fromShell instanceof HTMLElement) return fromShell
  const nested = shell.querySelector('.editor-superdoc-page')
  if (nested instanceof HTMLElement) return nested
  return shell
}

function clearPageNumberOverlays(root: HTMLElement): void {
  root.querySelectorAll(`.${OVERLAY_CLASS}, .${OVERLAY_LAYER_CLASS}`).forEach((el) => el.remove())
}

/** Posición dentro de una ranura de página (esquina / centro del área de hoja). */
function applyOverlayPosition(
  el: HTMLElement,
  cfg: PageNumbersConfig,
  paperSize: PaperSizeId
): void {
  const paper = PAPER_SIZES[paperSize]
  const insetTop = Math.round(paper.marginTop * 0.5)
  const insetBottom = Math.round(paper.marginBottom * 0.5)
  const insetSide = Math.round(paper.marginRight * 0.5)

  const isTop = cfg.position.startsWith('top-')
  const isRight = cfg.position.includes('right')
  const isCenter = cfg.position.includes('center')

  const styles: string[] = [
    'position:absolute',
    'pointer-events:none',
    `font-family:${cfg.font_family}`,
    `font-size:${cfg.font_size_pt}pt`,
    'color:#323130',
    'line-height:1',
    'z-index:1',
    'white-space:nowrap',
  ]
  if (isTop) styles.push(`top:${insetTop}px`)
  else styles.push(`bottom:${insetBottom}px`)
  if (isCenter) {
    styles.push('left:50%', 'transform:translateX(-50%)', 'text-align:center')
  } else if (isRight) {
    styles.push(`right:${insetSide}px`, 'text-align:right')
  } else {
    styles.push(`left:${insetSide}px`, 'text-align:left')
  }
  el.style.cssText = styles.join(';')
}

function countPages(host: HTMLElement, pageHeight: number): number {
  const contentHeight = Math.max(host.scrollHeight, pageHeight)
  return Math.max(1, Math.ceil(contentHeight / pageHeight))
}

/**
 * Detecta el factor de escala aplicado al wrapper del editor (transform:scale).
 * El scale wrapper está dentro de .editor-superdoc-editor-host y tiene transform:scale(N)
 * con origin:top. Si no se encuentra, devuelve 1.
 */
function getEditorScale(pageFrame: HTMLElement): number {
  const host = pageFrame.querySelector('.editor-superdoc-editor-host')
  if (host instanceof HTMLElement) {
    for (const child of Array.from(host.children)) {
      if (child instanceof HTMLElement && child.style.transform) {
        const m = /scale\(([\d.]+)\)/.exec(child.style.transform)
        if (m) {
          const s = parseFloat(m[1])
          if (s > 0 && s <= 2) return s
        }
      }
    }
  }
  return 1.0
}

/**
 * Overlay visual: una ranura fija por página dentro del marco `.editor-superdoc-page`.
 * Cada slot tiene altura = pageHeight × editorScale para alinearse con las páginas
 * visuales del documento (el wrapper interno aplica transform:scale con origin:top).
 */
export function applyPageNumbersOverlay(
  shell: HTMLElement | null,
  cfg: PageNumbersConfig,
  paperSize: PaperSizeId = 'carta'
): void {
  if (!shell) return

  const pageFrame = resolvePageFrame(shell)
  clearPageNumberOverlays(pageFrame)
  clearPageNumberOverlays(shell)

  if (!cfg.enabled) return

  const pageHeight = PAPER_SIZES[paperSize].pageHeightPx
  const host =
    (shell.querySelector('.editor-superdoc-editor-host') as HTMLElement | null) ??
    (pageFrame.querySelector('.editor-superdoc-editor-host') as HTMLElement | null) ??
    shell
  const total = countPages(host, pageHeight)

  // Slot height en px del page-frame (sin escalar) para que coincida con el espacio
  // visual que ocupa cada página del editor escalado.
  const editorScale = getEditorScale(pageFrame)
  const slotHeight = Math.round(pageHeight * editorScale)

  const layer = document.createElement('div')
  layer.className = OVERLAY_LAYER_CLASS
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'position:absolute;top:0;left:0;right:0;pointer-events:none;z-index:10'

  for (let p = 0; p < total; p++) {
    if (cfg.skip_first_page && p === 0) continue
    const label = formatPageLabel(p + 1, cfg)

    const slot = document.createElement('div')
    slot.className = OVERLAY_SLOT_CLASS
    slot.style.cssText = `height:${slotHeight}px;position:relative;pointer-events:none`

    const el = document.createElement('div')
    el.className = OVERLAY_CLASS
    el.setAttribute('data-wordy-pagenum', '1')
    el.setAttribute('aria-hidden', 'true')
    el.textContent = label
    applyOverlayPosition(el, cfg, paperSize)

    slot.appendChild(el)
    layer.appendChild(slot)
  }

  if (getComputedStyle(pageFrame).position === 'static') {
    pageFrame.style.position = 'relative'
  }

  pageFrame.insertBefore(layer, pageFrame.firstChild)
}

export function applyPageNumbersToSuperdoc(
  sd: InstanceType<typeof SuperDoc> | null,
  cfg: PageNumbersConfig,
  paperSize: PaperSizeId = 'carta'
): void {
  const el = (sd as { element?: HTMLElement | null } | null)?.element ?? null
  const shell =
    el?.closest('.editor-superdoc-shell') ??
    document.querySelector('.editor-superdoc-shell')
  applyPageNumbersOverlay(shell instanceof HTMLElement ? shell : null, cfg, paperSize)
}

export async function applyPageNumbersToExportedBlob(
  blob: Blob,
  cfg: PageNumbersConfig
): Promise<Blob> {
  if (!cfg.enabled) return blob
  return injectPageNumbersInDocxBlob(blob, cfg)
}
