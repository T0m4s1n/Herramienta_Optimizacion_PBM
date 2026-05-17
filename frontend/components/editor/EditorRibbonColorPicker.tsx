'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

import { cn } from '@/lib/utils'

export function normalizeRibbonHex(hex: string): string {
  const h = hex.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(h)) return h
  const m = h.match(/^#([0-9a-f]{3})$/)
  if (m) {
    const x = m[1]
    return `#${x[0]}${x[0]}${x[1]}${x[1]}${x[2]}${x[2]}`
  }
  return h
}

/** Paleta tipo “temas”: tonos pensados para documentos académicos/informes. */
const TEXT_THEME_STRONG = [
  '#111827',
  '#1e3a8a',
  '#1e40af',
  '#065f46',
  '#14532d',
  '#92400e',
  '#9a3412',
  '#991b1b',
  '#86198f',
  '#831843',
  '#0f766e',
  '#0e7490',
] as const

const TEXT_NEUTRALS = [
  '#fafafa',
  '#f4f4f5',
  '#e4e4e7',
  '#d4d4d8',
  '#a1a1aa',
  '#71717a',
  '#52525b',
  '#3f3f46',
  '#27272a',
  '#18181b',
] as const

const TEXT_HARMONY: readonly (readonly string[])[] = [
  ['#1c1917', '#450a0a', '#422006', '#365314', '#134e4a', '#082f49', '#1e1b4b', '#3b0764'],
  ['#44403c', '#991b1b', '#d97706', '#4d7c0f', '#0f766e', '#0369a1', '#4338ca', '#7e22ce'],
  ['#78716c', '#ef4444', '#f97316', '#84cc16', '#14b8a6', '#0ea5e9', '#6366f1', '#a855f7'],
  ['#d6d3d1', '#fca5a5', '#fdba74', '#bef264', '#5eead4', '#7dd3fc', '#a5b4fc', '#d8b4fe'],
]

const HIGHLIGHT_PASTELS = [
  '#fffbeb',
  '#fef3c7',
  '#fde68a',
  '#fef08a',
  '#dcfce7',
  '#bbf7d0',
  '#cffafe',
  '#bae6fd',
  '#e0f2fe',
  '#dbeafe',
  '#ede9fe',
  '#f3e8ff',
  '#fce7f3',
  '#fecdd3',
  '#fecaca',
  '#fed7aa',
] as const

const SWATCH_BTN =
  'h-7 w-7 shrink-0 rounded-lg border border-black/[0.12] shadow-sm outline-none ring-offset-2 transition-[transform,box-shadow] hover:scale-105 hover:shadow-md focus-visible:ring-2 focus-visible:ring-[#185ABD]'

type PaletteSwatchProps = {
  hex: string
  currentLower: string
  apply: (hex: string) => void
}

function PaletteSwatch({ hex, currentLower, apply }: PaletteSwatchProps) {
  const n = normalizeRibbonHex(hex)
  const canon = /^#[0-9a-f]{6}$/.test(n) ? n.toLowerCase() : n
  const selected = canon.length === 7 && canon === currentLower

  return (
    <button
      type="button"
      className={cn(SWATCH_BTN, selected && 'ring-2 ring-[#185ABD] ring-offset-2')}
      style={{ backgroundColor: hex }}
      title={hex}
      aria-label={`Aplicar color ${hex}`}
      onClick={() => apply(canon)}
    />
  )
}

export type EditorRibbonColorPickerProps = {
  mode: 'text' | 'highlight'
  valueHex: string
  disabled?: boolean
  onPick: (hex: string) => void
  trigger: ReactNode
  align?: 'start' | 'end'
}

export function EditorRibbonColorPicker({
  mode,
  valueHex,
  disabled,
  onPick,
  trigger,
  align = 'start',
}: EditorRibbonColorPickerProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const nativeInputRef = useRef<HTMLInputElement>(null)
  const headingId = useId()
  const panelDomId = `${headingId}-panel`

  const close = useCallback(() => setOpen(false), [])

  useEffect(() => {
    if (!open) return
    const onDocDown = (e: MouseEvent) => {
      const el = rootRef.current
      if (!el?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDocDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  const normalizedInput =
    /^#[0-9a-f]{6}$/i.test(valueHex?.trim() ?? '')
      ? `#${valueHex.trim().slice(1).toLowerCase()}`
      : mode === 'text'
        ? '#000000'
        : '#fde68a'
  const currentLower = normalizedInput.toLowerCase()

  const apply = (hex: string) => {
    onPick(hex)
    close()
  }

  const revealNativePicker = () => {
    nativeInputRef.current?.click()
  }

  const onNativeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onPick(normalizeRibbonHex(e.target.value))
    close()
  }

  return (
    <div ref={rootRef} className="relative inline-flex">
      <input
        ref={nativeInputRef}
        type="color"
        className="pointer-events-none fixed left-[-9999px] h-px w-px opacity-0"
        tabIndex={-1}
        value={normalizedInput}
        onChange={onNativeChange}
        aria-hidden
      />
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelDomId : undefined}
        title={mode === 'text' ? 'Color de texto' : 'Color de resaltado'}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={cn(
          'inline-flex h-8 items-center gap-0.5 rounded-md px-1 text-[#323130]',
          'hover:bg-black/[0.06] disabled:pointer-events-none disabled:opacity-35',
          open && 'bg-black/[0.08] ring-2 ring-[#185ABD]/35'
        )}
      >
        {trigger}
        <ChevronDown className={cn('h-3 w-3 opacity-50', open && 'opacity-70')} aria-hidden strokeWidth={2.5} />
      </button>

      {open && (
        <div
          role="dialog"
          id={panelDomId}
          aria-labelledby={headingId}
          className={cn(
            'absolute top-full z-[300] mt-1.5 overflow-hidden rounded-2xl border border-[#e2e8f0]',
            'bg-white p-3 shadow-[0_22px_50px_-12px_rgba(15,23,42,0.28)] backdrop-blur-sm',
            align === 'end' ? 'right-0' : 'left-0',
            'w-[min(calc(100vw-24px),19rem)]'
          )}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {mode === 'text' ? (
            <div className="space-y-3">
              <div>
                <p id={headingId} className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                  Principales (documentos)
                </p>
                <div className="flex flex-wrap gap-2">
                  {TEXT_THEME_STRONG.map((h) => (
                    <PaletteSwatch key={h} hex={h} currentLower={currentLower} apply={apply} />
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                  Tonos neutros
                </p>
                <div className="flex flex-wrap gap-2">
                  <PaletteSwatch hex="#000000" currentLower={currentLower} apply={apply} />
                  {TEXT_NEUTRALS.map((h) => (
                    <PaletteSwatch key={h} hex={h} currentLower={currentLower} apply={apply} />
                  ))}
                  <PaletteSwatch hex="#ffffff" currentLower={currentLower} apply={apply} />
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                  Matices ordenados
                </p>
                <div className="flex flex-col gap-2">
                  {TEXT_HARMONY.map((row, i) => (
                    <div key={i} className="flex flex-wrap gap-2">
                      {row.map((h) => (
                        <PaletteSwatch key={h} hex={h} currentLower={currentLower} apply={apply} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <p id={headingId} className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                  Resaltados claros
                </p>
                <div className="flex flex-wrap gap-2">
                  {HIGHLIGHT_PASTELS.map((h) => (
                    <PaletteSwatch key={h} hex={h} currentLower={currentLower} apply={apply} />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <PaletteSwatch hex="#ffffff" currentLower={currentLower} apply={apply} />
                <span className="text-[10px] leading-tight text-[#64748b]">Sin color fuerte · blanco</span>
              </div>
            </div>
          )}

          <div className="mt-3 border-t border-[#f1f5f9] pt-3">
            <button
              type="button"
              className={cn(
                'w-full rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2',
                'text-[11px] font-semibold text-[#475569]',
                'hover:border-[#185ABD]/40 hover:bg-[#eff6ff] hover:text-[#185abd]'
              )}
              onClick={revealNativePicker}
            >
              Más colores… (sistema)
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
