import type { SuperDoc } from 'superdoc'

import { splitCombinedMarkdownToSectionBodies } from '@/lib/editor-v2/sectionMarkdown'
import type { ProjectSection } from '@/lib/projectTypes'

type ExtractBlock = {
  type?: string
  text?: string
  headingLevel?: number
}

function normalizeSectionTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function pickLongest(...candidates: Array<string | undefined | null>): string {
  let best = ''
  for (const c of candidates) {
    const t = (c ?? '').trim()
    if (t.length > best.length) best = t
  }
  return best
}

/** Texto por apartado desde `doc.extract()` (bloques del documento abierto). */
export function extractSectionBodiesFromSuperDoc(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title'>>
): Map<string, string> | null {
  const editor = instance?.activeEditor as {
    doc?: { extract?: () => { blocks?: ExtractBlock[] } }
  } | null
  const extract = editor?.doc?.extract
  if (!extract) return null

  let blocks: ExtractBlock[]
  try {
    blocks = extract().blocks ?? []
  } catch {
    return null
  }
  if (!blocks.length) return null

  const titleToId = new Map<string, string>()
  for (const s of sections) {
    titleToId.set(normalizeSectionTitle(s.title ?? ''), s.id)
  }

  const chunks = new Map<string, string[]>()
  for (const s of sections) chunks.set(s.id, [])

  let currentId = sections[0]?.id ?? null
  let orderIndex = 0
  const textTypes = new Set(['paragraph', 'listItem', 'heading', 'tableOfContents', 'bulletList', 'orderedList'])

  for (const block of blocks) {
    const type = block.type ?? 'paragraph'
    const text = (block.text ?? '').trim()
    if (!text) continue

    if (type === 'heading' && (block.headingLevel == null || block.headingLevel >= 2)) {
      const byTitle = titleToId.get(normalizeSectionTitle(text))
      if (byTitle) {
        currentId = byTitle
      } else if (orderIndex < sections.length) {
        currentId = sections[orderIndex]!.id
        orderIndex += 1
      }
      continue
    }

    if (!currentId || !textTypes.has(type)) continue
    const arr = chunks.get(currentId) ?? []
    arr.push(text)
    chunks.set(currentId, arr)
  }

  const out = new Map<string, string>()
  for (const s of sections) {
    const parts = chunks.get(s.id) ?? []
    if (parts.length) out.set(s.id, parts.join('\n\n'))
  }
  return out.size > 0 ? out : null
}

/** Mejor cuerpo por apartado: markdown exportado, extract o body previo. */
export async function resolveSectionBodiesFromLiveEditor(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  sections: ProjectSection[]
): Promise<ProjectSection[]> {
  const ed = instance?.activeEditor as { getMarkdown?: () => Promise<string> } | null
  let md = ''
  try {
    md =
      typeof ed?.getMarkdown === 'function' && ed.getMarkdown
        ? (await ed.getMarkdown())?.trim() ?? ''
        : ''
  } catch {
    md = ''
  }

  const fromMd =
    md.length > 0
      ? splitCombinedMarkdownToSectionBodies(
          md,
          sections.map((s) => ({ id: s.id, title: s.title }))
        )
      : null

  const fromExtract = extractSectionBodiesFromSuperDoc(instance, sections)

  return sections.map((s, idx) => {
    const mdBody = fromMd?.[idx]
    const extBody = fromExtract?.get(s.id)
    return { ...s, body: pickLongest(mdBody, extBody, s.body) }
  })
}
