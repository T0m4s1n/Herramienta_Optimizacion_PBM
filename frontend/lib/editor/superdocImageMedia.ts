/**
 * Persist and rehydrate SuperDoc `editor.storage.image.media` map.
 *
 * SuperDoc stores `src="word/media/<file>"` on the node and the real URL in
 * `storage.image.media`. If the layout engine paints before the store is hydrated,
 * the browser requests `/projects/<id>/word/media/...` from Next → 404.
 *
 * Strategy:
 * 1. On load, rewrite PM `image` nodes with the HTTP proxy URL.
 * 2. Seed `storage.image.media` in `onEditorCreate` (before `onReady`).
 * 3. Observer + DOM patch as a safety net.
 */

import type { Editor, SuperDoc } from 'superdoc'

import { getPbmApiBaseUrl } from '@/lib/pbmApi'

import {
  ASSET_RAW_PATH_RE,
  normalizeAssetProxyUrl,
  reconstructAssetUrlFromKey,
  withInlineAssetRaw,
} from '@/lib/editor/assetProxyUrl'

/** Reserved key inside `editorDocumentPm` that stores the media map. */
export const WORDY_MEDIA_KEY = '_wordyMedia'

export type SuperdocMediaMap = Record<string, string>

type EditorWithImageStorage = {
  storage?: { image?: { media?: SuperdocMediaMap } }
  view?: {
    state: { tr: unknown; doc: { descendants: (cb: (node: unknown, pos: number) => boolean | void) => void } }
    dispatch: (tr: unknown) => void
  }
  state?: {
    tr: {
      setNodeMarkup: (pos: number, type: unknown, attrs: Record<string, unknown>) => unknown
    }
    doc: {
      descendants: (
        cb: (node: { type: { name: string }; attrs: Record<string, unknown> }, pos: number) => boolean | void
      ) => void
    }
  }
}

type SuperDocLike = {
  activeEditor?: EditorWithImageStorage | null
  element?: HTMLElement | null
  documents?: Array<{ getEditor?: () => EditorWithImageStorage | null | undefined }>
}

/** Normalizes the `word/media/...` key used on nodes and in `_wordyMedia`. */
export function mediaKeyFromSrc(src: string): string {
  if (!src) return src
  const match = src.match(/word\/media\/[^?#]+/)
  return match?.[0] ?? src
}

/**
 * Only HTTP(S) proxy URLs are persisted. Fixes corrupt values like
 * `data:image/jpeg;base64,http://127.0.0.1:8000/...` that SuperDoc sometimes emits.
 */
export function sanitizePersistedMediaUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  const corrupt = /^data:image\/[^;]+;base64,(https?:\/\/.+)$/i.exec(trimmed)
  const url = corrupt ? corrupt[1] : trimmed
  if (url.startsWith('http://') || url.startsWith('https://')) return onCurrentApiBase(url)

  return null
}

/**
 * Asset proxy URLs always live on the API: rebind them to the current base so ones saved with
 * another host (e.g. 127.0.0.1 from a backend without PUBLIC_API_BASE_URL) still load.
 */
function onCurrentApiBase(url: string): string {
  if (!ASSET_RAW_PATH_RE.test(url)) return url
  try {
    const parsed = new URL(url)
    const base = new URL(getPbmApiBaseUrl())
    if (parsed.origin === base.origin) return url
    const prefix = base.pathname.replace(/\/+$/, '')
    return `${base.origin}${prefix}${parsed.pathname}${parsed.search}`
  } catch {
    return url
  }
}

/**
 * Normalizes `_wordyMedia` / storage.image.media entries to HTTP(S) proxy URLs.
 *
 * SuperDoc stores `media[word/media/<fileName>] = <handler return value>`. Our handler
 * must return a URL; if it ever returned a `word/media/...` key, values here are wrong
 * and the browser shows "Data URL decoding failed" or 404 on refresh.
 */
export function normalizeMediaMap(
  media: SuperdocMediaMap,
  projectId?: string
): SuperdocMediaMap {
  const out: SuperdocMediaMap = {}
  for (const [key, raw] of Object.entries(media)) {
    let url = sanitizePersistedMediaUrl(raw)
    const trimmed = raw.trim()
    if (!url && trimmed.startsWith('word/media/') && projectId) {
      url = reconstructAssetUrlFromKey(trimmed, projectId)
    }
    if (!url && projectId && key.startsWith('word/media/asset_')) {
      url = reconstructAssetUrlFromKey(key, projectId)
    }
    if (url) out[key] = url
  }
  return out
}

/** @deprecated Prefer `normalizeMediaMap` when `projectId` is available. */
export function sanitizeMediaMap(media: SuperdocMediaMap): SuperdocMediaMap {
  return normalizeMediaMap(media)
}

export function resolveMediaUrl(src: string, media: SuperdocMediaMap): string | null {
  if (!src) return null
  const key = mediaKeyFromSrc(src)
  const fromMap = media[key] ?? media[src]
  if (fromMap) {
    let clean = sanitizePersistedMediaUrl(fromMap)
    if (!clean && fromMap.startsWith('word/media/')) {
      clean = sanitizePersistedMediaUrl(media[fromMap] ?? '') ?? null
    }
    if (clean) return clean
  }
  return sanitizePersistedMediaUrl(src)
}

/** Extracts and sanitizes the persisted map from the project JSON. */
export function extractWordyMedia(pm: Record<string, unknown> | null | undefined): SuperdocMediaMap {
  if (!pm || typeof pm !== 'object') return {}
  const raw = pm[WORDY_MEDIA_KEY]
  if (!raw || typeof raw !== 'object') return {}
  const out: SuperdocMediaMap = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && typeof v === 'string') {
      const url = sanitizePersistedMediaUrl(v)
      if (url) out[k] = url
    }
  }
  return out
}

/** Strips Wordy metadata before passing PM to SuperDoc (`jsonOverride`). */
export function stripWordyMediaFromPm(pm: Record<string, unknown>): Record<string, unknown> {
  if (!Object.prototype.hasOwnProperty.call(pm, WORDY_MEDIA_KEY)) return pm
  const { [WORDY_MEDIA_KEY]: _removed, ...rest } = pm
  return rest
}

/** Compares proxy URLs ignoring query (`?inline=1`, etc.). */
function urlsMatchForMedia(a: string, b: string): boolean {
  if (a === b) return true
  try {
    const ua = new URL(a)
    const ub = new URL(b)
    return ua.origin === ub.origin && ua.pathname === ub.pathname
  } catch {
    return false
  }
}

/** Returns the `word/media/...` key if `src` is an HTTP URL stored in the map. */
export function findMediaKeyForImageSrc(src: string, media: SuperdocMediaMap): string | null {
  const trimmed = src.trim()
  if (!trimmed) return null

  if (trimmed.startsWith('word/media/') && media[trimmed]) return trimmed

  const keyFromPath = mediaKeyFromSrc(trimmed)
  if (media[keyFromPath]) return keyFromPath

  const cleanSrc = sanitizePersistedMediaUrl(trimmed)
  if (!cleanSrc) return null

  for (const [key, raw] of Object.entries(media)) {
    const cleanUrl = sanitizePersistedMediaUrl(raw)
    if (!cleanUrl) continue
    if (cleanUrl === cleanSrc || urlsMatchForMedia(cleanSrc, cleanUrl)) return key
  }
  return null
}

/**
 * SuperDoc runs `fetch(HEAD)` with CORS if `attrs.src` is `http(s)://` when registering
 * images (`needsImageRegistration` ignores `word/media/...`). We keep the
 * native node format and resolve the real URL via `storage.image.media`.
 */
function normalizeImageNodesInPm(node: unknown, media: SuperdocMediaMap): unknown {
  if (node == null || typeof node !== 'object') return node
  if (Array.isArray(node)) {
    return node.map((child) => normalizeImageNodesInPm(child, media))
  }
  const n = node as Record<string, unknown>
  if (n.type === 'image' && n.attrs && typeof n.attrs === 'object') {
    const attrs = n.attrs as Record<string, unknown>
    const src = attrs.src
    if (typeof src === 'string') {
      const mediaKey = findMediaKeyForImageSrc(src, media)
      if (mediaKey && mediaKey !== src) {
        return { ...n, attrs: { ...attrs, src: mediaKey } }
      }
    }
  }
  if (Array.isArray(n.content)) {
    return { ...n, content: n.content.map((child) => normalizeImageNodesInPm(child, media)) }
  }
  return n
}

/**
 * PM ready for `jsonOverride`: without `_wordyMedia` and image nodes using
 * `word/media/...` (no HTTP URLs in `src`, which trigger CORS in SuperDoc).
 */
export function preparePmJsonForSuperDoc(
  pm: Record<string, unknown>,
  media: SuperdocMediaMap
): Record<string, unknown> {
  const stripped = stripWordyMediaFromPm(pm)
  if (Object.keys(media).length === 0) return stripped
  return normalizeImageNodesInPm(stripped, media) as Record<string, unknown>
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

/** Seeds the media store on a newly created editor (before first paint). */
export function seedMediaOnEditor(editor: Editor | null | undefined, media: SuperdocMediaMap): void {
  const clean = sanitizeMediaMap(media)
  if (!editor || Object.keys(clean).length === 0) return
  const ed = editor as EditorWithImageStorage
  if (!ed.storage) {
    ;(ed as { storage: { image: { media: SuperdocMediaMap } } }).storage = {
      image: { media: { ...clean } },
    }
    return
  }
  if (!ed.storage.image) {
    ed.storage.image = { media: { ...clean } }
    return
  }
  ed.storage.image.media = { ...(ed.storage.image.media ?? {}), ...clean }
}

export function readSuperdocMedia(
  instance: InstanceType<typeof SuperDoc> | null | undefined
): SuperdocMediaMap {
  const merged: SuperdocMediaMap = {}
  for (const ed of collectEditors(instance)) {
    const media = ed.storage?.image?.media
    if (media && typeof media === 'object') {
      Object.assign(merged, media)
    }
  }
  return sanitizeMediaMap(merged)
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
    // view desmontado
  }
}

export function patchDomImageSources(root: HTMLElement | null | undefined, media: SuperdocMediaMap): number {
  if (!root) return 0
  const clean = sanitizeMediaMap(media)
  if (Object.keys(clean).length === 0) return 0
  let fixed = 0
  root.querySelectorAll('img[src]').forEach((img) => {
    const el = img as HTMLImageElement
    const raw = el.getAttribute('src') ?? ''
    if (!raw) return

    const corruptHttp = sanitizePersistedMediaUrl(raw)
    if (raw.startsWith('data:') && corruptHttp) {
      if (corruptHttp !== raw) {
        el.setAttribute('src', corruptHttp)
        fixed += 1
      }
      return
    }

    if (raw.startsWith('blob:')) return

    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      const proxy = normalizeAssetProxyUrl(raw, clean)
      if (proxy && proxy !== raw) {
        const next = withInlineAssetRaw(proxy)
        if (next !== raw) {
          el.setAttribute('src', next)
          fixed += 1
        }
      } else if (ASSET_RAW_PATH_RE.test(raw)) {
        const next = withInlineAssetRaw(raw)
        if (next !== raw) {
          el.setAttribute('src', next)
          fixed += 1
        }
      }
      return
    }

    const proxy = normalizeAssetProxyUrl(raw, clean)
    if (proxy) {
      const next = withInlineAssetRaw(proxy)
      if (next !== raw) {
        el.setAttribute('src', next)
        fixed += 1
      }
      return
    }

    const key = mediaKeyFromSrc(raw)
    const resolved = key ? clean[key] ?? clean[raw] : clean[raw]
    if (!resolved || resolved === raw) return
    const next = withInlineAssetRaw(resolved)
    if (next !== raw) {
      el.setAttribute('src', next)
      fixed += 1
    }
  })
  return fixed
}

export function hydrateSuperdocMedia(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  media: SuperdocMediaMap | undefined | null
): void {
  const clean = sanitizeMediaMap(media ?? {})
  if (Object.keys(clean).length === 0) return

  for (const ed of collectEditors(instance)) {
    if (!ed.storage?.image) continue
    ed.storage.image.media = { ...(ed.storage.image.media ?? {}), ...clean }
    forceImageNodeRerender(ed)
  }

  const inst = instance as SuperDocLike | null | undefined
  patchDomImageSources(inst?.element ?? null, clean)
  const shell = document.querySelector('.editor-superdoc-shell')
  if (shell instanceof HTMLElement) {
    patchDomImageSources(shell, clean)
  }
}

export function scheduleMediaHydration(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  media: SuperdocMediaMap | undefined | null,
  delaysMs: number[] = [0, 100, 400, 1200]
): void {
  const clean = sanitizeMediaMap(media ?? {})
  if (Object.keys(clean).length === 0) return
  for (const delay of delaysMs) {
    window.setTimeout(() => {
      hydrateSuperdocMedia(instance, clean)
    }, delay)
  }
}

/** Watches the editor DOM and fixes `src` as soon as image nodes appear. */
export function startImageSrcObserver(
  root: HTMLElement,
  getMedia: () => SuperdocMediaMap
): () => void {
  const run = () => patchDomImageSources(root, getMedia())
  run()
  const observer = new MutationObserver(() => {
    run()
  })
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['src'],
  })
  return () => observer.disconnect()
}

/** Preloads proxy images (CORS `inline=1`) before revealing the editor canvas. */
export function preloadEditorMedia(
  media: SuperdocMediaMap,
  options?: { timeoutMs?: number }
): Promise<void> {
  // Timeout reducido: 3s por imagen. El preload es best-effort; si tarda
  // demasiado (red lenta, CORS en dev), resuelve y deja cargar al browser.
  const timeoutMs = options?.timeoutMs ?? 3_000
  const urls = [
    ...new Set(
      Object.values(sanitizeMediaMap(media))
        .map((u) => withInlineAssetRaw(u))
        .filter((u) => u.startsWith('http'))
    ),
  ]
  if (urls.length === 0) return Promise.resolve()

  return Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image()
          const timer = window.setTimeout(() => {
            img.onload = null
            img.onerror = null
            img.src = ''
            resolve()
          }, timeoutMs)
          img.onload = () => {
            window.clearTimeout(timer)
            resolve()
          }
          img.onerror = () => {
            window.clearTimeout(timer)
            resolve()
          }
          // Sin crossOrigin para evitar CORS failures en dev (media/ sin CORS headers).
          // SuperDoc resuelve los src via storage.image.media igualmente.
          img.src = url
        })
    )
  ).then(() => undefined)
}

/** Hydrates media, patches DOM, and preloads images — call before showing the canvas.
 *
 * El preload corre en background (fire-and-forget) con un timeout agresivo para
 * evitar congelar el lienzo cuando las imágenes tardan en cargar (CORS dev, red lenta).
 * La hidratación síncrona inicial ya es suficiente para que SuperDoc pinte los src.
 */
export async function prepareEditorMediaForDisplay(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  media: SuperdocMediaMap | null | undefined
): Promise<void> {
  const clean = sanitizeMediaMap(media ?? {})
  if (Object.keys(clean).length === 0) return
  // Hidratación síncrona inmediata — no esperar al preload para mostrar el editor.
  hydrateSuperdocMedia(instance, clean)
  // Preload en background: cuando termina vuelve a hidratar (por si el editor
  // remontó entre tanto), pero no bloquea la carga visual del lienzo.
  void preloadEditorMedia(clean, { timeoutMs: 3_000 }).then(() => {
    hydrateSuperdocMedia(instance, clean)
  })
}
