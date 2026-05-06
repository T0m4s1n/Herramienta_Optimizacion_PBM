'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Loader2, MoreHorizontal, Send, Settings, Trash2, X, Hash } from 'lucide-react'

import type { EditorAIChatTab, EditorAIChatMessage } from '@/lib/ai/editorChatTypes'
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

const BUILDER_ACTIONS = [
 'Mejorar apartado activo',
 'Revisar coherencia del documento',
 'Generar párrafo de transición',
 'Resumir en viñetas',
 'Propón título más académico',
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
 }

 sentInputHistory: string[]
 historyNavIndex?: number | null /** reserved */

 /** Ocupa dock ancho pegado al borde (sin radios ni borde exterior). */
 docked?: boolean
}

export function EditorAIChatPanel(props: EditorAIChatPanelProps) {
 const [mainTab, setMainTab] = useState<EditorAIChatTab>('chat')
 const [slugOpen, setSlugOpen] = useState(false)
 const [slugFilter, setSlugFilter] = useState('')
 const [sentNav, setSentNav] = useState(0)

 const listRef = useRef<HTMLDivElement>(null)
 const textareaRef = useRef<HTMLTextAreaElement>(null)
 const panelRootRef = useRef<HTMLDivElement>(null)
 const [headerMenuOpen, setHeaderMenuOpen] = useState(false)
 const [showContextPeek, setShowContextPeek] = useState(false)
 const [extrasOpen, setExtrasOpen] = useState(false)

 useEffect(() => {
  const onDoc = (e: MouseEvent) => {
   const root = panelRootRef.current
   if (!root || !(e.target instanceof Node) || !root.contains(e.target)) {
    setHeaderMenuOpen(false)
    setExtrasOpen(false)
    setShowContextPeek(false)
   }
  }
  document.addEventListener('mousedown', onDoc)
  return () => document.removeEventListener('mousedown', onDoc)
 }, [])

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
 }, [scrollBottom, props.messages, props.isStreaming, mainTab])

 /** Input + slash UX */
 const onDraftKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
  if (slugOpen && (e.key === 'Escape' || e.key === 'Tab')) {
   setSlugOpen(false)
   return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
   /** historial prompts enviados */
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

  /** Enter envía fuera del menú slash */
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

 const runBuilderChip = async (preset: string) => {
  setMainTab('chat')
  props.setDraft('')
  await props.onSendMessage(preset)
  scrollBottom()
 }

 const filteredSlug = slugFilter
  ? SLASH_COMMANDS.filter((s) => s.id.startsWith(slugFilter) || s.label.startsWith(`/${slugFilter}`))
  : SLASH_COMMANDS

 const docked = !!props.docked

 return (
  <div
   ref={panelRootRef}
   className={cn(
    'flex h-full min-h-0 flex-col overflow-hidden bg-[#F9FAFB]',
    docked ? 'rounded-none border-0' : 'rounded-2xl border border-[#E2E8F0]'
   )}
  >
   <header className="chat-panel-header relative shrink-0 border-b border-[#E5E8ED] px-4 pb-2.5 pt-3.5">
    <div className="relative flex items-center gap-2">
     <nav className="chat-tabs flex flex-wrap gap-1">
      <button
       type="button"
       title="Organizar el documento y acciones"
       aria-pressed={mainTab === 'builder'}
       aria-label="Tab Builder"
       onClick={() => setMainTab('builder')}
       className={cn(
        'rounded-[6px] px-3 py-[5px] text-[13px] font-medium transition-colors',
        mainTab === 'builder'
         ? 'bg-[#185ABD] font-semibold text-white shadow-sm'
         : 'text-[#64748B] hover:bg-[#EFF4FF]'
       )}
      >
       Builder
      </button>
      <button
       type="button"
       aria-pressed={mainTab === 'chat'}
       aria-label="Tab Chat"
       onClick={() => setMainTab('chat')}
       className={cn(
        'rounded-[6px] px-3.5 py-[5px] text-[13px] transition-colors',
        mainTab === 'chat'
         ? 'bg-[#0d9488] font-semibold text-white shadow-sm'
         : 'text-[#64748B] hover:bg-[#EFF4FF]'
       )}
      >
       Chat
      </button>
     </nav>
     <span className="flex-1" aria-hidden />
     <div className="relative">
      <button
       type="button"
       aria-label="Más opciones"
       aria-expanded={headerMenuOpen}
       onMouseDown={(e) => {
        e.preventDefault()
        setHeaderMenuOpen((v) => !v)
       }}
       className="rounded-md p-2 text-[#64748B] hover:bg-[#F1F5F9]"
      >
       <MoreHorizontal className="h-5 w-5" aria-hidden />
      </button>
      {headerMenuOpen ? (
       <div className="absolute right-0 top-[calc(100%+4px)] z-40 min-w-[15rem] rounded-lg border border-[#E2E8F0] bg-white py-1 shadow-lg">
        <button
         type="button"
         disabled={!props.isHydrated}
         onClick={() => {
          props.onClearHistory()
          setHeaderMenuOpen(false)
         }}
         className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
        >
         <Trash2 className="h-4 w-4 shrink-0 text-[#64748B]" aria-hidden /> Limpiar historial local
        </button>
        <button
         type="button"
         className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-[#334155] hover:bg-[#F8FAFC]"
         onClick={() => {
          setHeaderMenuOpen(false)
          window.alert(
           'La elección de modelo estará aquí próximamente. Actualmente se usa el modelo configurado en el servidor Wordy.'
          )
         }}
        >
         <Settings className="h-4 w-4 shrink-0 text-[#64748B]" aria-hidden /> Configurar modelo
        </button>
        <button
         type="button"
         className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-[#334155] hover:bg-[#F8FAFC]"
         onMouseDown={(e) => e.preventDefault()}
         onClick={() => {
          setShowContextPeek((v) => !v)
          setHeaderMenuOpen(false)
         }}
        >
         <Hash className="h-4 w-4 shrink-0 text-[#64748B]" aria-hidden /> Ver contexto activo
        </button>
        {!props.isHydrated ? (
         <div className="flex items-center gap-2 px-3 py-2 text-[11px] text-[#94A3B8]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Cargando historial…
         </div>
        ) : null}
       </div>
      ) : null}
     </div>
     <button
      type="button"
      aria-label="Cerrar panel"
      onClick={props.onClosePanel}
      disabled={!props.onClosePanel}
      className="rounded-md p-1.5 text-[#64748B] hover:bg-white disabled:opacity-30"
     >
      <X className="h-5 w-5" aria-hidden />
     </button>
    </div>
    {mainTab === 'chat' ? (
     <div className="mt-2.5 flex flex-col gap-0.5 pb-px">
      <p className="text-[12px] font-bold uppercase leading-tight tracking-[0.07em] text-[#1F2937]">
       Wordy · Builder Mode
      </p>
      <p className="chat-panel-subtitle text-[11px] leading-[1.4] text-[#64748B]">
       Streaming en vivo · contexto activo
      </p>
     </div>
    ) : null}
    {showContextPeek ? (
     <div className="absolute left-4 right-4 top-[calc(100%+4px)] z-30 mt-1 rounded-[10px] border border-[#E2E8F0] bg-white p-3 text-[13px] leading-snug text-[#475569] shadow-[0_8px_24px_-12px_rgba(15,23,42,0.18)]">
      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#64748B]">Contexto activo (resumen)</p>
      <p className="mt-1">{props.contextSummary}</p>
      <button
       type="button"
       className="mt-2 text-[11px] font-semibold text-[#185ABD] hover:underline"
       onClick={() => setShowContextPeek(false)}
      >
       Cerrar
      </button>
     </div>
    ) : null}
   </header>

   {mainTab === 'builder' && (
    <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
     <div className="mb-4 flex items-start justify-between gap-2">
      <div>
       <p className="text-[13px] font-bold uppercase tracking-wide text-[#64748B]">Documento · esquema</p>
       <p className="mt-1 text-xs leading-snug text-[#475569]">Estado rápido y acciones dirigidas.</p>
      </div>
      {props.onOpenAnalysisTab && (
       <button
        type="button"
        aria-label={`Abrir pestaña ${props.analysisShortcutLabel ?? 'Análisis'}`}
        onClick={props.onOpenAnalysisTab}
        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
       >
        {props.analysisShortcutLabel ?? 'Análisis HU041'} →
       </button>
      )}
     </div>
     <div className="max-h-[42vh] space-y-1 overflow-y-auto rounded-[10px] border border-[#E2E8F0] bg-white p-2">
      {props.sections.map((s, idx) => {
       const flagged = props.pendingDiffSectionIds.has(s.id)
       return (
        <button
         key={s.id}
         type="button"
         onClick={() => props.toggleSectionContext(s.id)}
         className={cn(
          'flex w-full items-start justify-between gap-2 rounded-lg px-2 py-2.5 text-left text-[13px] transition hover:bg-[#F8FAFC]',
          flagged && 'border border-amber-200 bg-amber-50'
         )}
        >
         <span className="min-w-0 flex-1">
          <span className="block font-semibold text-[#0F172A]">
           {idx + 1}. {s.title || 'Sin título'}
          </span>
          <span className="truncate text-xs text-[#64748B]">
           {flagged ? 'Diff pendiente · ' : ''}
           {s.body?.trim() ? `${s.body.trim().split(/\s+/).filter(Boolean).length} palabras` : 'Vacío'}
          </span>
         </span>
         <Hash className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden />
        </button>
       )
      })}
     </div>

     <p className="mt-5 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Acciones rápidas</p>
     <div className="mt-2 flex flex-wrap gap-2">
      {BUILDER_ACTIONS.map((label) => (
       <button
        key={label}
        type="button"
        onClick={() => void runBuilderChip(label)}
        className="rounded-full border border-[#CFE0FF] bg-[#EFF6FF] px-3 py-2 text-[13px] font-semibold text-[#1e3a5f] transition hover:bg-white"
       >
        {label}
       </button>
      ))}
      {props.onOpenAnalysisTab && (
       <button
        type="button"
        aria-label={`Abrir pestaña ${props.analysisShortcutLabel ?? 'Análisis'}`}
        onClick={props.onOpenAnalysisTab}
        className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-950"
       >
        {props.analysisShortcutLabel ?? 'Análisis profesional'}…
       </button>
      )}
     </div>
    </div>
   )}

   {mainTab === 'chat' && (
    <>
     <div
      ref={listRef}
      className="editor-ai-chat-list flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4"
     >
      {props.messages.length === 0 ? (
       <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10">
        <div className="mb-4 h-0.5 w-[120px] rounded-sm bg-[#E2E8F0]" aria-hidden />
        <p className="max-w-[200px] text-center text-[13px] leading-[1.5] text-[#64748B]/60">
         El modelo usará el contexto del documento activo automáticamente.
        </p>
       </div>
      ) : (
       Object.entries(grouped).flatMap(([day, msgs]) => [
        <div key={`h-${day}`} className="flex items-center gap-3 py-0.5">
         <hr className="flex-1 border-[#E2E8F0]" />
         <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">— {day} —</span>
         <hr className="flex-1 border-[#E2E8F0]" />
        </div>,
        ...msgs.map((message) => <MessageBubble key={message.id} message={message} chatActions={props.chatActions} />),
       ])
      )}
     </div>

     <footer className="shrink-0 border-t border-[#E5E8ED] bg-white">
      <div className="chat-keyboard-hints flex flex-wrap gap-3 px-4 pb-2 pt-3 text-[11px] text-[#64748B]">
       <span className="hint-key inline-flex items-center gap-2">
        <kbd className="rounded border border-[#E2E8F0] bg-[#F9FAFB] px-1.5 py-0.5 font-mono text-[10px]">↑↓</kbd>
        historial prompt (navegador)
       </span>
       <span className="hint-key inline-flex items-center gap-2">
        <kbd className="rounded border border-[#E2E8F0] bg-[#F9FAFB] px-1.5 py-0.5 font-mono text-[10px]">⇧↵</kbd>
        nueva línea
       </span>
      </div>
       <div className="relative px-4 pb-2">
       {extrasOpen ? (
        <div
         role="dialog"
         aria-label="Contexto adicional por sección"
         className="absolute bottom-full z-[12] mb-2 w-[calc(100%-2rem)] max-h-52 overflow-hidden rounded-[10px] border border-[#E2E8F0] bg-white py-2 shadow-xl"
        >
         <p className="border-b border-[#F1F5F9] px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
          # Contexto por sección
         </p>
         <div className="max-h-40 space-y-1 overflow-y-auto px-2 pb-2 pt-1">
          {props.sections.map((s) => (
           <label
            key={s.id}
            className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-[#F1F5F9]"
           >
            <input
             type="checkbox"
             checked={props.includedSectionIds.includes(s.id)}
             onChange={() => props.toggleSectionContext(s.id)}
            />
            <span className="truncate text-[13px] text-[#334155]">{s.title}</span>
           </label>
          ))}
         </div>
        </div>
       ) : null}
       {slugOpen && (
        <div
         role="listbox"
         className="absolute bottom-full z-10 mb-2 max-h-52 w-[calc(100%-2rem)] overflow-y-auto rounded-[10px] border border-[#E2E8F0] bg-white p-2 shadow-xl"
        >
         {(filteredSlug.length ? filteredSlug : SLASH_COMMANDS).map((c) => (
          <button
           key={c.id}
           type="button"
           role="option"
           className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-left text-[13px] hover:bg-[#F1F5F9]"
           onMouseDown={(e) => e.preventDefault()}
           onClick={() => pickSlash(c.prefix)}
           aria-selected={false}
          >
           <span className="font-semibold text-[#334155]">{c.label}</span>
           <span className="shrink-0 text-xs text-[#94A3B8]">{c.hint}</span>
          </button>
         ))}
        </div>
       )}
       <div className="flex gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F9FAFB] p-2">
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
         rows={3}
         disabled={props.isStreaming}
         placeholder="/comando · Escribe un mensaje..."
         aria-label="Mensaje para Wordy IA"
         className="min-h-[72px] max-h-[200px] flex-1 resize-none rounded-[10px] border border-[#D1D5DC] bg-white px-3.5 py-2.5 text-sm leading-snug text-[#1F2937] outline-none transition placeholder:text-[#94A3B8] focus:border-[#185ABD] focus:shadow-[0_0_0_3px_rgba(24,90,189,0.15)] disabled:opacity-60"
        />
        {props.isStreaming ? (
         <div className="flex shrink-0 items-end pb-2">
          <button
           type="button"
           aria-label="Generando respuesta…"
           title="Cierra vista de streaming cuando termina la petición en curso."
           disabled
           className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#FECACA] text-[11px] font-semibold text-red-900 opacity-50"
          >
           …
          </button>
         </div>
        ) : (
         <div className="flex shrink-0 flex-col justify-end pb-1">
          <button
           type="button"
           onClick={() => void submitDraft()}
           disabled={!props.draft.trim()}
           aria-label="Enviar mensaje"
           className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#185ABD] text-white shadow-sm transition hover:bg-[#144f9f] disabled:cursor-not-allowed disabled:opacity-45"
          >
           <Send className="h-4 w-4" />
          </button>
         </div>
        )}
       </div>
       <div className="chat-input-toolbar relative mt-2 flex flex-wrap items-center gap-2 px-1 text-[12px] text-[#64748B]">
        <button
         type="button"
         aria-expanded={extrasOpen}
         className={cn(
          'chat-toolbar-btn rounded-md border px-2 py-1 text-[12px] font-medium',
          extrasOpen ? 'border-[#185ABD] bg-[#EFF6FF] text-[#1e40af]' : 'border-[#E2E8F0] bg-transparent text-[#475569]'
         )}
         onMouseDown={(e) => {
          e.preventDefault()
          setExtrasOpen((v) => !v)
         }}
        >
         #Contexto
        </button>
        <span className="text-[12px] text-[#94A3B8] opacity-80" title="Próximo: adjuntar referencias visuales">
         🖼 Imagen · próximamente
        </span>
        <span className="chat-model-selector ml-auto inline-flex items-center gap-1.5 text-[12px] font-medium text-[#475569]">
         <span className="model-status-dot inline-block size-1.5 rounded-full bg-[#3fb950]" aria-hidden /> Auto (↑)
        </span>
       </div>
      </div>
      <div className="chat-panel-footer border-t border-[#E5E8ED] px-4 py-2 text-center text-[11px] text-[#94A3B8]">
       Modelo: servidor configurado (↑)
      </div>
     </footer>
    </>
   )}
  </div>
 )
}

function MessageBubble({
 message,
 chatActions,
}: {
 message: EditorAIChatMessage
 chatActions: EditorAIChatPanelProps['chatActions']
}) {
 const tsShort = (
  <span className="text-[11px] text-[#94A3B8]">
   {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
  </span>
 )
 const ts = <div className="message-timestamp mt-2 text-right">{tsShort}</div>

 if (message.role === 'user') {
  return (
   <div className="message-user-wrapper flex max-w-[85%] self-end">
    <div className="message-user rounded-b-[16px] rounded-bl-[16px] rounded-br-[4px] rounded-tl-[16px] rounded-tr-[16px] bg-[#185ABD] px-[14px] py-2.5 text-sm leading-snug text-white shadow-[0_2px_8px_-4px_rgba(24,90,189,0.45)]">
     {message.scopeLabel && (
      <span className="mb-2 block rounded-md bg-white/15 px-1.5 py-0.5 text-[11px] font-semibold text-white/95">
       {message.scopeLabel}
      </span>
     )}
     <p className="whitespace-pre-wrap">{message.content}</p>
     {ts}
    </div>
   </div>
  )
 }

 return (
  <div className="message-assistant-wrapper flex max-w-[92%] self-start">
   <div className="message-assistant rounded-b-[16px] rounded-bl-[16px] rounded-br-[16px] rounded-tl-[4px] rounded-tr-[16px] border border-[#E2E8F0] bg-white px-4 py-3 text-sm leading-relaxed text-[#1F2937] shadow-[0_1px_3px_-1px_rgba(15,23,42,0.08)]">
    <div className="message-assistant-header mb-2 flex items-center justify-between gap-3">
     <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#0d9488]">✦ Wordy</span>
     {!message.pending ? tsShort : null}
    </div>
    {message.error ? (
     <>
      <p className="text-sm font-medium text-red-700">{message.error}</p>
      {ts}
     </>
    ) : (
     <>
      <p className={cn('whitespace-pre-wrap text-[#334155]', message.pending && 'opacity-95')}>
       {message.content || (message.pending ? '···' : '')}
      </p>
      {message.pending && (
       <span className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Generando…
       </span>
      )}
      {!message.pending ? ts : null}
     </>
    )}

    {message.proposal && message.proposal.status === 'pending' && (
     <div className="proposal-card mt-3 rounded-lg border border-[#D8DEE9] bg-[#FAFBFC] p-3 text-[13px]">
      <div className="proposal-card-header mb-2 flex flex-wrap items-start justify-between gap-2">
       <p className="proposal-card-path font-semibold leading-tight text-[#1F2937]">
        📝 Propuesta · Apartado ({message.proposal.sectionId.slice(0, 8)}…) · Bloque {message.proposal.blockIndex + 1}
       </p>
       <span className="proposal-card-stats flex shrink-0 items-center gap-2 whitespace-nowrap text-[12px] font-semibold tabular-nums">
        <span className="text-[#3fb950]">+{message.proposal.linesAdded} líneas</span>
        <span className="text-[#f85149]">−0</span>
       </span>
      </div>
      <p className="text-[13px] text-[#475569]">
       {message.proposal.wordsAdded} palabras nuevas (aprox.)
      </p>
      <div className="proposal-card-actions mt-2 flex flex-wrap justify-end gap-2">
       <button
        type="button"
        className="btn-open-diff rounded-md border border-[#CBD5E1] px-2.5 py-1 text-xs font-medium text-[#334155] hover:bg-white"
        onClick={() => chatActions.viewDiff(message.proposal!.diffId, message.proposal?.sectionId)}
       >
        Ver diff
       </button>
       <button
        type="button"
        className="btn-accept-diff rounded-md border border-transparent bg-[#238636] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1f7a30]"
        onClick={() => chatActions.acceptProposal(message.id, message.proposal!.diffId)}
       >
        ✓ Aplicar
       </button>
       <button
        type="button"
        className="btn-reject-diff rounded px-2 py-1 text-xs font-medium text-[#64748B] hover:bg-slate-100"
        onClick={() => chatActions.rejectProposal(message.id, message.proposal!.diffId)}
       >
        ✕
       </button>
      </div>
     </div>
    )}
   </div>
  </div>
 )

}
