/**
 * Estadísticas del documento vía Document API de SuperDoc.
 * @see https://docs.superdoc.dev/document-api/available-operations — doc.info
 */
import type { SuperDoc } from 'superdoc'
import { PresentationEditor } from 'superdoc'

import { countWordsApprox } from '@/lib/editor/documentSectionReadiness'
import { PAPER_SIZES, type PaperSizeId } from '@/lib/editor/paperSizes'
import type { ProjectSection } from '@/lib/projectTypes'

type ActiveEditor = {
  doc?: {
    info?: (input: Record<string, never>) => {
      counts?: { words?: number; pages?: number }
    }
    getText?: (input: Record<string, never>) => string
  }
  state?: { selection?: { from: number; to: number } }
}

export type DocumentTotals = {
  wordCount: number
  totalPages: number
}

export type SuperdocDocumentStats = DocumentTotals & {
  currentPage: number
}

/** Solo conteo (doc.info). Evitar extract/getText en el hot path. */
export function readDocumentTotals(
  inst: InstanceType<typeof SuperDoc> | null | undefined,
  sectionsFallback?: ProjectSection[]
): DocumentTotals {
  const editor = inst?.activeEditor as ActiveEditor | null | undefined
  let wordCount = 0
  let totalPages = 1

  if (editor?.doc?.info) {
    try {
      const info = editor.doc.info({})
      if (typeof info.counts?.words === 'number' && info.counts.words >= 0) {
        wordCount = info.counts.words
      }
      if (typeof info.counts?.pages === 'number' && info.counts.pages > 0) {
        totalPages = info.counts.pages
      }
      return { wordCount, totalPages }
    } catch {
      /* fallback */
    }
  }

  if (editor?.doc?.getText) {
    try {
      const text = editor.doc.getText({}) ?? ''
      wordCount = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0
    } catch {
      wordCount = 0
    }
  }

  if (sectionsFallback?.length && wordCount === 0) {
    wordCount = countWordsApprox(sectionsFallback.map((s) => s.body ?? '').join('\n\n'))
  }

  return { wordCount, totalPages }
}

function resolvePresentationDocumentId(
  inst: InstanceType<typeof SuperDoc> | null | undefined,
  editor: ActiveEditor
): string | null {
  const fromEditor =
    (editor as { options?: { documentId?: string } }).options?.documentId ??
    (editor as { documentId?: string }).documentId
  if (fromEditor) return fromEditor
  const sd = inst as { superdocId?: string; config?: { documentId?: string } } | null
  return sd?.config?.documentId ?? sd?.superdocId ?? null
}

/** Página actual por layout (más preciso que scroll). */
export function readCurrentPageFromLayout(
  inst: InstanceType<typeof SuperDoc> | null | undefined,
  totalPages: number
): number | null {
  const editor = inst?.activeEditor as ActiveEditor | null | undefined
  const sel = editor?.state?.selection
  if (!sel) return null
  const docId = resolvePresentationDocumentId(inst, editor!)
  if (!docId) return null
  try {
    const pe = PresentationEditor.getInstance(docId)
    const bounds = pe?.getSelectionBounds?.(sel.from, sel.to)
    if (bounds == null || typeof bounds.pageIndex !== 'number') return null
    return Math.min(totalPages, Math.max(1, bounds.pageIndex + 1))
  } catch {
    return null
  }
}

/** Estimación por scroll del lienzo (barato, sin Document API). */
export function measureCurrentPageFromScroll(
  paperSize: PaperSizeId,
  totalPages: number
): number {
  const pageHeight = PAPER_SIZES[paperSize].pageHeightPx
  const scrollRoot = document.querySelector('[data-editor-scroll-root="true"]')
  if (!scrollRoot || !(scrollRoot instanceof HTMLElement) || pageHeight <= 0) return 1
  const probe = scrollRoot.scrollTop + scrollRoot.clientHeight * 0.15
  return Math.min(totalPages, Math.max(1, Math.floor(probe / pageHeight) + 1))
}

export function readSuperdocDocumentStats(
  inst: InstanceType<typeof SuperDoc> | null | undefined,
  sectionsFallback?: ProjectSection[],
  paperSize: PaperSizeId = 'carta'
): SuperdocDocumentStats {
  const totals = readDocumentTotals(inst, sectionsFallback)
  const fromLayout = readCurrentPageFromLayout(inst, totals.totalPages)
  const currentPage =
    fromLayout != null
      ? fromLayout
      : measureCurrentPageFromScroll(paperSize, totals.totalPages)
  return { ...totals, currentPage }
}
