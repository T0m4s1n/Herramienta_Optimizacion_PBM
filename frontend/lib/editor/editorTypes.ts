/**
 * Tipos compartidos del dominio editor (sin acoplar a React).
 */

import type { PaperSizeId, ParagraphGapSize } from '@/lib/editor/paperSizes'

export type SidebarTab =
  | 'home'
  | 'templates'
  | 'sections'
  | 'references'
  | 'history'
  | 'ai'
  | 'analysis'

export type ChatMessage = {
  id: string
  role: 'user' | 'system' | 'assistant'
  text: string
  scopeLabel?: string
  pending?: boolean
  canApply?: boolean
  createdAt: string
}

export type InlineDiff = {
  id: string
  sectionId: string
  blockIndex: number
  originalText: string
  proposedText: string
  kind: 'replace' | 'insert'
  status: 'pending' | 'loading' | 'error'
  error?: string
  /**
   * Texto exacto que el usuario seleccionó dentro del bloque. Si existe y se encuentra dentro
   * del bloque original al momento de aceptar, el reemplazo es quirúrgico (solo esa subcadena);
   * si no, se cae al comportamiento legacy de reemplazar el bloque entero.
   */
  selectedSubstring?: string
}

export type ChangeHistoryEntry = {
  id: string
  text: string
  createdAt: string
}

export type ReferenceItem = {
  id: string
  author: string
  year: string
  title: string
  source: string
  url?: string
}

export type ReferenceStyle = 'apa7' | 'ieee'
export type ViewMode = 'borrador' | 'diseño' | 'lectura'

export type EditorDocumentState = {
  paperSize: PaperSizeId
  typography: {
    fontFamily: string
    fontSize: number
    lineHeight: number
    paragraphGap: ParagraphGapSize
  }
  viewMode: ViewMode
}

/** Bloque virtual para paginación (antes `BlockItem` en el workspace). */
export type EditorPagedBlockMeta = {
  virtualKey: string
  sectionId: string
  sectionTitle: string
  sectionIndex: number
  blockIndex: number
  sourceBlockIndex: number
  partIndex: number
  blockText: string
  isFirstBlock: boolean
}

export type EditorCursorSnapshot = {
  sectionId: string
  blockIndex: number
  offset: number
  scrollTop: number
}
