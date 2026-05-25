'use client'

import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Search,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { useEditorSearchCommands } from '@/lib/editor/EditorSearchContext'
import { useEditorSearch } from '@/hooks/editor/useEditorSearch'
import type { SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'
import { useEditorViewportWide } from '@/hooks/useEditorViewportWide'
import type { ProjectSection } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'

type EditorSearchPanelProps = {
  superRef: React.RefObject<SuperDocWorkspaceHandle | null>
  sections: ProjectSection[]
  initialReplaceOpen?: boolean
  onClose?: () => void
}

export function EditorSearchPanel({
  superRef,
  sections,
  initialReplaceOpen = false,
  onClose,
}: EditorSearchPanelProps) {
  const wide = useEditorViewportWide()
  const searchCommands = useEditorSearchCommands()
  const inputRef = useRef<HTMLInputElement>(null)
  const [replaceOpen, setReplaceOpen] = useState(initialReplaceOpen)
  const [sectionsOpen, setSectionsOpen] = useState(true)

  const {
    term,
    setTerm,
    options,
    setOptions,
    replaceTerm,
    setReplaceTerm,
    currentIndex,
    totalMatches,
    matchesBySection,
    regexError,
    isSearching,
    next,
    prev,
    replace,
    replaceAll,
    clear,
    jumpToSection,
  } = useEditorSearch(superRef, sections)

  useEffect(() => {
    searchCommands?.registerFocusInput(() => inputRef.current?.focus())
    return () => searchCommands?.registerFocusInput(null)
  }, [searchCommands])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const counterLabel =
    totalMatches === 0
      ? term.trim()
        ? 'Sin coincidencias'
        : 'Escribe para buscar'
      : `${Math.min(currentIndex + 1, totalMatches)} de ${totalMatches} coincidencias`

  const onSearchKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        if (totalMatches) next()
        return
      }
      if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault()
        if (totalMatches) prev()
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        clear()
        onClose?.()
      }
    },
    [totalMatches, next, prev, clear, onClose]
  )

  return (
    <div
      data-editor-search-panel="true"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-white"
    >
      <div className="border-b border-[#E8EDEF] px-3 py-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
          Buscar en el documento
        </p>
        <p className="mt-0.5 text-[10px] text-[#94A3B8]">
          {wide ? 'Ctrl/⌘+F · Ctrl/⌘+H reemplazar' : 'Atajos con teclado físico'}
        </p>

        <label className="relative mt-3 block">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
            aria-hidden
          />
          <input
            ref={inputRef}
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder="Buscar…"
            aria-label="Buscar en el documento"
            className="w-full rounded-lg border border-[#E8EDEF] py-2 pl-9 pr-9 text-sm outline-none focus:border-[#185ABD]/50 focus:ring-2 focus:ring-[#185ABD]/15"
          />
          {term && (
            <button
              type="button"
              onClick={() => clear()}
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F8FAFC]"
              aria-label="Limpiar búsqueda"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </label>

        {regexError && (
          <p className="mt-1.5 text-xs font-medium text-red-600" role="alert">
            {regexError}
          </p>
        )}

        <p
          className="mt-2 text-xs text-[#64748B]"
          aria-live="polite"
          aria-atomic="true"
        >
          {isSearching ? 'Buscando…' : counterLabel}
        </p>

        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={prev}
            disabled={!totalMatches}
            className="flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#E8EDEF] px-2 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-40"
            aria-label="Coincidencia anterior"
          >
            <ChevronUp className="h-3.5 w-3.5" />
            Anterior
          </button>
          <button
            type="button"
            onClick={next}
            disabled={!totalMatches}
            className="flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#E8EDEF] px-2 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-40"
            aria-label="Siguiente coincidencia"
          >
            Siguiente
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>

        {wide && (
          <div className="mt-2 space-y-1.5 text-xs text-[#475569]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={options.matchCase}
                onChange={(e) => setOptions({ matchCase: e.target.checked })}
                className="rounded border-[#CBD5E1]"
              />
              Coincidir mayúsculas
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={options.wholeWord}
                onChange={(e) => setOptions({ wholeWord: e.target.checked })}
                className="rounded border-[#CBD5E1]"
              />
              Palabra completa
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={options.regex}
                onChange={(e) => setOptions({ regex: e.target.checked })}
                className="rounded border-[#CBD5E1]"
              />
              Usar expresión regular
            </label>
          </div>
        )}
      </div>

      <div className="border-b border-[#E8EDEF]">
        <button
          type="button"
          onClick={() => setReplaceOpen((o) => !o)}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
          aria-expanded={replaceOpen}
        >
          {replaceOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          )}
          Reemplazar
        </button>
        {replaceOpen && (
          <div className="space-y-2 border-t border-[#E8EDEF] px-3 py-3">
            <input
              type="text"
              value={replaceTerm}
              onChange={(e) => setReplaceTerm(e.target.value)}
              placeholder="Reemplazar con"
              aria-label="Reemplazar con"
              className="w-full rounded-lg border border-[#E8EDEF] px-3 py-2 text-sm outline-none focus:border-[#185ABD]/50"
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => replace()}
                disabled={!totalMatches}
                className="min-h-[32px] flex-1 rounded-lg bg-[#185ABD] px-3 text-xs font-semibold text-white hover:bg-[#134a9e] disabled:opacity-40"
              >
                Reemplazar
              </button>
              <button
                type="button"
                onClick={() => replaceAll()}
                disabled={!totalMatches}
                className="min-h-[32px] flex-1 rounded-lg border border-[#185ABD]/30 px-3 text-xs font-semibold text-[#185ABD] hover:bg-[#E8F1FF] disabled:opacity-40"
              >
                Reemplazar todo
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <button
          type="button"
          onClick={() => setSectionsOpen((o) => !o)}
          className="flex shrink-0 items-center gap-2 border-b border-[#E8EDEF] px-3 py-2 text-left text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
          aria-expanded={sectionsOpen}
        >
          {sectionsOpen ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          Coincidencias por apartado
        </button>
        {sectionsOpen && (
          <ul className="flex-1 overflow-y-auto p-2">
            {matchesBySection.length === 0 ? (
              <li className="px-2 py-4 text-center text-xs text-[#94A3B8]">
                {term.trim() ? 'Ningún apartado con coincidencias' : '—'}
              </li>
            ) : (
              matchesBySection.map((row) => (
                <li key={row.sectionId}>
                  <button
                    type="button"
                    onClick={() => jumpToSection(row.sectionId)}
                    className={cn(
                      'flex w-full min-h-[36px] items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-xs hover:bg-[#F8FAFC]',
                      currentIndex >= row.firstMatchIndex &&
                        (matchesBySection.find((n) => n.firstMatchIndex > row.firstMatchIndex)
                          ?.firstMatchIndex ?? totalMatches) > currentIndex &&
                        'bg-[#E8F1FF] font-semibold text-[#185ABD]'
                    )}
                  >
                    <span className="min-w-0 truncate font-medium">{row.title}</span>
                    <span className="shrink-0 tabular-nums text-[#64748B]">{row.count}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
