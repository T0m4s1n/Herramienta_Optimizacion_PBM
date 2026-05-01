'use client'

import { useState, useEffect, useId, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { motion, AnimatePresence, Reorder, useDragControls } from 'framer-motion'
import {
  Plus,
  Minus,
  ArrowRight,
  Rocket,
  Loader2,
  ChevronLeft,
  Search,
  Zap,
  Sparkles,
  GripVertical,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createProject } from '@/lib/projectsStorage'
import { isProjectTemplateId, type ProjectTemplateId } from '@/lib/projectTypes'
import { WordTemplatePicker, WORD_TEMPLATE_CARDS } from '@/components/WordTemplatePicker'
import { listAvailableTemplateIds } from '@/lib/templatesApi'
import { setGenerationPreferences, type PlannedSectionPreference } from '@/lib/generationPreferences'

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
  'Creando proyecto en backend...',
  'Preparando estructura base...',
  'Sincronizando datos iniciales...',
]

type SectionDraft = {
  id: string
  title: string
  minParagraphs: number
}

const MIN_PARAGRAPHS = 1
const MAX_PARAGRAPHS = 12

function newDraftSection(seed = ''): SectionDraft {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `sec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  return { id, title: seed, minParagraphs: 3 }
}

function SectionDraftRow({
  row,
  index,
  canRemove,
  onTitleChange,
  onParagraphsChange,
  onRemove,
}: {
  row: SectionDraft
  index: number
  canRemove: boolean
  onTitleChange: (id: string, title: string) => void
  onParagraphsChange: (id: string, value: number) => void
  onRemove: (id: string) => void
}) {
  const dragControls = useDragControls()

  return (
    <Reorder.Item
      value={row}
      dragListener={false}
      dragControls={dragControls}
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      whileDrag={{
        scale: 1.02,
        zIndex: 20,
        boxShadow: '0 18px 44px -12px rgba(15, 23, 42, 0.22)',
        borderRadius: 12,
      }}
      className={cn(
        'relative grid gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-[auto_1fr_auto_auto]'
      )}
    >
      <button
        type="button"
        className="flex touch-none items-start justify-center rounded-md pt-6 text-slate-400 hover:bg-slate-200/50 hover:text-slate-600 sm:pt-7"
        aria-label="Arrastrar para reordenar"
        title="Arrastrar para reordenar"
        onPointerDown={(e) => dragControls.start(e)}
      >
        <GripVertical className="h-5 w-5 shrink-0" strokeWidth={2} />
      </button>
      <div>
        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Sección {index + 1}
        </label>
        <input
          value={row.title}
          onChange={(e) => onTitleChange(row.id, e.target.value)}
          placeholder="Ej. Marco teórico"
          className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-primary/40 focus:outline-none"
        />
      </div>

      <div className="sm:w-[190px]">
        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Mín. párrafos</label>
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onParagraphsChange(row.id, row.minParagraphs - 1)}
            className="rounded-md border border-slate-200 bg-white p-2 text-slate-500 hover:text-slate-700"
            aria-label="Reducir mínimo de párrafos"
          >
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="number"
            min={MIN_PARAGRAPHS}
            max={MAX_PARAGRAPHS}
            value={row.minParagraphs}
            onChange={(e) => onParagraphsChange(row.id, Number(e.target.value))}
            className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-center text-sm text-slate-800 focus:border-primary/40 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onParagraphsChange(row.id, row.minParagraphs + 1)}
            className="rounded-md border border-slate-200 bg-white p-2 text-slate-500 hover:text-slate-700"
            aria-label="Aumentar mínimo de párrafos"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex items-end justify-end sm:justify-start">
        <button
          type="button"
          onClick={() => onRemove(row.id)}
          disabled={!canRemove}
          className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Quitar
        </button>
      </div>
    </Reorder.Item>
  )
}

export default function NewProjectPage() {
  const [isLoading, setIsLoading] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [creatingHintIndex, setCreatingHintIndex] = useState(0)
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplateId>('blank')
  const [sectionsDraft, setSectionsDraft] = useState<SectionDraft[]>([
    newDraftSection('Introducción'),
    newDraftSection('Desarrollo'),
    newDraftSection('Conclusiones'),
  ])
  const [nameFocused, setNameFocused] = useState(false)
  const [suggestionIndex, setSuggestionIndex] = useState(0)
  const [searchFocused, setSearchFocused] = useState(false)
  const [templateSearch, setTemplateSearch] = useState('')
  const [allowedTemplates, setAllowedTemplates] = useState<ProjectTemplateId[] | null>(null)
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

  const filteredTemplates = useMemo(() => {
    const source = allowedTemplates
      ? WORD_TEMPLATE_CARDS.filter((tpl) => allowedTemplates.includes(tpl.id))
      : WORD_TEMPLATE_CARDS
    const q = templateSearch.trim().toLowerCase()
    if (!q) return source
    return source.filter(
      (t) => t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q)
    )
  }, [templateSearch, allowedTemplates])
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
    if (!isProjectTemplateId(data.template)) {
      setIsLoading(false)
      setIsCreating(false)
      setSubmitError('Selecciona una plantilla válida para continuar.')
      return
    }
    if (allowedTemplates && !allowedTemplates.includes(data.template)) {
      setIsLoading(false)
      setIsCreating(false)
      setSubmitError('La plantilla seleccionada no está disponible en este backend.')
      return
    }
    const created = await createProject({ name: data.name, template: data.template })
    setIsLoading(false)
    if (!created) {
      setIsCreating(false)
      setSubmitError('No pudimos crear el proyecto en este momento. Intenta de nuevo.')
      return
    }
    setGenerationPreferences(created.id, { plannedSections })
    router.replace(`/proyectos/${created.id}/requisitos`)
  }

  const handleTemplateSelect = (id: ProjectTemplateId) => {
    setSelectedTemplate(id)
    setValue('template', id, { shouldValidate: true })
    setSubmitError('')
  }

  const updateSectionTitle = (id: string, nextTitle: string) => {
    setSectionsDraft((prev) => prev.map((row) => (row.id === id ? { ...row, title: nextTitle } : row)))
  }

  const updateSectionParagraphs = (id: string, value: number) => {
    const parsed = Number.isFinite(value) ? value : 3
    const bounded = Math.max(MIN_PARAGRAPHS, Math.min(MAX_PARAGRAPHS, Math.floor(parsed)))
    setSectionsDraft((prev) => prev.map((row) => (row.id === id ? { ...row, minParagraphs: bounded } : row)))
  }

  const addSectionDraft = () => {
    setSectionsDraft((prev) => [...prev, newDraftSection('Nueva sección')])
  }

  const removeSectionDraft = (id: string) => {
    setSectionsDraft((prev) => (prev.length <= 1 ? prev : prev.filter((row) => row.id !== id)))
  }

  useEffect(() => {
    void listAvailableTemplateIds().then((ids) => {
      setAllowedTemplates(ids)
      const current = getValues('template') ?? 'blank'
      if (!current || !isProjectTemplateId(current) || !ids.includes(current)) {
        const fallback: ProjectTemplateId = ids[0] ?? 'blank'
        setSelectedTemplate(fallback)
        setValue('template', fallback, { shouldValidate: true })
        return
      }
      setSelectedTemplate(current)
    })
  }, [getValues, setValue])

  useEffect(() => {
    const applyHash = () => {
      const h = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : ''
      if (h && isProjectTemplateId(h) && (!allowedTemplates || allowedTemplates.includes(h))) {
        setSelectedTemplate(h)
        setValue('template', h, { shouldValidate: true })
      }
    }
    applyHash()
    window.addEventListener('hashchange', applyHash)
    return () => window.removeEventListener('hashchange', applyHash)
  }, [allowedTemplates, setValue])

  if (isCreating) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-white p-6">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#42b88314,transparent_55%)]" />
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

      <header className="sticky top-0 z-40 border-b border-[#E1DFDD] bg-[#FAFAFA]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-4 sm:h-16 sm:px-8 lg:px-10">
          <div className="flex items-center gap-4">
            <Link href="/proyectos" className="p-2 hover:bg-slate-100 rounded-lg transition-colors">
              <ChevronLeft className="h-5 w-5 text-slate-500" />
            </Link>
            <div className="h-6 w-[1px] bg-slate-200" />
            <h1 className="text-base font-semibold tracking-tight text-[#323130] sm:text-lg">Nuevo proyecto</h1>
          </div>
          <div className="flex items-center gap-2 text-[#605E5C]">
            <Rocket className="h-5 w-5 text-primary" strokeWidth={1.75} />
            <span className="hidden text-xs font-bold uppercase tracking-widest sm:inline">Wordy</span>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1200px] px-4 pb-12 pt-8 sm:px-8 sm:pt-10 lg:px-10">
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
                    className="pointer-events-none absolute bottom-[-2px] left-0 h-0.5 rounded-full bg-gradient-to-r from-primary to-emerald-400"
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
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">Estructura</p>
              <h2 className="text-xl font-semibold tracking-tight text-[#323130] sm:text-2xl">
                Define secciones y mínimo por sección
              </h2>
              <p className="text-sm text-[#605E5C]">
                Esto guía a la IA antes de generar el documento para que respete la profundidad esperada. Arrastra
                las filas para cambiar el orden.
              </p>
            </div>

            <div className="rounded-xl border border-[#E1DFDD] bg-white p-4 shadow-sm sm:p-6">
              <Reorder.Group
                axis="y"
                values={sectionsDraft}
                onReorder={setSectionsDraft}
                className="flex flex-col gap-3"
              >
                {sectionsDraft.map((row, idx) => (
                  <SectionDraftRow
                    key={row.id}
                    row={row}
                    index={idx}
                    canRemove={sectionsDraft.length > 1}
                    onTitleChange={updateSectionTitle}
                    onParagraphsChange={updateSectionParagraphs}
                    onRemove={removeSectionDraft}
                  />
                ))}
              </Reorder.Group>

              <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <p className="text-xs text-slate-500">
                  Rango permitido: {MIN_PARAGRAPHS} a {MAX_PARAGRAPHS} párrafos por sección.
                </p>
                <button
                  type="button"
                  onClick={addSectionDraft}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar sección
                </button>
              </div>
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
                  Selecciona el formato guía que usará la IA para construir el documento.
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
                    ? `Mostrando ${filteredTemplates.length} de ${WORD_TEMPLATE_CARDS.length}`
                    : 'Prueba: «informe», «comercial» o «wiki»'}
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
