'use client'

import { useCallback, useState } from 'react'

import { ApiError } from '@/lib/pbmApi'
import { sendAiEditMessage, sendAiEditMessageStream } from '@/lib/projectApi'

function delay(ms: number) {
 return new Promise((r) => setTimeout(r, ms))
}

function isRetryableAiError(error: unknown): boolean {
 return (
  error instanceof ApiError &&
  ['TIMEOUT', 'AI_PROVIDER_TIMEOUT', 'NETWORK', 'AI_PROVIDER_ERROR'].includes(error.code)
 )
}

export type StreamHandlers = {
  onDelta?: (fullResponse: string) => void
  onStarted?: () => void
  onToolCallStarted?: (tc: { toolCallId: string; name: string; argsPreview: string }) => void
  onToolCallResult?: (tc: { toolCallId: string; status: string; summary: string; projectPatch?: Record<string, unknown> }) => void
  onAppliedActions?: (actions: Array<{ name: string; label: string }>) => void
}

export function useAIChatStreaming() {
 const [isStreaming, setIsStreaming] = useState(false)
 const abortStream = useCallback(() => {
  setIsStreaming(false)
 }, [])

 const streamMessage = useCallback(
  async (
   input: {
    projectId: string
    prompt: string
    selectedText?: string
    timeoutMs?: number
    maxAttempts?: number
   },
   handlers: StreamHandlers
  ): Promise<{ response: string; usedStream: boolean }> => {
   const maxAttempts = input.maxAttempts ?? 3
   let lastErr: unknown
   let accumulated = ''

   const runOnce = async (timeoutMs: number) => {
    accumulated = ''
    setIsStreaming(true)
    try {
     handlers.onStarted?.()

     try {
      const result = await sendAiEditMessageStream(
       {
        projectId: input.projectId,
        prompt: input.prompt,
        selectedText: input.selectedText,
        timeoutMs,
       },
       {
        onEvent: (ev, payload) => {
         if (ev === 'message_delta') {
          const full = typeof payload.response === 'string' ? payload.response : accumulated
          accumulated = full
          handlers.onDelta?.(full)
         } else if (ev === 'tool_call_started') {
          if (payload.toolCallId) {
           handlers.onToolCallStarted?.({
            toolCallId: payload.toolCallId,
            name: payload.name ?? '',
            argsPreview: payload.argsPreview ?? '',
           })
          }
         } else if (ev === 'tool_call_result') {
          if (payload.toolCallId) {
           handlers.onToolCallResult?.({
            toolCallId: payload.toolCallId,
            status: payload.status ?? 'ok',
            summary: payload.summary ?? '',
            projectPatch: payload.projectPatch,
           })
          }
         } else if (ev === 'message_completed') {
          if (Array.isArray(payload.appliedActions) && payload.appliedActions.length > 0) {
           handlers.onAppliedActions?.(payload.appliedActions)
          }
         }
        },
       }
      )
      const text = result.response?.trim() ?? accumulated.trim()
      return { response: text, usedStream: true }
     } catch {
      /** Fallback síncrono cuando el stream falla (ver projectApi). */
      const msg = await sendAiEditMessage({
       projectId: input.projectId,
       prompt: input.prompt,
       selectedText: input.selectedText,
       timeoutMs,
      })
      const text = msg.response?.trim() ?? ''
      handlers.onDelta?.(text)
      return { response: text, usedStream: false }
     }
    } finally {
     setIsStreaming(false)
    }
   }

   const baseTimeout = input.timeoutMs ?? 240_000
   for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const timeoutMs = attempt === 1 ? baseTimeout : Math.min(420_000, baseTimeout * 2)
    try {
     return await runOnce(timeoutMs)
    } catch (err) {
     lastErr = err
     if (!isRetryableAiError(err) || attempt === maxAttempts) throw err
     await delay(Math.min(1000 * 2 ** attempt, 10_000))
    }
   }
   throw lastErr instanceof Error ? lastErr : new Error('Stream failed')
  },
  []
 )

 return {
  streamMessage,
  isStreaming,
  abortStream,
 }
}
