/**
 * Prepara `storage.image.media` para `SuperDoc.export()`.
 *
 * SuperDoc convierte imágenes con `fetch(url)` (`getFileObject` en el bundle).
 * Las URLs `/raw` hacen 302 a R2 o `/media/` sin CORS desde el origen del
 * frontend → `TypeError: Failed to fetch` y DOCX vacío o sin imágenes.
 *
 * Antes de exportar: descargamos vía `/raw?inline=1` (bytes en la API con CORS)
 * y sustituimos temporalmente por `data:` en el media store.
 */

import type { SuperDoc } from 'superdoc'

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

/** Añade `?inline=1` a URLs del proxy `/raw` de assets del proyecto. */
export function assetRawUrlForExportFetch(url: string): string {
  try {
    const parsed = new URL(url)
    if (!parsed.pathname.endsWith('/raw')) return url
    if (parsed.searchParams.get('inline') === '1') return url
    parsed.searchParams.set('inline', '1')
    return parsed.toString()
  } catch {
    return url
  }
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('No se pudo leer la imagen'))
    reader.readAsDataURL(blob)
  })
}

async function httpUrlToDataUrl(url: string): Promise<string> {
  const fetchUrl = assetRawUrlForExportFetch(url)
  const res = await fetch(fetchUrl)
  if (!res.ok) {
    throw new Error(`No se pudo descargar la imagen para exportar (${res.status})`)
  }
  return blobToDataUrl(await res.blob())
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
 * Sustituye URLs HTTP del media store por `data:` para que SuperDoc exporte sin
 * `fetch` cross-origin. Devuelve función que restaura el estado anterior.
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

/** Media actual del editor (útil si el export falla y hay que diagnosticar). */
export function readExportMediaDebug(instance: InstanceType<typeof SuperDoc> | null | undefined): SuperdocMediaMap {
  return sanitizeMediaMap(readSuperdocMedia(instance))
}
