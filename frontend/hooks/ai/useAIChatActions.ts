'use client'

import { useCallback } from 'react'

import type { AIChatProposalRecord, EditorAIChatMessage } from '@/lib/ai/editorChatTypes'

type Deps = {
  inlineDiffs: Array<{ id: string; sectionId: string }>
  acceptInlineDiff: (diffId: string) => void
  rejectInlineDiff: (diffId: string) => void
  applyInlineDiffPreview: (input: {
   sectionId: string
   blockIndex: number
   proposedText: string
   kind?: 'replace' | 'insert'
  }) => string | undefined
  updateMessageProposalStatus: (messageId: string, diffId: string, status: 'accepted' | 'rejected') => void
  onViewDiffNavigate?: (sectionId: string) => void
}

export function useAIChatActions(deps: Deps) {
 const applyProposal = useCallback(
  (msg: EditorAIChatMessage, proposal: Omit<AIChatProposalRecord, 'diffId' | 'status'> & { text: string }) => {
   const diffId = deps.applyInlineDiffPreview({
    sectionId: proposal.sectionId,
    blockIndex: proposal.blockIndex,
    proposedText: proposal.text,
    kind: 'replace',
   })
   return diffId
  },
  [deps]
 )

 const acceptProposal = useCallback(
  (messageId: string, diffId: string) => {
   deps.acceptInlineDiff(diffId)
   deps.updateMessageProposalStatus(messageId, diffId, 'accepted')
  },
  [deps]
 )

 const rejectProposal = useCallback(
  (messageId: string, diffId: string) => {
   deps.rejectInlineDiff(diffId)
   deps.updateMessageProposalStatus(messageId, diffId, 'rejected')
  },
  [deps]
 )

 const viewDiff = useCallback(
  (diffId: string, sectionIdHint?: string) => {
   /** Ref de scroll vive en el workspace; sólo navegamos a sección. */
   if (sectionIdHint) deps.onViewDiffNavigate?.(sectionIdHint)
   const found = deps.inlineDiffs.find((d) => d.id === diffId)
   if (found) deps.onViewDiffNavigate?.(found.sectionId ?? sectionIdHint ?? '')
  },
  [deps]
 )

 return {
  applyProposal,
  acceptProposal,
  rejectProposal,
  viewDiff,
 }
}
