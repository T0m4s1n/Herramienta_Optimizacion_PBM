import { combineSectionsToMarkdown } from '@/lib/editor-v2/sectionMarkdown'
import type { ProjectSection } from '@/lib/projectTypes'

/** ¿Hay texto sustantivo en las secciones (p. ej. tras prepare)? */
export function sectionsHaveSubstantiveBody(
  sections: ReadonlyArray<{ body?: string }>,
  minChars = 40
): boolean {
  const total = sections.reduce((n, s) => n + (s.body?.trim().length ?? 0), 0)
  return total >= minChars
}

/** Extrae texto visible de un árbol ProseMirror JSON. */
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
 * PM guardado con contenido legible (no solo metadatos OOXML de un blank.docx vacío).
 * Un doc vacío suele pesar miles de caracteres en JSON pero ~0 texto.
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
 * Qué debe recibir SuperDoc al montar: JSON solo si hay texto real en PM;
 * si no, markdown combinado de secciones.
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

/** PM persistido que ocupa espacio pero no tiene texto (autosave de plantilla vacía). */
export function isStaleEmptyEditorPm(
  editorDocumentPm: Record<string, unknown> | null | undefined,
  sections: ReadonlyArray<{ body?: string }>
): boolean {
  if (!editorDocumentPm || typeof editorDocumentPm !== 'object') return false
  if (Object.keys(editorDocumentPm).length === 0) return false
  if (isSubstantivePmJson(editorDocumentPm)) return false
  return sectionsHaveSubstantiveBody(sections)
}
