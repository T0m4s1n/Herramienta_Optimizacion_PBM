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
