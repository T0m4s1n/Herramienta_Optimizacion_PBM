'use client'

import { useId } from 'react'
import { Check, Sparkles, X } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Structured guide for the AI. Serialized to plain text (`structureHint`) on save. */
export type AIGuide = {
  tone: string | null
  audience: string | null
  citation: string | null
  style: string[]
  notes: string
}

export const EMPTY_AI_GUIDE: AIGuide = { tone: null, audience: null, citation: null, style: [], notes: '' }

export const AI_GUIDE_NOTES_MAX = 800

const TONES = ['formal', 'académico', 'técnico', 'divulgativo', 'persuasivo']
const AUDIENCES = ['jurado académico', 'directivos', 'equipo técnico', 'clientes', 'público general']
const CITATIONS = ['APA 7', 'IEEE', 'MLA', 'Chicago', 'sin citas']
const STYLES = [
  'secciones numeradas',
  'párrafos breves',
  'viñetas cuando ayuden',
  'tablas cuando aporten',
  'tercera persona',
  'resumen al inicio',
]

const NOTE_EXAMPLES = [
  'Cada sección debe cerrar con una idea clave en una frase.',
  'Evita tecnicismos sin explicar; define los términos la primera vez que aparecen.',
  'Incluye al menos un ejemplo práctico por sección.',
]

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Plain-text instructions sent to the backend as `structureHint`. */
export function composeAIGuide(g: AIGuide): string {
  const lines: string[] = []
  if (g.tone) lines.push(`Tono: ${g.tone}.`)
  if (g.audience) lines.push(`Público: ${g.audience}.`)
  if (g.citation) lines.push(`Citas y referencias: ${g.citation}.`)
  if (g.style.length) lines.push(`Formato: ${g.style.join(', ')}.`)
  const notes = g.notes.trim()
  if (notes) lines.push(notes)
  return lines.join('\n')
}

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition',
        selected
          ? 'border-[#185ABD] bg-[#185ABD] text-white shadow-sm'
          : 'border-[#E1DFDD] bg-white text-[#323130] hover:border-[#185ABD]/50 hover:bg-[#F5F8FD]'
      )}
    >
      {selected && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
      {capitalize(children)}
    </button>
  )
}

function OptionRow({
  label,
  hint,
  children,
}: {
  label: string
  hint: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-start">
      <div className="pt-1.5">
        <p className="text-[13px] font-semibold text-[#323130]">{label}</p>
        <p className="text-[11px] text-[#8A8886]">{hint}</p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

export function TemplateAIGuideEditor({ value, onChange }: { value: AIGuide; onChange: (next: AIGuide) => void }) {
  const notesId = useId()
  const composed = composeAIGuide(value)
  const isEmpty = !composed

  const pickSingle = (key: 'tone' | 'audience' | 'citation', option: string) =>
    onChange({ ...value, [key]: value[key] === option ? null : option })

  const toggleStyle = (option: string) =>
    onChange({
      ...value,
      style: value.style.includes(option) ? value.style.filter((s) => s !== option) : [...value.style, option],
    })

  const appendNote = (text: string) => {
    const current = value.notes.trim()
    if (current.includes(text)) return
    const next = current ? `${current}\n${text}` : text
    onChange({ ...value, notes: next.slice(0, AI_GUIDE_NOTES_MAX) })
  }

  const remaining = AI_GUIDE_NOTES_MAX - value.notes.length

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      {/* Controls */}
      <div className="min-w-0 space-y-6">
        <div className="space-y-4">
          <OptionRow label="Tono" hint="Elige uno">
            {TONES.map((o) => (
              <Chip key={o} selected={value.tone === o} onClick={() => pickSingle('tone', o)}>
                {o}
              </Chip>
            ))}
          </OptionRow>
          <OptionRow label="Público" hint="¿Quién lo leerá?">
            {AUDIENCES.map((o) => (
              <Chip key={o} selected={value.audience === o} onClick={() => pickSingle('audience', o)}>
                {o}
              </Chip>
            ))}
          </OptionRow>
          <OptionRow label="Citas" hint="Norma de referencias">
            {CITATIONS.map((o) => (
              <Chip key={o} selected={value.citation === o} onClick={() => pickSingle('citation', o)}>
                {o}
              </Chip>
            ))}
          </OptionRow>
          <OptionRow label="Formato" hint="Puedes elegir varios">
            {STYLES.map((o) => (
              <Chip key={o} selected={value.style.includes(o)} onClick={() => toggleStyle(o)}>
                {o}
              </Chip>
            ))}
          </OptionRow>
        </div>

        <div className="space-y-2 border-t border-[#EDEBE9] pt-5">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={notesId} className="text-[13px] font-semibold text-[#323130]">
              Indicaciones adicionales <span className="font-normal text-[#8A8886]">· opcional</span>
            </label>
            <span
              className={cn('text-[11px] tabular-nums', remaining < 80 ? 'text-[#A4262C]' : 'text-[#8A8886]')}
              aria-live="polite"
            >
              {value.notes.length}/{AI_GUIDE_NOTES_MAX}
            </span>
          </div>
          <textarea
            id={notesId}
            value={value.notes}
            maxLength={AI_GUIDE_NOTES_MAX}
            onChange={(e) => onChange({ ...value, notes: e.target.value })}
            placeholder="Todo lo que no cubren las opciones de arriba: enfoque, cosas a evitar, extensión de frases, ejemplos…"
            rows={4}
            className="w-full resize-y rounded-md border border-[#C8C6C4] bg-white px-3 py-2.5 text-sm leading-relaxed text-[#323130] placeholder:text-[#A19F9D] transition hover:border-[#8A8886] focus:border-[#185ABD] focus:outline-none focus:ring-2 focus:ring-[#185ABD]/15"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[#605E5C]">Ideas:</span>
            {NOTE_EXAMPLES.map((ex) => {
              const used = value.notes.includes(ex)
              return (
                <button
                  key={ex}
                  type="button"
                  disabled={used}
                  onClick={() => appendNote(ex)}
                  title={ex}
                  className="max-w-full truncate rounded-md border border-dashed border-[#C8C6C4] px-2 py-1 text-left text-[11px] text-[#605E5C] transition hover:border-[#185ABD] hover:text-[#185ABD] disabled:cursor-default disabled:border-solid disabled:border-[#E1DFDD] disabled:text-[#A19F9D] sm:max-w-[260px]"
                >
                  + {ex}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Live preview of what the AI receives */}
      <aside className="min-w-0">
        <div className="rounded-lg border border-[#E1DFDD] bg-[#FAF9F8] lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-2 border-b border-[#EDEBE9] px-4 py-3">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-[#323130]">
              <Sparkles className="h-4 w-4 text-[#185ABD]" />
              Lo que leerá la IA
            </p>
            {!isEmpty && (
              <button
                type="button"
                onClick={() => onChange(EMPTY_AI_GUIDE)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#605E5C] hover:bg-[#EDEBE9] hover:text-[#323130]"
              >
                <X className="h-3 w-3" />
                Limpiar
              </button>
            )}
          </div>
          <div className="px-4 py-3">
            {isEmpty ? (
              <p className="text-xs leading-relaxed text-[#8A8886]">
                Sin indicaciones. La IA usará un estilo neutro según el tipo de documento. Elige opciones o escribe
                indicaciones y verás aquí el resultado.
              </p>
            ) : (
              <p className="whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-[#323130]">
                {composed}
              </p>
            )}
          </div>
        </div>
      </aside>
    </div>
  )
}
