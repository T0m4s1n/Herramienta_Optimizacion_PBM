'use client'

import Link from 'next/link'
import Image from 'next/image'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  CircleDot,
  Columns2,
  Download,
  FileCode,
  FileDown,
  FileText,
  Keyboard,
  Loader2,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { PublicToolbarItemId } from 'superdoc/headless-toolbar'
import { useSuperDocDocument, useSuperDocToolbar, useSuperDocUI } from 'superdoc/ui/react'

import { useEditorSearchCommands } from '@/lib/editor/EditorSearchContext'
import { WORD_TEMPLATE_CARDS } from '@/components/WordTemplatePicker'
import type { ProjectStatus } from '@/lib/projectTypes'
import { PAPER_SIZES, type PaperSizeId } from '@/lib/editor/paperSizes'
import { cn } from '@/lib/utils'

const STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: 'Borrador',
  review: 'En revisión',
  ready: 'Listo',
}

const MENU_ITEMS = [
  { id: 'file', label: 'Archivo' },
  { id: 'edit', label: 'Editar' },
  { id: 'view', label: 'Ver' },
  { id: 'insert', label: 'Insertar' },
  { id: 'format', label: 'Formato' },
  { id: 'tools', label: 'Herramientas' },
  { id: 'table', label: 'Tabla' },
  { id: 'help', label: 'Ayuda' },
] as const

// ─── Types ────────────────────────────────────────────────────────────────────

type MenuEntry =
  | { kind: 'item'; label: string; shortcut?: string; disabled?: boolean; active?: boolean; onClick: () => void }
  | { kind: 'sep' }
  | { kind: 'header'; text: string }

// ─── Keyboard shortcuts modal ─────────────────────────────────────────────────

const SHORTCUT_GROUPS: { title: string; items: { label: string; keys: string[] }[] }[] = [
  {
    title: 'Edición',
    items: [
      { label: 'Deshacer', keys: ['Ctrl', 'Z'] },
      { label: 'Rehacer', keys: ['Ctrl', 'Y'] },
      { label: 'Negrita', keys: ['Ctrl', 'B'] },
      { label: 'Cursiva', keys: ['Ctrl', 'I'] },
      { label: 'Subrayado', keys: ['Ctrl', 'U'] },
      { label: 'Seleccionar todo', keys: ['Ctrl', 'A'] },
    ],
  },
  {
    title: 'Archivo',
    items: [
      { label: 'Guardar', keys: ['Ctrl', 'S'] },
      { label: 'Exportar Word', keys: ['Ctrl', 'Shift', 'E'] },
    ],
  },
  {
    title: 'Navegación',
    items: [
      { label: 'Buscar', keys: ['Ctrl', 'F'] },
      { label: 'Reemplazar', keys: ['Ctrl', 'H'] },
    ],
  },
]

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded border border-[#D1D1D1] bg-[#F5F5F5] px-1 font-mono text-[10px] text-[#323130] shadow-[0_1px_0_#C8C8C8]">
      {children}
    </kbd>
  )
}

function KeyboardShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Atajos de teclado"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/30 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 w-full max-w-lg rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[#185ABD]" />
                <h2 className="text-sm font-semibold text-[#0F172A]">Atajos de teclado</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-1 text-[#94A3B8] transition hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title}>
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
                    {group.title}
                  </p>
                  <ul className="space-y-2">
                    {group.items.map((item) => (
                      <li key={item.label} className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[#334155]">{item.label}</span>
                        <span className="flex items-center gap-0.5">
                          {item.keys.map((k, i) => (
                            <span key={k} className="flex items-center gap-0.5">
                              {i > 0 && <span className="text-[10px] text-[#94A3B8]">+</span>}
                              <Kbd>{k}</Kbd>
                            </span>
                          ))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

// ─── Menu dropdown renderer ───────────────────────────────────────────────────

function MenuPanel({ entries }: { entries: MenuEntry[] }) {
  return (
    <>
      {entries.map((entry, i) => {
        if (entry.kind === 'sep') {
          return <div key={i} role="separator" className="my-0.5 h-px bg-[#F1F5F9]" />
        }
        if (entry.kind === 'header') {
          return (
            <p key={i} className="px-2 pt-1.5 pb-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#94A3B8]">
              {entry.text}
            </p>
          )
        }
        return (
          <button
            key={i}
            type="button"
            disabled={entry.disabled}
            onClick={entry.onClick}
            className={cn(
              'flex w-full items-center justify-between gap-4 rounded px-2 py-1.5 text-left text-xs transition-colors',
              'disabled:pointer-events-none disabled:opacity-40',
              entry.active
                ? 'bg-[#EFF6FF] text-[#185ABD]'
                : 'text-[#334155] hover:bg-[#F1F5F9]'
            )}
          >
            <span>{entry.label}</span>
            {entry.shortcut && (
              <span className="shrink-0 text-[10px] text-[#94A3B8]">{entry.shortcut}</span>
            )}
          </button>
        )
      })}
    </>
  )
}

// ─── Export dropdown ──────────────────────────────────────────────────────────

type ExportDropdownProps = {
  exportState: 'idle' | 'working' | 'error'
  onExportWord: () => void
  onExportWordLocal: () => void
  onExportMarkdown: () => void
  onExportHtml: () => void
}

function ExportDropdown({
  exportState,
  onExportWord,
  onExportWordLocal,
  onExportMarkdown,
  onExportHtml,
}: ExportDropdownProps) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPD = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPD, true)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPD, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const items: { label: string; sub?: string; icon: ReactNode; onClick: () => void }[] = [
    {
      label: 'Word',
      sub: '.docx',
      icon: <FileDown className="h-3.5 w-3.5 shrink-0 text-[#185ABD]" />,
      onClick: () => { setOpen(false); onExportWord() },
    },
    {
      label: 'Markdown',
      sub: '.md',
      icon: <FileText className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />,
      onClick: () => { setOpen(false); onExportMarkdown() },
    },
    {
      label: 'HTML',
      sub: '.html',
      icon: <FileCode className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />,
      onClick: () => { setOpen(false); onExportHtml() },
    },
    {
      label: 'PDF',
      sub: 'imprimir',
      icon: <Printer className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />,
      onClick: () => { setOpen(false); window.print() },
    },
  ]

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <div className="flex rounded-md overflow-hidden shadow-sm">
        <button
          type="button"
          disabled={exportState === 'working'}
          onClick={() => { setOpen(false); onExportWord() }}
          className="hidden rounded-l-md bg-[#185ABD] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-[#124a9c] disabled:opacity-50 sm:inline-flex"
        >
          {exportState === 'working' ? 'Exportando…' : 'Exportar'}
        </button>
        <button
          type="button"
          disabled={exportState === 'working'}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'hidden items-center justify-center rounded-r-md border-l border-white/20 bg-[#185ABD] px-1.5 py-1 text-white hover:bg-[#124a9c] disabled:opacity-50 sm:inline-flex',
            open && 'bg-[#124a9c]'
          )}
          aria-label="Opciones de exportación"
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.12 }}
            className="absolute right-0 top-[calc(100%+4px)] z-50 w-[200px] rounded-lg border border-[#E5E7EB] bg-white p-1 shadow-xl"
          >
            <p className="px-2 pt-1.5 pb-1 text-[9.5px] font-bold uppercase tracking-wide text-[#94A3B8]">
              Formato
            </p>
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-xs text-[#334155] transition-colors hover:bg-[#F1F5F9]"
              >
                {item.icon}
                <span>{item.label}</span>
                {item.sub && <span className="ml-auto text-[10px] text-[#94A3B8]">{item.sub}</span>}
              </button>
            ))}
            <div className="my-1 h-px bg-[#F1F5F9]" />
            <button
              type="button"
              onClick={() => { setOpen(false); onExportWordLocal() }}
              className="flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-xs text-[#334155] transition-colors hover:bg-[#F1F5F9]"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
              <span>Descargar copia local</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Main header ──────────────────────────────────────────────────────────────

export type EditorWorkspaceHeaderProps = {
  name: string
  onNameChange: (value: string) => void
  onNameBlur: () => void
  templateId: string
  status: ProjectStatus
  onStatusChange: (status: ProjectStatus) => void
  paperSize: PaperSizeId
  saveState: 'idle' | 'saving' | 'saved' | 'error'
  saveErrorMessage?: string | null
  exportState: 'idle' | 'working' | 'error'
  onSave: () => void
  onRetrySave: () => void
  onExportWord: () => void
  onExportWordLocal: () => void
  onExportMarkdown: () => void
  onExportHtml: () => void
  /** Inside the unified sticky chrome block (title + menu + ribbon). */
  embeddedInChrome?: boolean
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
  saveErrorMessage,
  exportState,
  onSave,
  onRetrySave,
  onExportWord,
  onExportWordLocal,
  onExportMarkdown,
  onExportHtml,
  embeddedInChrome = false,
}: EditorWorkspaceHeaderProps) {
  const ui = useSuperDocUI()
  const doc = useSuperDocDocument()
  const toolbar = useSuperDocToolbar()
  const searchCommands = useEditorSearchCommands()

  const execute = useCallback(
    (id: PublicToolbarItemId, payload?: unknown) => {
      if (!ui) return false
      return ui.toolbar.execute(id, payload as never)
    },
    [ui]
  )

  const ready = !!(ui && doc.ready)
  const cmd = toolbar.commands ?? {}
  const zoomVal = Math.round((cmd.zoom?.value as number | undefined) ?? 100)

  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [designOpen, setDesignOpen] = useState(false)
  const menubarRef = useRef<HTMLDivElement>(null)
  const designRef = useRef<HTMLDivElement>(null)

  // Close menubar dropdowns on outside click / escape
  useEffect(() => {
    if (!openMenu) return
    const onPD = (e: MouseEvent) => {
      if (!menubarRef.current?.contains(e.target as Node)) setOpenMenu(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null)
    }
    document.addEventListener('pointerdown', onPD, true)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPD, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [openMenu])

  // Close design dropdown on outside click
  useEffect(() => {
    if (!designOpen) return
    const onPD = (e: MouseEvent) => {
      if (!designRef.current?.contains(e.target as Node)) setDesignOpen(false)
    }
    document.addEventListener('pointerdown', onPD, true)
    return () => document.removeEventListener('pointerdown', onPD, true)
  }, [designOpen])

  const templateName = WORD_TEMPLATE_CARDS.find((c) => c.id === templateId)?.name ?? 'Plantilla'
  const paper = PAPER_SIZES[paperSize]

  // ── Menu definitions ────────────────────────────────────────────────────────

  const menus: Record<string, MenuEntry[]> = {
    file: [
      {
        kind: 'item',
        label: 'Guardar',
        shortcut: 'Ctrl+S',
        onClick: () => { setOpenMenu(null); onSave() },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Exportar Word (.docx)',
        shortcut: 'Ctrl+Shift+E',
        onClick: () => { setOpenMenu(null); onExportWord() },
      },
      {
        kind: 'item',
        label: 'Exportar Markdown (.md)',
        onClick: () => { setOpenMenu(null); onExportMarkdown() },
      },
      {
        kind: 'item',
        label: 'Exportar HTML (.html)',
        onClick: () => { setOpenMenu(null); onExportHtml() },
      },
      {
        kind: 'item',
        label: 'Exportar PDF',
        onClick: () => { setOpenMenu(null); window.print() },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Descargar copia local',
        onClick: () => { setOpenMenu(null); onExportWordLocal() },
      },
    ],
    edit: [
      {
        kind: 'item',
        label: 'Deshacer',
        shortcut: 'Ctrl+Z',
        disabled: !ready || !!cmd.undo?.disabled,
        onClick: () => { execute('undo'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Rehacer',
        shortcut: 'Ctrl+Y',
        disabled: !ready || !!cmd.redo?.disabled,
        onClick: () => { execute('redo'); setOpenMenu(null) },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Buscar',
        shortcut: 'Ctrl+F',
        onClick: () => { setOpenMenu(null); searchCommands?.openSearch({ focusInput: true }) },
      },
      {
        kind: 'item',
        label: 'Buscar y reemplazar',
        shortcut: 'Ctrl+H',
        onClick: () => { setOpenMenu(null); searchCommands?.openSearch({ showReplace: true, focusInput: true }) },
      },
    ],
    view: [
      {
        kind: 'item',
        label: 'Acercar zoom',
        shortcut: '+',
        disabled: !ready,
        onClick: () => { execute('zoom', Math.min(200, zoomVal + 10)); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Alejar zoom',
        shortcut: '−',
        disabled: !ready,
        onClick: () => { execute('zoom', Math.max(50, zoomVal - 10)); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Zoom 100%',
        disabled: !ready,
        onClick: () => { execute('zoom', 100); setOpenMenu(null) },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Marcas de formato',
        active: !!cmd['formatting-marks']?.active,
        disabled: !ready || !!cmd['formatting-marks']?.disabled,
        onClick: () => { execute('formatting-marks'); setOpenMenu(null) },
      },
    ],
    insert: [
      {
        kind: 'item',
        label: 'Imagen',
        disabled: !ready || !!cmd.image?.disabled,
        onClick: () => { execute('image'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Enlace',
        disabled: !ready || !!cmd.link?.disabled,
        onClick: () => {
          setOpenMenu(null)
          if (typeof window !== 'undefined') {
            const href = window.prompt('URL del enlace', 'https://')
            if (href !== null) {
              const t = href.trim()
              execute('link', { href: t.length ? t : null })
            }
          }
        },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Tabla (3×3)',
        disabled: !ready || !!cmd['table-insert']?.disabled,
        onClick: () => { execute('table-insert', { rows: 3, cols: 3 }); setOpenMenu(null) },
      },
    ],
    format: [
      {
        kind: 'item',
        label: 'Negrita',
        shortcut: 'Ctrl+B',
        active: !!cmd.bold?.active,
        disabled: !ready || !!cmd.bold?.disabled,
        onClick: () => { execute('bold'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Cursiva',
        shortcut: 'Ctrl+I',
        active: !!cmd.italic?.active,
        disabled: !ready || !!cmd.italic?.disabled,
        onClick: () => { execute('italic'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Subrayado',
        shortcut: 'Ctrl+U',
        active: !!cmd.underline?.active,
        disabled: !ready || !!cmd.underline?.disabled,
        onClick: () => { execute('underline'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Tachado',
        active: !!cmd.strikethrough?.active,
        disabled: !ready || !!cmd.strikethrough?.disabled,
        onClick: () => { execute('strikethrough'); setOpenMenu(null) },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Borrar formato',
        disabled: !ready || !!cmd['clear-formatting']?.disabled,
        onClick: () => { execute('clear-formatting'); setOpenMenu(null) },
      },
    ],
    tools: [
      {
        kind: 'item',
        label: 'Buscar y reemplazar',
        shortcut: 'Ctrl+H',
        onClick: () => { setOpenMenu(null); searchCommands?.openSearch({ showReplace: true, focusInput: true }) },
      },
    ],
    table: [
      {
        kind: 'item',
        label: 'Insertar tabla (3×3)',
        disabled: !ready || !!cmd['table-insert']?.disabled,
        onClick: () => { execute('table-insert', { rows: 3, cols: 3 }); setOpenMenu(null) },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Fila arriba',
        disabled: !ready || !!cmd['table-add-row-before']?.disabled,
        onClick: () => { execute('table-add-row-before'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Fila abajo',
        disabled: !ready || !!cmd['table-add-row-after']?.disabled,
        onClick: () => { execute('table-add-row-after'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Columna izquierda',
        disabled: !ready || !!cmd['table-add-column-before']?.disabled,
        onClick: () => { execute('table-add-column-before'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Columna derecha',
        disabled: !ready || !!cmd['table-add-column-after']?.disabled,
        onClick: () => { execute('table-add-column-after'); setOpenMenu(null) },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Eliminar fila',
        disabled: !ready || !!cmd['table-delete-row']?.disabled,
        onClick: () => { execute('table-delete-row'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Eliminar columna',
        disabled: !ready || !!cmd['table-delete-column']?.disabled,
        onClick: () => { execute('table-delete-column'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Eliminar tabla',
        disabled: !ready || !!cmd['table-delete']?.disabled,
        onClick: () => { execute('table-delete'); setOpenMenu(null) },
      },
      { kind: 'sep' },
      {
        kind: 'item',
        label: 'Combinar celdas',
        disabled: !ready || !!cmd['table-merge-cells']?.disabled,
        onClick: () => { execute('table-merge-cells'); setOpenMenu(null) },
      },
      {
        kind: 'item',
        label: 'Dividir celda',
        disabled: !ready || !!cmd['table-split-cell']?.disabled,
        onClick: () => { execute('table-split-cell'); setOpenMenu(null) },
      },
    ],
    help: [
      {
        kind: 'item',
        label: 'Atajos de teclado',
        shortcut: '?',
        onClick: () => { setOpenMenu(null); setShortcutsOpen(true) },
      },
    ],
  }

  return (
    <>
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <header
        className={cn(
          'flex shrink-0 flex-col',
          embeddedInChrome
            ? 'bg-transparent'
            : 'sticky top-0 z-[45] border-b border-[#E5E7EB] bg-white/95 shadow-[0_1px_0_rgba(15,23,42,0.04),0_6px_20px_-18px_rgba(24,90,189,0.45)] backdrop-blur'
        )}
      >
        <div className="flex h-11 items-center gap-1.5 px-2 sm:h-12 sm:gap-2 sm:px-3">
        <Link
          href="/projects"
          className="rounded-md p-1.5 text-[#475569] transition hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          title="Volver a proyectos"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <Image
          src="/wordy-logo.png"
          alt="Logo Wordy"
          width={20}
          height={20}
          className="h-5 w-5 shrink-0 object-contain"
          priority
        />

        <input
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onBlur={onNameBlur}
          placeholder="Nombre del proyecto"
          className="min-w-0 flex-1 truncate border-0 bg-transparent text-sm font-semibold text-[#0F172A] outline-none placeholder:text-[#94A3B8] sm:text-[15px]"
        />

        <span aria-hidden className="hidden h-5 w-px shrink-0 bg-[#CBD5E1]/50 lg:block" />

        {/* Template badge */}
        <div className="hidden items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-0.5 text-[10.5px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0] lg:flex">
          <CircleDot className="h-3 w-3 text-[#185ABD]" />
          <span className="max-w-[120px] truncate">{templateName}</span>
        </div>

        {/* Status dropdown */}
        <div className="relative shrink-0">
          <select
            value={status}
            onChange={(e) => onStatusChange(e.target.value as ProjectStatus)}
            className={cn(
              'appearance-none rounded-full border-0 px-2.5 py-0.5 pr-6 text-[10.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-offset-1',
              status === 'draft' && 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
              status === 'review' && 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
              status === 'ready' && 'bg-blue-50 text-blue-800 ring-1 ring-blue-200'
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

        {/* Design dropdown */}
        <div ref={designRef} className="relative">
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
                className="absolute right-0 top-[calc(100%+4px)] z-50 w-[240px] rounded-lg border border-[#E5E7EB] bg-white p-3 shadow-xl"
              >
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
                  Tamaño de página
                </p>
                <p className="text-xs text-[#334155]">{paper.label}</p>
                <p className="mt-3 mb-1.5 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
                  Zoom actual
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => execute('zoom', Math.max(50, zoomVal - 10))}
                    className="rounded border border-[#E2E8F0] px-2 py-0.5 text-xs text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="min-w-[2.5rem] text-center text-xs font-semibold text-[#334155]">
                    {zoomVal}%
                  </span>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => execute('zoom', Math.min(200, zoomVal + 10))}
                    className="rounded border border-[#E2E8F0] px-2 py-0.5 text-xs text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => execute('zoom', 100)}
                    className="ml-auto rounded border border-[#E2E8F0] px-2 py-0.5 text-[10.5px] text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
                  >
                    100%
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Save state + export */}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {saveState === 'saving' && (
            <span className="flex items-center gap-1 text-[10.5px] text-[#64748B]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Guardando…
            </span>
          )}
          {saveState === 'saved' && (
            <span className="flex items-center gap-1 text-[10.5px] font-semibold text-blue-700">
              <Check className="h-3.5 w-3.5" />
              Guardado
            </span>
          )}
          {saveState === 'error' && (
            <div className="flex items-center gap-1.5">
              <span className="hidden text-[10.5px] font-semibold text-red-600 sm:inline" title={saveErrorMessage ?? ''}>
                Error al guardar
              </span>
              <button
                type="button"
                onClick={onRetrySave}
                title="Reintentar guardado"
                className="flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-100"
              >
                <RefreshCw className="h-2.5 w-2.5" />
                Reintentar
              </button>
              <button
                type="button"
                onClick={onExportWordLocal}
                title="Descargar copia local del documento"
                className="flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <Download className="h-2.5 w-2.5" />
                Descargar
              </button>
            </div>
          )}

          <ExportDropdown
            exportState={exportState}
            onExportWord={onExportWord}
            onExportWordLocal={onExportWordLocal}
            onExportMarkdown={onExportMarkdown}
            onExportHtml={onExportHtml}
          />
        </div>
        </div>

        {/* File…Help menu row (aligned with the format ribbon). */}
        <div
          ref={menubarRef}
          data-menubar-root
          className="hidden min-h-[34px] w-full items-center gap-0 border-t border-[#E8ECF0] bg-[#FAFBFC] px-2 sm:px-3 xl:flex"
        >
          {MENU_ITEMS.map(({ id: menuId, label }, index) => {
            const alignRight = index >= MENU_ITEMS.length - 3
            const entries = menus[menuId] ?? []
            return (
              <div key={menuId} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((cur) => (cur === menuId ? null : menuId))}
                  className={cn(
                    'rounded-none px-2.5 py-1.5 text-[11px] font-medium transition-colors',
                    openMenu === menuId
                      ? 'bg-white text-[#185ABD] shadow-[inset_0_-2px_0_0_#185ABD]'
                      : 'text-[#64748B] hover:bg-white/70 hover:text-[#0F172A]'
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
                        'absolute top-[calc(100%+2px)] z-50 min-w-[220px] rounded-lg border border-[#E5E7EB] bg-white p-1 shadow-xl',
                        alignRight ? 'right-0' : 'left-0'
                      )}
                    >
                      {entries.length > 0 ? (
                        <MenuPanel entries={entries} />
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
      </header>
    </>
  )
}
