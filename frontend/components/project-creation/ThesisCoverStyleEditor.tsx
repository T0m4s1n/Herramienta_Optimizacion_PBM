'use client'

import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BookOpen, Building2, GraduationCap, Info, Loader2, Sparkles, Users } from 'lucide-react'

import type { CoverLayoutProfile, ThesisCoverConfidence, ThesisCoverFields } from '@/lib/thesisCoverContent'
import { buildThesisCoverMarkdown, isFieldSuggested } from '@/lib/thesisCoverContent'
import { cn } from '@/lib/utils'

type FieldId = keyof ThesisCoverFields

type CoverStyleEditorProps = {
  templateId: string
  sectionTitle?: string
  layout: CoverLayoutProfile
  fields: ThesisCoverFields
  onChange: (next: ThesisCoverFields) => void
  confidence?: ThesisCoverConfidence
  bodyMarkdown?: string
  onBodyMarkdownChange?: (md: string) => void
  onSuggestAi?: () => void | Promise<void>
  suggesting?: boolean
  /** Result of the last AI suggestion, shown inside the AI card. */
  aiNotice?: string
  className?: string
}

/* ------------------------------------------------------------------------- */
/* Field groups and examples                                                  */
/* ------------------------------------------------------------------------- */

const GROUPS: Array<{ id: string; title: string; icon: ReactNode; fields: FieldId[]; columns?: 2 }> = [
  { id: 'work', title: 'Trabajo', icon: <BookOpen className="h-4 w-4" />, fields: ['title'] },
  { id: 'authors', title: 'Autoría', icon: <Users className="h-4 w-4" />, fields: ['author1', 'author2'], columns: 2 },
  { id: 'advisor', title: 'Asesoría', icon: <GraduationCap className="h-4 w-4" />, fields: ['advisor'] },
  {
    id: 'institution',
    title: 'Institución',
    icon: <Building2 className="h-4 w-4" />,
    fields: ['university', 'faculty', 'program', 'city', 'year'],
    columns: 2,
  },
]

const PLACEHOLDERS: Partial<Record<FieldId, string>> = {
  title: 'Ej. Evaluación del riego por goteo en pequeños cultivos',
  author1: 'Ej. Tomás Benavides Calderón',
  author2: 'Opcional',
  advisor: 'Ej. Asesor: Ing. María Ruiz, M.Sc.',
  university: 'Ej. Universidad de Córdoba',
  faculty: 'Ej. Facultad de Ciencias Agrícolas',
  program: 'Ej. Ingeniería Agronómica',
  city: 'Ej. Montería',
  year: 'Ej. 2026',
}

/** Vertical rhythm of the printed cover: a larger gap before each block (matches the DOCX styles). */
const PREVIEW_GAP_BEFORE: Partial<Record<FieldId, string>> = {
  author1: 'mt-[22%]',
  advisor: 'mt-[18%]',
  university: 'mt-[22%]',
}

/* ------------------------------------------------------------------------- */
/* Pieces                                                                     */
/* ------------------------------------------------------------------------- */

function CoverField({
  id,
  label,
  hint,
  value,
  placeholder,
  uppercase,
  suggested,
  wide,
  onChange,
  onFocus,
  onBlur,
}: {
  id: FieldId
  label: string
  hint?: string
  value: string
  placeholder?: string
  uppercase?: boolean
  suggested: boolean
  wide?: boolean
  onChange: (v: string) => void
  onFocus: () => void
  onBlur: () => void
}) {
  const inputId = `cover-${id}`
  return (
    <div className={cn('space-y-1.5', wide && 'sm:col-span-2')}>
      <label htmlFor={inputId} className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-[#323130]">
        {label}
        {suggested && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#185ABD]/10 px-2 py-0.5 text-[10px] font-semibold text-[#185ABD]">
            <Sparkles className="h-3 w-3" />
            Sugerido por IA
          </span>
        )}
      </label>
      <input
        id={inputId}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
        className={cn(
          'h-10 w-full rounded-md border px-3 text-sm text-[#323130] transition placeholder:normal-case placeholder:text-[#A19F9D] focus:outline-none focus:ring-2',
          uppercase && 'uppercase',
          suggested
            ? 'border-[#185ABD]/40 bg-[#F5F8FD] focus:border-[#185ABD] focus:ring-[#185ABD]/15'
            : 'border-[#C8C6C4] bg-white hover:border-[#8A8886] focus:border-[#185ABD] focus:ring-[#185ABD]/15'
        )}
      />
      {hint && <p className="text-[11px] text-[#605E5C]">{hint}</p>}
    </div>
  )
}

/** A4 sheet at scale: shows exactly what the cover will contain; empty fields appear as faint hints. */
function CoverSheet({
  layout,
  fields,
  activeField,
  typography,
}: {
  layout: CoverLayoutProfile
  fields: ThesisCoverFields
  activeField: FieldId | null
  typography: { fontFamily: string; fontSizePt: number }
}) {
  const specs = layout.fields ?? []
  const lines = specs.map((spec) => {
    const id = spec.id as FieldId
    const raw = String(fields[id] ?? '').trim()
    const value =
      id === 'advisor' && raw && !/^(asesora?|directora?|tutora?|codirectora?)\s*:/i.test(raw) ? `Asesor: ${raw}` : raw
    return { id, label: spec.label, value, upper: spec.transform === 'upper' }
  })
  const hasAny = lines.some((l) => l.value)

  return (
    <div
      className="relative mx-auto aspect-[1/1.414] w-full max-w-[400px] overflow-hidden rounded-[3px] bg-white px-[12%] py-[14%] text-center text-black shadow-[0_1px_3px_rgba(0,0,0,0.12),0_12px_32px_-12px_rgba(0,0,0,0.22)]"
      style={{ fontFamily: `"${typography.fontFamily}", "Times New Roman", Times, serif` }}
    >
      <div className="flex h-full flex-col items-center">
        {lines.map((line) => {
          const active = activeField === line.id
          return (
            <p
              key={line.id}
              className={cn(
                'w-full rounded-sm px-1 text-[10.5px] leading-snug transition-colors',
                PREVIEW_GAP_BEFORE[line.id],
                line.id === 'title' && 'text-[12px] font-bold',
                line.upper && line.value && 'uppercase',
                !line.value && 'text-[9px] italic text-[#C8C6C4]',
                active && 'bg-[#185ABD]/10 ring-1 ring-[#185ABD]/40'
              )}
            >
              {line.value || (active || !hasAny ? `[${line.label}]` : '')}
            </p>
          )
        })}
      </div>
      <span className="absolute bottom-2 right-3 text-[9px] text-[#A19F9D]" style={{ fontFamily: 'inherit' }}>
        {typography.fontFamily} · {typography.fontSizePt} pt
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------------- */
/* Editor                                                                     */
/* ------------------------------------------------------------------------- */

/** Cover editor driven by the template's layout profile (structured fields or free markdown). */
export function CoverStyleEditor({
  layout,
  fields,
  onChange,
  confidence,
  bodyMarkdown,
  onBodyMarkdownChange,
  onSuggestAi,
  suggesting = false,
  aiNotice,
  className,
}: CoverStyleEditorProps) {
  const [activeField, setActiveField] = useState<FieldId | null>(null)
  const typography = {
    fontFamily: layout.typography?.fontFamily ?? 'Times New Roman',
    fontSizePt: layout.typography?.fontSizePt ?? 12,
  }
  const specs = layout.fields ?? []
  const specById = new Map(specs.map((s) => [s.id as FieldId, s]))
  const patch = (partial: Partial<ThesisCoverFields>) => onChange({ ...fields, ...partial })
  // Only label a field as AI-suggested when it actually has a value.
  const sg = (field: FieldId) => !!String(fields[field] ?? '').trim() && isFieldSuggested(field, confidence)

  const required = specs.filter((s) => !s.optional)
  const filled = required.filter((s) => String(fields[s.id as FieldId] ?? '').trim()).length
  const isFreeform = layout.mode === 'freeform' && !!onBodyMarkdownChange

  // Fields of the layout not covered by GROUPS (other templates) go in a generic group.
  const grouped = new Set(GROUPS.flatMap((g) => g.fields))
  const groups = [
    ...GROUPS,
    {
      id: 'other',
      title: 'Otros datos',
      icon: <Info className="h-4 w-4" />,
      fields: specs.map((s) => s.id as FieldId).filter((id) => !grouped.has(id)),
      columns: 2 as const,
    },
  ]
    .map((g) => ({ ...g, fields: g.fields.filter((f) => specById.has(f) && f in fields) }))
    .filter((g) => g.fields.length > 0)

  return (
    <div className={cn('grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]', className)}>
      <div className="min-w-0 space-y-6">
        {onSuggestAi && (
          <section className="overflow-hidden rounded-xl border border-[#185ABD]/25 bg-white shadow-sm">
            <div className="flex flex-col gap-3 bg-gradient-to-r from-[#F5F8FD] to-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#323130]">
                  <Sparkles className="h-4 w-4 text-[#185ABD]" />
                  Completa la portada con IA
                </h2>
                <p className="mt-0.5 text-xs text-[#605E5C]">
                  Busca título, universidad, facultad, programa, asesor y ciudad en los archivos que adjuntaste y en tu
                  perfil. Lo que escribiste tú no se cambia. Puede tardar hasta un minuto.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onSuggestAi()}
                disabled={suggesting}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-[#185ABD] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c] disabled:opacity-60"
              >
                {suggesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {suggesting ? 'Buscando datos…' : 'Completar con IA'}
              </button>
            </div>
            <AnimatePresence>
              {aiNotice && (
                <motion.p
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  role="status"
                  className="flex items-start gap-2 border-t border-[#185ABD]/15 px-5 py-3 text-sm text-[#323130] sm:px-6"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#185ABD]" />
                  {aiNotice}
                </motion.p>
              )}
            </AnimatePresence>
          </section>
        )}

        {isFreeform ? (
          <section className="rounded-xl border border-[#E1DFDD] bg-white p-5 shadow-sm sm:p-6">
            <label htmlFor="cover-freeform" className="text-[13px] font-semibold text-[#323130]">
              Contenido de la portada
            </label>
            <p className="mt-0.5 text-xs text-[#605E5C]">Un párrafo por línea en blanco.</p>
            <textarea
              id="cover-freeform"
              value={bodyMarkdown ?? ''}
              onChange={(e) => onBodyMarkdownChange?.(e.target.value)}
              rows={14}
              className="mt-2 w-full rounded-md border border-[#C8C6C4] bg-white px-3 py-2 font-mono text-sm text-[#323130] focus:border-[#185ABD] focus:outline-none focus:ring-2 focus:ring-[#185ABD]/15"
              placeholder={'Título del trabajo\n\nAutor\n\nInstitución · año'}
            />
          </section>
        ) : (
          <section className="rounded-xl border border-[#E1DFDD] bg-white shadow-sm">
            <header className="flex items-baseline justify-between gap-3 border-b border-[#EDEBE9] px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-[15px] font-semibold text-[#323130]">Datos de la portada</h2>
                <p className="mt-0.5 text-xs text-[#605E5C]">{layout.description ?? layout.label}</p>
              </div>
              {required.length > 0 && (
                <span className="shrink-0 text-xs font-medium tabular-nums text-[#605E5C]">
                  {filled}/{required.length}
                </span>
              )}
            </header>
            <div className="divide-y divide-[#EDEBE9]">
              {groups.map((group) => (
                <fieldset key={group.id} className="px-5 py-5 sm:px-6">
                  <legend className="sr-only">{group.title}</legend>
                  <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#605E5C]">
                    <span className="text-[#185ABD]">{group.icon}</span>
                    {group.title}
                  </p>
                  <div className={cn('grid gap-4', group.columns === 2 && 'sm:grid-cols-2')}>
                    {group.fields.map((fid) => {
                      const spec = specById.get(fid)!
                      const wide = group.columns === 2 && fid === 'university'
                      return (
                        <CoverField
                          key={fid}
                          id={fid}
                          label={spec.label}
                          hint={spec.hint}
                          value={String(fields[fid] ?? '')}
                          placeholder={spec.optional ? 'Opcional' : PLACEHOLDERS[fid]}
                          uppercase={spec.transform === 'upper'}
                          suggested={sg(fid)}
                          wide={wide}
                          onChange={(v) => patch({ [fid]: v } as Partial<ThesisCoverFields>)}
                          onFocus={() => setActiveField(fid)}
                          onBlur={() => setActiveField((cur) => (cur === fid ? null : cur))}
                        />
                      )
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          </section>
        )}
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="rounded-xl border border-[#E1DFDD] bg-[#F3F2F1] p-5">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.12em] text-[#605E5C]">Vista previa</p>
          {isFreeform ? (
            <div
              className="mx-auto flex aspect-[1/1.414] w-full max-w-[400px] flex-col justify-center gap-3 overflow-hidden rounded-[3px] bg-white px-[12%] text-center text-[10.5px] text-black shadow-[0_12px_32px_-12px_rgba(0,0,0,0.22)]"
              style={{ fontFamily: `"${typography.fontFamily}", "Times New Roman", serif` }}
            >
              {(bodyMarkdown || buildThesisCoverMarkdown(fields, layout.id))
                .split(/\n\s*\n/)
                .filter((b) => b.trim())
                .map((b, i) => (
                  <p key={i}>{b.replace(/\n/g, ' ')}</p>
                ))}
            </div>
          ) : (
            <CoverSheet layout={layout} fields={fields} activeField={activeField} typography={typography} />
          )}
          <p className="mt-3 text-center text-[11px] leading-snug text-[#605E5C]">
            Los campos vacíos no aparecen en la portada final.
          </p>
        </div>
      </aside>
    </div>
  )
}

/** @deprecated Usa CoverStyleEditor */
export const ThesisCoverStyleEditor = CoverStyleEditor
