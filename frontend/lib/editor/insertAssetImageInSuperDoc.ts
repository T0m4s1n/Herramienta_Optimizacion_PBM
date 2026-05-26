import type { SuperDoc } from 'superdoc'

import { normalizeAssetProxyUrl } from '@/lib/editor/assetProxyUrl'
import { mediaKeyForAssetUrl } from '@/lib/editor/mediaFromMarkdown'
import {
  hydrateSuperdocMedia,
  readSuperdocMedia,
  sanitizePersistedMediaUrl,
  seedMediaOnEditor,
  type SuperdocMediaMap,
} from '@/lib/editor/superdocImageMedia'
import { scrollToSection } from '@/lib/editor/sectionScroll'
import type { ProjectSection } from '@/lib/projectTypes'

type PmNode = {
  type: { name: string }
  attrs?: Record<string, unknown>
  nodeSize: number
  textContent?: string
}

type PmDoc = {
  descendants: (fn: (node: PmNode, pos: number) => void | boolean) => void
  content: { size: number }
}

type PmEditor = {
  state?: {
    schema: {
      nodes: Record<string, { create: (attrs?: Record<string, unknown>, content?: unknown) => unknown }>
      text?: (content: string) => unknown
    }
    doc: PmDoc
    tr: {
      insert: (pos: number, content: unknown) => unknown
    }
  }
  view?: { dispatch: (tr: unknown) => void }
  storage?: { image?: { media?: SuperdocMediaMap } }
}

export type InsertAssetImageInput = {
  sections: ProjectSection[]
  sectionId: string
  url: string
  alt: string
  caption?: string
}

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function resolveAbsoluteUrl(url: string, media: SuperdocMediaMap): string | null {
  return normalizeAssetProxyUrl(url, media) ?? sanitizePersistedMediaUrl(url.trim())
}

/**
 * Inserts at the end of the section identified by `##` title, not only by index.
 */
export function findSectionInsertPos(
  doc: PmDoc,
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title'>>,
  sectionId: string
): number | null {
  const section = sections.find((s) => s.id === sectionId)
  if (!section) return null

  const target = normalizeTitle(section.title)
  const headings: { pos: number; nodeSize: number; title: string }[] = []

  doc.descendants((node, pos) => {
    if (node.type?.name === 'heading' && Number(node.attrs?.level) === 2) {
      headings.push({
        pos,
        nodeSize: node.nodeSize,
        title: normalizeTitle(node.textContent ?? ''),
      })
    }
  })

  if (headings.length === 0) {
    return Math.max(1, doc.content.size - 1)
  }

  let idx = headings.findIndex((h) => h.title === target)
  if (idx < 0) {
    idx = sections.findIndex((s) => s.id === sectionId)
    if (idx < 0 || idx >= headings.length) return null
  }

  const next = headings[idx + 1]
  if (next) return next.pos

  const current = headings[idx]
  return Math.min(doc.content.size - 1, current.pos + current.nodeSize + 2)
}

/**
 * Inserts a project asset image into the given section without remounting the editor.
 */
export function insertAssetImageInSuperDoc(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  input: InsertAssetImageInput
): boolean {
  const existingMedia = readSuperdocMedia(instance)
  const absUrl = resolveAbsoluteUrl(input.url, existingMedia)
  if (!absUrl) return false

  const editor = (instance?.activeEditor as PmEditor | null | undefined) ?? null
  const state = editor?.state
  const view = editor?.view
  if (!state || !view) return false

  const imageType = state.schema.nodes.image
  const paragraphType = state.schema.nodes.paragraph
  if (!imageType?.create) return false

  const mediaKey = mediaKeyForAssetUrl(absUrl)
  const media: SuperdocMediaMap = {
    ...existingMedia,
    [mediaKey]: absUrl,
  }
  seedMediaOnEditor(editor as Parameters<typeof seedMediaOnEditor>[0], media)

  const insertPos = findSectionInsertPos(state.doc, input.sections, input.sectionId)
  if (insertPos == null) return false

  const toInsert: unknown[] = [
    imageType.create({
      src: mediaKey,
      alt: (input.alt || 'imagen').trim().slice(0, 300),
    }),
  ]

  const cap = (input.caption || '').trim()
  if (cap && paragraphType?.create && state.schema.text) {
    const textNode = state.schema.text(cap)
    toInsert.push(paragraphType.create({}, textNode))
  }

  try {
    const content =
      toInsert.length === 1
        ? toInsert[0]
        : (state.schema as { nodes: { doc?: { create: (c: unknown, b?: unknown) => unknown } } }).nodes
            .doc?.create({}, toInsert) ?? toInsert[0]
    const tr = state.tr.insert(insertPos, content)
    view.dispatch(tr)
    hydrateSuperdocMedia(instance, media)
    scrollToSection(input.sectionId, input.sections)
    return true
  } catch {
    return false
  }
}

export function insertAllAssetImagesInSuperDoc(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  sections: ProjectSection[],
  inserts: InsertAssetImageInput[]
): number {
  let ok = 0
  for (const item of inserts) {
    if (insertAssetImageInSuperDoc(instance, { ...item, sections })) ok += 1
  }
  return ok
}
