import type { SuperDoc } from 'superdoc'

import { isBriefSection } from '@/lib/projectBrief'
import type { ProjectSection } from '@/lib/projectTypes'

type ExtractBlock = {
  type?: string
  text?: string
  headingLevel?: number
}

/** Word list numbering ("1.") is not part of the block text, so compare titles without it. */
function normalizeSectionTitle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^(?:\d+(?:\.\d+)*\.?|[ivxlc]+\.)\s+/, '')
}

const MD_IMAGE_RE = /!\[[^\]]*\]\([^)]+\)/

/**
 * Splits exported markdown on heading lines that ARE section titles. Other headings
 * ("## Objetivo general" inside a section) stay as content. Returns only the sections
 * whose title was found: no positional guessing.
 */
function splitMarkdownBySectionTitles(
  markdown: string,
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title'>>
): Map<string, string> {
  const titleToId = new Map(sections.map((s) => [normalizeSectionTitle(s.title ?? ''), s.id]))
  const chunks = new Map<string, string[]>()
  let currentId: string | null = null
  for (const line of markdown.split('\n')) {
    const h = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
    const id = h ? titleToId.get(normalizeSectionTitle(h[1]!.replace(/[*_]/g, ''))) : undefined
    if (id) {
      currentId = id
      if (!chunks.has(id)) chunks.set(id, [])
      continue
    }
    if (currentId) chunks.get(currentId)!.push(line)
  }
  const out = new Map<string, string>()
  for (const [id, lines] of chunks) out.set(id, lines.join('\n').trim())
  return out
}

/** Per-section text from `doc.extract()` (open document blocks). */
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
  const textTypes = new Set(['paragraph', 'listItem', 'heading', 'tableOfContents', 'bulletList', 'orderedList'])

  for (const block of blocks) {
    const type = block.type ?? 'paragraph'
    const text = (block.text ?? '').trim()
    if (!text) continue

    if (type === 'heading') {
      // Only a section title starts a new section. Any other heading is a subheading
      // ("1.1 …") of the current one: treating it as a boundary shifted every body after it.
      const byTitle = titleToId.get(normalizeSectionTitle(text))
      if (byTitle) {
        currentId = byTitle
        continue
      }
      if (currentId) {
        const level = Math.min(6, Math.max(3, block.headingLevel ?? 3))
        const arr = chunks.get(currentId) ?? []
        arr.push(`${'#'.repeat(level)} ${text}`)
        chunks.set(currentId, arr)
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

/** Best body per section: exported markdown, extract, or previous body. */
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

  // The brief is not rendered in the editor: leave it out of the split, or every
  // positional fallback shifts by one and the brief swallows the whole document.
  const docSections = sections.filter((s) => !isBriefSection(s))

  // Markdown keeps images and emphasis, but only counts for sections whose title line it
  // actually contains. Never "longest wins": that kept dumps and undid deletions.
  const mdById = md ? splitMarkdownBySectionTitles(md, docSections) : new Map<string, string>()
  const fromExtract = extractSectionBodiesFromSuperDoc(instance, docSections)

  return sections.map((s) => {
    if (isBriefSection(s)) return s
    const mdBody = mdById.get(s.id)
    if (mdBody) return { ...s, body: mdBody }
    const extBody = fromExtract?.get(s.id)
    // extract() is plain text: keep the stored body when it has figures the extract would drop.
    if (extBody && !(MD_IMAGE_RE.test(s.body ?? '') && !MD_IMAGE_RE.test(extBody))) {
      return { ...s, body: extBody }
    }
    return s
  })
}
