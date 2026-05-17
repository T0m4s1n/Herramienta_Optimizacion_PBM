'use client'

import Link from 'next/link'
import { Check, ChevronDown, ChevronLeft, CircleDot, Columns2, Loader2 } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'

import { WORD_TEMPLATE_CARDS } from '@/components/WordTemplatePicker'
import type { ProjectStatus } from '@/lib/projectTypes'
import { PAPER_SIZES, type PaperSizeId } from '@/lib/editor/paperSizes'
import { cn } from '@/lib/utils'

const STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: 'Borrador',
  review: 'En revisión',
  ready: 'Listo',
}

const MENU_LABELS = ['Archivo', 'Editar', 'Ver', 'Insertar', 'Formato', 'Herramientas', 'Tabla', 'Ayuda'] as const

type EditorWorkspaceHeaderProps = {
  name: string
  onNameChange: (value: string) => void
  onNameBlur: () => void
  templateId: string
  status: ProjectStatus
  onStatusChange: (status: ProjectStatus) => void
  paperSize: PaperSizeId
  saveState: 'idle' | 'saving' | 'saved' | 'error'
  exportState: 'idle' | 'working' | 'error'
  onExportWord: () => void
}

export function EditorWorkspaceHeader({
  name,
  onNameChange,
  onNameBlur,
  templateId,
  status,
  onStatusChange,
  paperSize,
  saveState,
  exportState,
  onExportWord,
}: EditorWorkspaceHeaderProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [designOpen, setDesignOpen] = useState(false)

  const templateName = WORD_TEMPLATE_CARDS.find((c) => c.id === templateId)?.name ?? 'Plantilla'
  const paper = PAPER_SIZES[paperSize]

  return (
    <header className="sticky top-0 z-40 flex h-11 shrink-0 items-center gap-1.5 border-b border-[#E5E7EB] bg-gradient-to-r from-[#FAFBFC] via-[#F5F7FA] to-[#EFF3F8] px-2 shadow-[0_1px_0_rgba(15,23,42,0.04),0_6px_20px_-18px_rgba(24,90,189,0.45)] backdrop-blur sm:h-12 sm:gap-2 sm:px-3">
      <Link
        href="/proyectos"
        className="rounded-md p-1.5 text-[#475569] transition hover:bg-white hover:text-[#0F172A]"
        title="Volver a proyectos"
      >
        <ChevronLeft className="h-4 w-4" />
      </Link>

      <input
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        onBlur={onNameBlur}
        placeholder="Nombre del proyecto"
        className="min-w-0 flex-1 truncate border-0 bg-transparent text-sm font-semibold text-[#0F172A] outline-none placeholder:text-[#94A3B8] sm:text-[15px]"
      />

      <span aria-hidden className="hidden h-5 w-px shrink-0 bg-[#CBD5E1]/50 xl:block" />

      <div data-menubar-root className="hidden items-center gap-0 xl:flex">
        {MENU_LABELS.map((label, index) => {
          const alignRight = index >= MENU_LABELS.length - 3
          const menuId = label.toLowerCase()
          return (
            <div key={label} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((cur) => (cur === menuId ? null : menuId))}
                className={cn(
                  'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                  openMenu === menuId
                    ? 'bg-white text-[#185ABD] shadow-sm ring-1 ring-[#185ABD]/15'
                    : 'text-[#64748B] hover:bg-white/80 hover:text-[#0F172A]'
                )}
              >
                {label}
              </button>
              <AnimatePresence>
                {openMenu === menuId && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.14 }}
                    className={cn(
                      'absolute top-[calc(100%+4px)] z-50 w-[220px] rounded-lg border border-[#E5E7EB] bg-white p-1 shadow-xl',
                      alignRight ? 'right-0' : 'left-0'
                    )}
                  >
                    {label === 'Archivo' ? (
                      <>
                        <button
                          type="button"
                          className="flex w-full rounded-md px-2 py-1.5 text-left text-xs text-[#334155] hover:bg-[#F1F5F9]"
                          onClick={() => {
                            setOpenMenu(null)
                            onExportWord()
                          }}
                        >
                          Exportar Word…
                        </button>
                        <p className="px-2 py-1 text-[10px] text-[#94A3B8]">Más opciones próximamente</p>
                      </>
                    ) : (
                      <p className="px-2 py-1.5 text-[10px] text-[#94A3B8]">Próximamente</p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )
        })}
      </div>

      <span aria-hidden className="hidden h-5 w-px shrink-0 bg-[#CBD5E1]/50 lg:block" />

      <div className="hidden items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-0.5 text-[10.5px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0] lg:flex">
        <CircleDot className="h-3 w-3 text-[#185ABD]" />
        <span className="max-w-[120px] truncate">{templateName}</span>
      </div>

      <div className="relative shrink-0">
        <select
          value={status}
          onChange={(e) => onStatusChange(e.target.value as ProjectStatus)}
          className={cn(
            'appearance-none rounded-full border-0 px-2.5 py-0.5 pr-6 text-[10.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-offset-1',
            status === 'draft' && 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
            status === 'review' && 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
            status === 'ready' && 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
          )}
        >
          <option value="draft">{STATUS_LABEL.draft}</option>
          <option value="review">{STATUS_LABEL.review}</option>
          <option value="ready">{STATUS_LABEL.ready}</option>
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 opacity-60"
          aria-hidden
        />
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => setDesignOpen((v) => !v)}
          className={cn(
            'flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[10.5px] font-semibold transition-colors',
            designOpen
              ? 'border-[#185ABD]/40 bg-[#EFF6FF] text-[#185ABD]'
              : 'text-[#475569] hover:bg-[#F8FAFC]'
          )}
        >
          <Columns2 className="h-3 w-3" />
          <span className="hidden sm:inline">Diseño</span>
          <ChevronDown className="h-3 w-3" />
        </button>
        <AnimatePresence>
          {designOpen && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              className="absolute right-0 top-[calc(100%+4px)] z-50 w-[280px] rounded-lg border border-[#E5E7EB] bg-white p-3 shadow-xl"
            >
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
                Tamaño de página
              </p>
              <p className="text-xs text-[#334155]">{paper.label}</p>
              <p className="mt-3 mb-1.5 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">Vista</p>
              <p className="text-xs text-[#334155]">Diseño de impresión</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        {saveState === 'saving' && (
          <span className="flex items-center gap-1 text-[10.5px] text-[#64748B]">
            <Loader2 className="h-3 w-3 animate-spin" />
            Guardando…
          </span>
        )}
        {saveState === 'saved' && (
          <span className="flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700">
            <Check className="h-3.5 w-3.5" />
            Listo
          </span>
        )}
        {saveState === 'error' && (
          <span className="text-[10.5px] font-semibold text-red-600">Error al guardar</span>
        )}
        <button
          type="button"
          disabled={exportState === 'working'}
          onClick={onExportWord}
          className="hidden rounded-md bg-[#185ABD] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-[#124a9c] disabled:opacity-50 sm:inline-flex"
        >
          {exportState === 'working' ? 'Exportando…' : 'Word'}
        </button>
      </div>
    </header>
  )
}
