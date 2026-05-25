'use client'

import { Loader2, Sparkles } from 'lucide-react'

import type {
  CoverLayoutProfile,
  ThesisCoverConfidence,
  ThesisCoverFields,
} from '@/lib/thesisCoverContent'
import { buildThesisCoverMarkdown, isFieldSuggested } from '@/lib/thesisCoverContent'
import { cn } from '@/lib/utils'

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
  className?: string
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
  uppercase,
  suggested,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  hint?: string
  uppercase?: boolean
  suggested?: boolean
}) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-[#323130]">{label}</span>
      {hint ? <span className="mt-0.5 block text-[11px] text-[#605E5C]">{hint}</span> : null}
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          'mt-1.5 w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#323130]',
          suggested ? 'border-[#C8C6C4] bg-[#FAF9F8]' : 'border-[#E1DFDD]',
          'placeholder:text-[#A19F9D] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20'
        )}
        style={uppercase ? { textTransform: 'uppercase' } : undefined}
      />
      {suggested ? (
        <span className="mt-0.5 block text-[10px] text-[#A19F9D]">Sugerido por IA — puedes editar</span>
      ) : null}
    </label>
  )
}

function CoverPreview({
  markdown,
  typography,
}: {
  markdown: string
  typography: { fontFamily: string; fontSizePt: number }
}) {
  const blocks = markdown.split(/\n\s*\n/).map((b) => b.replace(/\n/g, ' ').trim())

  return (
    <div
      className="mx-auto flex min-h-[520px] w-full max-w-[420px] flex-col justify-center rounded-sm border border-[#D1D1D1] bg-white px-10 py-14 text-center shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
      style={{
        fontFamily: `"${typography.fontFamily}", "Times New Roman", Times, serif`,
        fontSize: `${typography.fontSizePt}pt`,
        color: '#000',
      }}
    >
      {blocks.length === 0 ? (
        <p className="text-sm text-[#94A3B8]">La portada se completará con la IA o manualmente.</p>
      ) : (
        blocks.map((text, i) => (
          <p
            key={`line-${i}-${text.slice(0, 12)}`}
            className={cn(
              'leading-snug',
              /^asesor\s*:/i.test(text) ? 'normal-case' : 'uppercase tracking-wide',
              i > 0 && 'mt-4'
            )}
          >
            {text}
          </p>
        ))
      )}
    </div>
  )
}

/** Editor de portada según perfil de plantilla (campos dinámicos o markdown libre). */
export function CoverStyleEditor({
  layout,
  fields,
  onChange,
  confidence,
  bodyMarkdown,
  onBodyMarkdownChange,
  onSuggestAi,
  suggesting = false,
  className,
}: CoverStyleEditorProps) {
  const typography = {
    fontFamily: layout.typography?.fontFamily ?? 'Times New Roman',
    fontSizePt: layout.typography?.fontSizePt ?? 12,
  }

  const patch = (partial: Partial<ThesisCoverFields>) => onChange({ ...fields, ...partial })
  const sg = (field: keyof ThesisCoverFields) => isFieldSuggested(field, confidence)

  const previewMd =
    layout.mode === 'freeform' && bodyMarkdown !== undefined
      ? bodyMarkdown
      : buildThesisCoverMarkdown(fields, layout.id)

  const fieldSpecs = layout.fields ?? []

  return (
    <div className={cn('grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(280px,420px)]', className)}>
      <div className="space-y-4 rounded-2xl border border-[#E1DFDD] bg-white/90 p-5 shadow-sm backdrop-blur-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="rounded-lg bg-[#F3F2F1] px-3 py-2 text-xs text-[#605E5C]">
            <strong className="text-[#323130]">{layout.label}</strong>
            {layout.description ? (
              <span className="mt-1 block text-[11px] leading-relaxed">{layout.description}</span>
            ) : null}
            <span className="mt-1 block">
              {typography.fontFamily}, {typography.fontSizePt} pt · centrado
            </span>
          </div>
          {onSuggestAi ? (
            <button
              type="button"
              onClick={() => void onSuggestAi()}
              disabled={suggesting}
              className="inline-flex items-center gap-2 rounded-lg border border-[#0d9488]/30 bg-[#ecfdf5] px-3 py-2 text-xs font-semibold text-[#0f766e] hover:bg-[#d1fae5] disabled:opacity-60"
            >
              {suggesting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
              )}
              Sugerir con IA
            </button>
          ) : null}
        </div>

        {layout.mode === 'freeform' && onBodyMarkdownChange ? (
          <label className="block">
            <span className="text-xs font-semibold text-[#323130]">Contenido de portada (markdown)</span>
            <span className="mt-0.5 block text-[11px] text-[#605E5C]">
              Párrafos separados por línea en blanco. La IA puede proponer una estructura distinta según el
              documento.
            </span>
            <textarea
              value={bodyMarkdown ?? ''}
              onChange={(e) => onBodyMarkdownChange(e.target.value)}
              rows={14}
              className="mt-1.5 w-full rounded-lg border border-[#E1DFDD] bg-white px-3 py-2 font-mono text-sm text-[#323130] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              placeholder="Título del trabajo&#10;&#10;Autor&#10;&#10;Institución · año"
            />
          </label>
        ) : (
          fieldSpecs.map((spec) => {
            const fid = spec.id as keyof ThesisCoverFields
            if (!(fid in fields)) return null
            return (
              <Field
                key={spec.id}
                label={spec.label}
                hint={spec.hint}
                value={fields[fid]}
                onChange={(v) => patch({ [fid]: v } as Partial<ThesisCoverFields>)}
                placeholder={spec.optional ? 'Opcional' : ''}
                uppercase={spec.transform === 'upper'}
                suggested={sg(fid)}
              />
            )
          })
        )}
      </div>

      <div className="flex flex-col">
        <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-[#605E5C]">Vista previa</p>
        <CoverPreview markdown={previewMd} typography={typography} />
      </div>
    </div>
  )
}

/** @deprecated Usa CoverStyleEditor */
export const ThesisCoverStyleEditor = CoverStyleEditor
