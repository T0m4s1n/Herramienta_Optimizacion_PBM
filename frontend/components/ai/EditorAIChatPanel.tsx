'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import {
 ArrowUp,
 Check,
 CheckCircle2,
 FileEdit,
 Loader2,
 Sparkles,
 Square,
 Trash2,
 X,
 XCircle,
} from 'lucide-react'

import type { ChatToolCall, EditorAIChatMessage } from '@/lib/ai/editorChatTypes'
import { summarizeChatProjectPatch } from '@/lib/ai/summarizeChatPatch'
import { ChatAssistantMarkdown } from '@/components/ai/ChatAssistantMarkdown'
import { cn } from '@/lib/utils'
import type { ProjectSection } from '@/lib/projectTypes'

const SLASH_COMMANDS: Array<{ id: string; label: string; prefix: string; hint: string }> = [
 { id: 'expande', label: '/expande', prefix: '/expande ', hint: 'Expande el texto' },
 { id: 'acorta', label: '/acorta', prefix: '/acorta ', hint: 'Resume el texto' },
 { id: 'mejora', label: '/mejora', prefix: '/mejora ', hint: 'Mejora estilo y claridad' },
 { id: 'formaliza', label: '/formaliza', prefix: '/formaliza ', hint: 'Tono más formal' },
 { id: 'analiza', label: '/analiza', prefix: '/analiza ', hint: 'Análisis del fragmento/documento' },
 { id: 'genera', label: '/genera', prefix: '/genera ', hint: 'Genera nueva sección' },
 { id: 'traduce', label: '/traduce', prefix: '/traduce ', hint: 'Traducción manteniendo estilo' },
]

function dayLabel(iso: string): string {
 const d = new Date(iso)
 const now = new Date()
 const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
 const startYesterday = startToday - 86400000
 const t = d.getTime()
 if (t >= startToday) return 'Hoy'
 if (t >= startYesterday) return 'Ayer'
 return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export type EditorAIChatPanelProps = {
 sections: ProjectSection[]
 messages: EditorAIChatMessage[]
 isHydrated: boolean
 contextSummary: string
 isStreaming: boolean
 includedSectionIds: string[]
 toggleSectionContext: (sectionId: string) => void
 pendingDiffSectionIds: Set<string>

 draft: string
 setDraft: (v: string) => void

 onSendMessage: (text: string) => void | Promise<void>
 onAbortStream?: () => void
 onClearHistory: () => void

 analysisShortcutLabel?: string
 onOpenAnalysisTab?: () => void
 onClosePanel?: () => void

 chatActions: {
  acceptProposal: (messageId: string, diffId: string) => void
  rejectProposal: (messageId: string, diffId: string) => void
  viewDiff: (diffId: string, sectionId?: string) => void
  acceptProjectPatch: (messageId: string) => void | Promise<void>
  rejectProjectPatch: (messageId: string) => void
 }

 sentInputHistory: string[]
 historyNavIndex?: number | null

 docked?: boolean
}

export function EditorAIChatPanel(props: EditorAIChatPanelProps) {
 const [slugOpen, setSlugOpen] = useState(false)
 const [slugFilter, setSlugFilter] = useState('')
 const [sentNav, setSentNav] = useState(0)

 const listRef = useRef<HTMLDivElement>(null)
 const textareaRef = useRef<HTMLTextAreaElement>(null)

 const resizeTextarea = useCallback(() => {
  const el = textareaRef.current
  if (!el) return
  el.style.height = 'auto'
  const next = el.scrollHeight
  const max = 200
  if (next > max) {
   el.style.height = `${max}px`
   el.style.overflowY = 'auto'
  } else {
   el.style.height = `${next}px`
   el.style.overflowY = 'hidden'
  }
 }, [])

 useEffect(() => {
  resizeTextarea()
 }, [resizeTextarea, props.draft])

 const grouped = useMemo(() => {
  const buckets: Record<string, EditorAIChatMessage[]> = {}
  for (const m of props.messages) {
   const k = dayLabel(m.timestamp)
   if (!buckets[k]) buckets[k] = []
   buckets[k].push(m)
  }
  return buckets
 }, [props.messages])

 const scrollBottom = useCallback(() => {
  requestAnimationFrame(() => {
   const el = listRef.current
   if (!el) return
   el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  })
 }, [])

 useEffect(() => {
  scrollBottom()
 }, [scrollBottom, props.messages, props.isStreaming])

 const onDraftKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
  if (slugOpen && (e.key === 'Escape' || e.key === 'Tab')) {
   setSlugOpen(false)
   return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
   const hist = props.sentInputHistory.slice(-20)
   if ((e.ctrlKey || e.altKey || e.metaKey) && hist.length && e.key.startsWith('Arrow')) {
    e.preventDefault()
    const delta = e.key === 'ArrowUp' ? 1 : -1
    const next = Math.max(0, Math.min(hist.length, sentNav + delta))
    setSentNav(next)
    if (hist[hist.length - next]) props.setDraft(hist[hist.length - next] ?? '')
   }
   return
  }

  if (e.key === 'Enter' && !e.shiftKey && !slugOpen) {
   e.preventDefault()
   void submitDraft()
   return
  }

  queueMicrotask(() => {
   const el = textareaRef.current
   if (!el) return
   const val = el.value
   const lineStart = val.lastIndexOf('\n', el.selectionStart - 1) + 1
   const line = val.slice(lineStart, el.selectionStart)
   if (line.startsWith('/') && !line.includes(' ')) {
    setSlugOpen(true)
    setSlugFilter(line.slice(1))
   } else {
    setSlugOpen(false)
   }
  })
 }

 const submitDraft = async () => {
  const q = props.draft.trim()
  if (!q || props.isStreaming) return
  props.setDraft('')
  setSlugOpen(false)
  setSentNav(0)
  await props.onSendMessage(q)
  scrollBottom()
 }

 const pickSlash = (prefix: string) => {
  props.setDraft(prefix)
  setSlugOpen(false)
  textareaRef.current?.focus()
 }

 const filteredSlug = slugFilter
  ? SLASH_COMMANDS.filter((s) => s.id.startsWith(slugFilter) || s.label.startsWith(`/${slugFilter}`))
  : SLASH_COMMANDS

 const docked = !!props.docked
 const canSend = !!props.draft.trim() && !props.isStreaming

 return (
  <div
   className={cn(
    'group relative flex h-full min-h-0 flex-col overflow-hidden bg-white',
    docked ? 'rounded-none border-0' : 'rounded-2xl border border-[#E5E5E5]'
   )}
  >
   {/* Floating panel actions — top-right, always visible but subtle */}
   <div className="absolute right-2 top-2 z-20 flex items-center gap-0.5">
    <button
     type="button"
     aria-label="Limpiar historial"
     onClick={props.onClearHistory}
     className="rounded-lg p-1.5 text-[#C2C2C2] transition-colors hover:bg-[#F5F5F5] hover:text-[#6B6B6B]"
    >
     <Trash2 className="h-3.5 w-3.5" aria-hidden />
    </button>
    <button
     type="button"
     aria-label="Cerrar panel"
     onClick={props.onClosePanel}
     disabled={!props.onClosePanel}
     className="rounded-lg p-1.5 text-[#C2C2C2] transition-colors hover:bg-[#F5F5F5] hover:text-[#6B6B6B] disabled:opacity-0"
    >
     <X className="h-3.5 w-3.5" aria-hidden />
    </button>
   </div>

   {/* Message list */}
   <div
    ref={listRef}
    className="editor-ai-chat-list flex flex-1 flex-col overflow-y-auto px-4 py-5"
   >
    {props.messages.length === 0 ? (
     <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-8">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F5F5F5]">
       <Sparkles className="h-5 w-5 text-[#8A8A8A]" aria-hidden />
      </div>
      <div className="text-center">
       <p className="text-[14px] font-medium text-[#1A1A1A]">¿En qué puedo ayudarte?</p>
       <p className="mt-1 text-[13px] leading-[1.6] text-[#8A8A8A]">
        El contexto del documento activo se incluye automáticamente.
       </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
       {['/mejora', '/analiza', '/expande'].map((cmd) => (
        <button
         key={cmd}
         type="button"
         onClick={() => {
          props.setDraft(cmd + ' ')
          textareaRef.current?.focus()
         }}
         className="rounded-full border border-[#E5E5E5] px-3 py-1.5 text-[12px] text-[#6B6B6B] transition-colors hover:border-[#D0D0D0] hover:bg-[#F9F9F9] hover:text-[#1A1A1A]"
        >
         {cmd}
        </button>
       ))}
      </div>
     </div>
    ) : (
     <div className="flex flex-col gap-5">
      {Object.entries(grouped).flatMap(([day, msgs]) => [
       <div key={`h-${day}`} className="flex items-center gap-3 py-0.5">
        <hr className="flex-1 border-[#EFEFEF]" />
        <span className="text-[11px] text-[#BCBCBC]">{day}</span>
        <hr className="flex-1 border-[#EFEFEF]" />
       </div>,
       ...msgs.map((message) => (
        <MessageBubble key={message.id} message={message} chatActions={props.chatActions} />
       )),
      ])}
     </div>
    )}
   </div>

   {/* Input */}
   <div className="shrink-0 px-3 pb-3 pt-2">
    <div className="relative">
     {slugOpen && (
      <div
       role="listbox"
       className="absolute bottom-full z-10 mb-2 max-h-52 w-full overflow-y-auto rounded-xl border border-[#E5E5E5] bg-white py-1 shadow-lg"
      >
       {(filteredSlug.length ? filteredSlug : SLASH_COMMANDS).map((c) => (
        <button
         key={c.id}
         type="button"
         role="option"
         className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-[#F5F5F5]"
         onMouseDown={(e) => e.preventDefault()}
         onClick={() => pickSlash(c.prefix)}
         aria-selected={false}
        >
         <span className="text-[13px] font-medium text-[#1A1A1A]">{c.label}</span>
         <span className="shrink-0 text-[12px] text-[#ABABAB]">{c.hint}</span>
        </button>
       ))}
      </div>
     )}

     <div className="flex items-end gap-2 rounded-2xl border border-[#E5E5E5] bg-white px-4 py-3 shadow-sm transition-all focus-within:border-[#D0D0D0] focus-within:shadow-md">
      <textarea
       ref={textareaRef}
       value={props.draft}
       onChange={(e) => {
        props.setDraft(e.target.value)
        queueMicrotask(() => {
         const lineStart =
          e.target.value.lastIndexOf('\n', e.target.selectionStart - 1) + 1
         const line = e.target.value.slice(lineStart, e.target.selectionStart)
         if (line.startsWith('/') && !line.includes(' ')) {
          setSlugOpen(true)
          setSlugFilter(line.slice(1))
         } else setSlugOpen(false)
        })
       }}
       onKeyDown={onDraftKeyDown}
       rows={1}
       disabled={props.isStreaming}
       placeholder="Pregunta algo sobre tu documento…"
       aria-label="Mensaje para Wordy IA"
       style={{ height: '24px', overflowY: 'hidden' }}
       className="flex-1 resize-none bg-transparent text-[14px] leading-relaxed text-[#1A1A1A] outline-none placeholder:text-[#ABABAB] disabled:opacity-50"
      />
      <div className="flex shrink-0 items-center">
       {props.isStreaming ? (
        <button
         type="button"
         onClick={props.onAbortStream}
         disabled={!props.onAbortStream}
         aria-label="Detener generación"
         className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E5E5E5] text-[#6B6B6B] transition-colors hover:bg-[#F5F5F5] disabled:opacity-40"
        >
         <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
        </button>
       ) : (
        <button
         type="button"
         onClick={() => void submitDraft()}
         disabled={!canSend}
         aria-label="Enviar mensaje"
         className={cn(
          'flex h-8 w-8 items-center justify-center rounded-full transition-all',
          canSend
           ? 'bg-[#1A1A1A] text-white hover:bg-[#333333]'
           : 'bg-[#F0F0F0] text-[#BCBCBC] cursor-not-allowed'
         )}
        >
         <ArrowUp className="h-4 w-4" aria-hidden />
        </button>
       )}
      </div>
     </div>
    </div>
   </div>
  </div>
 )
}

function ToolCallChip({ tc }: { tc: ChatToolCall }) {
 const label = tc.summary || tc.argsPreview || tc.name
 if (tc.status === 'running') {
  return (
   <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-[#F9F9F9] px-2.5 py-1 text-[11px] text-[#6B6B6B]">
    <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden />
    {label}
   </span>
  )
 }
 if (tc.status === 'error') {
  return (
   <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-700">
    <XCircle className="h-3 w-3 shrink-0" aria-hidden />
    {label}
   </span>
  )
 }
 return (
  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-[#F9F9F9] px-2.5 py-1 text-[11px] text-[#6B6B6B]">
   <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden />
   {label}
  </span>
 )
}

function MessageBubble({
 message,
 chatActions,
}: {
 message: EditorAIChatMessage
 chatActions: EditorAIChatPanelProps['chatActions']
}) {
 if (message.role === 'user') {
  return (
   <div className="message-user-wrapper flex justify-end">
    <div className="message-user max-w-[82%] rounded-[18px] rounded-br-[4px] bg-[#F2F2F2] px-4 py-3 text-[14px] leading-relaxed text-[#1A1A1A]">
     {message.scopeLabel && (
      <span className="mb-1.5 block text-[11px] font-medium text-[#8A8A8A]">
       {message.scopeLabel}
      </span>
     )}
     <p className="whitespace-pre-wrap">{message.content}</p>
    </div>
   </div>
  )
 }

 return (
  <div className="message-assistant-wrapper flex items-start gap-3">
   {/* Avatar */}
   <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F0F0F0] text-[10px] font-bold text-[#6B6B6B]">
    W
   </div>

   {/* Content — no card, just text */}
   <div className="message-assistant min-w-0 flex-1">
    {message.toolCalls && message.toolCalls.length > 0 && (
     <div className="mb-2 flex flex-wrap gap-1.5">
      {message.toolCalls.map((tc) => (
       <ToolCallChip key={tc.toolCallId} tc={tc} />
      ))}
     </div>
    )}

    {message.error ? (
     <p className="text-[13px] text-red-600">{message.error}</p>
    ) : (
     <div className="text-[14px] leading-relaxed text-[#1A1A1A]">
      {message.content ? (
       <ChatAssistantMarkdown content={message.content} pending={message.pending} />
      ) : message.pending ? (
       <span className="flex items-center gap-[5px] py-0.5">
        <span className="inline-block h-[6px] w-[6px] animate-bounce rounded-full bg-[#C0C0C0]" style={{ animationDelay: '0ms', animationDuration: '900ms' }} />
        <span className="inline-block h-[6px] w-[6px] animate-bounce rounded-full bg-[#C0C0C0]" style={{ animationDelay: '180ms', animationDuration: '900ms' }} />
        <span className="inline-block h-[6px] w-[6px] animate-bounce rounded-full bg-[#C0C0C0]" style={{ animationDelay: '360ms', animationDuration: '900ms' }} />
       </span>
      ) : null}
     </div>
    )}

    {/* Project patch proposal */}
    {message.pendingProjectPatch &&
     message.projectPatchStatus === 'pending' &&
     Object.keys(message.pendingProjectPatch).length > 0 && (
      <div className="proposal-card mt-3 overflow-hidden rounded-xl border border-[#E5E5E5] bg-[#FAFAFA]">
       <div className="flex items-center gap-2 border-b border-[#EFEFEF] px-3 py-2">
        <FileEdit className="h-3.5 w-3.5 shrink-0 text-[#8A8A8A]" aria-hidden />
        <p className="text-[12px] font-medium text-[#1A1A1A]">Cambios pendientes</p>
       </div>
       <ul className="space-y-0.5 px-3 py-2.5">
        {summarizeChatProjectPatch(message.pendingProjectPatch).map((line) => (
         <li key={line} className="text-[12px] leading-relaxed text-[#6B6B6B]">
          {line}
         </li>
        ))}
       </ul>
       <div className="proposal-card-actions flex items-center justify-end gap-1.5 border-t border-[#EFEFEF] px-3 py-2">
        <button
         type="button"
         className="btn-reject-diff rounded-lg px-2.5 py-1 text-[12px] text-[#8A8A8A] transition-colors hover:bg-[#F0F0F0]"
         onClick={() => chatActions.rejectProjectPatch(message.id)}
        >
         Rechazar
        </button>
        <button
         type="button"
         className="btn-accept-diff inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#333333]"
         onClick={() => void chatActions.acceptProjectPatch(message.id)}
        >
         <Check className="h-3 w-3" aria-hidden />
         Aplicar al documento
        </button>
       </div>
      </div>
     )}

    {message.projectPatchStatus === 'applied' && (
     <p className="mt-2 flex items-center gap-1 text-[12px] text-[#8A8A8A]">
      <Check className="h-3 w-3" aria-hidden />
      Cambios aplicados
     </p>
    )}
    {message.projectPatchStatus === 'rejected' && (
     <p className="mt-2 text-[12px] text-[#BCBCBC]">Cambios rechazados</p>
    )}

    {/* Section proposal */}
    {message.proposal && message.proposal.status === 'pending' && (
     <div className="proposal-card mt-3 overflow-hidden rounded-xl border border-[#E5E5E5] bg-[#FAFAFA]">
      <div className="flex items-center justify-between gap-2 border-b border-[#EFEFEF] px-3 py-2">
       <div className="flex items-center gap-2">
        <FileEdit className="h-3.5 w-3.5 shrink-0 text-[#8A8A8A]" aria-hidden />
        <p className="text-[12px] font-medium text-[#1A1A1A]">
         Propuesta · bloque {message.proposal.blockIndex + 1}
        </p>
       </div>
       <div className="flex items-center gap-2 text-[12px] tabular-nums text-[#8A8A8A]">
        <span className="text-emerald-600">+{message.proposal.linesAdded}</span>
        <span className="text-[#E0E0E0]">·</span>
        <span>{message.proposal.wordsAdded} palabras</span>
       </div>
      </div>
      <div className="proposal-card-actions flex items-center justify-end gap-1.5 px-3 py-2">
       <button
        type="button"
        className="btn-open-diff rounded-lg border border-[#E5E5E5] px-2.5 py-1 text-[12px] text-[#6B6B6B] transition-colors hover:bg-[#F5F5F5]"
        onClick={() => chatActions.viewDiff(message.proposal!.diffId, message.proposal?.sectionId)}
       >
        Ver diff
       </button>
       <button
        type="button"
        className="btn-reject-diff rounded-lg p-1.5 text-[#BCBCBC] transition-colors hover:bg-[#F0F0F0] hover:text-[#6B6B6B]"
        onClick={() => chatActions.rejectProposal(message.id, message.proposal!.diffId)}
        aria-label="Rechazar propuesta"
       >
        <X className="h-3.5 w-3.5" aria-hidden />
       </button>
       <button
        type="button"
        className="btn-accept-diff inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#333333]"
        onClick={() => chatActions.acceptProposal(message.id, message.proposal!.diffId)}
       >
        <Check className="h-3 w-3" aria-hidden />
        Aplicar
       </button>
      </div>
     </div>
    )}
   </div>
  </div>
 )
}
