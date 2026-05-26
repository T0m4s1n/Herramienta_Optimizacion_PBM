'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowBigDown,
  ArrowBigLeft,
  ArrowBigRight,
  ArrowBigUp,
  Bold,
  Columns2,
  Highlighter,
  ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Pilcrow,
  Redo2,
  Rows3,
  Strikethrough,
  Table2,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react'
import type { PublicToolbarItemId } from 'superdoc/headless-toolbar'
import { useSuperDocDocument, useSuperDocToolbar, useSuperDocUI } from 'superdoc/ui/react'

import { EditorRibbonColorPicker, normalizeRibbonHex } from '@/components/editor/EditorRibbonColorPicker'
import { cn } from '@/lib/utils'

const FONT_CHOICES = [
  'Aptos',
  'Aptos Display',
  'Arial',
  'Calibri',
  'Cambria',
  'Georgia',
  'Times New Roman',
  'Verdana',
] as const

const FONT_SIZES = ['8', '9', '10', '11', '12', '14', '16', '18', '20', '22', '24', '28', '32', '36'] as const

const ZOOM_LEVELS = [50, 75, 90, 100, 110, 125, 150, 175, 200] as const

const LINE_HEIGHTS = [1, 1.15, 1.25, 1.5, 1.75, 2, 2.5] as const

function toHexColor(raw: string | null | undefined, fallback: string): string {
  if (!raw || raw === 'transparent') return fallback
  const x = normalizeRibbonHex(raw.trim())
  if (/^#[0-9a-f]{6}$/.test(x)) return x
  return fallback
}

function RibbonDivider() {
  return <div className="mx-1.5 h-6 w-px shrink-0 bg-[#E0E0E0]" aria-hidden />
}

const TABLE_PICK_ROWS = 10
const TABLE_PICK_COLS = 10

type IconBtnProps = {
  label: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}

function IconBtn({ label, pressed, disabled, onClick, children }: IconBtnProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#323130] transition-colors',
        'hover:bg-black/[0.06] disabled:pointer-events-none disabled:opacity-35',
        pressed && 'bg-black/[0.08] text-[#185ABD]'
      )}
    >
      {children}
    </button>
  )
}

function TableRibbonGroup({
  ready,
  cmd,
  execute,
}: {
  ready: boolean
  cmd: { [id: string]: { disabled?: boolean } | undefined }
  execute: (id: PublicToolbarItemId, payload?: unknown) => boolean
}) {
  const tableInsert = cmd['table-insert']
  const [panelOpen, setPanelOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [hoverR, setHoverR] = useState(3)
  const [hoverC, setHoverC] = useState(3)

  useEffect(() => {
    if (!panelOpen) return
    const onDocPointerDown = (e: MouseEvent | PointerEvent) => {
      const el = wrapRef.current
      if (!el) return
      if (e.target instanceof Node && el.contains(e.target)) return
      setPanelOpen(false)
    }
    document.addEventListener('pointerdown', onDocPointerDown, true)
    return () => document.removeEventListener('pointerdown', onDocPointerDown, true)
  }, [panelOpen])

  useEffect(() => {
    if (!panelOpen) return
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanelOpen(false)
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [panelOpen])

  const confirmInsert = (rows: number, cols: number) => {
    const r = Math.min(TABLE_PICK_ROWS, Math.max(1, rows))
    const c = Math.min(TABLE_PICK_COLS, Math.max(1, cols))
    if (!tableInsert?.disabled && execute('table-insert', { rows: r, cols: c })) setPanelOpen(false)
  }

  const inTableOps: Array<{ id: PublicToolbarItemId; label: string; icon: LucideIcon }> = [
    { id: 'table-delete', label: 'Eliminar tabla', icon: Trash2 },
    { id: 'table-delete-row', label: 'Eliminar fila', icon: Rows3 },
    { id: 'table-delete-column', label: 'Eliminar columna', icon: Columns2 },
    { id: 'table-add-row-before', label: 'Fila arriba', icon: ArrowBigUp },
    { id: 'table-add-row-after', label: 'Fila abajo', icon: ArrowBigDown },
    { id: 'table-add-column-before', label: 'Columna izquierda', icon: ArrowBigLeft },
    { id: 'table-add-column-after', label: 'Columna derecha', icon: ArrowBigRight },
    { id: 'table-merge-cells', label: 'Combinar celdas', icon: TableCellsMerge },
    { id: 'table-split-cell', label: 'Dividir celda', icon: TableCellsSplit },
  ]

  return (
    <div ref={wrapRef} className="relative flex shrink-0 items-center gap-0.5">
      <IconBtn
        label="Insertar tabla (elegir tamaño)"
        disabled={!ready || tableInsert?.disabled}
        pressed={panelOpen}
        onClick={() => setPanelOpen((o) => !o)}
      >
        <Table2 className="h-4 w-4" strokeWidth={1.75} />
      </IconBtn>

      {panelOpen && (
        <div
          role="presentation"
          className="absolute left-0 top-full z-50 mt-1 w-[280px] rounded-lg border border-[#D1D1D1] bg-white p-2.5 text-xs text-[#323130] shadow-lg"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <p className="mb-2 font-semibold tracking-tight">Insertar tabla</p>
          <p className="mb-2 text-[11px] leading-snug text-[#605E5C]">
            Pasa por la cuadrícula y haz clic donde quieras (máximo {TABLE_PICK_ROWS}×{TABLE_PICK_COLS}), como en Word.
          </p>

          <div
            role="grid"
            aria-label="Tamaño de tabla"
            className="inline-grid gap-px rounded border border-black/15 bg-black/30 p-px"
            style={{
              gridTemplateColumns: `repeat(${TABLE_PICK_COLS}, minmax(0, 1fr))`,
            }}
            onMouseLeave={() => {
              setHoverR(3)
              setHoverC(3)
            }}
          >
            {Array.from({ length: TABLE_PICK_ROWS }, (_, ri) =>
              Array.from({ length: TABLE_PICK_COLS }, (_, ci) => {
                const selected = ci < hoverC && ri < hoverR
                const r = ri + 1
                const c = ci + 1
                return (
                  <button
                    key={`${r}_${c}`}
                    type="button"
                    aria-label={`${r}×${c}`}
                    className={`h-3 w-3 border border-black/[0.04] outline-none hover:bg-[#185ABD]/25 focus-visible:ring-2 focus-visible:ring-[#185ABD]/40 ${selected ? 'bg-[#185ABD]' : 'bg-white'}`}
                    onMouseEnter={() => {
                      setHoverR(r)
                      setHoverC(c)
                    }}
                    onClick={() => confirmInsert(r, c)}
                  />
                )
              })
            ).flat()}
          </div>

          <p className="mt-2 tabular-nums text-[11px] text-[#323130]" aria-live="polite">
            {hoverR}×{hoverC}
          </p>

          <div className="my-3 h-px w-full bg-black/[0.08]" />

          <p className="mb-2 font-semibold tracking-tight">Tabla seleccionada</p>
          <div className="flex max-h-[160px] flex-col gap-0.5 overflow-y-auto pr-0.5">
            {inTableOps.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                disabled={!ready || !!cmd[id]?.disabled}
                onClick={() => {
                  if (execute(id)) setPanelOpen(false)
                }}
                className={cn(
                  'flex items-center gap-2 rounded px-2 py-1 text-left font-medium transition-colors hover:bg-black/[0.05]',
                  'disabled:pointer-events-none disabled:opacity-35'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-[#323130]" strokeWidth={1.75} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function EditorSuperDocRibbon() {
  const ui = useSuperDocUI()
  const doc = useSuperDocDocument()
  const toolbar = useSuperDocToolbar()

  const execute = useCallback(
    (id: PublicToolbarItemId, payload?: unknown) => {
      if (!ui) return false
      return ui.toolbar.execute(id, payload as never)
    },
    [ui]
  )

  const ready = !!(ui && doc.ready)
  const cmd = toolbar.commands ?? {}

  const fontFam = (cmd['font-family']?.value as string | undefined) ?? 'Arial'
  const fontSizeRaw = cmd['font-size']?.value
  const fontSize = typeof fontSizeRaw === 'string' ? fontSizeRaw.replace(/pt$/i, '') : '12'
  const zoomVal = Math.round((cmd.zoom?.value as number | undefined) ?? 100)
  const lineHeightVal = (cmd['line-height']?.value as number | undefined) ?? 1.75
  const align = (cmd['text-align']?.value as string | undefined) ?? 'left'
  const textColor = toHexColor(cmd['text-color']?.value as string | null | undefined, '#000000')
  const highlightColor = toHexColor(cmd['highlight-color']?.value as string | null | undefined, '#fff59d')

  const fontSelectList = useMemo(() => {
    const set = new Set<string>(FONT_CHOICES)
    if (fontFam) set.add(fontFam)
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [fontFam])

  const fontSizeChoices = useMemo(() => {
    const set = new Set<string>(FONT_SIZES)
    if (fontSize) set.add(fontSize)
    return [...set].sort((a, b) => Number(a) - Number(b))
  }, [fontSize])

  const zoomChoices = useMemo(() => {
    const set = new Set<number>(ZOOM_LEVELS)
    if (Number.isFinite(zoomVal)) set.add(zoomVal)
    return [...set].sort((a, b) => a - b)
  }, [zoomVal])

  const lineHeightChoices = useMemo(() => {
    const set = new Set<number>(LINE_HEIGHTS)
    if (Number.isFinite(lineHeightVal)) set.add(lineHeightVal)
    return [...set].sort((a, b) => a - b)
  }, [lineHeightVal])

  const selectCls =
    'h-8 max-w-[128px] shrink-0 rounded-md border border-[#D1D1D1] bg-white px-2 text-xs text-[#323130] outline-none focus-visible:ring-2 focus-visible:ring-[#185ABD]/35'

  const row = (children: ReactNode) => (
    <div className="flex min-w-0 flex-wrap items-center gap-y-1">{children}</div>
  )

  return (
    <div
      className="flex min-w-0 flex-col gap-1.5 rounded-none bg-transparent px-2 py-1.5 sm:px-3"
      data-superdoc-ribbon="true"
    >
      {row(
        <>
          <IconBtn
            label="Deshacer"
            disabled={!ready || cmd.undo?.disabled}
            onClick={() => execute('undo')}
          >
            <Undo2 className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Rehacer"
            disabled={!ready || cmd.redo?.disabled}
            onClick={() => execute('redo')}
          >
            <Redo2 className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>

          <RibbonDivider />

          <label className="sr-only" htmlFor="superdoc-zoom">
            Zoom
          </label>
          <select
            id="superdoc-zoom"
            className={cn(selectCls, 'max-w-[88px]')}
            disabled={!ready || cmd.zoom?.disabled}
            value={zoomChoices.includes(zoomVal) ? zoomVal : 100}
            onChange={(e) => execute('zoom', Number(e.target.value))}
          >
            {zoomChoices.map((z) => (
              <option key={z} value={z}>
                {z}%
              </option>
            ))}
          </select>

          <RibbonDivider />

          <label className="sr-only" htmlFor="superdoc-font-family">
            Fuente
          </label>
          <select
            id="superdoc-font-family"
            className={cn(selectCls, 'max-w-[160px]')}
            disabled={!ready || cmd['font-family']?.disabled}
            value={fontSelectList.includes(fontFam) ? fontFam : fontSelectList[0]}
            onChange={(e) => execute('font-family', e.target.value)}
          >
            {fontSelectList.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="superdoc-font-size">
            Tamaño
          </label>
          <select
            id="superdoc-font-size"
            className={cn(selectCls, 'max-w-[80px]')}
            disabled={!ready || cmd['font-size']?.disabled}
            value={fontSizeChoices.includes(fontSize) ? fontSize : fontSizeChoices[0] ?? '12'}
            onChange={(e) => execute('font-size', e.target.value)}
          >
            {fontSizeChoices.map((s) => (
              <option key={s} value={s}>
                {s} pt
              </option>
            ))}
          </select>

          <IconBtn
            label="Borrar formato"
            disabled={!ready || cmd['clear-formatting']?.disabled}
            onClick={() => execute('clear-formatting')}
          >
            <span className="text-xs font-semibold">Tx</span>
          </IconBtn>
          <IconBtn
            label="Copiar formato"
            disabled={!ready || cmd['copy-format']?.disabled}
            onClick={() => execute('copy-format')}
          >
            <span className="text-xs font-semibold">ƒx</span>
          </IconBtn>

          <RibbonDivider />

          <IconBtn
            label="Negrita"
            pressed={cmd.bold?.active}
            disabled={!ready || cmd.bold?.disabled}
            onClick={() => execute('bold')}
          >
            <Bold className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Cursiva"
            pressed={cmd.italic?.active}
            disabled={!ready || cmd.italic?.disabled}
            onClick={() => execute('italic')}
          >
            <Italic className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Subrayado"
            pressed={cmd.underline?.active}
            disabled={!ready || cmd.underline?.disabled}
            onClick={() => execute('underline')}
          >
            <Underline className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Tachado"
            pressed={cmd.strikethrough?.active}
            disabled={!ready || cmd.strikethrough?.disabled}
            onClick={() => execute('strikethrough')}
          >
            <Strikethrough className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>

          <RibbonDivider />

          <EditorRibbonColorPicker
            mode="text"
            valueHex={textColor}
            disabled={!ready || !!cmd['text-color']?.disabled}
            onPick={(hex) => execute('text-color', hex)}
            trigger={
              <span className="relative flex h-7 w-[2.625rem] shrink-0 flex-col items-center justify-end overflow-hidden rounded-md border border-black/14 bg-gradient-to-br from-white to-[#eef2ff] pb-[5px] shadow-[inset_0_1px_0_rgb(255,255,255),0_1px_2px_rgb(15,23,42,0.06)] ring-1 ring-black/[0.04]">
                <span className="font-serif text-[15px] font-bold leading-none tracking-tight text-slate-800">
                  A
                </span>
                <span
                  className="mt-px h-[3px] w-[calc(100%-10px)] min-w-[1.125rem] rounded-[2px] shadow-[inset_0_-1px_0_rgb(255,255,255,0.35)] ring-1 ring-black/15"
                  style={{ backgroundColor: textColor }}
                />
              </span>
            }
          />

          <EditorRibbonColorPicker
            mode="highlight"
            valueHex={highlightColor}
            disabled={!ready || !!cmd['highlight-color']?.disabled}
            onPick={(hex) => execute('highlight-color', hex)}
            trigger={
              <span className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center">
                <Highlighter className="h-4 w-4 text-[#323130]" strokeWidth={1.75} />
                <span
                  className="pointer-events-none absolute bottom-1 left-1/2 h-0.5 w-5 -translate-x-1/2 rounded-full border border-black/10"
                  style={{ backgroundColor: highlightColor }}
                />
              </span>
            }
          />

          <RibbonDivider />

          <IconBtn
            label="Lista con viñetas"
            pressed={cmd['bullet-list']?.active}
            disabled={!ready || cmd['bullet-list']?.disabled}
            onClick={() => execute('bullet-list')}
          >
            <List className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Lista numerada"
            pressed={cmd['numbered-list']?.active}
            disabled={!ready || cmd['numbered-list']?.disabled}
            onClick={() => execute('numbered-list')}
          >
            <ListOrdered className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Disminuir sangría"
            disabled={!ready || cmd['indent-decrease']?.disabled}
            onClick={() => execute('indent-decrease')}
          >
            <IndentDecrease className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Aumentar sangría"
            disabled={!ready || cmd['indent-increase']?.disabled}
            onClick={() => execute('indent-increase')}
          >
            <IndentIncrease className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
        </>
      )}

      <div className="h-px w-full bg-black/[0.06]" aria-hidden />

      {row(
        <>
          <label className="sr-only" htmlFor="superdoc-line-height">
            Interlineado
          </label>
          <select
            id="superdoc-line-height"
            className={cn(selectCls, 'max-w-[84px]')}
            disabled={!ready || cmd['line-height']?.disabled}
            value={
              lineHeightChoices.includes(lineHeightVal) ? lineHeightVal : 1.75
            }
            onChange={(e) => execute('line-height', Number(e.target.value))}
          >
            {lineHeightChoices.map((lh) => (
              <option key={lh} value={lh}>
                {lh}
              </option>
            ))}
          </select>

          <RibbonDivider />

          <IconBtn
            label="Mostrar marcas de formato"
            pressed={cmd['formatting-marks']?.active}
            disabled={!ready || cmd['formatting-marks']?.disabled}
            onClick={() => execute('formatting-marks')}
          >
            <Pilcrow className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>

          <RibbonDivider />

          <IconBtn
            label="Alinear a la izquierda"
            pressed={align === 'left'}
            disabled={!ready || cmd['text-align']?.disabled}
            onClick={() => execute('text-align', 'left')}
          >
            <AlignLeft className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Centrar"
            pressed={align === 'center'}
            disabled={!ready || cmd['text-align']?.disabled}
            onClick={() => execute('text-align', 'center')}
          >
            <AlignCenter className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Alinear a la derecha"
            pressed={align === 'right'}
            disabled={!ready || cmd['text-align']?.disabled}
            onClick={() => execute('text-align', 'right')}
          >
            <AlignRight className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Justificar"
            pressed={align === 'justify'}
            disabled={!ready || cmd['text-align']?.disabled}
            onClick={() => execute('text-align', 'justify')}
          >
            <AlignJustify className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>

          <RibbonDivider />

          <IconBtn
            label="Insertar enlace"
            disabled={!ready || cmd.link?.disabled}
            onClick={() => {
              const href = typeof window !== 'undefined' ? window.prompt('URL del enlace', 'https://') : null
              if (href === null) return
              const t = href.trim()
              execute('link', { href: t.length ? t : null })
            }}
          >
            <Link2 className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn
            label="Insertar imagen"
            disabled={!ready || cmd.image?.disabled}
            onClick={() => execute('image')}
          >
            <ImageIcon className="h-4 w-4" strokeWidth={1.75} />
          </IconBtn>
          <TableRibbonGroup ready={ready} cmd={cmd} execute={execute} />
        </>
      )}
    </div>
  )
}
