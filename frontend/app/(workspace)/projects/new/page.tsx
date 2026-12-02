'use client'

import { useState, useEffect, useId, useMemo, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, ArrowRight, Loader2, Search, Zap, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FloatingWorkspacePageHeading } from '@/components/FloatingWorkspacePageHeading'
import { useRouter } from 'next/navigation'
import { createProject, updateProject } from '@/lib/projectsStorage'
import {
  isProjectTemplateId,
  isProjectTemplateRef,
  isUserTemplateRef,
  type ProjectTemplateId,
} from '@/lib/projectTypes'
import {
  getPlannedSectionSeedsForTemplate,
  getPlannedSectionSeedsFromRows,
} from '@/lib/documentStructure'
import {
  WordTemplatePicker,
  WORD_TEMPLATE_CARDS,
  type WordTemplateCard,
} from '@/components/WordTemplatePicker'
import { PlannedSectionsEditor, newDraftSection, type SectionDraft } from '@/components/PlannedSectionsEditor'
import { listAvailableTemplateIds } from '@/lib/templatesApi'
import {
  listUserTemplates,
  userDocumentTemplateToPickerCard,
  userTemplateToRef,
  type UserDocumentTemplateDto,
} from '@/lib/userTemplatesApi'
import { setGenerationPreferences, type PlannedSectionPreference } from '@/lib/generationPreferences'
import { clearDraft, readDraft, useDraftAutosave } from '@/lib/localDraft'

const NEW_PROJECT_DRAFT_KEY = 'new-project'
type NewProjectDraft = { name: string; template: string; sections: SectionDraft[] }

const projectSchema = z.object({
  name: z.string().min(3, 'El nombre del proyecto debe tener al menos 3 caracteres'),
  template: z.string().min(1, 'Debes seleccionar una plantilla'),
})

type ProjectValues = z.infer<typeof projectSchema>

const NAME_SUGGESTIONS = [
  'Mi informe de tesis 2026',
  'Propuesta comercial — Cliente',
  'Manual del equipo (onboarding)',
  'Carpeta de investigación',
]

const NAME_CYCLE_MS = 3200
const CREATING_HINTS = [
  'Creando tu proyecto…',
  'Preparando la estructura…',
  'Casi listo…',
]

const MIN_PARAGRAPHS = 1
const MAX_PARAGRAPHS = 12

function sectionDraftsFromBuiltin(template: ProjectTemplateId): SectionDraft[] {
  return getPlannedSectionSeedsForTemplate(template).map((row) =>
    newDraftSection(row.title, row.minParagraphs)
  )
}

export default function NewProjectPage() {
  const [isLoading, setIsLoading] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [creatingHintIndex, setCreatingHintIndex] = useState(0)
  const [selectedTemplate, setSelectedTemplate] = useState<string>('blank')
  const [userTemplates, setUserTemplates] = useState<UserDocumentTemplateDto[]>([])
  const [sectionsDraft, setSectionsDraft] = useState<SectionDraft[]>(() =>
    sectionDraftsFromBuiltin('blank')
  )
  const [nameFocused, setNameFocused] = useState(false)
  const [suggestionIndex, setSuggestionIndex] = useState(0)
  const [searchFocused, setSearchFocused] = useState(false)
  const [templateSearch, setTemplateSearch] = useState('')
  const [allowedTemplates, setAllowedTemplates] = useState<ProjectTemplateId[] | null>(null)
  const [draftRestored, setDraftRestored] = useState(false)
  const [draftChecked, setDraftChecked] = useState(false)
  /** Restored sections win over the template defaults until the user picks another template. */
  const restoredSectionsRef = useRef<{ template: string; sections: SectionDraft[] } | null>(null)
  const nameFieldId = useId()
  const searchFieldId = useId()
  const router = useRouter()
  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    getValues,
    watch
  } = useForm<ProjectValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      template: 'blank'
    }
  })

  const nameValue = watch('name') ?? ''

  const nameReg = register('name')

  useEffect(() => {
    if (nameValue || nameFocused) return
    const t = setInterval(() => {
      setSuggestionIndex((i) => (i + 1) % NAME_SUGGESTIONS.length)
    }, NAME_CYCLE_MS)
    return () => clearInterval(t)
  }, [nameValue, nameFocused])

  useEffect(() => {
    if (!isCreating) return
    const timer = window.setInterval(() => {
      setCreatingHintIndex((i) => (i + 1) % CREATING_HINTS.length)
    }, 1200)
    return () => window.clearInterval(timer)
  }, [isCreating])

  useEffect(() => {
    void Promise.resolve().then(() => {
      const draft = readDraft<NewProjectDraft>(NEW_PROJECT_DRAFT_KEY)
      if (draft && (draft.name?.trim() || draft.sections?.length)) {
        setValue('name', draft.name ?? '')
        if (draft.template && isProjectTemplateRef(draft.template)) {
          restoredSectionsRef.current = { template: draft.template, sections: draft.sections ?? [] }
          setSelectedTemplate(draft.template)
          setValue('template', draft.template, { shouldValidate: true })
        }
        if (draft.sections?.length) setSectionsDraft(draft.sections)
        setDraftRestored(true)
      }
      setDraftChecked(true)
    })
  }, [setValue])

  const draftValue = useMemo<NewProjectDraft>(
    () => ({ name: nameValue, template: selectedTemplate, sections: sectionsDraft }),
    [nameValue, selectedTemplate, sectionsDraft]
  )
  useDraftAutosave(NEW_PROJECT_DRAFT_KEY, draftValue, draftChecked && !isCreating, (d) => !d.name.trim())

  const discardDraft = () => {
    clearDraft(NEW_PROJECT_DRAFT_KEY)
    restoredSectionsRef.current = null
    setValue('name', '')
    setSelectedTemplate('blank')
    setValue('template', 'blank', { shouldValidate: true })
    setSectionsDraft(sectionDraftsFromBuiltin('blank'))
    setDraftRestored(false)
  }

  const showNameGhost = !nameValue.trim() && !nameFocused

  const onSubmit = async (data: ProjectValues) => {
    setSubmitError('')
    const plannedSections: PlannedSectionPreference[] = sectionsDraft
      .map((row) => ({
        title: row.title.trim(),
        minParagraphs: Math.max(MIN_PARAGRAPHS, Math.min(MAX_PARAGRAPHS, Math.floor(row.minParagraphs || 0))),
      }))
      .filter((row) => row.title.length > 0)
    if (plannedSections.length === 0) {
      setSubmitError('Agrega al menos una sección con título antes de continuar.')
      return
    }
    setIsLoading(true)
    setIsCreating(true)
    if (!isProjectTemplateRef(data.template)) {
      setIsLoading(false)
      setIsCreating(false)
      setSubmitError('Selecciona una plantilla válida para continuar.')
      return
    }
    const builtinOk =
      isProjectTemplateId(data.template) &&
      (!allowedTemplates || allowedTemplates.includes(data.template as ProjectTemplateId))
    const userOk =
      isUserTemplateRef(data.template) &&
      userTemplates.some((u) => userTemplateToRef(u) === data.template)
    if (!builtinOk && !userOk) {
      setIsLoading(false)
      setIsCreating(false)
      setSubmitError('La plantilla seleccionada no está disponible.')
      return
    }
    const created = await createProject({
      name: data.name,
      template: data.template,
      fallbackSectionTitles: isUserTemplateRef(data.template)
        ? plannedSections.map((p) => p.title)
        : undefined,
    })
    setIsLoading(false)
    if (!created) {
      setIsCreating(false)
      setSubmitError('No pudimos crear el proyecto en este momento. Intenta de nuevo.')
      return
    }
    setGenerationPreferences(created.id, { plannedSections })
    // The planned titles also live on the server: localStorage is per browser and per domain,
    // and without them the requirements step saves only the brief (blank template = 0 sections).
    const bodyByTitle = new Map(
      (created.sections ?? []).map((s) => [s.title.trim().toLowerCase(), s.body])
    )
    await updateProject(created.id, {
      sections: plannedSections.map((p) => ({
        title: p.title,
        body: bodyByTitle.get(p.title.toLowerCase()) ?? '',
      })),
    }).catch(() => null)
    clearDraft(NEW_PROJECT_DRAFT_KEY)
    router.replace(`/projects/${created.id}/requirements`)
  }

  const handleTemplateSelect = (id: string) => {
    restoredSectionsRef.current = null
    setSelectedTemplate(id)
    setValue('template', id, { shouldValidate: true })
    setSubmitError('')
  }

  const templatePickerCards = useMemo((): WordTemplateCard[] => {
    const built = (allowedTemplates
      ? WORD_TEMPLATE_CARDS.filter((tpl) => allowedTemplates.includes(tpl.id))
      : WORD_TEMPLATE_CARDS) as WordTemplateCard[]
    const custom = userTemplates.map(userDocumentTemplateToPickerCard)
    return [...built, ...custom]
  }, [allowedTemplates, userTemplates])

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase()
    if (!q) return templatePickerCards
    return templatePickerCards.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.desc.toLowerCase().includes(q) ||
        t.structure.toLowerCase().includes(q)
    )
  }, [templateSearch, templatePickerCards])

  useEffect(() => {
    void listUserTemplates().then(setUserTemplates)
  }, [])

  useEffect(() => {
    void listAvailableTemplateIds().then((ids) => {
      setAllowedTemplates(ids)
      const current = getValues('template') ?? 'blank'
      if (!current || !isProjectTemplateRef(current)) {
        const fallback: ProjectTemplateId = ids[0] ?? 'blank'
        setSelectedTemplate(fallback)
        setValue('template', fallback, { shouldValidate: true })
        return
      }
      if (isProjectTemplateId(current)) {
        if (!ids.includes(current)) {
          const fallback: ProjectTemplateId = ids[0] ?? 'blank'
          setSelectedTemplate(fallback)
          setValue('template', fallback, { shouldValidate: true })
          return
        }
        setSelectedTemplate(current)
        return
      }
      setSelectedTemplate(current)
    })
  }, [getValues, setValue])

  useEffect(() => {
    if (!isUserTemplateRef(selectedTemplate)) return
    const uuid = selectedTemplate.slice(5)
    const ut = userTemplates.find((u) => u.id === uuid)
    if (!ut) return
    if (restoredSectionsRef.current?.template === selectedTemplate) {
      setSectionsDraft(restoredSectionsRef.current.sections)
      restoredSectionsRef.current = null
      return
    }
    setSectionsDraft(
      getPlannedSectionSeedsFromRows(ut.sections).map((row) =>
        newDraftSection(row.title, row.minParagraphs)
      )
    )
  }, [selectedTemplate, userTemplates])

  useEffect(() => {
    if (isUserTemplateRef(selectedTemplate)) return
    if (restoredSectionsRef.current?.template === selectedTemplate) {
      setSectionsDraft(restoredSectionsRef.current.sections)
      restoredSectionsRef.current = null
      return
    }
    if (isProjectTemplateId(selectedTemplate)) {
      setSectionsDraft(sectionDraftsFromBuiltin(selectedTemplate))
    }
  }, [selectedTemplate])

  useEffect(() => {
    const applyHash = () => {
      const h = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : ''
      const builtin = isProjectTemplateId(h) && (!allowedTemplates || allowedTemplates.includes(h))
      // Saved templates are linked as `#user:<uuid>` from Inicio: without this the page kept
      // «Documento en blanco» selected and the project was created with the wrong structure.
      const saved = isUserTemplateRef(h) && userTemplates.some((u) => userTemplateToRef(u) === h)
      if (h && (builtin || saved)) {
        setSelectedTemplate(h)
        setValue('template', h, { shouldValidate: true })
      }
    }
    applyHash()
    window.addEventListener('hashchange', applyHash)
    return () => window.removeEventListener('hashchange', applyHash)
  }, [allowedTemplates, userTemplates, setValue])

  if (isCreating) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-white p-6">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#185abd14,transparent_55%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_70%,#185abd10,transparent_55%)]" />
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative z-10 w-full max-w-md rounded-xl border border-[#E1DFDD] bg-white/95 px-6 py-8 text-center shadow-sm"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
          <h2 className="mt-4 text-2xl font-bold text-slate-900">Creando tu proyecto</h2>
          <AnimatePresence mode="wait">
            <motion.p
              key={creatingHintIndex}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mt-2 text-sm font-medium text-slate-500"
            >
              {CREATING_HINTS[creatingHintIndex]}
            </motion.p>
          </AnimatePresence>
        </motion.div>
      </div>
    )
  }

  return (
    <div className="relative min-h-full bg-[#FAFAFA] pb-20 font-poppins">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden opacity-[0.35]">
        <div className="absolute right-0 top-0 h-[420px] w-[420px] rounded-full bg-primary/[0.06] blur-[90px]" />
        <div className="absolute bottom-0 left-0 h-[320px] w-[320px] rounded-full bg-slate-300/20 blur-[70px]" />
      </div>

      <main className="relative z-10 mx-auto max-w-[1200px] px-4 pb-12 pt-8 sm:px-8 sm:pt-10 lg:px-10">
        <FloatingWorkspacePageHeading backHref="/projects" title="Nuevo proyecto" />
        {draftRestored && (
          <div
            role="status"
            className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-[#185ABD]/25 bg-[#F5F8FD] px-4 py-2.5 text-sm text-[#323130]"
          >
            <span>Recuperamos el borrador que dejaste sin terminar.</span>
            <button
              type="button"
              onClick={discardDraft}
              className="shrink-0 text-xs font-semibold text-[#185ABD] hover:underline"
            >
              Descartar y empezar de nuevo
            </button>
          </div>
        )}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-10 sm:space-y-12">
          <section className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">Nombre</p>
              <h2 className="text-xl font-semibold tracking-tight text-[#323130] sm:text-2xl">
                ¿Cómo se llama tu proyecto?
              </h2>
              <p className="text-sm text-[#605E5C]">Dale un nombre descriptivo; lo verás en el tablero y en el editor.</p>
            </div>
            <div className="space-y-3">
              <div className="relative">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor={nameFieldId}
                    className={cn(
                      'text-xs font-bold uppercase tracking-widest transition-colors duration-300',
                      nameFocused || nameValue ? 'text-primary' : 'text-slate-400'
                    )}
                  >
                    Nombre del proyecto
                  </label>
                  {nameValue.trim().length > 0 && (
                    <motion.span
                      initial={{ opacity: 0, x: 6 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="text-xs font-medium text-slate-400"
                    >
                      {nameValue.trim().length} caracteres
                    </motion.span>
                  )}
                </div>
                <div
                  className={cn(
                    'relative mt-1 border-b-2 transition-colors duration-500',
                    errors.name
                      ? 'border-red-400'
                      : nameFocused
                        ? 'border-primary/20'
                        : 'border-slate-200'
                  )}
                >
                  <input
                    id={nameFieldId}
                    autoComplete="off"
                    className={cn(
                      'relative z-10 w-full bg-transparent py-2 text-3xl font-bold text-slate-900',
                      'border-0 focus:outline-none focus:ring-0',
                      'placeholder:text-transparent',
                      'caret-primary'
                    )}
                    placeholder=" "
                    aria-describedby={`${nameFieldId}-hint`}
                    {...nameReg}
                    onFocus={() => {
                      setNameFocused(true)
                    }}
                    onBlur={(e) => {
                      setNameFocused(false)
                      nameReg.onBlur(e)
                    }}
                  />
                  <AnimatePresence mode="wait">
                    {showNameGhost && (
                      <motion.span
                        key={suggestionIndex}
                        initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
                        animate={{ opacity: 0.5, y: 0, filter: 'blur(0px)' }}
                        exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        className="pointer-events-none absolute left-0 top-2 z-0 line-clamp-1 pr-2 text-3xl font-bold text-slate-300"
                        aria-hidden
                      >
                        {NAME_SUGGESTIONS[suggestionIndex]}
                      </motion.span>
                    )}
                  </AnimatePresence>
                  <motion.span
                    className="pointer-events-none absolute bottom-[-2px] left-0 h-0.5 rounded-full bg-gradient-to-r from-primary to-blue-500"
                    initial={false}
                    animate={{
                      width: nameFocused || nameValue ? '100%' : '0%',
                      opacity: nameFocused ? 1 : 0.4,
                    }}
                    transition={{ type: 'spring', stiffness: 280, damping: 32 }}
                  />
                </div>
                <p id={`${nameFieldId}-hint`} className="mt-2 flex items-start gap-2 text-sm text-slate-500">
                  <Sparkles
                    className={cn(
                      'mt-0.5 h-4 w-4 shrink-0 transition-colors duration-500',
                      nameFocused && 'text-primary'
                    )}
                  />
                  <span>
                    {nameFocused
                      ? 'Escribe algo que reconozcas en un mes: tema, cliente o tipo de documento.'
                      : 'Pulsa aquí o deja que las sugerencias te inspiren (cambian solas).'}
                  </span>
                </p>
              </div>
              <AnimatePresence>
                {errors.name && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="text-sm font-bold text-red-500 flex items-center gap-1 overflow-hidden"
                  >
                    <Zap className="h-4 w-4 fill-current" /> {errors.name.message}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          </section>

          <section className="space-y-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">Plantillas</p>
                <h2 className="text-xl font-semibold tracking-tight text-[#323130] sm:text-2xl">
                  Elige una plantilla
                </h2>
                <p className="text-sm text-[#605E5C]">
                  Selecciona el formato guía que usará la IA; las secciones del siguiente paso se alinean a esta
                  plantilla.
                </p>
              </div>
              <div className="w-full shrink-0 lg:max-w-xs">
                <label
                  htmlFor={searchFieldId}
                  className="sr-only"
                >
                  Filtrar plantillas por nombre o descripción
                </label>
                <div className="relative">
                  <motion.div
                    className="pointer-events-none absolute inset-0 rounded-full bg-primary/0"
                    animate={{
                      boxShadow: searchFocused
                        ? '0 0 0 3px rgba(66, 184, 131, 0.2)'
                        : '0 0 0 0px rgba(66, 184, 131, 0)',
                    }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  />
                  <Search
                    className={cn(
                      'absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors duration-300',
                      searchFocused ? 'text-primary' : 'text-slate-400'
                    )}
                    aria-hidden
                  />
                  <input
                    id={searchFieldId}
                    type="search"
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setSearchFocused(false)}
                    className={cn(
                      'w-full rounded-full border bg-white/90 py-2.5 pl-10 text-sm',
                      templateSearch ? 'pr-20' : 'pr-4',
                      'text-slate-800 placeholder:text-slate-300',
                      'border-slate-200 transition-[border-color,background-color] duration-300',
                      'focus:outline-none focus:border-primary/40 focus:bg-white',
                      'placeholder:transition-opacity placeholder:duration-200',
                      searchFocused && 'placeholder:opacity-60'
                    )}
                    placeholder="Buscar: informe, wiki, propuesta…"
                    autoComplete="off"
                    aria-label="Buscar plantillas"
                  />
                  <AnimatePresence>
                    {templateSearch && (
                      <motion.button
                        type="button"
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ duration: 0.2 }}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        onClick={() => setTemplateSearch('')}
                        aria-label="Limpiar búsqueda"
                      >
                        Limpiar
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>
                <p className="mt-1.5 pl-1 text-xs text-[#605E5C]">
                  {templateSearch.trim()
                    ? `Mostrando ${filteredTemplates.length} de ${templatePickerCards.length}`
                    : 'Incluye tus plantillas guardadas. Prueba: «informe», «tesis»…'}
                </p>
              </div>
            </div>

            {filteredTemplates.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-lg border border-dashed border-[#C8C6C4] bg-white px-6 py-12 text-center shadow-sm"
              >
                <p className="text-sm font-semibold text-[#323130]">No hay plantillas con «{templateSearch}»</p>
                <p className="mt-1 text-sm text-[#605E5C]">Prueba otra palabra o limpia el buscador.</p>
                <button
                  type="button"
                  onClick={() => setTemplateSearch('')}
                  className="mt-4 text-sm font-bold text-primary underline-offset-2 hover:underline"
                >
                  Quitar filtro
                </button>
              </motion.div>
            ) : (
              <div className="rounded-xl border border-[#E1DFDD] bg-white p-4 shadow-sm sm:p-6">
                <WordTemplatePicker
                  mode="select"
                  selectedId={selectedTemplate}
                  onSelect={(id) => handleTemplateSelect(id)}
                  items={filteredTemplates}
                  hrefCreateCustomTemplate="/projects/templates/new"
                />
              </div>
            )}
            {errors.template && (
              <p className="mt-2 text-sm font-bold text-red-600">{errors.template.message}</p>
            )}
            {submitError && (
              <p role="alert" className="mt-2 text-sm font-semibold text-red-600">
                {submitError}
              </p>
            )}
          </section>

          <section className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">Estructura</p>
              <h2 className="text-xl font-semibold tracking-tight text-[#323130] sm:text-2xl">
                Organiza las secciones del documento
              </h2>
              <p className="text-sm text-[#605E5C]">
                Este es el índice que la IA seguirá al redactar. Parte de la plantilla que elegiste: renombra, reordena,
                agrega o quita secciones y ajusta cuánto debe extenderse cada una.
              </p>
            </div>

            <div className="rounded-xl border border-[#E1DFDD] bg-white p-4 shadow-sm sm:p-6">
              <PlannedSectionsEditor sections={sectionsDraft} onChange={setSectionsDraft} />
            </div>
          </section>

          <div className="flex flex-col items-center justify-between gap-6 border-t border-[#E1DFDD] pt-8 sm:flex-row">
            <div className="flex items-center gap-2 text-sm font-medium text-[#605E5C]">
              <Plus className="h-4 w-4 shrink-0 text-primary" />
              Después de crear, te pediremos requisitos previos antes de abrir el editor.
            </div>
            <motion.button
              type="submit"
              disabled={isLoading}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="flex w-full items-center justify-center gap-3 rounded-md bg-[#185ABD] px-10 py-3.5 text-base font-semibold text-white shadow-md transition hover:bg-[#124a9c] disabled:opacity-50 sm:w-auto"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Creando proyecto...
                </>
              ) : (
                <>
                  Comenzar proyecto
                  <ArrowRight className="h-5 w-5" />
                </>
              )}
            </motion.button>
          </div>
        </form>
      </main>
    </div>
  )
}
