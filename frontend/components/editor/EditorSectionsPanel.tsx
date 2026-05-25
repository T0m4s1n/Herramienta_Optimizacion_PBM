'use client'

import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { motion } from 'framer-motion'
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { computeSectionContentStats, type SectionContentStat } from '@/lib/editor/documentSectionReadiness'
import type { ProjectSection } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'

const PANEL_MODE_KEY = 'wordy_sections_panel_mode_v1'

type PanelMode = 'compact' | 'expanded'

type EditorSectionsPanelProps = {
  sections: ProjectSection[]
  /** Si se omite, se usa el conteo de `section.body` (puede quedar en 0 con SuperDoc). */
  sectionContentStats?: SectionContentStat[]
  activeSectionId: string | null
  onSelectSection: (id: string) => void
  onReorderSections?: (ordered: ProjectSection[]) => void
  onAddSection?: (afterId: string | null) => void
  onDeleteSection?: (id: string) => void
  onRegenerateSection?: (id: string) => void
}

function readPanelMode(): PanelMode {
  if (typeof window === 'undefined') return 'compact'
  try {
    const v = localStorage.getItem(PANEL_MODE_KEY)
    return v === 'expanded' ? 'expanded' : 'compact'
  } catch {
    return 'compact'
  }
}

function SortableSectionRow({
  section,
  stats,
  active,
  expanded,
  onSelect,
  onDelete,
  onAddBelow,
  onRegenerate,
}: {
  section: ProjectSection
  stats: { wordCount: number; state: string }
  active: boolean
  expanded: boolean
  onSelect: () => void
  onDelete: () => void
  onAddBelow: () => void
  onRegenerate: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
  })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const preview = (section.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn('group relative', isDragging && 'z-10 opacity-90')}
      data-section-list-id={section.id}
    >
      <div
        className={cn(
          'flex items-start gap-1 rounded-lg border-l-[3px] transition-colors',
          active
            ? 'border-l-[#185ABD] bg-[#E8F1FF] ring-1 ring-[#185ABD]/15'
            : 'border-l-transparent hover:bg-[#F8FAFC]'
        )}
      >
        <button
          type="button"
          className="mt-2 shrink-0 cursor-grab touch-manipulation p-1 text-[#94A3B8] active:cursor-grabbing"
          aria-label="Reordenar apartado"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-3.5 w-3.5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={onSelect}
          className="min-w-0 flex-1 px-1 py-2 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                'truncate text-xs',
                active ? 'font-semibold text-[#185ABD]' : 'text-[#334155]'
              )}
            >
              {section.title || 'Sin título'}
            </span>
            <span className="shrink-0 rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] tabular-nums text-[#64748B]">
              {stats.wordCount.toLocaleString('es-CO')}
            </span>
          </div>
          {stats.state === 'empty' && (
            <span className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
              Sin contenido
            </span>
          )}
          {expanded && preview && (
            <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-[#64748B]">{preview}</p>
          )}
        </button>
        <div className="flex shrink-0 flex-col gap-0.5 pr-1 pt-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onAddBelow()
            }}
            className="rounded p-1 text-[#64748B] hover:bg-white hover:text-[#185ABD]"
            aria-label="Insertar apartado debajo"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onRegenerate()
            }}
            className="rounded p-1 text-[#64748B] hover:bg-white hover:text-[#185ABD]"
            aria-label="Regenerar con IA"
          >
            <Sparkles className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
            className="rounded p-1 text-[#64748B] hover:bg-white hover:text-red-600"
            aria-label="Eliminar apartado"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </li>
  )
}

export function EditorSectionsPanel({
  sections,
  sectionContentStats,
  activeSectionId,
  onSelectSection,
  onReorderSections,
  onAddSection,
  onDeleteSection,
  onRegenerateSection,
}: EditorSectionsPanelProps) {
  const [mode, setMode] = useState<PanelMode>(readPanelMode)
  const [query, setQuery] = useState('')
  const listRef = useRef<HTMLUListElement>(null)

  const toggleMode = () => {
    setMode((m) => {
      const next: PanelMode = m === 'compact' ? 'expanded' : 'compact'
      try {
        localStorage.setItem(PANEL_MODE_KEY, next)
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const statsById = useMemo(() => {
    const m = new Map<string, { wordCount: number; state: string }>()
    const source = sectionContentStats ?? computeSectionContentStats(sections)
    for (const s of source) {
      m.set(s.sectionId, { wordCount: s.wordCount, state: s.state })
    }
    return m
  }, [sections, sectionContentStats])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sections
    return sections.filter((s) => (s.title ?? '').toLowerCase().includes(q))
  }, [sections, query])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event
      if (!over || active.id === over.id || !onReorderSections) return
      const oldIndex = sections.findIndex((s) => s.id === active.id)
      const newIndex = sections.findIndex((s) => s.id === over.id)
      if (oldIndex < 0 || newIndex < 0) return
      onReorderSections(arrayMove(sections, oldIndex, newIndex))
    },
    [sections, onReorderSections]
  )

  useEffect(() => {
    if (!activeSectionId || !listRef.current) return
    const row = listRef.current.querySelector(`[data-section-list-id="${activeSectionId}"]`)
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeSectionId])

  const handleDelete = (id: string) => {
    if (!onDeleteSection) return
    const title = sections.find((s) => s.id === id)?.title ?? 'este apartado'
    if (window.confirm(`¿Eliminar "${title}"?`)) onDeleteSection(id)
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="border-b border-[#E8EDEF] bg-white px-3 py-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
            Apartados ({sections.length})
          </p>
          <button
            type="button"
            onClick={toggleMode}
            className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-[#64748B] hover:bg-[#F8FAFC]"
            aria-label={mode === 'compact' ? 'Modo expandido' : 'Modo compacto'}
          >
            {mode === 'compact' ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>{mode === 'compact' ? 'Expandir' : 'Compacto'}</span>
          </button>
        </div>
        {sections.length > 8 && (
          <label className="relative mt-2 block">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar apartado…"
              className="w-full rounded-md border border-[#E8EDEF] py-1.5 pl-7 pr-2 text-xs outline-none focus:border-[#185ABD]/40"
            />
          </label>
        )}
      </motion.div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={filtered.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <ul ref={listRef} className="flex-1 space-y-1 overflow-y-auto p-2">
            {filtered.map((s) => (
              <SortableSectionRow
                key={s.id}
                section={s}
                stats={statsById.get(s.id) ?? { wordCount: 0, state: 'empty' }}
                active={activeSectionId === s.id}
                expanded={mode === 'expanded'}
                onSelect={() => onSelectSection(s.id)}
                onDelete={() => handleDelete(s.id)}
                onAddBelow={() => onAddSection?.(s.id)}
                onRegenerate={() => onRegenerateSection?.(s.id)}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      {onAddSection && (
        <div className="border-t border-[#E8EDEF] p-2">
          <button
            type="button"
            onClick={() => onAddSection(null)}
            className="flex w-full min-h-[32px] items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] px-3 py-2 text-xs font-medium text-[#475569] hover:border-[#185ABD]/40 hover:bg-[#F8FAFC] hover:text-[#185ABD]"
          >
            <Plus className="h-3.5 w-3.5" />
            Añadir apartado
          </button>
        </div>
      )}
    </div>
  )
}
