import { getPbmApiBaseUrl } from '@/lib/pbmApi'

import type { SuperdocMediaMap } from '@/lib/editor/superdocImageMedia'
import { sanitizeMediaMap, sanitizePersistedMediaUrl } from '@/lib/editor/superdocImageMedia'

const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\(([^)]+)\)/g
const ASSET_RAW_PATH_RE =
  /\/api\/projects\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/assets\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/raw/i

function toAbsoluteAssetUrl(url: string, apiBase: string): string | null {
  const trimmed = url.trim().replace(/^<|>$/g, '')
  if (!trimmed || !ASSET_RAW_PATH_RE.test(trimmed)) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return sanitizePersistedMediaUrl(trimmed)
  }
  const base = apiBase.replace(/\/+$/, '')
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return sanitizePersistedMediaUrl(`${base}${path}`)
}

export function mediaKeyForAssetUrl(url: string): string {
  const match = url.match(
    /\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/raw/i
  )
  const assetId = match?.[1] ?? `img${Math.random().toString(36).slice(2, 9)}`
  return `word/media/asset_${assetId.replace(/-/g, '')}.png`
}

/**
 * Extrae URLs de imágenes embebidas en markdown de secciones (p. ej. tras prepare o chat IA)
 * y construye el mapa que SuperDoc usa en `storage.image.media`.
 */
export function buildMediaMapFromSectionBodies(
  sections: ReadonlyArray<{ body?: string }>,
  apiBase = getPbmApiBaseUrl()
): SuperdocMediaMap {
  const map: SuperdocMediaMap = {}
  for (const section of sections) {
    const body = section.body ?? ''
    if (!body.includes('/assets/')) continue
    const re = new RegExp(MARKDOWN_IMAGE_RE.source, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(body)) !== null) {
      const abs = toAbsoluteAssetUrl(m[1], apiBase)
      if (!abs) continue
      map[mediaKeyForAssetUrl(abs)] = abs
    }
  }
  return sanitizeMediaMap(map)
}
