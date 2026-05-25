'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import type { ChatToolCall, EditorAIChatMessage, SerializedEditorAIChatStore } from '@/lib/ai/editorChatTypes'

function storageKey(projectId: string) {
  return `wordy-editor-ai-chat:v2:${projectId}`
}

export function useAIChatMessages(projectId: string) {
  const [messages, setMessages] = useState<EditorAIChatMessage[]>([])
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
   if (!projectId) return
   setIsHydrated(false)
   try {
    const raw = localStorage.getItem(storageKey(projectId))
    if (!raw) {
     setMessages([])
     setIsHydrated(true)
     return
    }
    const parsed = JSON.parse(raw) as SerializedEditorAIChatStore
    if (parsed.version !== 2 || parsed.projectId !== projectId || !Array.isArray(parsed.messages)) {
     setMessages([])
    } else {
     setMessages(parsed.messages)
    }
   } catch {
    setMessages([])
   }
   setIsHydrated(true)
  }, [projectId])

  useEffect(() => {
   if (!projectId || !isHydrated) return
   const payload: SerializedEditorAIChatStore = {
    version: 2,
    projectId,
    updatedAt: new Date().toISOString(),
    messages,
   }
   try {
    localStorage.setItem(storageKey(projectId), JSON.stringify(payload))
   } catch {
    /* quota */
   }
  }, [projectId, messages, isHydrated])

  const addUserMessage = useCallback((text: string, scopeLabel?: string): string => {
   const id = `u_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
   const msg: EditorAIChatMessage = {
    id,
    role: 'user',
    content: text.trim(),
    timestamp: new Date().toISOString(),
    ...(scopeLabel ? { scopeLabel } : {}),
   }
   setMessages((prev) => [...prev, msg])
   return id
  }, [])

  const addAssistantPending = useCallback((linkedUserMessageId?: string): string => {
   const id = `${linkedUserMessageId ?? 'a'}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
   const msg: EditorAIChatMessage = {
    id,
    role: 'assistant',
    content: '',
    timestamp: new Date().toISOString(),
    pending: true,
   }
   setMessages((prev) => [...prev, msg])
   return id
  }, [])

  const updateAssistantContent = useCallback((messageId: string, content: string, partial?: { pending?: boolean }) => {
   setMessages((prev) =>
    prev.map((m) => (m.id === messageId ? { ...m, content, ...partial } : m))
   )
  }, [])

  const resolveAssistantMessage = useCallback(
   (
    messageId: string,
    content: string,
    opts?: {
     proposal?: EditorAIChatMessage['proposal'] | null
     canApply?: boolean
     pendingProjectPatch?: Record<string, unknown> | null
    }
   ) => {
    setMessages((prev) =>
     prev.map((m) =>
      m.id === messageId
       ? {
          ...m,
          content,
          pending: false,
          error: undefined,
          canApply: opts?.canApply,
          proposal: opts?.proposal ?? m.proposal ?? null,
          pendingProjectPatch: opts?.pendingProjectPatch ?? m.pendingProjectPatch ?? null,
          projectPatchStatus:
           opts?.pendingProjectPatch && Object.keys(opts.pendingProjectPatch).length > 0
            ? ('pending' as const)
            : m.projectPatchStatus,
         }
       : m
     )
    )
   },
   []
  )

  const updateMessageProjectPatchStatus = useCallback(
   (messageId: string, status: 'applied' | 'rejected') => {
    setMessages((prev) =>
     prev.map((m) =>
      m.id === messageId
       ? {
          ...m,
          projectPatchStatus: status,
          pendingProjectPatch: status === 'rejected' ? null : m.pendingProjectPatch,
         }
       : m
     )
    )
   },
   []
  )

  const failAssistantMessage = useCallback((messageId: string, error: string) => {
   setMessages((prev) =>
    prev.map((m) =>
     m.id === messageId ? { ...m, pending: false, error, content: m.content || error } : m
    )
   )
  }, [])

  const appendMessageToolCall = useCallback((messageId: string, toolCall: ChatToolCall) => {
   setMessages((prev) =>
    prev.map((m) => {
     if (m.id !== messageId) return m
     const existing = m.toolCalls ?? []
     return { ...m, toolCalls: [...existing, toolCall] }
    })
   )
  }, [])

  const updateMessageToolCall = useCallback((messageId: string, toolCallId: string, updates: Partial<ChatToolCall>) => {
   setMessages((prev) =>
    prev.map((m) => {
     if (m.id !== messageId || !m.toolCalls) return m
     return {
      ...m,
      toolCalls: m.toolCalls.map((tc) =>
       tc.toolCallId === toolCallId ? { ...tc, ...updates } : tc
      ),
     }
    })
   )
  }, [])

  const setMessageAppliedActions = useCallback(
   (messageId: string, actions: Array<{ name: string; label: string }>) => {
    setMessages((prev) =>
     prev.map((m) => (m.id === messageId ? { ...m, appliedActions: actions } : m))
    )
   },
   []
  )

  const updateMessageProposalStatus = useCallback((messageId: string, diffId: string, status: 'accepted' | 'rejected') => {
   setMessages((prev) =>
    prev.map((m) => {
     if (m.id !== messageId || !m.proposal || m.proposal.diffId !== diffId) return m
     return { ...m, proposal: { ...m.proposal, status }, canApply: false }
    })
   )
  }, [])

  const clearHistory = useCallback(() => {
   setMessages([])
   try {
    if (projectId) localStorage.removeItem(storageKey(projectId))
   } catch {
    /* */
   }
  }, [projectId])

  const sentInputHistory = useMemo(() => messages.filter((m) => m.role === 'user').map((m) => m.content), [messages])

  return {
   messages,
   isHydrated,
   addUserMessage,
   addAssistantPending,
   updateAssistantContent,
   resolveAssistantMessage,
   failAssistantMessage,
   updateMessageProposalStatus,
   updateMessageProjectPatchStatus,
   appendMessageToolCall,
   updateMessageToolCall,
   setMessageAppliedActions,
   clearHistory,
   sentInputHistory,
  }
}
