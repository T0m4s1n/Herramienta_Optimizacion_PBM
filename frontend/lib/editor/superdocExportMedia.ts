/**
 * Prepares `storage.image.media` for `SuperDoc.export()`.
 *
 * SuperDoc converts images with `fetch(url)` (`getFileObject` in the bundle).
 * `/raw` URLs 302 to R2 or `/media/` without CORS from the
 * frontend origin → `TypeError: Failed to fetch` and empty DOCX or missing images.
 *
 * Before export: download via `/raw?inline=1` (bytes on API with CORS)
 * and temporarily substitute `data:` URLs in the media store.
 */

import type { SuperDoc } from 'superdoc'

import { withInlineAssetRaw } from '@/lib/editor/assetProxyUrl'
import {
  mediaKeyFromSrc,
  readSuperdocMedia,
  sanitizeMediaMap,
  sanitizePersistedMediaUrl,
  type SuperdocMediaMap,
} from '@/lib/editor/superdocImageMedia'

type EditorWithImageStorage = {
  storage?: { image?: { media?: SuperdocMediaMap } }
  view?: {
    dispatch: (tr: unknown) => void
  }
  state?: {
    tr: {
      setNodeMarkup: (pos: number, type: unknown, attrs: Record<string, unknown>) => unknown
    }
    doc: {
      descendants: (
        cb: (node: { type: { name: string }; attrs: Record<string, unknown> }, pos: number) => void
      ) => void
    }
  }
}

type SuperDocLike = {
  activeEditor?: EditorWithImageStorage | null
  documents?: Array<{ getEditor?: () => EditorWithImageStorage | null | undefined }>
}

function collectEditors(instance: InstanceType<typeof SuperDoc> | null | undefined): EditorWithImageStorage[] {
  const inst = instance as SuperDocLike | null | undefined
  if (!inst) return []
  const seen = new Set<EditorWithImageStorage>()
  const editors: EditorWithImageStorage[] = []
  const add = (ed: EditorWithImageStorage | null | undefined) => {
    if (!ed || seen.has(ed)) return
    seen.add(ed)
    editors.push(ed)
  }
  add(inst.activeEditor ?? null)
  if (Array.isArray(inst.documents)) {
    for (const doc of inst.documents) {
      add(doc.getEditor?.() ?? null)
    }
  }
  return editors
}

/** Adds `?inline=1` to project asset `/raw` proxy URLs. */
export function assetRawUrlForExportFetch(url: string): string {
  return withInlineAssetRaw(url)
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'))
    reader.readAsDataURL(blob)
  })
}

/** Longest side of a rasterized image, to keep the .docx reasonably small. */
const MAX_RASTER_SIDE_PX = 2400

type ImageFormat = 'png' | 'svg' | 'other-raster' | 'unknown'

/** Sniffs the real format: asset media keys always end in `.png`, whatever the bytes are. */
async function detectImageFormat(blob: Blob): Promise<ImageFormat> {
  const head = new Uint8Array(await blob.slice(0, 512).arrayBuffer())
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'png'
  const text = new TextDecoder().decode(head).trimStart().toLowerCase()
  if (blob.type.includes('svg') || text.startsWith('<svg') || (text.startsWith('<?xml') && text.includes('<svg'))) {
    return 'svg'
  }
  if (blob.type.startsWith('image/')) return 'other-raster'
  return 'unknown'
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode the image for export'))
    img.src = src
  })
}

/**
 * Draws an image into a canvas and returns a PNG data URL.
 * `scale` upsamples vector sources (SVG) so diagrams stay sharp when printed.
 */
function rasterizeToPng(img: HTMLImageElement, scale: number): string {
  const w = img.naturalWidth || img.width || 800
  const h = img.naturalHeight || img.height || 600
  const factor = Math.min(scale, MAX_RASTER_SIDE_PX / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * factor))
  canvas.height = Math.max(1, Math.round(h * factor))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')
  // White background: transparent diagrams render on black in some Word viewers.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

/**
 * Returns the image as a PNG data URL. The media key is `word/media/asset_<id>.png` and Word
 * trusts that extension: SVG diagrams (Kroki/Mermaid) or JPEG/WebP bytes stored under it showed
 * «The picture can't be displayed». Non-PNG sources are converted to a real PNG here.
 */
async function blobToPngDataUrl(blob: Blob): Promise<string> {
  const format = await detectImageFormat(blob)
  if (format === 'png' || format === 'unknown') return blobToDataUrl(blob)
  if (format === 'svg') {
    // A data: URL (not blob:) keeps the canvas untainted even though Mermaid labels use <foreignObject>.
    const svgText = await blob.text()
    const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`)
    return rasterizeToPng(img, 2)
  }
  const objectUrl = URL.createObjectURL(blob)
  try {
    return rasterizeToPng(await loadImage(objectUrl), 1)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

async function httpUrlToDataUrl(url: string): Promise<string> {
  const fetchUrl = assetRawUrlForExportFetch(url)
  const res = await fetch(fetchUrl)
  if (!res.ok) {
    throw new Error(`Could not download image for export (${res.status})`)
  }
  const blob = await res.blob()
  try {
    return await blobToPngDataUrl(blob)
  } catch (err) {
    if (process.env.NODE_ENV !== 'production') console.warn('[Wordy] PNG conversion failed, exporting original bytes', err)
    return blobToDataUrl(blob)
  }
}

function alignImageNodesToMediaKeys(ed: EditorWithImageStorage, media: SuperdocMediaMap): void {
  const state = ed.state
  const view = ed.view
  if (!state || !view) return
  const tr = state.tr
  let changed = false
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'image') return
    const src = typeof node.attrs.src === 'string' ? node.attrs.src : ''
    if (!src) return
    const key = mediaKeyFromSrc(src)
    if (media[key] && src !== key) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: key })
      changed = true
    }
  })
  if (changed) view.dispatch(tr)
}

function forceImageNodeRerender(ed: EditorWithImageStorage): void {
  const view = ed.view
  const state = ed.state
  if (!view || !state) return
  try {
    const tr = state.tr
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'image') {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs })
      }
    })
    view.dispatch(tr)
  } catch {
    // editor desmontado
  }
}

export type InlineMediaSnapshot = {
  editors: Array<{ editor: EditorWithImageStorage; media: SuperdocMediaMap }>
}

/**
 * Replaces HTTP URLs in the media store with `data:` so SuperDoc can export without
 * cross-origin `fetch`. Returns a function that restores prior state.
 */
export async function inlineMediaForDocxExport(
  instance: InstanceType<typeof SuperDoc> | null | undefined
): Promise<() => void> {
  const editors = collectEditors(instance)
  const snapshot: InlineMediaSnapshot = { editors: [] }

  for (const editor of editors) {
    const media = editor.storage?.image?.media
    if (!media || typeof media !== 'object') continue

    const original = { ...media }
    snapshot.editors.push({ editor, media: original })

    const next: SuperdocMediaMap = { ...media }
    for (const [key, raw] of Object.entries(media)) {
      const clean = sanitizePersistedMediaUrl(raw)
      if (!clean) continue
      if (clean.startsWith('data:')) {
        next[key] = clean
        continue
      }
      if (clean.startsWith('http://') || clean.startsWith('https://')) {
        next[key] = await httpUrlToDataUrl(clean)
      }
    }

    if (!editor.storage) {
      editor.storage = { image: { media: next } }
    } else if (!editor.storage.image) {
      editor.storage.image = { media: next }
    } else {
      editor.storage.image.media = next
    }

    alignImageNodesToMediaKeys(editor, next)
    forceImageNodeRerender(editor)
  }

  return () => {
    for (const { editor, media } of snapshot.editors) {
      if (!editor.storage?.image) continue
      editor.storage.image.media = { ...media }
      alignImageNodesToMediaKeys(editor, media)
      forceImageNodeRerender(editor)
    }
  }
}

/** Current editor media (useful if export fails and you need to diagnose). */
export function readExportMediaDebug(instance: InstanceType<typeof SuperDoc> | null | undefined): SuperdocMediaMap {
  return sanitizeMediaMap(readSuperdocMedia(instance))
}
