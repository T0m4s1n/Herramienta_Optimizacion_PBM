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
