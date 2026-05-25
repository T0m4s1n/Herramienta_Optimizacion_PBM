'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSuperDocSelection, useSuperDocUI } from 'superdoc/ui/react'

import { computeSelectionPanelPosition } from '@/lib/editor/computeSelectionPanelPosition'
import {
  readWordySelectionContext,
  type WordySelectionContext,
} from '@/lib/editor/resolveWordySelectionContext'
import { replaceSuperdocSelection } from '@/lib/editor/replaceSuperdocSelection'
import { sanitizeInlineEditOutput } from '@/lib/editor/sanitizeInlineEditOutput'
import { SELECTION_ACTION_HISTORY_LABEL } from '@/lib/editor/selectionActionLabels'
import {
  isDocumentSelectionAssistEndpointMissing,
  requestDocumentSelectionAssist,
  streamInlineEdit,
  type DocumentSelectionQuickAction,
} from '@/lib/projectApi'
import type { ProjectSection } from '@/lib/projectTypes'
import type { SuperDoc } from 'superdoc'

import { ApiError } from '@/lib/pbmApi'

export type SelectionToolbarState = WordySelectionContext & {
  top: number
  left: number
  placement: 'above' | 'below'
}

export type SelectionToolbarPhase = 'actions' | 'streaming' | 'preview'

function isFloatingAiPanelTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return !!target.closest('[data-wordy-selection-toolbar],[data-wordy-inline-composer]')
}

export function useEditorSelectionAIToolbar(input: {
  projectId: string
  documentName: string
  paperSize?: string
  sections: ProjectSection[]
  activeSectionId: string | null
  getSuperDocInstance: () => InstanceType<typeof SuperDoc> | null
  pushHistory: (label: string) => void
  scheduleSyncFromDom: () => void
  onOpenChatWithSelection?: (text: string) => void
}) {
  const superdocSelection = useSuperDocSelection()
  const superdocUi = useSuperDocUI()
  const [toolbar, setToolbar] = useState<SelectionToolbarState | null>(null)
  const [phase, setPhase] = useState<SelectionToolbarPhase>('actions')
  const [processingAction, setProcessingAction] = useState<DocumentSelectionQuickAction | null>(null)
  const [statusPhase, setStatusPhase] = useState<'idle' | 'connecting' | 'streaming'>('idle')
  const [proposal, setProposal] = useState('')
  const [error, setError] = useState<string | null>(null)
  const toolbarRef = useRef<SelectionToolbarState | null>(null)
  const anchorRectRef = useRef<DOMRect | null>(null)
  const lastActionRef = useRef<DocumentSelectionQuickAction | null>(null)
  toolbarRef.current = toolbar

  const refreshFromSelection = useCallback(() => {
    if (processingAction || phase === 'preview' || phase === 'streaming') return

    const quoted = superdocSelection.quotedText.replace(/\s+/g, ' ').trim()
    if (superdocSelection.empty || quoted.length < 2) {
      setToolbar(null)
      setError(null)
      setPhase('actions')
      return
    }

    const ctx = readWordySelectionContext({
      sections: input.sections,
      activeSectionId: input.activeSectionId,
      selectedTextOverride: quoted,
      selectionUi: superdocUi,
    })
    if (!ctx) {
      setToolbar(null)
      setError(null)
      return
    }
    const coords = computeSelectionPanelPosition(ctx.anchorRect, 'compact', superdocUi)
    setToolbar({ ...ctx, ...coords })
    setError(null)
    setPhase('actions')
  }, [
    input.sections,
    input.activeSectionId,
    processingAction,
    phase,
    superdocSelection.empty,
    superdocSelection.quotedText,
    superdocUi,
  ])

  useEffect(() => {
    refreshFromSelection()
  }, [refreshFromSelection])

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (isFloatingAiPanelTarget(event.target)) return
      const el = event.target
      if (el instanceof Element && el.closest('.editor-superdoc-editor-host')) return
      if (!processingAction) {
        setToolbar(null)
        setPhase('actions')
        setProposal('')
      }
    }
    const repositionPanel = () => {
      const ctx = toolbarRef.current
      if (!ctx) return
      const size = phase === 'preview' ? 'expanded' : 'compact'
      const coords = computeSelectionPanelPosition(ctx.anchorRect, size, superdocUi)
      setToolbar({ ...ctx, ...coords })
    }

    const onScroll = () => {
      if (processingAction) return
      if (phase === 'preview' || phase === 'streaming') {
        repositionPanel()
        return
      }
      refreshFromSelection()
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [refreshFromSelection, processingAction, phase, superdocUi])

  useEffect(() => {
    if (phase !== 'preview' && phase !== 'streaming') return
    const ctx = toolbarRef.current
    if (!ctx) return
    const size = phase === 'preview' ? 'expanded' : 'compact'
    const coords = computeSelectionPanelPosition(ctx.anchorRect, size, superdocUi)
    setToolbar({ ...ctx, ...coords })
  }, [phase, proposal, superdocUi])

  const dismiss = useCallback(() => {
    setToolbar(null)
    setProposal('')
    setError(null)
    setStatusPhase('idle')
    setPhase('actions')
    setProcessingAction(null)
    anchorRectRef.current = null
    lastActionRef.current = null
  }, [])

  const runAction = useCallback(
    async (action: DocumentSelectionQuickAction) => {
      const ctx = toolbarRef.current
      if (!ctx || processingAction) return

      anchorRectRef.current = ctx.anchorRect
      lastActionRef.current = action
      const coords = computeSelectionPanelPosition(ctx.anchorRect, 'compact', superdocUi)
      setToolbar({ ...ctx, ...coords })

      setProcessingAction(action)
      setError(null)
      setProposal('')
      setPhase('streaming')
      setStatusPhase('connecting')

      const assistContext = {
        sectionTitle: ctx.sectionTitle,
        before: ctx.before.slice(0, 120),
        after: ctx.after.slice(0, 120),
        documentName: input.documentName,
        ...(input.paperSize ? { paperSize: input.paperSize } : {}),
      }

      try {
        let output = ''
        try {
          const streamed = await streamInlineEdit(
            {
              projectId: input.projectId,
              sectionId: ctx.sectionId,
              blockIndex: ctx.blockIndex,
              selectedText: ctx.selectedText,
              action,
              context: assistContext,
              timeoutMs: 60_000,
            },
            {
              onConnecting: () => setStatusPhase('streaming'),
              onDelta: (text) => {
                setStatusPhase('streaming')
                setProposal(sanitizeInlineEditOutput(text, ctx.selectedText))
              },
            }
          )
          output = streamed.text
        } catch (streamErr) {
          const missingInline =
            streamErr instanceof ApiError &&
            (streamErr.status === 404 || streamErr.status === 405 || streamErr.status === 501)
          if (!missingInline && !isDocumentSelectionAssistEndpointMissing(streamErr)) {
            throw streamErr
          }
          const assist = await requestDocumentSelectionAssist({
            projectId: input.projectId,
            sectionId: ctx.sectionId,
            blockIndex: ctx.blockIndex,
            selectedText: ctx.selectedText,
            action,
            context: assistContext,
            timeoutMs: 90_000,
          })
          output = assist.replacementText
        }

        const cleaned = sanitizeInlineEditOutput(output, ctx.selectedText)
        if (!cleaned.trim()) {
          throw new Error('La IA no devolvió texto utilizable.')
        }

        setProposal(cleaned)
        setPhase('preview')
        setError(null)
        const previewCoords = computeSelectionPanelPosition(
          ctx.anchorRect,
          'expanded',
          superdocUi
        )
        setToolbar({ ...ctx, ...previewCoords })
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'No se pudo completar la edición.'
        setError(message)
        setPhase('actions')
        setProposal('')
      } finally {
        setProcessingAction(null)
        setStatusPhase('idle')
      }
    },
    [input, processingAction, superdocUi]
  )

  const acceptProposal = useCallback(() => {
    const ctx = toolbarRef.current
    const text = proposal.trim()
    const action = lastActionRef.current
    if (!ctx || !text) return

    const inst = input.getSuperDocInstance()
    if (!replaceSuperdocSelection(inst, text)) {
      setError('No se pudo aplicar el texto en el editor.')
      return
    }

    if (action) {
      input.pushHistory(SELECTION_ACTION_HISTORY_LABEL[action])
    }
    input.scheduleSyncFromDom()
    dismiss()
  }, [input, proposal, dismiss])

  const rejectProposal = useCallback(() => {
    setProposal('')
    setError(null)
    setPhase('actions')
    const ctx = toolbarRef.current
    if (ctx) {
      const coords = computeSelectionPanelPosition(ctx.anchorRect, 'compact', superdocUi)
      setToolbar({ ...ctx, ...coords })
    }
  }, [superdocUi])

  const openChat = useCallback(() => {
    const text = toolbarRef.current?.selectedText?.trim()
    if (!text) return
    input.onOpenChatWithSelection?.(text)
    dismiss()
  }, [input, dismiss])

  return {
    toolbar,
    phase,
    processingAction,
    statusPhase,
    proposal,
    error,
    runAction,
    acceptProposal,
    rejectProposal,
    openChat,
    dismiss,
  }
}
