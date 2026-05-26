import { combineSectionsToMarkdown } from '@/lib/editor-v2/sectionMarkdown'
import type { ProjectSection } from '@/lib/projectTypes'

/** Whether sections have substantive text (e.g. after prepare). */
export function sectionsHaveSubstantiveBody(
  sections: ReadonlyArray<{ body?: string }>,
  minChars = 40
): boolean {
  const total = sections.reduce((n, s) => n + (s.body?.trim().length ?? 0), 0)
  return total >= minChars
}

/** Extracts visible text from a ProseMirror JSON tree. */
export function extractPmPlainText(node: unknown): string {
  if (node == null) return ''
  if (typeof node === 'string') return node
  if (Array.isArray(node)) {
    return node.map((child) => extractPmPlainText(child)).join('')
  }
  if (typeof node !== 'object') return ''
  const n = node as Record<string, unknown>
  const parts: string[] = []
  if (typeof n.text === 'string') parts.push(n.text)
  if (Array.isArray(n.content)) {
    for (const child of n.content) {
      parts.push(extractPmPlainText(child))
    }
  }
  return parts.join('')
}

export function pmPlainTextLength(pm: Record<string, unknown> | null | undefined): number {
  return extractPmPlainText(pm).replace(/\s+/g, ' ').trim().length
}

/** Whether PM JSON contains image nodes (markdown export is often incomplete). */
export function pmJsonHasImages(pm: Record<string, unknown> | null | undefined): boolean {
  if (!pm || typeof pm !== 'object') return false
  const walk = (node: unknown): boolean => {
    if (node == null || typeof node !== 'object') return false
    if (Array.isArray(node)) return node.some(walk)
    const n = node as Record<string, unknown>
    if (n.type === 'image') return true
    if (Array.isArray(n.content)) return n.content.some(walk)
    return false
  }
  return walk(pm)
}

/**
 * Saved PM with readable content (not only OOXML metadata from an empty blank.docx).
 * An empty doc often weighs thousands of JSON characters but ~0 text.
 */
export function isSubstantivePmJson(
  pm: Record<string, unknown> | null | undefined,
  minTextChars = 40
): boolean {
  if (!pm || typeof pm !== 'object') return false
  if ((pm as { type?: string }).type !== 'doc') return false
  const content = (pm as { content?: unknown[] }).content
  if (!Array.isArray(content) || content.length === 0) return false
  return pmPlainTextLength(pm) >= minTextChars
}

export type EditorBootstrapSource =
  | { kind: 'json'; json: Record<string, unknown> }
  | { kind: 'markdown'; markdown: string }

/**
 * What SuperDoc should receive on mount: JSON only if PM has real text;
 * otherwise combined section markdown.
 */
export function resolveEditorBootstrap(
  sections: ProjectSection[],
  editorDocumentPm: Record<string, unknown>
): EditorBootstrapSource {
  if (isSubstantivePmJson(editorDocumentPm)) {
    return { kind: 'json', json: editorDocumentPm }
  }
  return { kind: 'markdown', markdown: combineSectionsToMarkdown(sections) }
}

/** Total characters across section bodies. */
export function sectionBodiesCharTotal(sections: ReadonlyArray<{ body?: string }>): number {
  return sections.reduce((n, s) => n + (s.body ?? '').trim().length, 0)
}

/**
 * Whether markdown-derived section bodies are safe to persist.
 * After images, SuperDoc `getMarkdown()` often exports only `##` headings while PM stays intact.
 */
export function shouldPersistMarkdownAsSectionBodies(
  currentSections: ReadonlyArray<{ body?: string }>,
  markdownBodies: string[] | null,
  markdown: string
): boolean {
  if (!markdownBodies?.length || markdownBodies.length !== currentSections.length) return false
  const md = markdown.trim()
  if (md.length < 20) return false

  const currentTotal = sectionBodiesCharTotal(currentSections)
  const mdTotal = markdownBodies.reduce((n, b) => n + (b ?? '').trim().length, 0)

  const headingLines = (md.match(/^#{1,6}\s+/gm) ?? []).length
  const nonHeadingChars = md.replace(/^#{1,6}\s+.*$/gm, '').replace(/\s+/g, '').length
  const headingOnly =
    headingLines >= 2 && nonHeadingChars < Math.max(60, Math.floor(currentTotal * 0.25))

  if (headingOnly) return false
  if (currentTotal < 60) return mdTotal > 30
  if (currentTotal > 0 && mdTotal < currentTotal * 0.45) return false
  return mdTotal >= 30
}

/** Reject API sections that would wipe stored bodies (e.g. after a bad autosave). */
export function mergeSectionsPreservingBodies(
  previous: ProjectSection[],
  incoming: ProjectSection[] | undefined
): ProjectSection[] {
  if (!incoming?.length) return previous
  const prevTotal = sectionBodiesCharTotal(previous)
  const nextTotal = sectionBodiesCharTotal(incoming)
  if (prevTotal > 400 && nextTotal < Math.max(200, prevTotal * 0.35)) return previous
  return incoming
}

/** Persisted PM that takes space but has no text (autosave of empty template). */
export function isStaleEmptyEditorPm(
  editorDocumentPm: Record<string, unknown> | null | undefined,
  sections: ReadonlyArray<{ body?: string }>
): boolean {
  if (!editorDocumentPm || typeof editorDocumentPm !== 'object') return false
  if (Object.keys(editorDocumentPm).length === 0) return false
  if (isSubstantivePmJson(editorDocumentPm)) return false
  return sectionsHaveSubstantiveBody(sections)
}
