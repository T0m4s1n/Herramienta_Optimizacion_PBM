'use client'

import { Reorder, useDragControls } from 'framer-motion'
import { GripVertical, Plus, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

export type SectionDraft = {
  id: string
  title: string
  minParagraphs: number
}

export const MIN_PARAGRAPHS = 1
export const MAX_PARAGRAPHS = 12

export function newDraftSection(seed = '', minParagraphs = 3): SectionDraft {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `sec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  return {
    id,
    title: seed,
    minParagraphs: Math.max(MIN_PARAGRAPHS, Math.min(MAX_PARAGRAPHS, Math.floor(minParagraphs))),
  }
}

function SectionDraftRow({
  row,
  index,
  canRemove,
  onTitleChange,
  onParagraphsChange,
  onRemove,
}: {
  row: SectionDraft
  index: number
  canRemove: boolean
  onTitleChange: (id: string, title: string) => void
  onParagraphsChange: (id: string, value: number) => void
  onRemove: (id: string) => void
}) {
  const dragControls = useDragControls()

  return (
    <Reorder.Item
      value={row}
      dragListener={false}
      dragControls={dragControls}
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      whileDrag={{
        scale: 1.02,
        zIndex: 20,
        boxShadow: '0 18px 44px -12px rgba(15, 23, 42, 0.22)',
        borderRadius: 12,
      }}
      className={cn(
        'relative grid gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-[auto_1fr_auto_auto]'
      )}
    >
      <button
        type="button"
        className="flex touch-none items-start justify-center rounded-md pt-6 text-slate-400 hover:bg-slate-200/50 hover:text-slate-600 sm:pt-7"
        aria-label="Arrastrar para reordenar"
        title="Arrastrar para reordenar"
        onPointerDown={(e) => dragControls.start(e)}
      >
        <GripVertical className="h-5 w-5 shrink-0" strokeWidth={2} />
      </button>
      <div>
        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Sección {index + 1}
        </label>
        <input
          value={row.title}
          onChange={(e) => onTitleChange(row.id, e.target.value)}
          placeholder="Ej. Marco teórico"
          className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-primary/40 focus:outline-none"
        />
      </div>

      <div className="sm:w-[190px]">
        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Mín. párrafos</label>
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onParagraphsChange(row.id, row.minParagraphs - 1)}
            className="rounded-md border border-slate-200 bg-white p-2 text-slate-500 hover:text-slate-700"
            aria-label="Reducir mínimo de párrafos"
          >
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="number"
            min={MIN_PARAGRAPHS}
            max={MAX_PARAGRAPHS}
            value={row.minParagraphs}
            onChange={(e) => onParagraphsChange(row.id, Number(e.target.value))}
            className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-center text-sm text-slate-800 focus:border-primary/40 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onParagraphsChange(row.id, row.minParagraphs + 1)}
            className="rounded-md border border-slate-200 bg-white p-2 text-slate-500 hover:text-slate-700"
            aria-label="Aumentar mínimo de párrafos"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex items-end justify-end sm:justify-start">
        <button
          type="button"
          onClick={() => onRemove(row.id)}
          disabled={!canRemove}
          className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Quitar
        </button>
      </div>
    </Reorder.Item>
  )
}

type PlannedSectionsEditorProps = {
  sections: SectionDraft[]
  onChange: (next: SectionDraft[]) => void
  className?: string
}

export function PlannedSectionsEditor({ sections, onChange, className }: PlannedSectionsEditorProps) {
  const updateTitle = (id: string, nextTitle: string) => {
    onChange(sections.map((row) => (row.id === id ? { ...row, title: nextTitle } : row)))
  }

  const updateParagraphs = (id: string, value: number) => {
    const parsed = Number.isFinite(value) ? value : 3
    const bounded = Math.max(MIN_PARAGRAPHS, Math.min(MAX_PARAGRAPHS, Math.floor(parsed)))
    onChange(sections.map((row) => (row.id === id ? { ...row, minParagraphs: bounded } : row)))
  }

  const removeRow = (id: string) => {
    if (sections.length <= 1) return
    onChange(sections.filter((row) => row.id !== id))
  }

  const addRow = () => {
    onChange([...sections, newDraftSection('Nueva sección', 3)])
  }

  return (
    <div className={className}>
      <Reorder.Group axis="y" values={sections} onReorder={onChange} className="flex flex-col gap-3">
        {sections.map((row, idx) => (
          <SectionDraftRow
            key={row.id}
            row={row}
            index={idx}
            canRemove={sections.length > 1}
            onTitleChange={updateTitle}
            onParagraphsChange={updateParagraphs}
            onRemove={removeRow}
          />
        ))}
      </Reorder.Group>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <p className="text-xs text-slate-500">
          Rango permitido: {MIN_PARAGRAPHS} a {MAX_PARAGRAPHS} párrafos por sección.
        </p>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Agregar sección
        </button>
      </div>
    </div>
  )
}
