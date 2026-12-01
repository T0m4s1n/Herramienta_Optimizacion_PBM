/**
 * Gives a real size to image nodes that have none.
 *
 * Figures from the document pipeline arrive as markdown (`![alt](word/media/asset_….png)`), so their
 * PM node has `size: {}`. SuperDoc then lays them out as a 100×100 placeholder and the .docx gets a
 * 0×0 extent (invisible in Word). Here we read the image's natural size and store one that fits the
 * text column, in a single transaction kept out of the undo history (autosave then persists it).
 */
import type { SuperDoc } from 'superdoc'

import { withInlineAssetRaw } from '@/lib/editor/assetProxyUrl'
import { resolveMediaUrl, type SuperdocMediaMap } from '@/lib/editor/superdocImageMedia'

/** Letter page (816 px) minus 1" margins = 624 px of text; leave room so figures don't touch the margins. */
const MAX_WIDTH_PX = 560
/** Keeps a tall diagram plus its caption on one page (text height is 864 px). */
const MAX_HEIGHT_PX = 620

type PmNode = { type: { name: string }; attrs: Record<string, unknown> }
type PmEditor = {
  state: {
    doc: { descendants: (fn: (node: PmNode, pos: number) => boolean | void) => void }
    tr: {
      setNodeMarkup: (pos: number, type: undefined, attrs: Record<string, unknown>) => unknown
      setMeta: (key: string, value: unknown) => unknown
      docChanged: boolean
    }
  }
  dispatch: (tr: unknown) => void
}

function hasSize(attrs: Record<string, unknown>): boolean {
  const size = attrs.size as { width?: unknown; height?: unknown } | null | undefined
  return Number(size?.width) > 0 && Number(size?.height) > 0
}

function naturalSize(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image()
    const timer = window.setTimeout(() => resolve(null), 8000)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null)
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    img.src = url
  })
}

function fitToColumn(natural: { width: number; height: number }): { width: number; height: number } {
  const scale = Math.min(1, MAX_WIDTH_PX / natural.width, MAX_HEIGHT_PX / natural.height)
  return { width: Math.round(natural.width * scale), height: Math.round(natural.height * scale) }
}

/** Returns how many image nodes got a size. */
export async function ensureImageSizes(
  inst: InstanceType<typeof SuperDoc> | null,
  media: SuperdocMediaMap
): Promise<number> {
  const ed = (inst?.activeEditor as PmEditor | null | undefined) ?? null
  if (!ed?.state) return 0

  const srcs = new Set<string>()
  ed.state.doc.descendants((node) => {
    if (node.type.name === 'image' && !hasSize(node.attrs) && typeof node.attrs.src === 'string') {
      srcs.add(node.attrs.src)
    }
  })
  if (srcs.size === 0) return 0

  const sizes = new Map<string, { width: number; height: number }>()
  await Promise.all(
    [...srcs].map(async (src) => {
      const url = resolveMediaUrl(src, media) ?? (src.startsWith('data:') ? src : null)
      if (!url) return
      const natural = await naturalSize(url.startsWith('http') ? withInlineAssetRaw(url) : url)
      if (natural) sizes.set(src, fitToColumn(natural))
    })
  )
  if (sizes.size === 0) return 0

  // Positions may have moved while the images loaded: walk the current document.
  const { state } = ed
  const tr = state.tr
  let count = 0
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'image' || hasSize(node.attrs)) return
    const size = sizes.get(String(node.attrs.src))
    if (!size) return
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, size })
    count += 1
  })
  if (tr.docChanged) {
    tr.setMeta('addToHistory', false)
    ed.dispatch(tr)
  }
  return count
}
