'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Loader2, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FloatingWorkspacePageHeading } from '@/components/FloatingWorkspacePageHeading'
import {
  PlannedSectionsEditor,
  newDraftSection,
  MIN_PARAGRAPHS,
  MAX_PARAGRAPHS,
  type SectionDraft,
} from '@/components/PlannedSectionsEditor'
import { createUserTemplate } from '@/lib/userTemplatesApi'
import {
  TemplateAIGuideEditor,
  composeAIGuide,
  EMPTY_AI_GUIDE,
  type AIGuide,
} from '@/components/TemplateAIGuideEditor'
import { clearDraft, readDraft, useDraftAutosave } from '@/lib/localDraft'

const TEMPLATE_DRAFT_KEY = 'new-template'
type TemplateDraft = { name: string; aiGuide: AIGuide; sections: SectionDraft[] }

export default function NuevaPlantillaPage() {
  const router = useRouter()
  const nameId = useId()
  const [name, setName] = useState('')
  const [aiGuide, setAiGuide] = useState<AIGuide>(EMPTY_AI_GUIDE)
  const [nameFocused, setNameFocused] = useState(false)
  const [sections, setSections] = useState<SectionDraft[]>(() => [
    newDraftSection('Introducción', 3),
    newDraftSection('Desarrollo', 3),
    newDraftSection('Conclusiones', 3),
  ])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [draftChecked, setDraftChecked] = useState(false)
  const [draftRestored, setDraftRestored] = useState(false)

  useEffect(() => {
    void Promise.resolve().then(() => {
      const draft = readDraft<TemplateDraft>(TEMPLATE_DRAFT_KEY)
      if (draft) {
        setName(draft.name ?? '')
        setAiGuide({ ...EMPTY_AI_GUIDE, ...draft.aiGuide })
        if (draft.sections?.length) setSections(draft.sections)
        setDraftRestored(true)
      }
      setDraftChecked(true)
    })
  }, [])

  const draftValue = useMemo<TemplateDraft>(() => ({ name, aiGuide, sections }), [name, aiGuide, sections])
  useDraftAutosave(TEMPLATE_DRAFT_KEY, draftValue, draftChecked && !saving, (d) => !d.name.trim())

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const trimmed = name.trim()
    if (trimmed.length < 2) {
      setError('El nombre debe tener al menos 2 caracteres.')
      return
    }
    const rows = sections
      .map((row) => ({
        title: row.title.trim(),
        minParagraphs: Math.max(
          MIN_PARAGRAPHS,
          Math.min(MAX_PARAGRAPHS, Math.floor(row.minParagraphs || 0))
        ),
      }))
      .filter((row) => row.title.length > 0)
    if (rows.length === 0) {
      setError('Agrega al menos una sección con título.')
      return
    }
    setSaving(true)
    const created = await createUserTemplate({
      name: trimmed,
      structureHint: composeAIGuide(aiGuide) || undefined,
      sections: rows,
    })
    setSaving(false)
    if (!created) {
      setError('No se pudo guardar. ¿Tienes sesión iniciada?')
      return
    }
    clearDraft(TEMPLATE_DRAFT_KEY)
    window.dispatchEvent(new Event('wordy-user-templates-changed'))
    router.replace('/projects')
  }

  const showGhost = !name.trim() && !nameFocused

  return (
    <div className="relative min-h-full bg-[#FAFAFA] pb-20 font-poppins">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden opacity-[0.35]">
        <div className="absolute right-0 top-0 h-[420px] w-[420px] rounded-full bg-primary/[0.06] blur-[90px]" />
        <div className="absolute bottom-0 left-0 h-[320px] w-[320px] rounded-full bg-slate-300/20 blur-[70px]" />
      </div>

      <main className="relative z-10 mx-auto max-w-[1200px] px-4 pb-12 pt-8 sm:px-8 sm:pt-10 lg:px-10">
        <FloatingWorkspacePageHeading backHref="/projects" title="Nueva plantilla" />
        {draftRestored && (
          <p
            role="status"
            className="mb-6 rounded-lg border border-[#185ABD]/25 bg-[#F5F8FD] px-4 py-2.5 text-sm text-[#323130]"
          >
            Recuperamos la plantilla que dejaste sin guardar.
          </p>
        )}
        <form onSubmit={onSubmit} className="space-y-10 sm:space-y-12">
          <section className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">Plantilla</p>
              <h2 className="text-xl font-semibold tracking-tight text-[#323130] sm:text-2xl">
                Guarda una estructura reutilizable
              </h2>
              <p className="text-sm text-[#605E5C]">
                Define secciones y mínimos de párrafos; la usarás al crear proyectos. La guía opcional orienta a la IA.
              </p>
            </div>

            <div className="space-y-3">
              <label
                htmlFor={nameId}
                className={cn(
                  'text-xs font-bold uppercase tracking-widest transition-colors duration-300',
                  nameFocused || name ? 'text-primary' : 'text-slate-400'
                )}
              >
                Nombre de la plantilla
              </label>
              <div
                className={cn(
                  'relative mt-1 border-b-2 transition-colors duration-500',
                  error
                    ? 'border-red-300'
                    : nameFocused
                      ? 'border-primary/20'
                      : 'border-slate-200'
                )}
              >
                <input
                  id={nameId}
                  autoComplete="off"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onFocus={() => setNameFocused(true)}
                  onBlur={() => setNameFocused(false)}
                  className={cn(
                    'relative z-10 w-full bg-transparent py-2 text-2xl font-bold text-slate-900 sm:text-3xl',
                    'border-0 focus:outline-none focus:ring-0',
                    'placeholder:text-transparent caret-primary'
                  )}
                  placeholder=" "
                  aria-describedby={`${nameId}-hint`}
                />
                {showGhost && (
                  <span
                    className="pointer-events-none absolute left-0 top-2 z-0 line-clamp-1 text-2xl font-bold text-slate-300 opacity-50 sm:text-3xl"
                    aria-hidden
                  >
                    Ej. Informe mensual
                  </span>
                )}
              </div>
              <p id={`${nameId}-hint`} className="mt-2 flex items-start gap-2 text-sm text-slate-500">
                <Sparkles
                  className={cn(
                    'mt-0.5 h-4 w-4 shrink-0 transition-colors duration-500',
                    nameFocused && 'text-primary'
                  )}
                />
                <span>
                  Nombre corto que reconocerás al elegir plantilla en un proyecto nuevo.
                </span>
              </p>
            </div>
          </section>

          <section className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">Guía para la IA</p>
              <h2 className="text-xl font-semibold tracking-tight text-[#323130] sm:text-2xl">
                Cómo debe escribir la IA
              </h2>
              <p className="text-sm text-[#605E5C]">
                Opcional. Se aplica a cada documento que generes con esta plantilla. Elige opciones rápidas y, si
                hace falta, añade indicaciones propias.
              </p>
            </div>
            <div className="rounded-xl border border-[#E1DFDD] bg-white p-4 shadow-sm sm:p-6">
              <TemplateAIGuideEditor value={aiGuide} onChange={setAiGuide} />
            </div>
          </section>

          <section className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">Estructura</p>
              <h2 className="text-xl font-semibold tracking-tight text-[#323130] sm:text-2xl">
                Secciones y mínimo por sección
              </h2>
              <p className="text-sm text-[#605E5C]">
                Igual que al crear un proyecto: ordena con el asa y ajusta mínimos (1–12 párrafos por sección).
              </p>
            </div>
            <div className="rounded-xl border border-[#E1DFDD] bg-white p-4 shadow-sm sm:p-6">
              <PlannedSectionsEditor sections={sections} onChange={setSections} />
            </div>
          </section>

          {error && (
            <p role="alert" className="text-sm font-semibold text-red-600">
              {error}
            </p>
          )}

          <div className="flex flex-col items-center justify-between gap-6 border-t border-[#E1DFDD] pt-8 sm:flex-row">
            <p className="text-center text-sm font-medium text-[#605E5C] sm:text-left">
              La plantilla quedará en tu cuenta y podrás usarla en <strong className="font-semibold text-[#323130]">Nuevo proyecto</strong>.
            </p>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <Link
                href="/projects"
                className="flex w-full items-center justify-center rounded-md border border-[#E1DFDD] bg-white px-8 py-3 text-base font-semibold text-[#323130] shadow-sm transition hover:bg-slate-50 sm:w-auto"
              >
                Cancelar
              </Link>
              <motion.button
                type="submit"
                disabled={saving}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="flex w-full items-center justify-center gap-3 rounded-md bg-[#185ABD] px-10 py-3.5 text-base font-semibold text-white shadow-md transition hover:bg-[#124a9c] disabled:opacity-50 sm:w-auto"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Guardando…
                  </>
                ) : (
                  <>
                    Guardar plantilla
                    <ArrowRight className="h-5 w-5" />
                  </>
                )}
              </motion.button>
            </div>
          </div>
        </form>
      </main>
    </div>
  )
}
