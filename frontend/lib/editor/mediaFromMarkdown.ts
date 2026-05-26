import { getPbmApiBaseUrl } from '@/lib/pbmApi'

import {
  ASSET_RAW_PATH_RE,
  mediaKeyForAssetUrl,
  normalizeAssetProxyUrl,
  normalizeMarkdownAssetUrls,
} from '@/lib/editor/assetProxyUrl'
import type { SuperdocMediaMap } from '@/lib/editor/superdocImageMedia'
import { sanitizeMediaMap } from '@/lib/editor/superdocImageMedia'

const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\(([^)]+)\)/g

export {
  normalizeMarkdownAssetUrls,
  normalizeAssetProxyUrl,
  isProjectAssetProxyUrl,
  mediaKeyForAssetUrl,
} from '@/lib/editor/assetProxyUrl'

/**
 * Builds `word/media/...` → proxy URL map from section markdown (prepare / AI chat).
 */
export function buildMediaMapFromSectionBodies(
  sections: ReadonlyArray<{ body?: string }>,
  apiBase = getPbmApiBaseUrl()
): SuperdocMediaMap {
  const map: SuperdocMediaMap = {}
  for (const section of sections) {
    const body = section.body ?? ''
    if (!body.includes('](')) continue
    const re = new RegExp(MARKDOWN_IMAGE_RE.source, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(body)) !== null) {
      const abs = normalizeAssetProxyUrl(m[1], map, apiBase)
      if (!abs || !ASSET_RAW_PATH_RE.test(abs)) continue
      map[mediaKeyForAssetUrl(abs)] = abs
    }
  }
  return sanitizeMediaMap(map)
}
