'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Sparkles, FileSearch, ListChecks, Wand2, ArrowRight } from 'lucide-react'
import { getProject, updateProject } from '@/lib/projectsStorage'
import {
  createPrepareJob,
  getPrepareStatus,
  getProjectRequirements,
  getProjectRequirementsStatus,
  type ReasoningEffort,
  sendAiEditMessage,
  streamPrepareEvents,
} from '@/lib/projectApi'
import { getGenerationPreferences } from '@/lib/generationPreferences'

type Phase = {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}

const PROCESS_PHASES: Phase[] = [
  { id: 'receive', label: 'Recibiendo requisitos del proyecto', icon: Sparkles },
  { id: 'docs', label: 'Leyendo documentos y anexos', icon: FileSearch },
  { id: 'sections', label: 'Acomodando estructura y secciones', icon: ListChecks },
  { id: 'draft', label: 'Preparando base para generar contenido', icon: Wand2 },
]

const INTRO_SLIDES = [
  {
    title: 'Paso 1: la IA recibe tu contexto',
    body: 'Tomamos tus requisitos, objetivo, audiencia y tono para definir una base coherente.',
  },
  {
    title: 'Paso 2: interpreta anexos y referencias',
    body: 'Se consideran documentos adjuntos y notas para alinear el documento con tu material.',
  },
  {
    title: 'Paso 3: organiza y prepara la estructura',
    body: 'Se acomoda una estructura inicial para que entres al editor con mejor punto de partida.',
  },
]

export default function PreparandoProyectoPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = typeof params.id === 'string' ? params.id : ''

  const [booting, setBooting] = useState(true)
  const [projectName, setProjectName] = useState('')
  const [showIntro, setShowIntro] = useState(false)
  const [slide, setSlide] = useState(0)
  const [progress, setProgress] = useState(0)
  const [statusMessage, setStatusMessage] = useState('Iniciando…')
  const [prepareFailed, setPrepareFailed] = useState<string | null>(null)
  const [activeSectionLabel, setActiveSectionLabel] = useState('')
  const [activeStageLabel, setActiveStageLabel] = useState('')
  const [activeSectionWords, setActiveSectionWords] = useState(0)
  const [completedSections, setCompletedSections] = useState(0)
  const [totalSections, setTotalSections] = useState(0)
  const composingRef = useRef(false)

  const extractMarkdown = useCallback((raw: string) => {
    const fenced = raw.match(/```(?:markdown|md)?\s*([\s\S]*?)```/i)
    return (fenced?.[1] ?? raw).trim()
  }, [])

  const composeDocumentBySections = useCallback(async () => {
    const project = await getProject(projectId)
    if (!project?.sections?.length) return true

    const requirements = await getProjectRequirements(projectId).catch(() => null)
    const context = [
      requirements?.contexto ? `Contexto: ${requirements.contexto}` : '',
      requirements?.historias ? `Antecedentes: ${requirements.historias}` : '',
      requirements?.documentos ? `Documentos: ${requirements.documentos}` : '',
      requirements?.ideas ? `Ideas clave: ${requirements.ideas}` : '',
      requirements?.objetivo ? `Objetivo: ${requirements.objetivo}` : '',
      requirements?.audiencia ? `Audiencia: ${requirements.audiencia}` : '',
      requirements?.tono ? `Tono: ${requirements.tono}` : '',
    ]
      .filter(Boolean)
      .join('\n')

    const sections = project.sections.map((s) => ({ ...s }))
    setTotalSections(sections.length)
    setCompletedSections(0)
    const outline = sections.map((s, i) => `${i + 1}. ${s.title}`).join('\n')
    let accumulated = ''

    const generationPrefs = getGenerationPreferences(projectId)
    const extensiveMode = !!generationPrefs.extensiveMode
    const sectionReasoningEffort: ReasoningEffort = extensiveMode ? 'high' : 'low'

    const countWords = (text: string) =>
      (text || '')
        .replace(/[#>*`_-]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length

    const countParagraphs = (text: string) => {
      const blocks = (text || '')
        .split(/\n{2,}/)
        .map((b) => b.trim())
        .filter(Boolean)
      return blocks.filter((b) => !/^#{1,6}\s+/.test(b) && !/^\s*[-*]\s+/.test(b)).length
    }

    const cleanSectionHeading = (text: string, title: string) => {
      const normalized = (text || '').trim()
      const headingRegex = new RegExp(`^#{1,3}\\s*${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i')
      return normalized.replace(headingRegex, '').trim()
    }

    const extractAiSectionPayload = (raw: string, fallbackTitle: string) => {
      const text = extractMarkdown(raw || '')
      const titleMatch = text.match(/(?:^|\n)Titulo(?:\s+sugerido)?\s*:\s*(.+)/i)
      const contentMatch = text.match(/(?:^|\n)Contenido\s*:\s*([\s\S]*)$/i)
      const nextTitle = (titleMatch?.[1] ?? fallbackTitle).trim() || fallbackTitle
      const contentSource = (contentMatch?.[1] ?? text).trim()
      const cleaned = cleanSectionHeading(contentSource, nextTitle)
      return { title: nextTitle, body: cleaned || contentSource }
    }

    for (let i = 0; i < sections.length; i += 1) {
      const section = sections[i]
      const existing = section.body.trim()

      setStatusMessage(`Redactando sección ${i + 1}/${sections.length}: ${section.title}`)
      setActiveSectionLabel(section.title)
      setActiveSectionWords(countWords(section.body))
      setProgress(Math.max(76, Math.min(98, 76 + Math.round(((i + 1) / sections.length) * 22))))

      // Generación robusta por etapas con el mismo endpoint:
      // 1) borrador base, 2) ampliación, 3) enriquecimiento final.
      const stages = [
        {
          label: 'borrador',
          instruction:
            `Escribe un borrador sólido de esta sección en markdown, con subtítulos y párrafos claros.${extensiveMode ? ' Apunta a mínimo 7 párrafos desarrollados.' : ''} Devuelve formato: "Titulo sugerido: ...\\nContenido:\\n..."`,
        },
        {
          label: 'ampliación',
          instruction:
            `Amplía esta misma sección con más detalle, ejemplos y desarrollo argumental.${extensiveMode ? ' Asegura mínimo 7 párrafos sustantivos.' : ''} Devuelve formato: "Titulo sugerido: ...\\nContenido:\\n..."`,
        },
        {
          label: 'profundización',
          instruction:
            `Reescribe la sección completa integrando todo lo anterior, con mayor profundidad y coherencia.${extensiveMode ? ' Debe quedar con al menos 7 párrafos desarrollados.' : ''} Devuelve formato: "Titulo sugerido: ...\\nContenido:\\n..."`,
        },
      ]

      let workingBody = existing
      for (let s = 0; s < stages.length; s += 1) {
        const stage = stages[s]
        setStatusMessage(
          `Redactando ${section.title} · ${stage.label} (${s + 1}/${stages.length})`
        )
        setActiveStageLabel(stage.label)

        const prompt = [
          'Eres un redactor experto.',
          stage.instruction,
          'No incluyas explicaciones ni prefacios, solo markdown final de la sección.',
          '',
          `Sección objetivo: ${section.title}`,
          '',
          'Estructura completa del documento:',
          outline,
          '',
          context ? `Contexto del proyecto:\n${context}` : '',
          accumulated ? `Secciones ya cerradas:\n${accumulated}` : '',
          workingBody ? `Versión actual de esta sección:\n${workingBody}` : '',
        ]
          .filter(Boolean)
          .join('\n')

        const message = await sendAiEditMessage({
          projectId,
          prompt,
          reasoning: { effort: sectionReasoningEffort },
        })
        const generated = extractAiSectionPayload(message.response || '', section.title)
        if (generated.body) {
          section.title = generated.title
          workingBody = generated.body
          setActiveSectionWords(countWords(workingBody))
        }
      }

      // Si aún quedó corta, pasadas extra para alargar/profundizar.
      const minParagraphs = extensiveMode ? 7 : 3
      const minWords = extensiveMode ? 520 : 260
      let extraPass = 0
      while (
        (countWords(workingBody) < minWords || countParagraphs(workingBody) < minParagraphs) &&
        extraPass < (extensiveMode ? 4 : 1)
      ) {
        extraPass += 1
        setStatusMessage(
          `Extendiendo ${section.title} (${extraPass}/${extensiveMode ? 4 : 1}) para mayor profundidad…`
        )
        const prompt = [
          'Amplía esta sección y entrégala completa en markdown.',
          `Requisito de salida: mínimo ${minParagraphs} párrafos sustantivos y alta profundidad argumental.`,
          'Mantén tono formal, añade más desarrollo, ejemplos y transición entre ideas.',
          `Sección: ${section.title}`,
          context ? `Contexto:\n${context}` : '',
          `Texto actual:\n${workingBody}`,
          'Devuelve formato: "Titulo sugerido: ...\\nContenido:\\n..."',
        ]
          .filter(Boolean)
          .join('\n')
        const extra = await sendAiEditMessage({
          projectId,
          prompt,
          reasoning: { effort: sectionReasoningEffort },
        })
        const expanded = extractAiSectionPayload(extra.response || '', section.title)
        if (expanded.body && countWords(expanded.body) >= countWords(workingBody)) {
          section.title = expanded.title
          workingBody = expanded.body
          setActiveSectionWords(countWords(workingBody))
        }
      }

      section.body = workingBody
      accumulated += `## ${section.title}\n${workingBody}\n\n`
      setCompletedSections(i + 1)
      setActiveStageLabel('guardando')

      await updateProject(projectId, {
        sections: sections.map((s) => ({ id: s.id, title: s.title, body: s.body })),
      })
    }

    return true
  }, [extractMarkdown, projectId])

  const finalizeDraftAndOpenEditor = useCallback(async () => {
    if (composingRef.current) return
    composingRef.current = true
    try {
      setStatusMessage('Generando borrador final por secciones…')
      const ok = await composeDocumentBySections()
      if (!ok) {
        setPrepareFailed('No se pudo generar el borrador por secciones.')
        return
      }
      setActiveSectionLabel('Finalizado')
      setActiveStageLabel('completo')
      setProgress(100)
      router.replace(`/proyectos/${projectId}/editar`)
    } catch (error) {
      setPrepareFailed(
        error instanceof Error ? error.message : 'Error al generar contenido por secciones.'
      )
    } finally {
      composingRef.current = false
    }
  }, [composeDocumentBySections, projectId, router])

  useEffect(() => {
    const load = async () => {
      if (!projectId) {
        router.replace('/proyectos')
        return
      }
      const project = await getProject(projectId)
      if (!project) {
        router.replace('/proyectos')
        return
      }
      try {
        const requirements = await getProjectRequirementsStatus(projectId)
        if (!requirements.hasRequirements) {
          router.replace(`/proyectos/${projectId}/requisitos`)
          return
        }
      } catch {
        router.replace(`/proyectos/${projectId}/requisitos`)
        return
      }
      setProjectName(project.name)
      setBooting(false)
    }
    void load()
  }, [projectId, router])

  useEffect(() => {
    if (booting || showIntro) return
    let cancelled = false
    let intervalId: number | undefined
    let stopStream: (() => void) | null = null
    const startPollingFallback = () => {
      intervalId = window.setInterval(async () => {
        if (cancelled) return
        try {
          const job = await getPrepareStatus(projectId)
          if (cancelled) return
          setProgress(Math.max(0, Math.min(100, job.progress || 0)))
          setStatusMessage(job.message || 'Procesando...')
          if (job.status === 'done') {
            window.clearInterval(intervalId)
            void finalizeDraftAndOpenEditor()
          } else if (job.status === 'failed' || job.status === 'cancelled') {
            window.clearInterval(intervalId)
            setPrepareFailed(job.message || 'La preparación IA falló.')
          }
        } catch (error) {
          window.clearInterval(intervalId)
          setPrepareFailed(error instanceof Error ? error.message : 'No se pudo consultar la preparación.')
        }
      }, 1200)
    }
    const run = async () => {
      try {
        const generationPrefs = getGenerationPreferences(projectId)
        const prepareReasoningEffort: ReasoningEffort = generationPrefs.extensiveMode ? 'high' : 'medium'
        const createdJob = await createPrepareJob(projectId, {
          reasoning: { effort: prepareReasoningEffort },
        })
        setStatusMessage(createdJob.message || 'Preparando...')
        setProgress(Math.max(0, Math.min(100, createdJob.progress || 0)))
      } catch (error) {
        setPrepareFailed(error instanceof Error ? error.message : 'No se pudo iniciar la preparación.')
        return
      }
      try {
        stopStream = await streamPrepareEvents(projectId, {
          onEvent: (event, payload) => {
            if (cancelled) return
            if (typeof payload.progress === 'number') {
              setProgress(Math.max(0, Math.min(100, payload.progress)))
            }
            if (payload.message) setStatusMessage(payload.message)
            if (event === 'completed') {
              void finalizeDraftAndOpenEditor()
            }
            if (event === 'failed') {
              setPrepareFailed(payload.message || 'La preparación IA falló.')
            }
          },
          onError: () => {
            if (!cancelled) startPollingFallback()
          },
        })
      } catch {
        startPollingFallback()
      }
    }
    void run()
    return () => {
      cancelled = true
      if (intervalId) window.clearInterval(intervalId)
      stopStream?.()
    }
  }, [booting, finalizeDraftAndOpenEditor, projectId, router, showIntro])

  const activePhaseIndex = useMemo(() => {
    return Math.min(
      PROCESS_PHASES.length - 1,
      Math.floor((progress / 100) * PROCESS_PHASES.length)
    )
  }, [progress])

  if (booting) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="relative min-h-[calc(100vh-3rem)] overflow-hidden bg-[radial-gradient(circle_at_15%_20%,#42b8831a,transparent_35%),radial-gradient(circle_at_85%_10%,#185abd14,transparent_35%),linear-gradient(180deg,#f8fafc_0%,#f6f9f8_100%)] px-6 py-10 sm:px-10">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-16 top-1/3 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute -right-20 top-16 h-64 w-64 rounded-full bg-sky-300/15 blur-3xl" />
      </div>
      <div className="relative z-10 mx-auto max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#605E5C]">
          Proyecto: {projectName || 'Sin título'}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#323130]">
          Preparando documento con IA
        </h1>
        <p className="mt-1 text-sm text-[#605E5C]">
          Estamos construyendo un borrador robusto sección por sección.
        </p>

        <AnimatePresence mode="wait">
          {showIntro ? (
            <motion.div
              key={`intro-${slide}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mt-6 border border-[#D1D1D1] bg-white p-6"
            >
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-primary">
                Introducción rápida
              </p>
              <h2 className="mt-2 text-xl font-bold text-slate-900">{INTRO_SLIDES[slide].title}</h2>
              <p className="mt-2 text-sm text-slate-600">{INTRO_SLIDES[slide].body}</p>
              <div className="mt-6 flex items-center justify-between">
                <button
                  type="button"
                  className="text-sm font-semibold text-slate-500 hover:text-slate-800"
                  onClick={() => setShowIntro(false)}
                >
                  Saltar introducción
                </button>
                {slide < INTRO_SLIDES.length - 1 ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-md bg-[#185ABD] px-4 py-2 text-sm font-semibold text-white"
                    onClick={() => setSlide((s) => s + 1)}
                  >
                    Siguiente
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-md bg-[#185ABD] px-4 py-2 text-sm font-semibold text-white"
                    onClick={() => setShowIntro(false)}
                  >
                    Empezar preparación
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="loading"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-6 overflow-hidden rounded-2xl border border-[#D1D1D1] bg-white/95 p-6 shadow-[0_20px_60px_-30px_rgba(15,23,42,0.35)] backdrop-blur-sm"
            >
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-[11px] font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                Modo generación inteligente
              </div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Procesando con IA... {progress}%
              </div>
              {prepareFailed && (
                <p className="mt-2 text-sm font-semibold text-red-600">{prepareFailed}</p>
              )}
              {!prepareFailed && (
                <p className="mt-2 text-sm text-slate-600">{statusMessage}</p>
              )}
              {!prepareFailed && (
                <div className="mt-3 grid gap-2 rounded-md border border-[#E1DFDD] bg-[#FAFAFA] p-3 text-xs text-[#323130] sm:grid-cols-2">
                  <p>
                    <span className="font-semibold">Sección actual:</span>{' '}
                    {activeSectionLabel || 'Iniciando'}
                  </p>
                  <p>
                    <span className="font-semibold">Etapa:</span>{' '}
                    {activeStageLabel || 'arranque'}
                  </p>
                  <p>
                    <span className="font-semibold">Palabras sección:</span>{' '}
                    {activeSectionWords}
                  </p>
                  <p>
                    <span className="font-semibold">Avance secciones:</span>{' '}
                    {completedSections}/{totalSections || '...'}
                  </p>
                </div>
              )}
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#ECECEC]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary via-emerald-400 to-sky-500 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              {!prepareFailed && (
                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500 [animation-delay:140ms]" />
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500 [animation-delay:280ms]" />
                  Redactando y consolidando contenido en tiempo real
                </div>
              )}

              <ul className="mt-5 space-y-2 rounded-xl border border-[#E8E8E8] bg-[#FCFCFC] p-3">
                {PROCESS_PHASES.map((phase, idx) => {
                  const Icon = phase.icon
                  const isDone = idx < activePhaseIndex
                  const isActive = idx === activePhaseIndex
                  return (
                    <li
                      key={phase.id}
                      className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                        isDone ? 'text-emerald-700' : isActive ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${isActive ? 'animate-pulse' : ''}`} />
                      {phase.label}
                    </li>
                  )
                })}
              </ul>

              <div className="mt-6 text-right">
                <button
                  type="button"
                  className="text-sm font-semibold text-slate-500 hover:text-slate-800"
                  onClick={() => router.replace(`/proyectos/${projectId}/editar`)}
                >
                  Omitir espera e ir al editor
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
