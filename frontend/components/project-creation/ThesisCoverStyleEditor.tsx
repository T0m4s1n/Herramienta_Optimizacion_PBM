'use client'

import type { ThesisCoverFields } from '@/lib/thesisCoverContent'
import { buildThesisCoverMarkdown } from '@/lib/thesisCoverContent'
import { getStyledSectionProfile } from '@/lib/editor/documentTemplateStyles'
import { cn } from '@/lib/utils'

type ThesisCoverStyleEditorProps = {
  templateId: string
  fields: ThesisCoverFields
  onChange: (next: ThesisCoverFields) => void
  className?: string
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
  uppercase,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  hint?: string
  uppercase?: boolean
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
          'mt-1.5 w-full rounded-lg border border-[#E1DFDD] bg-white px-3 py-2 text-sm text-[#323130]',
          'placeholder:text-[#A19F9D] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20'
        )}
        style={uppercase ? { textTransform: 'uppercase' } : undefined}
      />
    </label>
  )
}

function CoverPreview({
  fields,
  typography,
}: {
  fields: ThesisCoverFields
  typography: { fontFamily: string; fontSizePt: number }
}) {
  const md = buildThesisCoverMarkdown(fields)
  const blocks = md.split(/\n\s*\n/).map((b) => b.replace(/\n/g, ' ').trim())

  const renderLine = (text: string, index: number) => {
    if (!text) {
      if (index === 1) return <div key={`sp-${index}`} className="min-h-[4.5rem]" aria-hidden />
      if (index === 4) return <div key={`sp-${index}`} className="min-h-[3rem]" aria-hidden />
      if (index === 6) return <div key={`sp-${index}`} className="min-h-[4.5rem]" aria-hidden />
      return null
    }
    const isAdvisor = /^asesor\s*:/i.test(text)
    return (
      <p
        key={`line-${index}-${text.slice(0, 12)}`}
        className={cn('leading-snug', isAdvisor ? 'normal-case' : 'uppercase tracking-wide')}
      >
        {text}
      </p>
    )
  }

  return (
    <div
      className="mx-auto flex min-h-[520px] w-full max-w-[420px] flex-col rounded-sm border border-[#D1D1D1] bg-white px-10 py-14 text-center shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
      style={{
        fontFamily: `"${typography.fontFamily}", "Times New Roman", Times, serif`,
        fontSize: `${typography.fontSizePt}pt`,
        color: '#000',
      }}
    >
      {blocks.map((line, i) => renderLine(line, i))}
    </div>
  )
}

export function ThesisCoverStyleEditor({
  templateId,
  fields,
  onChange,
  className,
}: ThesisCoverStyleEditorProps) {
  const profile = getStyledSectionProfile(templateId, 'PORTADA')
  const typography = {
    fontFamily: profile?.typography?.fontFamily ?? 'Times New Roman',
    fontSizePt: profile?.typography?.fontSizePt ?? 12,
  }

  const patch = (partial: Partial<ThesisCoverFields>) => onChange({ ...fields, ...partial })

  return (
    <div className={cn('grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(280px,420px)]', className)}>
      <div className="space-y-4 rounded-2xl border border-[#E1DFDD] bg-white/90 p-5 shadow-sm backdrop-blur-sm sm:p-6">
        <div className="rounded-lg bg-[#F3F2F1] px-3 py-2 text-xs text-[#605E5C]">
          <strong className="text-[#323130]">Formato fijo de plantilla:</strong>{' '}
          {typography.fontFamily}, {typography.fontSizePt} pt, párrafos centrados y espaciado vertical
          según norma de portada (UCC Pasto).
        </div>

        <Field
          label="Título del trabajo"
          hint="Se muestra en mayúsculas, al inicio de la portada."
          value={fields.title}
          onChange={(title) => patch({ title })}
          uppercase
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Estudiante 1"
            value={fields.author1}
            onChange={(author1) => patch({ author1 })}
            placeholder="Apellidos y nombres"
            uppercase
          />
          <Field
            label="Estudiante 2"
            value={fields.author2}
            onChange={(author2) => patch({ author2 })}
            placeholder="Opcional"
            uppercase
          />
        </div>
        <Field
          label="Asesor"
          hint='Escribe el nombre o deja el prefijo «Asesor:».'
          value={fields.advisor}
          onChange={(advisor) => patch({ advisor })}
          placeholder="Asesor: Nombre Apellido"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Universidad"
            value={fields.university}
            onChange={(university) => patch({ university })}
            uppercase
          />
          <Field label="Facultad" value={fields.faculty} onChange={(faculty) => patch({ faculty })} uppercase />
          <Field label="Programa" value={fields.program} onChange={(program) => patch({ program })} uppercase />
          <Field label="Ciudad" value={fields.city} onChange={(city) => patch({ city })} uppercase />
        </div>
        <Field label="Año" value={fields.year} onChange={(year) => patch({ year })} placeholder="2026" />
      </div>

      <div className="flex flex-col">
        <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-[#605E5C]">Vista previa</p>
        <CoverPreview fields={fields} typography={typography} />
      </div>
    </div>
  )
}
