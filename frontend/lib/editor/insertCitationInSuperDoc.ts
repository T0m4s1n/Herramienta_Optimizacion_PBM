import type { SuperDoc } from 'superdoc'

import { isBriefSection } from '@/lib/projectBrief'
import type { ProjectSection } from '@/lib/projectTypes'

type PmNodeLike = {
  type: { name: string; create?: unknown }
  attrs?: Record<string, unknown>
  textContent: string
  nodeSize: number
}

type EditorLike = {
  state?: {
    doc: { content: { size: number }; forEach: (fn: (node: PmNodeLike, offset: number) => void) => void }
    schema: {
      nodes: {
        paragraph?: { create: (attrs?: unknown, content?: unknown) => unknown }
        run?: { create: (attrs?: unknown, content?: unknown) => unknown }
      }
      text: (t: string) => unknown
    }
    tr: { insert: (pos: number, nodes: unknown[]) => { setMeta: (k: string, v: unknown) => unknown } }
  }
  view?: { dispatch: (tr: unknown) => void }
}

const HEADING_STYLE_RE = /^(?:heading|t[ií]?tulo)\s*[1-6]$|^title$/i
/** Figure/table indexes sometimes sit inside the bibliography section: references go above them. */
const INDEX_PARAGRAPH_RE = /^[ií]ndice\s+de\s+(?:figuras|tablas|ilustraciones)\b/i
/** APA references use a hanging indent; match the entries the generator already wrote. */
const REFERENCE_INDENT = { left: 720, hanging: 720 }
/** Notes the generator leaves for the user («✍️ Tu aporte — …»); not part of the content. */
const USER_NOTE_PREFIX = '✍️'

function normalizeTitle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^(?:\d+(?:\.\d+)*\.?|[ivxlc]+\.)\s+/, '')
}

function isHeading(node: PmNodeLike): boolean {
  const props = node.attrs?.paragraphProperties as { styleId?: unknown } | null | undefined
  return node.type.name === 'paragraph' && HEADING_STYLE_RE.test(String(props?.styleId ?? ''))
}

/** Markdown citation → plain reference lines (one paragraph each). */
function citationLines(markdown: string): string[] {
  return markdown
    .split(/\n{2,}|\n(?=\s*[-*]\s)/)
    .map((l) =>
      l
        .replace(/^\s*[-*]\s+/, '')
        .replace(/\*\*(.+?)\*\*|__(.+?)__/g, '$1$2')
        .replace(/\*(.+?)\*|_(.+?)_/g, '$1$2')
        .replace(/\s*\n\s*/g, ' ')
        .trim()
    )
    .filter(Boolean)
}

/**
 * Inserts the citation at the end of the section's own content, in ONE transaction on the live
 * editor: no remount, so it keeps the user's undo history and Ctrl+Z removes the whole citation.
 * Returns false when the section heading is not found; the caller then falls back.
 */
export function insertCitationInSuperDoc(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  sections: ReadonlyArray<ProjectSection>,
  sectionId: string,
  markdown: string
): boolean {
  const ed = instance?.activeEditor as EditorLike | null | undefined
  const state = ed?.state
  const paragraph = state?.schema.nodes.paragraph
  if (!state || !ed?.view || !paragraph) return false

  const target = sections.find((s) => s.id === sectionId)
  if (!target) return false
  const targetKey = normalizeTitle(target.title ?? '')
  const titleKeys = new Set(
    sections.filter((s) => !isBriefSection(s)).map((s) => normalizeTitle(s.title ?? ''))
  )

  let inSection = false
  let done = false
  let insertAt = -1
  state.doc.forEach((node, offset) => {
    if (done) return
    const heading = isHeading(node)
    const key = normalizeTitle(node.textContent)
    if (!inSection) {
      if (heading && key === targetKey) {
        inSection = true
        insertAt = offset + node.nodeSize
      }
      return
    }
    if ((heading && titleKeys.has(key)) || INDEX_PARAGRAPH_RE.test(node.textContent.trim())) {
      done = true
      return
    }
    // Keep moving the insertion point past content, but not past trailing empty paragraphs
    // (page-break carriers before the next chapter) nor a trailing «✍️ Tu aporte» note: the
    // reference belongs with the other references, above the note.
    const text = node.textContent.trim()
    if (text && !text.startsWith(USER_NOTE_PREFIX)) insertAt = offset + node.nodeSize
  })
  if (insertAt < 0) return false

  const lines = citationLines(markdown)
  if (!lines.length) return false
  const runType = state.schema.nodes.run
  const nodes = lines.map((line) => {
    const text = state.schema.text(line)
    // Same shape as the generated entries: paragraph > run > text.
    return paragraph.create(
      { paragraphProperties: { indent: REFERENCE_INDENT } },
      runType ? runType.create(null, text) : text
    )
  })
  try {
    const tr = state.tr.insert(insertAt, nodes)
    tr.setMeta('inputType', 'programmatic')
    ed.view.dispatch(tr)
    return true
  } catch {
    return false
  }
}
