import type { ChatImageInsertPatch } from '@/lib/editor/applyChatProjectPatch'
import { isProjectAssetProxyUrl, normalizeAssetProxyUrl } from '@/lib/editor/assetProxyUrl'

function normalizeImageInsert(raw: unknown): ChatImageInsertPatch | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const sectionId = typeof o.sectionId === 'string' ? o.sectionId.trim() : ''
  const urlRaw = typeof o.url === 'string' ? o.url.trim() : ''
  const url = normalizeAssetProxyUrl(urlRaw) ?? (isProjectAssetProxyUrl(urlRaw) ? urlRaw : null)
  const alt = typeof o.alt === 'string' ? o.alt.trim() : 'imagen'
  if (!sectionId || !url) return null
  return {
    sectionId,
    url,
    alt,
    caption: typeof o.caption === 'string' ? o.caption.trim() : undefined,
    assetId: typeof o.assetId === 'string' ? o.assetId.trim() : undefined,
  }
}

function dedupeInserts(items: ChatImageInsertPatch[]): ChatImageInsertPatch[] {
  const seen = new Set<string>()
  const out: ChatImageInsertPatch[] = []
  for (const item of items) {
    const key = `${item.sectionId}|${item.url}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

const MD_IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g
const ASSET_RAW = /\/api\/projects\/[0-9a-f-]{36}\/assets\/[0-9a-f-]{36}\/raw/i

function imagesFromMarkdownBody(sectionId: string, body: string): ChatImageInsertPatch[] {
  const out: ChatImageInsertPatch[] = []
  let m: RegExpExecArray | null
  const re = new RegExp(MD_IMAGE_RE.source, 'g')
  while ((m = re.exec(body)) !== null) {
    const url = normalizeAssetProxyUrl(m[2].trim()) ?? m[2].trim()
    if (!ASSET_RAW.test(url)) continue
    out.push({
      sectionId,
      url,
      alt: (m[1] || 'imagen').trim() || 'imagen',
    })
  }
  return out
}

function unionCitations(current: unknown, incoming: unknown[]): unknown[] {
  const out = Array.isArray(current) ? [...current] : []
  const keyOf = (c: unknown) => {
    const o = (c ?? {}) as { id?: unknown; apa?: unknown }
    return typeof o.apa === 'string' && o.apa.trim() ? o.apa.trim().toLowerCase() : String(o.id ?? '')
  }
  const seen = new Set(out.map(keyOf))
  for (const c of incoming) {
    const key = keyOf(c)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(c)
  }
  return out
}

/**
 * Merges patches from several agent tool calls (chronological order).
 * Avoids intermediate remounts that wipe already-inserted images.
 */
export function mergeChatProjectPatches(patches: Record<string, unknown>[]): Record<string, unknown> {
  if (patches.length === 0) return {}
  if (patches.length === 1) return { ...patches[0] }

  const merged: Record<string, unknown> = {}
  const imageInserts: ChatImageInsertPatch[] = []
  let stash: ChatImageInsertPatch | null = null

  for (const p of patches) {
    if (!p || typeof p !== 'object') continue

    const single = normalizeImageInsert(p.imageInsert)
    if (single) imageInserts.push(single)

    if (Array.isArray(p.imageInserts)) {
      for (const raw of p.imageInserts) {
        const ii = normalizeImageInsert(raw)
        if (ii) imageInserts.push(ii)
      }
    }

    const st = normalizeImageInsert(p.stashImageAsset)
    if (st) stash = st

    if (p.rewrittenSection && typeof p.rewrittenSection === 'object') {
      merged.rewrittenSection = p.rewrittenSection
      merged.remountFromMarkdown = p.remountFromMarkdown ?? true
    }
    if (Array.isArray(p.sections)) merged.sections = p.sections
    if (typeof p.documentFormat === 'string') merged.documentFormat = p.documentFormat
    if (p.documentFormatOverrides) merged.documentFormatOverrides = p.documentFormatOverrides
    if (typeof p.name === 'string') merged.name = p.name
    if (Array.isArray(p.savedCitations)) {
      // Each add_citation returns «saved list + its own citation» (earlier ones are still pending),
      // so keeping the last patch dropped all but one: union them, in order, without duplicates.
      merged.savedCitations = unionCitations(merged.savedCitations, p.savedCitations)
    }
    if (p.thesisCover) merged.thesisCover = p.thesisCover
  }

  const rewritten = merged.rewrittenSection as { id?: string; body?: string } | undefined
  if (rewritten?.id && typeof rewritten.body === 'string') {
    imageInserts.push(...imagesFromMarkdownBody(rewritten.id, rewritten.body))
    if (stash && stash.sectionId === rewritten.id) {
      imageInserts.push(stash)
      const url = stash.url
      if (!rewritten.body.includes(url)) {
        const alt = stash.alt || 'imagen'
        const block = `![${alt}](${url})`
        const cap = stash.caption?.trim()
        rewritten.body = `${rewritten.body.trim()}\n\n${cap ? `${block}\n\n*${cap}*` : block}`
        merged.rewrittenSection = rewritten
      }
    }
  } else if (stash) {
    merged.stashImageAsset = stash
  }

  const deduped = dedupeInserts(imageInserts)
  if (deduped.length === 1) merged.imageInsert = deduped[0]
  else if (deduped.length > 1) merged.imageInserts = deduped

  return merged
}
