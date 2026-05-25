'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Loader2, MessageSquare, X } from 'lucide-react'

import {
  useEditorSelectionAIToolbar,
  type SelectionToolbarPhase,
} from '@/hooks/editor/useEditorSelectionAIToolbar'
import { SELECTION_QUICK_ACTIONS_UI } from '@/lib/editor/selectionActionLabels'
import type { DocumentSelectionQuickAction } from '@/lib/projectApi'
import type { ProjectSection } from '@/lib/projectTypes'
import type { SuperDoc } from 'superdoc'
import { cn } from '@/lib/utils'

export type EditorSelectionAIToolbarProps = {
  projectId: string
  documentName: string
  paperSize?: string
  sections: ProjectSection[]
  activeSectionId: string | null
  getSuperDocInstance: () => InstanceType<typeof SuperDoc> | null
  pushHistory: (label: string) => void
  scheduleSyncFromDom: () => void
  onOpenChatWithSelection?: (text: string) => void
}

function stopToolbarDismiss(event: React.MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
}

function SuggestionTextScroll({ text, compact }: { text: string; compact?: boolean }) {
  const body = text.trim()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = useState(false)

  const measureScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    setOverflows(el.scrollHeight > el.clientHeight + 2)
  }, [])

  useEffect(() => {
    measureScroll()
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(measureScroll)
    ro.observe(el)
    return () => ro.disconnect()
  }, [body, measureScroll])

  if (!body) return null

  return (
    <div className="relative min-h-0">
      <div
        ref={scrollRef}
        onScroll={measureScroll}
        className={cn(
          'wordy-suggestion-scroll overflow-y-auto scroll-smooth',
          compact
            ? 'max-h-28 px-3 py-2'
            : 'max-h-[min(13.5rem,42vh)] px-3.5 pt-2.5 pb-3.5'
        )}
      >
        <div
          className={cn(
            'whitespace-pre-wrap text-slate-100',
            compact ? 'text-[11px] leading-snug text-slate-300' : 'text-[12px] leading-[1.55]'
          )}
        >
          {body}
        </div>
      </div>
      {overflows ? <div className="wordy-suggestion-scroll-fade" aria-hidden /> : null}
    </div>
  )
}

function EditorSelectionAIToolbarView({
  toolbar,
  phase,
  processingAction,
  statusPhase,
  proposal,
  error,
  onAction,
  onAccept,
  onReject,
  onOpenChat,
}: {
  toolbar: { top: number; left: number; placement: 'above' | 'below' } | null
  phase: SelectionToolbarPhase
  processingAction: DocumentSelectionQuickAction | null
  statusPhase: 'idle' | 'connecting' | 'streaming'
  proposal: string
  error: string | null
  onAction: (action: DocumentSelectionQuickAction) => void
  onAccept: () => void
  onReject: () => void
  onOpenChat?: () => void
}) {
  if (!toolbar || typeof document === 'undefined') return null

  const busy = phase === 'streaming'
  const showPreview = phase === 'preview' && proposal.trim().length > 0
  const anchorBelow = toolbar.placement === 'below'

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[120]" aria-hidden={false}>
      <div
        data-wordy-selection-toolbar
        role="toolbar"
        aria-label="Acciones de IA sobre la selección"
        className={cn(
          'pointer-events-auto fixed z-[121] flex flex-col items-center',
          anchorBelow ? '-translate-x-1/2' : '-translate-x-1/2 -translate-y-full'
        )}
        style={{ top: toolbar.top, left: toolbar.left }}
        onMouseDown={stopToolbarDismiss}
      >
        {anchorBelow ? (
          <span
            className="mb-0.5 block h-0 w-0 border-x-[6px] border-b-[6px] border-x-transparent border-b-[#0F172A]/92"
            aria-hidden
          />
        ) : null}
        <div
          className={cn(
            'wordy-toolbar-pop overflow-hidden rounded-xl border border-slate-600/50 bg-[#0F172A]/92 text-white shadow-lg shadow-slate-900/30 backdrop-blur-md',
            showPreview ? 'w-[min(92vw,24rem)]' : 'max-w-[min(92vw,32rem)]'
          )}
        >
          {showPreview ? (
            <div className="wordy-status-fade-in flex min-h-0 flex-col">
              <p className="shrink-0 border-b border-white/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Texto sugerido
              </p>
              <SuggestionTextScroll text={proposal} />
              <div className="flex shrink-0 items-center justify-end gap-1.5 border-t border-white/10 bg-[#0F172A]/95 px-2 py-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-white/10"
                  onMouseDown={stopToolbarDismiss}
                  onClick={onReject}
                >
                  <X className="h-3 w-3" aria-hidden />
                  Rechazar
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#185ABD] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#134a9e]"
                  onMouseDown={stopToolbarDismiss}
                  onClick={onAccept}
                >
                  <Check className="h-3 w-3" aria-hidden />
                  Aceptar
                </button>
              </div>
            </div>
          ) : busy ? (
            <div className="wordy-status-fade-in flex min-w-[12rem] flex-col gap-2 px-3 py-2.5">
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" aria-hidden />
                {statusPhase === 'connecting' ? 'Conectando…' : 'Generando sugerencia…'}
              </div>
              {proposal.trim() ? <SuggestionTextScroll text={proposal} compact /> : null}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-0.5 px-1 py-1">
              {SELECTION_QUICK_ACTIONS_UI.map(({ action, label, title }) => (
                <button
                  key={action}
                  type="button"
                  title={title}
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-white/10"
                  onMouseDown={stopToolbarDismiss}
                  onClick={() => onAction(action)}
                >
                  {label}
                </button>
              ))}
              {onOpenChat ? (
                <button
                  type="button"
                  title="Abrir chat con este texto"
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                  onMouseDown={stopToolbarDismiss}
                  onClick={onOpenChat}
                >
                  <MessageSquare className="h-3 w-3" aria-hidden />
                  Chat
                </button>
              ) : null}
            </div>
          )}
          {error ? (
            <p className="wordy-status-fade-in border-t border-white/10 px-3 py-2 text-[10px] font-medium text-rose-300">
              {error}
            </p>
          ) : null}
        </div>
        {!anchorBelow ? (
          <span
            className="mt-0.5 block h-0 w-0 border-x-[6px] border-t-[6px] border-x-transparent border-t-[#0F172A]/92"
            aria-hidden
          />
        ) : null}
      </div>
    </div>,
    document.body
  )
}

/** Debe renderizarse dentro de `SuperDocUIProvider` (usa `useSuperDocSelection`). */
export function EditorSelectionAIToolbar(props: EditorSelectionAIToolbarProps) {
  const state = useEditorSelectionAIToolbar(props)
  return (
    <EditorSelectionAIToolbarView
      toolbar={state.toolbar}
      phase={state.phase}
      processingAction={state.processingAction}
      statusPhase={state.statusPhase}
      proposal={state.proposal}
      error={state.error}
      onAction={state.runAction}
      onAccept={state.acceptProposal}
      onReject={state.rejectProposal}
      onOpenChat={props.onOpenChatWithSelection ? state.openChat : undefined}
    />
  )
}
