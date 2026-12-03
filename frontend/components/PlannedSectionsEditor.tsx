'use client'

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { AnimatePresence, Reorder, motion, useDragControls } from 'framer-motion'
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2, Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export type SectionDraft = {
  id: string
  title: string
  minParagraphs: number
}

export const MIN_PARAGRAPHS = 1
export const MAX_PARAGRAPHS = 12

/** Rough estimates used only for the live preview / summary. */
const WORDS_PER_PARAGRAPH = 110
const PAGE_CAPACITY = 40 // layout units per page
const HEADING_UNITS = 3
const PARAGRAPH_UNITS = 4

const COMMON_SECTIONS = [
  'Introducción',
  'Objetivos',
  'Marco teórico',
  'Metodología',
  'Resultados',
  'Discusión',
  'Conclusiones',
  'Recomendaciones',
  'Referencias',
  'Anexos',
]

function sectionTitleKey(title: string): string {
  return title.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
}

function isBibliographyKey(key: string): boolean {
  return key.includes('bibliograf') || key === 'referencias' || key === 'references'
}

/** Bibliography and annexes close the document. */
function isBackMatterTitle(title: string): boolean {
  const key = sectionTitleKey(title)
  return isBibliographyKey(key) || key.startsWith('anexo')
}

/** Usual academic order; a section added later is placed among these, not after «Conclusiones». */
const SECTION_ORDER: Array<[RegExp, number]> = [
  [/^introduccion/, 1],
  [/^(planteamiento|problema|pregunta)/, 2],
  [/^justificacion/, 3],
  [/^objetivo/, 4],
  [/^(antecedentes|estado del arte|marco)/, 5],
  [/^(metodologia|metodo|diseno metodologico)/, 6],
  [/^(resultados|analisis)/, 7],
  [/^discusion/, 8],
  [/^conclusion/, 9],
  [/^recomendacion/, 10],
]

function sectionRank(title: string): number | null {
  const key = sectionTitleKey(title).replace(/^(\d+(\.\d+)*\.?|[ivxlc]+\.)\s+/, '')
  if (isBackMatterTitle(title)) return 99
  for (const [re, rank] of SECTION_ORDER) if (re.test(key)) return rank
  return null
}

function clampParagraphs(value: number): number {
  const parsed = Number.isFinite(value) ? value : 3
  return Math.max(MIN_PARAGRAPHS, Math.min(MAX_PARAGRAPHS, Math.floor(parsed)))
}

function lengthLabel(n: number): string {
  if (n <= 2) return 'Breve'
  if (n <= 5) return 'Media'
  if (n <= 8) return 'Extensa'
  return 'Muy extensa'
}

export function newDraftSection(seed = '', minParagraphs = 3): SectionDraft {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `sec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  return { id, title: seed, minParagraphs: clampParagraphs(minParagraphs) }
}

/* ------------------------------------------------------------------------- */
/* Paragraph meter: click a bar to set the minimum number of paragraphs.      */
/* ------------------------------------------------------------------------- */

function ParagraphMeter({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? value

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault()
      onChange(value + 1)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault()
      onChange(value - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      onChange(MIN_PARAGRAPHS)
    } else if (e.key === 'End') {
      e.preventDefault()
      onChange(MAX_PARAGRAPHS)
    }
  }

  return (
    <div className="flex items-center gap-3">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Mínimo de párrafos"
        aria-valuemin={MIN_PARAGRAPHS}
        aria-valuemax={MAX_PARAGRAPHS}
        aria-valuenow={value}
        aria-valuetext={`${value} párrafos (${lengthLabel(value)})`}
        onKeyDown={onKeyDown}
        onMouseLeave={() => setHover(null)}
        className="flex h-7 items-end gap-[3px] rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-[#185ABD]/40"
      >
        {Array.from({ length: MAX_PARAGRAPHS }, (_, i) => {
          const n = i + 1
          const filled = n <= shown
          return (
            <button
              key={n}
              type="button"
              tabIndex={-1}
              aria-hidden
              onMouseEnter={() => setHover(n)}
              onPointerDown={(e) => {
                // Apply on pointerdown: a click can get lost while the row re-renders on activation.
                e.preventDefault()
                onChange(n)
              }}
              className="group/bar -mx-[1px] flex h-full items-end px-[1px] py-0.5"
            >
              <span
                className={cn(
                  'block w-[5px] rounded-[2px] transition-all duration-150',
                  filled
                    ? hover !== null
                      ? 'bg-[#185ABD]/60'
                      : 'bg-[#185ABD]'
                    : 'bg-[#E1DFDD] group-hover/bar:bg-[#C8C6C4]'
                )}
                style={{ height: `${10 + (i % 3) * 3}px` }}
              />
            </button>
          )
        })}
      </div>
      <div className="w-[112px] whitespace-nowrap leading-tight">
        <p className="text-[13px] font-semibold tabular-nums text-[#323130]">
          {shown} {shown === 1 ? 'párrafo' : 'párrafos'}
        </p>
        <p className="text-[11px] text-[#605E5C]">
          {lengthLabel(shown)} · ~{shown * WORDS_PER_PARAGRAPH} pal.
        </p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------------- */
/* Outline row                                                                */
/* ------------------------------------------------------------------------- */

type RowProps = {
  row: SectionDraft
  index: number
  total: number
  active: boolean
  registerInput: (id: string, el: HTMLInputElement | null) => void
  onActivate: (id: string | null) => void
  onTitleChange: (id: string, title: string) => void
  onParagraphsChange: (id: string, value: number) => void
  onMove: (id: string, delta: -1 | 1) => void
  onDuplicate: (id: string) => void
  onInsertAfter: (id: string) => void
  onRemove: (id: string) => void
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        'rounded-md p-1.5 text-[#605E5C] transition hover:bg-[#F3F2F1] disabled:pointer-events-none disabled:opacity-30',
        danger ? 'hover:text-[#A4262C]' : 'hover:text-[#323130]'
      )}
    >
      {children}
    </button>
  )
}

function OutlineRow({
  row,
  index,
  total,
  active,
  registerInput,
  onActivate,
  onTitleChange,
  onParagraphsChange,
  onMove,
  onDuplicate,
  onInsertAfter,
  onRemove,
}: RowProps) {
  const dragControls = useDragControls()
  const isEmpty = !row.title.trim()

  const onTitleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      onInsertAfter(row.id)
    } else if (e.key === 'Backspace' && row.title === '' && total > 1) {
      e.preventDefault()
      onRemove(row.id)
    } else if (e.altKey && e.key === 'ArrowUp') {
      e.preventDefault()
      onMove(row.id, -1)
    } else if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault()
      onMove(row.id, 1)
    }
  }

  return (
    <Reorder.Item
      value={row}
      dragListener={false}
      dragControls={dragControls}
      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      whileDrag={{ scale: 1.015, zIndex: 20, boxShadow: '0 16px 40px -14px rgba(50,49,48,0.28)' }}
      onFocusCapture={() => onActivate(row.id)}
      onMouseEnter={() => onActivate(row.id)}
      className="group relative list-none"
    >
      <div
        className={cn(
          // Wraps the meter and actions to a second line when the title would get narrower than ~15rem (laptops).
          'relative flex flex-col gap-3 rounded-lg border bg-white py-3 pl-2 pr-3 transition-colors sm:flex-row sm:flex-wrap sm:items-center sm:gap-y-1',
          active ? 'border-[#185ABD]/35 bg-[#F5F8FD]' : 'border-transparent hover:border-[#E1DFDD]'
        )}
      >
        {/* left accent */}
        <span
          aria-hidden
          className={cn(
            'absolute inset-y-2 left-0 w-[3px] rounded-full transition-colors',
            active ? 'bg-[#185ABD]' : 'bg-transparent'
          )}
        />

        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:basis-[15rem]">
          <button
            type="button"
            className="flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-[#A19F9D] opacity-60 transition hover:bg-[#F3F2F1] hover:text-[#323130] group-hover:opacity-100 active:cursor-grabbing"
            aria-label={`Arrastrar sección ${index + 1}`}
            title="Arrastrar para reordenar"
            onPointerDown={(e) => dragControls.start(e)}
          >
            <GripVertical className="h-4 w-4" />
          </button>

          <span
            className={cn(
              'w-7 shrink-0 text-right font-serif text-lg tabular-nums transition-colors',
              active ? 'text-[#185ABD]' : 'text-[#A19F9D]'
            )}
          >
            {index + 1}.
          </span>

          <div className="min-w-0 flex-1">
            <input
              ref={(el) => registerInput(row.id, el)}
              value={row.title}
              onChange={(e) => onTitleChange(row.id, e.target.value)}
              onKeyDown={onTitleKeyDown}
              placeholder="Título de la sección"
              aria-label={`Título de la sección ${index + 1}`}
              className={cn(
                'w-full truncate border-b border-transparent bg-transparent px-1 py-1 font-serif text-[17px] text-[#323130] outline-none transition-colors placeholder:text-[#A19F9D] hover:border-[#E1DFDD] focus:border-[#185ABD]',
                isEmpty && 'border-[#F1BBBC] hover:border-[#F1BBBC]'
              )}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pl-8 sm:ml-auto sm:justify-end sm:pl-0">
          <ParagraphMeter value={row.minParagraphs} onChange={(n) => onParagraphsChange(row.id, n)} />

          <div className="flex items-center opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            <IconButton label="Subir (Alt + ↑)" onClick={() => onMove(row.id, -1)} disabled={index === 0}>
              <ArrowUp className="h-4 w-4" />
            </IconButton>
            <IconButton label="Bajar (Alt + ↓)" onClick={() => onMove(row.id, 1)} disabled={index === total - 1}>
              <ArrowDown className="h-4 w-4" />
            </IconButton>
            <span className="hidden sm:contents">
              <IconButton label="Duplicar" onClick={() => onDuplicate(row.id)}>
                <Copy className="h-4 w-4" />
              </IconButton>
            </span>
            <IconButton label="Quitar sección" onClick={() => onRemove(row.id)} disabled={total <= 1} danger>
              <Trash2 className="h-4 w-4" />
            </IconButton>
          </div>
        </div>
      </div>

      {/* Insert-between affordance */}
      <div className="pointer-events-none absolute inset-x-0 -bottom-[9px] z-10 flex h-[18px] items-center opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
        <span className="ml-14 h-px flex-1 bg-[#185ABD]/30" />
        <button
          type="button"
          onClick={() => onInsertAfter(row.id)}
          aria-label={`Insertar sección después de la ${index + 1}`}
          title="Insertar sección aquí"
          className="mx-1 flex h-[18px] w-[18px] items-center justify-center rounded-full border border-[#185ABD]/40 bg-white text-[#185ABD] shadow-sm hover:bg-[#185ABD] hover:text-white"
        >
          <Plus className="h-3 w-3" strokeWidth={2.5} />
        </button>
        <span className="mr-3 h-px flex-1 bg-[#185ABD]/30" />
      </div>
    </Reorder.Item>
  )
}

/* ------------------------------------------------------------------------- */
/* Live miniature preview of the document shape                               */
/* ------------------------------------------------------------------------- */

type PreviewBlock =
  | { kind: 'heading'; id: string; number: number; title: string }
  | { kind: 'paragraph'; id: string; key: string; seed: number }

function paginate(sections: SectionDraft[]): PreviewBlock[][] {
  const pages: PreviewBlock[][] = [[]]
  let used = 0
  const push = (block: PreviewBlock, units: number) => {
    if (used + units > PAGE_CAPACITY && pages[pages.length - 1].length > 0) {
      pages.push([])
      used = 0
    }
    pages[pages.length - 1].push(block)
    used += units
  }
  sections.forEach((s, i) => {
    // Keep a heading together with at least its first paragraph.
    if (used + HEADING_UNITS + PARAGRAPH_UNITS > PAGE_CAPACITY && pages[pages.length - 1].length > 0) {
      pages.push([])
      used = 0
    }
    push({ kind: 'heading', id: s.id, number: i + 1, title: s.title }, HEADING_UNITS)
    for (let p = 0; p < s.minParagraphs; p++) {
      push({ kind: 'paragraph', id: s.id, key: `${s.id}-${p}`, seed: i * 7 + p }, PARAGRAPH_UNITS)
    }
  })
  return pages
}

function DocumentPreview({
  sections,
  activeId,
  onPick,
}: {
  sections: SectionDraft[]
  activeId: string | null
  onPick: (id: string) => void
}) {
  const pages = useMemo(() => paginate(sections), [sections])

  return (
    <div className="flex max-h-[520px] flex-col items-center gap-4 overflow-y-auto rounded-lg bg-[#F3F2F1] px-4 py-5 [scrollbar-width:thin]">
      {pages.map((page, pi) => (
        <div key={pi} className="relative w-full max-w-[220px]">
          <div className="aspect-[1/1.414] w-full overflow-hidden rounded-[3px] bg-white px-[11%] py-[10%] shadow-[0_1px_3px_rgba(0,0,0,0.12),0_4px_14px_-6px_rgba(0,0,0,0.12)]">
            <div className="flex flex-col gap-[5px]">
              {page.map((block) => {
                const isActive = block.id === activeId
                if (block.kind === 'heading') {
                  return (
                    <button
                      key={`h-${block.id}`}
                      type="button"
                      onClick={() => onPick(block.id)}
                      className={cn(
                        '-mx-1 mt-[3px] truncate rounded-sm px-1 text-left font-serif text-[8.5px] font-bold leading-tight transition-colors',
                        isActive ? 'bg-[#185ABD]/10 text-[#185ABD]' : 'text-[#323130] hover:text-[#185ABD]'
                      )}
                    >
                      {block.number}. {block.title.trim() || 'Sin título'}
                    </button>
                  )
                }
                const lastWidth = 35 + ((block.seed * 37) % 50)
                return (
                  <div key={block.key} className="flex flex-col gap-[2.5px]" aria-hidden>
                    {[100, 100, lastWidth].map((w, li) => (
                      <span
                        key={li}
                        className={cn(
                          'block h-[2.5px] rounded-full transition-colors',
                          isActive ? 'bg-[#185ABD]/35' : 'bg-[#D2D0CE]'
                        )}
                        style={{ width: `${w}%` }}
                      />
                    ))}
                  </div>
                )
              })}
            </div>
          </div>
          <p className="mt-1.5 text-center text-[10px] font-medium tabular-nums text-[#605E5C]">
            Página {pi + 1}
          </p>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------------- */
/* Main editor                                                                */
/* ------------------------------------------------------------------------- */

type PlannedSectionsEditorProps = {
  sections: SectionDraft[]
  onChange: (next: SectionDraft[]) => void
  className?: string
}

export function PlannedSectionsEditor({ sections, onChange, className }: PlannedSectionsEditorProps) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const [lastRemoved, setLastRemoved] = useState<{ row: SectionDraft; index: number } | null>(null)
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const pendingFocus = useRef<{ id: string; select: boolean } | null>(null)

  // Focus a row's title after it has been rendered (insert / remove / pick).
  useEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    const el = inputs.current.get(target.id)
    if (!el) return
    pendingFocus.current = null
    el.focus()
    if (target.select) el.select()
    else el.setSelectionRange(el.value.length, el.value.length)
  })

  // Auto-hide the undo banner.
  useEffect(() => {
    if (!lastRemoved) return
    const t = window.setTimeout(() => setLastRemoved(null), 6000)
    return () => window.clearTimeout(t)
  }, [lastRemoved])

  const registerInput = (id: string, el: HTMLInputElement | null) => {
    if (el) inputs.current.set(id, el)
    else inputs.current.delete(id)
  }

  const focusRow = (id: string, select = false) => {
    pendingFocus.current = { id, select }
    const el = inputs.current.get(id)
    if (el) {
      pendingFocus.current = null
      el.focus()
      if (select) el.select()
    }
  }

  const update = (id: string, patch: Partial<SectionDraft>) =>
    onChange(sections.map((row) => (row.id === id ? { ...row, ...patch } : row)))

  const insertAt = (index: number, row: SectionDraft) => {
    const next = [...sections]
    next.splice(index, 0, row)
    onChange(next)
    pendingFocus.current = { id: row.id, select: true }
  }

  const insertAfter = (id: string) => {
    const idx = sections.findIndex((r) => r.id === id)
    insertAt(idx + 1, newDraftSection('', 3))
  }

  const duplicate = (id: string) => {
    const idx = sections.findIndex((r) => r.id === id)
    const src = sections[idx]
    insertAt(idx + 1, newDraftSection(`${src.title} (copia)`, src.minParagraphs))
  }

  const move = (id: string, delta: -1 | 1) => {
    const idx = sections.findIndex((r) => r.id === id)
    const to = idx + delta
    if (idx < 0 || to < 0 || to >= sections.length) return
    const next = [...sections]
    const [item] = next.splice(idx, 1)
    next.splice(to, 0, item)
    onChange(next)
    pendingFocus.current = { id, select: false }
  }

  const remove = (id: string) => {
    if (sections.length <= 1) return
    const idx = sections.findIndex((r) => r.id === id)
    const row = sections[idx]
    onChange(sections.filter((r) => r.id !== id))
    if (row.title.trim()) setLastRemoved({ row, index: idx })
    const neighbour = sections[idx - 1] ?? sections[idx + 1]
    if (neighbour) pendingFocus.current = { id: neighbour.id, select: false }
  }

  const undoRemove = () => {
    if (!lastRemoved) return
    const next = [...sections]
    next.splice(Math.min(lastRemoved.index, next.length), 0, lastRemoved.row)
    onChange(next)
    setLastRemoved(null)
  }

  const addSection = (title = '') => {
    // Follow the template's casing (thesis titles are all caps).
    const titled = sections.filter((s) => /\p{L}/u.test(s.title))
    const allCaps = titled.length > 0 && titled.every((s) => s.title === s.title.toLocaleUpperCase('es'))
    const row = newDraftSection(allCaps ? title.toLocaleUpperCase('es') : title, 3)
    // New body sections go before the trailing bibliography/annexes, not after them.
    let at = sections.length
    if (!isBackMatterTitle(title)) {
      while (at > 0 && isBackMatterTitle(sections[at - 1].title)) at -= 1
    }
    // A known section (e.g. «Marco teórico») goes before the first one that comes later in the
    // usual order (e.g. «Metodología» or «Conclusiones»), instead of at the end of the body.
    const rank = sectionRank(title)
    if (rank !== null && rank < 99) {
      const later = sections.findIndex((s) => {
        const r = sectionRank(s.title)
        return r !== null && r > rank
      })
      if (later >= 0 && later < at) at = later
    }
    const next = [...sections]
    next.splice(at, 0, row)
    onChange(next)
    pendingFocus.current = { id: row.id, select: !title }
  }

  // Compare without accents/case so «INTRODUCCIÓN» hides the «Introducción» suggestion.
  const present = new Set(sections.map((s) => sectionTitleKey(s.title)))
  if ([...present].some(isBibliographyKey)) present.add(sectionTitleKey('Referencias'))
  const suggestions = COMMON_SECTIONS.filter((s) => !present.has(sectionTitleKey(s))).slice(0, 6)

  const totalParagraphs = sections.reduce((acc, s) => acc + s.minParagraphs, 0)
  const totalWords = totalParagraphs * WORDS_PER_PARAGRAPH
  const pageCount = useMemo(() => paginate(sections).length, [sections])
  const emptyCount = sections.filter((s) => !s.title.trim()).length

  return (
    <div className={cn('grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]', className)}>
      {/* Outline */}
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[#E1DFDD] pb-3">
          <h3 className="text-sm font-semibold text-[#323130]">Índice del documento</h3>
          <p className="text-xs tabular-nums text-[#605E5C]">
            {sections.length} {sections.length === 1 ? 'sección' : 'secciones'} · {totalParagraphs} párrafos · ~
            {totalWords.toLocaleString('es')} palabras · ~{pageCount} {pageCount === 1 ? 'página' : 'páginas'}
          </p>
        </div>

        <Reorder.Group axis="y" values={sections} onReorder={onChange} className="flex flex-col gap-1">
          <AnimatePresence initial={false}>
            {sections.map((row, idx) => (
              <OutlineRow
                key={row.id}
                row={row}
                index={idx}
                total={sections.length}
                active={row.id === activeId}
                registerInput={registerInput}
                onActivate={setActiveId}
                onTitleChange={(id, title) => update(id, { title })}
                onParagraphsChange={(id, n) => update(id, { minParagraphs: clampParagraphs(n) })}
                onMove={move}
                onDuplicate={duplicate}
                onInsertAfter={insertAfter}
                onRemove={remove}
              />
            ))}
          </AnimatePresence>
        </Reorder.Group>

        <AnimatePresence>
          {lastRemoved && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="mt-2 flex items-center justify-between gap-3 rounded-md bg-[#323130] px-3 py-2 text-xs text-white"
              role="status"
            >
              <span className="truncate">
                Se quitó «{lastRemoved.row.title}».
              </span>
              <button
                type="button"
                onClick={undoRemove}
                className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#9CC3F5] hover:text-white"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Deshacer
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => addSection()}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#C8C6C4] py-2.5 text-sm font-semibold text-[#605E5C] transition hover:border-[#185ABD] hover:bg-[#F5F8FD] hover:text-[#185ABD]"
        >
          <Plus className="h-4 w-4" />
          Agregar sección
        </button>

        {suggestions.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#605E5C]">Sugerencias:</span>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => addSection(s)}
                className="inline-flex items-center gap-1 rounded-full border border-[#E1DFDD] bg-white px-2.5 py-1 text-xs text-[#323130] transition hover:border-[#185ABD]/50 hover:text-[#185ABD]"
              >
                <Plus className="h-3 w-3" />
                {s}
              </button>
            ))}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#605E5C]">
          <p>
            <kbd className="rounded border border-[#E1DFDD] bg-[#FAF9F8] px-1 font-sans">Enter</kbd> nueva sección ·{' '}
            <kbd className="rounded border border-[#E1DFDD] bg-[#FAF9F8] px-1 font-sans">Alt</kbd>+
            <kbd className="rounded border border-[#E1DFDD] bg-[#FAF9F8] px-1 font-sans">↑↓</kbd> mover · haz clic en
            las barras para fijar la extensión ({MIN_PARAGRAPHS}–{MAX_PARAGRAPHS} párrafos).
          </p>
          {emptyCount > 0 && (
            <p className="font-semibold text-[#A4262C]">
              {emptyCount === 1 ? 'Hay 1 sección sin título' : `Hay ${emptyCount} secciones sin título`}
            </p>
          )}
        </div>
      </div>

      {/* Preview */}
      <aside className="hidden lg:block">
        <div className="sticky top-24">
          <h3 className="mb-3 border-b border-[#E1DFDD] pb-3 text-sm font-semibold text-[#323130]">
            Vista previa
          </h3>
          <DocumentPreview
            sections={sections}
            activeId={activeId}
            onPick={(id) => {
              setActiveId(id)
              focusRow(id)
            }}
          />
          <p className="mt-2 text-[11px] leading-snug text-[#605E5C]">
            Estimación orientativa: la IA usará esta estructura como mínimo al redactar.
          </p>
        </div>
      </aside>
    </div>
  )
}
