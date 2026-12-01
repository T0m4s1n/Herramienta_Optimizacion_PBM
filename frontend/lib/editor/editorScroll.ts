/**
 * Scroll the paged SuperDoc canvas to a line of text.
 *
 * SuperDoc's presentation layer virtualizes pages: only those near the viewport exist in the DOM
 * (the rest are `data-virtual-spacer` blocks), and headings are plain `.superdoc-line` divs, not
 * `<h2>`. So a target far away can't be found with a query: we step through the canvas until the
 * line is rendered, then center it.
 */
const CANVAS_SELECTOR = '.editor-document-canvas-scroll'
const LINE_SELECTOR = '.presentation-editor__pages .superdoc-line'

function findLine(match: (text: string) => boolean): HTMLElement | null {
  const lines = document.querySelectorAll<HTMLElement>(LINE_SELECTOR)
  for (const line of lines) {
    if (match((line.textContent ?? '').replace(/\s+/g, ' ').trim())) return line
  }
  return null
}

const nextFrame = (ms: number) =>
  new Promise<void>((resolve) => requestAnimationFrame(() => window.setTimeout(resolve, ms)))

export async function scrollEditorToLine(
  match: (text: string) => boolean,
  opts: { highlight?: boolean } = {}
): Promise<boolean> {
  const canvas = document.querySelector<HTMLElement>(CANVAS_SELECTOR)
  let line = findLine(match)
  if (!line && canvas) {
    const start = canvas.scrollTop
    const step = Math.max(300, canvas.clientHeight * 0.85)
    for (let y = 0; y <= canvas.scrollHeight && !line; y += step) {
      canvas.scrollTop = y
      await nextFrame(60)
      line = findLine(match)
    }
    if (!line) canvas.scrollTop = start
  }
  if (!line) return false
  line.scrollIntoView({ behavior: 'smooth', block: 'center' })
  if (opts.highlight) {
    line.animate([{ backgroundColor: 'rgba(255, 214, 0, 0.45)' }, { backgroundColor: 'transparent' }], {
      duration: 2200,
      easing: 'ease-out',
    })
  }
  return true
}
