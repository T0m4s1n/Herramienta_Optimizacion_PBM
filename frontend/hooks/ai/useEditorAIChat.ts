'use client'

import { useCallback, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'

import { composeUserFacingPrompt } from '@/lib/ai/buildAiEditorPrompt'
import type { PaperSizeId } from '@/lib/editor/paperSizes'
import {
  inferAiApplyMode,
  type AiSelectionAction,
} from '@/lib/editor/aiTextHelpers'
import type { ProjectSavedCitation, ProjectSection } from '@/lib/projectTypes'
import { wc } from '@/lib/ai/editorChatTypes'
import { appendWordyFormatHint, countLines, splitWordyAssistantResponse } from '@/lib/ai/wordyResponseFormat'
import { mergeChatProjectPatches } from '@/lib/editor/mergeChatProjectPatches'

import { useAIChatActions } from '@/hooks/ai/useAIChatActions'
import { useAIChatContext } from '@/hooks/ai/useAIChatContext'
import { useAIChatMessages } from '@/hooks/ai/useAIChatMessages'
import { useAIChatStreaming } from '@/hooks/ai/useAIChatStreaming'

type Options = {
 projectId: string
 sections: ProjectSection[]
 sectionBlockDrafts: Record<string, string[]>
 documentName: string
 paperSize: PaperSizeId
 selectedIdRef: MutableRefObject<string | null>
 selectedRangeSectionIdRef: MutableRefObject<string | null>
 selectedRangeBlockIndexRef: MutableRefObject<number | null>
 activeSectionIdRef: MutableRefObject<string | null>
 inlineDiffs: Array<{ id: string; sectionId: string }>
 applyInlineDiffPreview: (input: {
  sectionId: string
  blockIndex: number
  proposedText: string
  kind?: 'replace' | 'insert'
 }) => string | undefined
 acceptInlineDiff: (id: string) => void
 rejectInlineDiff: (id: string) => void
 pushHistory: (s: string) => void
 onOpenChatTab: () => void
 /** Scroll contextual al apartado donde está un diff */
 onRevealSection?: (sectionId: string) => void
 /** Biblioteca de citas / APA visible para contextualizar prompts. */
 savedCitations?: ProjectSavedCitation[]
 /** Cambios del agente (tools) aplicados al proyecto y al editor. */
 onProjectPatch?: (patch: Record<string, unknown>) => void | Promise<void>
}

export function useEditorAIChat(opts: Options) {
  const pendingToolPatchesRef = useRef<Record<string, unknown>[]>([])
 const msgs = useAIChatMessages(opts.projectId)
 const streaming = useAIChatStreaming()

 const conversationSlices = useMemo(
  () =>
   msgs.messages
    .filter((m) => !m.pending && !m.error)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })),
  [msgs.messages]
 )

 const ctx = useAIChatContext({
  sections: opts.sections,
  documentName: opts.documentName,
  paperSize: opts.paperSize,
  selectedIdRef: opts.selectedIdRef,
  selectedRangeSectionIdRef: opts.selectedRangeSectionIdRef,
  selectedRangeBlockIndexRef: opts.selectedRangeBlockIndexRef,
  activeSectionIdRef: opts.activeSectionIdRef,
  selectedTextOverride: null,
  sectionBlockDrafts: opts.sectionBlockDrafts,
  conversationMessages: conversationSlices,
  savedCitations: opts.savedCitations ?? [],
 })

 const chatActions = useAIChatActions({
  inlineDiffs: opts.inlineDiffs,
  acceptInlineDiff: opts.acceptInlineDiff,
  rejectInlineDiff: opts.rejectInlineDiff,
  applyInlineDiffPreview: opts.applyInlineDiffPreview,
  updateMessageProposalStatus: msgs.updateMessageProposalStatus,
  onViewDiffNavigate: opts.onRevealSection,
 })

 const sendMessage = useCallback(
  async (rawInput: string, action: AiSelectionAction = 'suggest') => {
   const value = rawInput.trim()
   if (!value || !opts.projectId) return

   opts.onOpenChatTab()

   const contextPayload = ctx.buildContextPayload()
   const scopeLabel = ctx.contextSummary
   const augmented = composeUserFacingPrompt(value, contextPayload)

   /** Misma intuición que `queueAiRequest` anterior. */
   const mode = inferAiApplyMode(value, action)
   const behaviorInstruction = contextPayload.selectedText?.trim()
    ? mode === 'rewrite'
     ? 'Devuelve únicamente el texto final reescrito para reemplazar SOLO el fragmento seleccionado, sin explicaciones adicionales. NO reescribas el documento completo.'
     : mode === 'add'
      ? 'Devuelve contenido NUEVO para agregar después del fragmento seleccionado. NO reemplaces ni borres contenido previo.'
      : 'Devuelve una sugerencia explicada con formato [EXPLICACION]/[PROPUESTA] cuando apliques cambios.'
    : mode === 'add'
     ? 'Devuelve contenido NUEVO para agregar como sección o bloque adicional. NO reescribas el documento completo.'
     : 'Devuelve contenido para mejorar el documento; usa [EXPLICACION]/[PROPUESTA] cuando propongas texto concreto.'

   const minLines =
    'Requisito global: la parte principal útil debe tener como mínimo 8 líneas sustantivas salvo petición explícita de brevedad.'

   const citationLibraryHint =
    contextPayload.savedCitations.length > 0
     ? `\nPreferí integrar de forma verbatim el texto APA de la biblioteca local cuando hagas soporte bibliográfico, en lugar de inventar nuevas fuentes falsas fuera del contexto habitual. Si no necesitás soporte APA no cites de más.`
     : ''

   const finalPrompt = appendWordyFormatHint(
    `${augmented}\n\n--- Directrices ---\n${behaviorInstruction}\n${minLines}${citationLibraryHint}`
   )

   msgs.addUserMessage(value, scopeLabel)
   const assistantId = msgs.addAssistantPending()
   pendingToolPatchesRef.current = []

   try {
    const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() : ''
    const selectedForApi = sel || contextPayload.selectedText?.trim() || undefined

    const result = await streaming.streamMessage(
     {
      projectId: opts.projectId,
      prompt: finalPrompt,
      selectedText: selectedForApi,
      timeoutMs: 120_000,
      maxAttempts: 3,
     },
     {
      onStarted: () => {},
      onDelta: (full) => {
       msgs.updateAssistantContent(assistantId, full, { pending: true })
      },
      onToolCallStarted: (tc) => {
       msgs.appendMessageToolCall(assistantId, {
        toolCallId: tc.toolCallId,
        name: tc.name,
        argsPreview: tc.argsPreview,
        status: 'running',
       })
      },
      onToolCallResult: (tc) => {
       msgs.updateMessageToolCall(assistantId, tc.toolCallId, {
        status: tc.status === 'ok' ? 'ok' : 'error',
        summary: tc.summary,
        projectPatch: tc.projectPatch,
       })
       if (tc.status === 'ok' && tc.projectPatch && Object.keys(tc.projectPatch).length > 0) {
        pendingToolPatchesRef.current.push(tc.projectPatch)
       }
      },
      onAppliedActions: (actions) => {
       msgs.setMessageAppliedActions(assistantId, actions)
      },
     }
    )

    let mergedPatch: Record<string, unknown> | null = null
    if (pendingToolPatchesRef.current.length > 0) {
      const merged = mergeChatProjectPatches(pendingToolPatchesRef.current)
      pendingToolPatchesRef.current = []
      if (Object.keys(merged).length > 0) {
        mergedPatch = merged
      }
    }

    const full = result.response.trim()
    const { explanation, proposal } = splitWordyAssistantResponse(full)

    let display = explanation.trim() ? explanation : full
    if (proposal?.trim()) {
     display = `${display}\n\n---\n\n📋 **Propuesta lista** (${wc(proposal)} palabras · ${countLines(proposal)} líneas)`
    }

    let proposalRecord:
     | NonNullable<(typeof msgs.messages)[0]['proposal']>
     | null = null

    const targetSid =
     opts.selectedRangeSectionIdRef.current ??
     opts.activeSectionIdRef.current ??
     opts.selectedIdRef.current ??
     opts.sections[0]?.id
    const targetBlock = opts.selectedRangeBlockIndexRef.current ?? 0

    /** Cualquier modo: si el modelo devolvió [PROPUESTA], ofrecemos diff (antes solo rewrite/add y /genera caía en suggest). */
    if (proposal?.trim() && targetSid) {
     const diffId = opts.applyInlineDiffPreview({
      sectionId: targetSid,
      blockIndex: Math.max(0, targetBlock),
      proposedText: proposal.trim(),
      kind: mode === 'add' ? 'insert' : 'replace',
     })
     if (diffId) {
      proposalRecord = {
       sectionId: targetSid,
       blockIndex: Math.max(0, targetBlock),
       diffId,
       linesAdded: countLines(proposal),
       wordsAdded: wc(proposal),
       status: 'pending',
      }
      opts.pushHistory('IA (stream) propuso un diff inline pendiente.')
     }
    }

    if (mergedPatch) {
      display = `${display}\n\n---\n\n📋 **Cambios pendientes de aprobación** — revisa la tarjeta debajo y pulsa «Aplicar al documento» o «Rechazar».`
    }

    msgs.resolveAssistantMessage(assistantId, display, {
     proposal: proposalRecord,
     canApply: !!(proposal?.trim()) && !proposalRecord,
     pendingProjectPatch: mergedPatch,
    })
   } catch (e) {
    const message = e instanceof Error ? e.message : 'Error al completar la solicitud.'
    msgs.failAssistantMessage(assistantId, message)
   }
  },
  [opts, msgs, ctx, streaming]
 )

 return {
  ...msgs,
  ...ctx,
  ...streaming,
  sendMessage,
  chatActions,
 }
}
