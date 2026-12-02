/**
 * Stable project-asset proxy URLs (`/api/projects/<id>/assets/<id>/raw`).
 * Prevents relative `word/media/...` paths from resolving under `/projects/...` (Next 404).
 */

import { getPbmApiBaseUrl } from '@/lib/pbmApi'

import type { SuperdocMediaMap } from '@/lib/editor/superdocImageMedia'
import { mediaKeyFromSrc, sanitizePersistedMediaUrl } from '@/lib/editor/superdocImageMedia'

export const ASSET_RAW_PATH_RE =
  /\/api\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/raw/i

const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g

/** Broken browser URL under app route (English or legacy Spanish segment). */
const FRONTEND_WORD_MEDIA_RE =
  /\/(?:projects|proyectos)\/[0-9a-f-]{36}(?:\/[^/]+)?\/(word\/media\/[^?#]+)/i

export function buildAbsoluteAssetRawUrl(
  projectId: string,
  assetId: string,
  apiBase = getPbmApiBaseUrl()
): string {
  const base = apiBase.replace(/\/+$/, '')
  return `${base}/api/projects/${projectId}/assets/${assetId}/raw`
}

/** Resolves markdown / DOM `src` values to an absolute backend proxy URL. */
export function normalizeAssetProxyUrl(
  url: string,
  media: SuperdocMediaMap = {},
  apiBase = getPbmApiBaseUrl()
): string | null {
  const trimmed = url.trim().replace(/^<|>$/g, '')
  if (!trimmed) return null

  const corrupt = /^data:image\/[^;]+;base64,(https?:\/\/.+)$/i.exec(trimmed)
  if (corrupt) return sanitizePersistedMediaUrl(corrupt[1])

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    // Asset proxy URLs always live on the API: rebuild them on the current base so ones saved
    // with another host (e.g. 127.0.0.1 from a server without PUBLIC_API_BASE_URL) still load.
    const proxy = ASSET_RAW_PATH_RE.exec(trimmed)
    if (proxy) return buildAbsoluteAssetRawUrl(proxy[1], proxy[2], apiBase)
    const clean = sanitizePersistedMediaUrl(trimmed)
    if (clean) return clean
    const ids = ASSET_RAW_PATH_RE.exec(trimmed)
    if (ids) return buildAbsoluteAssetRawUrl(ids[1], ids[2], apiBase)
    return null
  }

  const frontendBroken = FRONTEND_WORD_MEDIA_RE.exec(trimmed)
  const mediaKey = mediaKeyFromSrc(frontendBroken?.[1] ?? trimmed)
  if (mediaKey && media[mediaKey]) {
    return normalizeAssetProxyUrl(media[mediaKey], media, apiBase)
  }

  if (trimmed.startsWith('/api/') && ASSET_RAW_PATH_RE.test(trimmed)) {
    const base = apiBase.replace(/\/+$/, '')
    return sanitizePersistedMediaUrl(`${base}${trimmed}`)
  }

  const pathMatch = ASSET_RAW_PATH_RE.exec(trimmed)
  if (pathMatch) {
    return buildAbsoluteAssetRawUrl(pathMatch[1], pathMatch[2], apiBase)
  }

  return null
}

/** Rewrites `![](...)` targets to absolute `/api/.../raw` URLs (for DB + reload). */
export function normalizeMarkdownAssetUrls(
  markdown: string,
  media: SuperdocMediaMap = {},
  apiBase = getPbmApiBaseUrl()
): string {
  if (!markdown.includes('](')) return markdown
  return markdown.replace(MARKDOWN_IMAGE_RE, (full, alt: string, target: string) => {
    const abs = normalizeAssetProxyUrl(target, media, apiBase)
    return abs ? `![${alt}](${abs})` : full
  })
}

export function isProjectAssetProxyUrl(url: string): boolean {
  return ASSET_RAW_PATH_RE.test(url.trim())
}

/** Adds `?inline=1` so the API returns bytes with CORS (avoids broken img / SuperDoc fetch). */
export function withInlineAssetRaw(url: string): string {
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

/** Media map with CORS-safe proxy URLs for SuperDoc display and DOM patches. */
export function enrichMediaMapForEditor(media: SuperdocMediaMap): SuperdocMediaMap {
  const out: SuperdocMediaMap = {}
  for (const [key, raw] of Object.entries(media)) {
    const clean = sanitizePersistedMediaUrl(raw)
    out[key] = clean ? withInlineAssetRaw(clean) : raw
  }
  return out
}

/** Lookup variants (full URL, pathname, host variants) → `word/media/...` key. */
export function buildMediaUrlLookup(media: SuperdocMediaMap): Map<string, string> {
  const lookup = new Map<string, string>()
  for (const [key, raw] of Object.entries(media)) {
    if (!key.startsWith('word/media/')) continue
    const clean = sanitizePersistedMediaUrl(raw)
    if (!clean) continue
    const inline = withInlineAssetRaw(clean)
    lookup.set(clean, key)
    lookup.set(inline, key)
    try {
      const u = new URL(clean)
      lookup.set(u.pathname, key)
      lookup.set(`${u.pathname}${u.search}`, key)
    } catch {
      lookup.set(clean.trim(), key)
    }
  }
  return lookup
}

export function mediaKeyForAssetUrl(url: string): string {
  const match = url.match(
    /\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/raw/i
  )
  const assetId = match?.[1] ?? `img${Math.random().toString(36).slice(2, 9)}`
  return `word/media/asset_${assetId.replace(/-/g, '')}.png`
}

/**
 * Inverse of `mediaKeyForAssetUrl`: given a `word/media/asset_<32hex>.png` key
 * and the project UUID, reconstructs the backend proxy URL.
 * Returns null if the key doesn't follow the asset_ pattern.
 */
export function reconstructAssetUrlFromKey(
  key: string,
  projectId: string,
  apiBase = getPbmApiBaseUrl()
): string | null {
  const m = /^word\/media\/asset_([0-9a-f]{32})\.png$/i.exec(key)
  if (!m) return null
  const hex = m[1]!
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  return buildAbsoluteAssetRawUrl(projectId, uuid, apiBase)
}

/** Resolves markdown image target to a `word/media/...` key when possible. */
export function resolveMarkdownImageToMediaKey(
  target: string,
  media: SuperdocMediaMap,
  lookup?: Map<string, string>
): string | null {
  const trimmed = target.trim().replace(/^<|>$/g, '')
  if (!trimmed) return null

  if (trimmed.startsWith('word/media/')) {
    const key = mediaKeyFromSrc(trimmed)
    return media[key] ? key : null
  }

  const map = lookup ?? buildMediaUrlLookup(media)
  const hit = map.get(trimmed)
  if (hit) return hit

  const abs = normalizeAssetProxyUrl(trimmed, media)
  if (!abs) return null
  return map.get(abs) ?? map.get(withInlineAssetRaw(abs)) ?? mediaKeyForAssetUrl(abs)
}
