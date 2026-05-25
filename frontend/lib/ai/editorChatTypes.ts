import type { PaperSizeId } from '@/lib/editor/paperSizes'
import type { ProjectSection } from '@/lib/projectTypes'

export type EditorAIChatTab = 'builder' | 'chat'

export type AIChatProposalStatus = 'pending' | 'accepted' | 'rejected' | 'none'

export type ChatProjectPatchApprovalStatus = 'pending' | 'applied' | 'rejected'

export type AIChatProposalRecord = {
  sectionId: string
  blockIndex: number
  diffId: string
  linesAdded: number
  wordsAdded: number
  status: AIChatProposalStatus
}

export type ChatToolCallStatus = 'running' | 'ok' | 'error'

export type ChatToolCall = {
  toolCallId: string
  name: string
  argsPreview: string
  status: ChatToolCallStatus
  summary?: string
  projectPatch?: Record<string, unknown>
}

/** Mensaje enriquecido para el panel IA (persistible en localStorage). */
export type EditorAIChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  scopeLabel?: string
  pending?: boolean
  error?: string
  /** Compat UI legada (sugerencia genérica). */
  canApply?: boolean
  proposal?: AIChatProposalRecord | null
  toolCalls?: ChatToolCall[]
  appliedActions?: Array<{ name: string; label: string }>
  /** Cambios del agente (tools) fusionados; requieren aprobación antes de aplicar al documento. */
  pendingProjectPatch?: Record<string, unknown> | null
  projectPatchStatus?: ChatProjectPatchApprovalStatus
}

export type AIContextPayload = {
  activeSection: { id: string; title: string; content: string; wordCount: number }
  selectedText: string | null
  surroundingContext: { before: string; after: string }
  includedSections: Array<{ id: string; title: string; content: string; wordCount: number }>
  documentMeta: {
    title: string
    totalSections: number
    paperSize: PaperSizeId
    totalWords: number
  }
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>
  savedCitations: Array<{ id: string; apa: string }>
}

export type SerializedEditorAIChatStore = {
  version: 2
  projectId: string
  updatedAt: string
  messages: EditorAIChatMessage[]
}

export function wc(t: string): number {
  const s = t.trim()
  if (!s) return 0
  return s.split(/\s+/).filter(Boolean).length
}

export function buildSectionContextEntry(s: ProjectSection) {
  const content = s.body ?? ''
  return { id: s.id, title: s.title, content, wordCount: wc(content) }
}
