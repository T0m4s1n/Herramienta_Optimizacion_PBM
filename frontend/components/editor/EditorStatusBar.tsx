'use client'

import { ChevronDown, Globe, Hash, Maximize2, Minus, PenLine, Plus } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'

import type { AuthorInput } from '@/lib/editor/authorInputs'
import type { ProjectSection } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'

type EditorStatusBarProps = {
  sections: ProjectSection[]
  activeSectionId: string | null
  currentPage: number
  totalPages: number
  wordCount: number
  languageLabel?: string
  zoomPercent: number
  fitToWidth: boolean
  onJumpToSection: (sectionId: string) => void
  onZoomChange: (percent: number) => void
  onZoomStep: (delta: number) => void
  onToggleFit: () => void
  compact?: boolean
  /** «✍️ Tu aporte» blocks the author still has to complete. */
  authorInputs?: AuthorInput[]
  onJumpToAuthorInput?: (index: number) => void
}

function AuthorInputsMenu({
  items,
  onJump,
  compact,
}: {
  items: AuthorInput[]
  onJump: (index: number) => void
  compact: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex min-h-[26px] items-center gap-1 rounded-full bg-[#FFF4CE] px-2 font-semibold text-[#7A5B00] hover:bg-[#FCE9A8]"
        title="Partes que solo tú puedes completar"
      >
        <PenLine className="h-3 w-3" aria-hidden />
        {compact ? items.length : `${items.length} ${items.length === 1 ? 'aporte pendiente' : 'aportes pendientes'}`}
      </button>
      {open && (
        <div className="absolute bottom-full left-0 z-[300] mb-2 w-[340px] max-w-[90vw] overflow-hidden rounded-lg border border-[#E1DFDD] bg-white shadow-xl">
          <p className="border-b border-[#EDEBE9] px-3 py-2 text-[11px] leading-snug text-[#605E5C]">
            La IA dejó estos espacios para lo que solo tú sabes. Complétalos y borra el bloque.
          </p>
          <ul className="max-h-[300px] overflow-y-auto py-1">
            {items.map((item, i) => (
              <li key={`${item.sectionId}-${i}`}>
                <button
                  type="button"
                  onClick={() => {
                    onJump(i)
                    setOpen(false)
                  }}
                  className="block w-full px-3 py-2 text-left hover:bg-[#F3F2F1]"
                >
                  <span className="block truncate text-[12px] font-semibold text-[#323130]">{item.label}</span>
                  <span className="line-clamp-2 block text-[11px] text-[#605E5C]">{item.instruction}</span>
                  <span className="mt-0.5 block truncate text-[10px] text-[#A19F9D]">{item.sectionTitle}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

type MenuPosition = {
  left: number
  width: number
  maxHeight: number
  top?: number
  bottom?: number
}

function SectionMenuPortal({
  open,
  anchorRef,
  sections,
  activeSectionId,
  onSelect,
  onClose,
}: {
  open: boolean
  anchorRef: RefObject<HTMLButtonElement | null>
  sections: ProjectSection[]
  activeSectionId: string | null
  onSelect: (sectionId: string) => void
  onClose: () => void
}) {
  const menuRef = useRef<HTMLUListElement>(null)
  const [pos, setPos] = useState<MenuPosition>({
    left: 0,
    width: 224,
    maxHeight: 192,
    bottom: 8,
  })

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return
    const rect = anchorRef.current.getBoundingClientRect()
    const width = Math.max(224, rect.width)
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    const maxH = 192
    const spaceAbove = rect.top - 8
    const spaceBelow = window.innerHeight - rect.bottom - 8
    const openUp = spaceAbove >= spaceBelow

    if (openUp) {
      setPos({
        left,
        width,
        maxHeight: Math.min(maxH, spaceAbove),
        bottom: window.innerHeight - rect.top + 4,
      })
    } else {
      setPos({
        left,
        width,
        maxHeight: Math.min(maxH, spaceBelow),
        top: rect.bottom + 4,
      })
    }
  }, [open, anchorRef, sections.length])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node
      if (anchorRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, anchorRef])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <ul
      ref={menuRef}
      role="listbox"
      className="fixed z-[200] overflow-y-auto rounded-md border border-[#E5E7EB] bg-white py-1 shadow-lg"
      style={{
        left: pos.left,
        width: pos.width,
        maxHeight: pos.maxHeight,
        ...(pos.top != null ? { top: pos.top } : { bottom: pos.bottom }),
      }}
    >
      {sections.map((s) => (
        <li key={s.id} role="option" aria-selected={s.id === activeSectionId}>
          <button
            type="button"
            className={cn(
              'w-full px-3 py-2 text-left text-xs hover:bg-[#F8FAFC]',
              s.id === activeSectionId && 'bg-[#E8F1FF] font-semibold text-[#185ABD]'
            )}
            onClick={() => onSelect(s.id)}
          >
            {s.title || 'Untitled'}
          </button>
        </li>
      ))}
    </ul>,
    document.body
  )
}

export function EditorStatusBar({
  sections,
  activeSectionId,
  currentPage,
  totalPages,
  wordCount,
  languageLabel = 'Español',
  zoomPercent,
  fitToWidth,
  onJumpToSection,
  onZoomChange,
  onZoomStep,
  onToggleFit,
  compact = false,
  authorInputs = [],
  onJumpToAuthorInput,
}: EditorStatusBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const closeMenu = useCallback(() => setMenuOpen(false), [])

  const activeTitle =
    sections.find((s) => s.id === activeSectionId)?.title?.trim() || 'Sin apartado'

  const handleSelectSection = useCallback(
    (sectionId: string) => {
      onJumpToSection(sectionId)
      setMenuOpen(false)
    },
    [onJumpToSection]
  )

  const wordsFormatted = new Intl.NumberFormat('es-CO').format(wordCount)

  return (
    <div
      className={cn(
        'editor-status-bar z-40 flex w-full min-w-0 shrink-0 items-center gap-2 overflow-visible rounded-none border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-1 text-xs text-[#475569] shadow-none dark:bg-slate-900/95',
        compact ? 'min-h-[32px] justify-between' : 'min-h-[28px] flex-wrap'
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-visible">
        <div className="relative shrink-0">
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className={cn(
              'flex min-h-[32px] items-center gap-1 rounded px-1.5 py-1 hover:bg-white/80',
              compact ? 'max-w-[min(140px,36vw)]' : 'max-w-[200px]'
            )}
            aria-expanded={menuOpen}
            aria-haspopup="listbox"
            aria-label={`Apartado actual: ${activeTitle}. Elegir apartado`}
          >
            <span className="truncate font-medium text-[#334155]">
              {compact ? activeTitle : `Apartado: ${activeTitle}`}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </button>
          <SectionMenuPortal
            open={menuOpen}
            anchorRef={triggerRef}
            sections={sections}
            activeSectionId={activeSectionId}
            onSelect={handleSelectSection}
            onClose={closeMenu}
          />
        </div>
        <span className="text-[#CBD5E1]" aria-hidden>
          ·
        </span>
        <span className="shrink-0 tabular-nums">
          Página {currentPage} de {totalPages}
        </span>
        <span className="text-[#CBD5E1]" aria-hidden>
          ·
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
          <Hash className="h-3 w-3 opacity-50" aria-hidden />
          {wordsFormatted} palabras
        </span>
        {authorInputs.length > 0 && onJumpToAuthorInput && (
          <>
            <span className="text-[#CBD5E1]" aria-hidden>
              ·
            </span>
            <AuthorInputsMenu items={authorInputs} onJump={onJumpToAuthorInput} compact={compact} />
          </>
        )}
        {!compact && (
          <>
            <span className="hidden text-[#CBD5E1] sm:inline" aria-hidden>
              ·
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <Globe className="h-3 w-3 opacity-50" aria-hidden />
              {languageLabel}
            </span>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onZoomStep(-10)}
          className="flex h-8 w-8 items-center justify-center rounded hover:bg-white/80"
          aria-label="Reducir zoom"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <input
          type="range"
          min={50}
          max={200}
          step={10}
          value={zoomPercent}
          onChange={(e) => onZoomChange(Number(e.target.value))}
          className="h-1 w-20 accent-[#185ABD] sm:w-24"
          role="slider"
          aria-valuemin={50}
          aria-valuemax={200}
          aria-valuenow={zoomPercent}
          aria-label="Zoom del documento"
        />
        <button
          type="button"
          onClick={() => onZoomStep(10)}
          className="flex h-8 w-8 items-center justify-center rounded hover:bg-white/80"
          aria-label="Aumentar zoom"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <span className="w-10 text-right tabular-nums text-[#64748B]">{zoomPercent}%</span>
        {!compact && (
          <button
            type="button"
            onClick={onToggleFit}
            className={cn(
              'ml-1 flex min-h-[32px] items-center gap-1 rounded px-2 py-1 hover:bg-white/80',
              fitToWidth && 'bg-[#E8F1FF] text-[#185ABD]'
            )}
            aria-pressed={fitToWidth}
            aria-label="Ajustar página al ancho"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Ajustar</span>
          </button>
        )}
      </div>
    </div>
  )
}
