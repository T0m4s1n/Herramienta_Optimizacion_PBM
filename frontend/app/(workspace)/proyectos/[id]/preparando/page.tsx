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
  sendAiEditMessageStream,
  streamPrepareEvents,
} from '@/lib/projectApi'
import { getGenerationPreferences } from '@/lib/generationPreferences'
import { ApiError } from '@/lib/pbmApi'
import { projectHasRequiredBrief } from '@/lib/projectBrief'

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
  const [plannedAiResponses, setPlannedAiResponses] = useState(0)
  const [completedAiResponses, setCompletedAiResponses] = useState(0)
  const composingRef = useRef(false)
  const cancelledByErrorRef = useRef(false)
  const pollingIntervalRef = useRef<number | undefined>(undefined)
  const stopStreamRef = useRef<(() => void) | null>(null)

  const cancelProcess = useCallback((message: string) => {
    cancelledByErrorRef.current = true
    if (pollingIntervalRef.current) {
      window.clearInterval(pollingIntervalRef.current)
      pollingIntervalRef.current = undefined
    }
    stopStreamRef.current?.()
    stopStreamRef.current = null
    setPrepareFailed(message)
    setStatusMessage('Proceso cancelado por error.')
    setActiveStageLabel('cancelado')
  }, [])

  const toPrepareErrorMessage = useCallback((error: unknown) => {
    if (error instanceof ApiError) {
      if (error.code === 'TIMEOUT' || error.code === 'AI_PROVIDER_TIMEOUT') {
        return 'La IA tardó demasiado en responder. Intenta nuevamente en unos segundos.'
      }
      if (error.code === 'NETWORK') {
        return 'No pudimos contactar a la IA por un problema de red/CORS. Reintenta en un momento.'
      }
      if (error.status === 400 || error.code === 'VALIDATION_ERROR' || error.code === 'UNKNOWN') {
        return 'La IA no pudo procesar la solicitud en este intento. Ajusta requisitos o reintenta.'
      }
      return error.message || 'Error inesperado al generar con IA.'
    }
    return error instanceof Error
      ? error.message
      : 'La IA no respondió correctamente. Intenta nuevamente.'
  }, [])

  const extractMarkdown = useCallback((raw: string) => {
    const fenced = raw.match(/```(?:markdown|md)?\s*([\s\S]*?)```/i)
    return (fenced?.[1] ?? raw).trim()
  }, [])

  const composeDocumentBySections = useCallback(async () => {
    if (cancelledByErrorRef.current) return false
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
    const sectionRequestTimeoutMs = extensiveMode ? 240000 : 120000
    const requiredExtraPassesPerSection = extensiveMode ? 4 : 1
    const totalPlannedResponses = sections.length * (3 + requiredExtraPassesPerSection)
    setPlannedAiResponses(totalPlannedResponses)
    setCompletedAiResponses(0)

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

    const sendAiMessageWithRetry = async (
      prompt: string,
      preferredEffort: ReasoningEffort,
      sectionLabel: string
    ) => {
      const fallbackChain: ReasoningEffort[] = []
      const addIfMissing = (effort: ReasoningEffort) => {
        if (!fallbackChain.includes(effort)) fallbackChain.push(effort)
      }
      addIfMissing(preferredEffort)
      addIfMissing('medium')
      addIfMissing('low')
      addIfMissing('minimal')
      addIfMissing('none')

      let lastError: unknown = null
      for (let attempt = 0; attempt < fallbackChain.length; attempt += 1) {
        const effort = fallbackChain[attempt]
        try {
          if (attempt > 0) {
            setStatusMessage(
              `Reintentando generación de ${sectionLabel} con modo ${effort} (${attempt + 1}/${fallbackChain.length})…`
            )
          }
          return await sendAiEditMessageStream(
            {
            projectId,
            prompt,
            reasoning: { effort },
            timeoutMs: sectionRequestTimeoutMs,
            },
            {
              onEvent: (event, payload) => {
                if (event === 'message_started') {
                  setActiveStageLabel('redactando en vivo')
                }
                if (event === 'message_delta') {
                  if (payload.response) {
                    const words = payload.response
                      .replace(/[#>*`_-]/g, ' ')
                      .trim()
                      .split(/\s+/)
                      .filter(Boolean).length
                    setActiveSectionWords(words)
                  }
                  if (payload.delta?.trim()) {
                    setStatusMessage(`Generando ${sectionLabel}: escribiendo en tiempo real...`)
                  }
                }
                if (event === 'message_completed') {
                  setStatusMessage(`Completado ${sectionLabel}, continuando con la siguiente solicitud...`)
                }
              },
            }
          )
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            ['TIMEOUT', 'AI_PROVIDER_TIMEOUT', 'AI_PROVIDER_ERROR', 'NETWORK', 'UNKNOWN'].includes(
              error.code
            )
          if (!retryable || attempt === fallbackChain.length - 1) break
        }
      }
      throw lastError
    }

    for (let i = 0; i < sections.length; i += 1) {
      if (cancelledByErrorRef.current) return false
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
        if (cancelledByErrorRef.current) return false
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

        const message = await sendAiMessageWithRetry(prompt, sectionReasoningEffort, section.title)
        setCompletedAiResponses((prev) => prev + 1)
        const generated = extractAiSectionPayload(message.response || '', section.title)
        if (generated.body) {
          section.title = generated.title
          workingBody = generated.body
          setActiveSectionWords(countWords(workingBody))
        }
      }

      // Orquestación determinística: tras cada respuesta, enviamos la siguiente
      // hasta completar la secuencia total planeada para cada sección.
      const minParagraphs = extensiveMode ? 7 : 3
      for (let extraPass = 1; extraPass <= requiredExtraPassesPerSection; extraPass += 1) {
        if (cancelledByErrorRef.current) return false
        setStatusMessage(
          `Extendiendo ${section.title} (${extraPass}/${requiredExtraPassesPerSection}) para mayor profundidad…`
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
        const extra = await sendAiMessageWithRetry(prompt, sectionReasoningEffort, section.title)
        setCompletedAiResponses((prev) => prev + 1)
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
    if (composingRef.current || cancelledByErrorRef.current) return
    composingRef.current = true
    try {
      setStatusMessage('Generando borrador final por secciones…')
      const ok = await composeDocumentBySections()
      if (!ok) {
        cancelProcess('No se pudo generar el borrador por secciones.')
        return
      }
      setActiveSectionLabel('Finalizado')
      setActiveStageLabel('completo')
      setProgress(100)
      router.replace(`/proyectos/${projectId}/editar`)
    } catch (error) {
      cancelProcess(
        error instanceof Error ? error.message : 'Error al generar contenido por secciones.'
      )
    } finally {
      composingRef.current = false
    }
  }, [cancelProcess, composeDocumentBySections, projectId, router])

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
        if (!requirements.hasRequirements && !projectHasRequiredBrief(project)) {
          router.replace(`/proyectos/${projectId}/requisitos`)
          return
        }
      } catch {
        if (!projectHasRequiredBrief(project)) {
          router.replace(`/proyectos/${projectId}/requisitos`)
          return
        }
      }
      setProjectName(project.name)
      setBooting(false)
    }
    void load()
  }, [projectId, router])

  useEffect(() => {
    if (booting || showIntro) return
    let cancelled = false
    cancelledByErrorRef.current = false
    pollingIntervalRef.current = undefined
    stopStreamRef.current = null
    const startPollingFallback = () => {
      pollingIntervalRef.current = window.setInterval(async () => {
        if (cancelled || cancelledByErrorRef.current) return
        try {
          const job = await getPrepareStatus(projectId)
          if (cancelled || cancelledByErrorRef.current) return
          setProgress(Math.max(0, Math.min(100, job.progress || 0)))
          setStatusMessage(job.message || 'Procesando...')
          if (job.status === 'done') {
            if (pollingIntervalRef.current) {
              window.clearInterval(pollingIntervalRef.current)
              pollingIntervalRef.current = undefined
            }
            void finalizeDraftAndOpenEditor()
          } else if (job.status === 'failed' || job.status === 'cancelled') {
            cancelProcess(job.message || 'La preparación IA falló.')
          }
        } catch (error) {
          cancelProcess(error instanceof Error ? error.message : 'No se pudo consultar la preparación.')
        }
      }, 1200)
    }
    const run = async () => {
      try {
        const generationPrefs = getGenerationPreferences(projectId)
        const prepareReasoningEffort: ReasoningEffort = generationPrefs.extensiveMode ? 'high' : 'medium'
        const createdJob = await createPrepareJob(projectId, {
          reasoning: { effort: prepareReasoningEffort },
          timeoutMs: 45000,
        })
        setStatusMessage(createdJob.message || 'Preparando...')
        setProgress(Math.max(0, Math.min(100, createdJob.progress || 0)))
      } catch (error) {
        if (error instanceof ApiError && error.code === 'REQUIREMENTS_REQUIRED') {
          setStatusMessage('Continuando con composición por secciones…')
          void finalizeDraftAndOpenEditor()
          return
        }
        cancelProcess(toPrepareErrorMessage(error))
        return
      }
      try {
        stopStreamRef.current = await streamPrepareEvents(projectId, {
          onEvent: (event, payload) => {
            if (cancelled || cancelledByErrorRef.current) return
            if (typeof payload.progress === 'number') {
              setProgress(Math.max(0, Math.min(100, payload.progress)))
            }
            if (payload.message) setStatusMessage(payload.message)
            if (event === 'completed') {
              void finalizeDraftAndOpenEditor()
            }
            if (event === 'failed') {
              cancelProcess(
                payload.message ||
                  'La IA no respondió correctamente durante la preparación. Intenta nuevamente.'
              )
            }
          },
          onError: () => {
            if (!cancelled && !cancelledByErrorRef.current) startPollingFallback()
          },
        })
      } catch {
        if (!cancelledByErrorRef.current) startPollingFallback()
      }
    }
    void run()
    return () => {
      cancelled = true
      if (pollingIntervalRef.current) {
        window.clearInterval(pollingIntervalRef.current)
        pollingIntervalRef.current = undefined
      }
      stopStreamRef.current?.()
      stopStreamRef.current = null
    }
  }, [booting, cancelProcess, finalizeDraftAndOpenEditor, projectId, router, showIntro, toPrepareErrorMessage])

  const activePhaseIndex = useMemo(() => {
    return Math.min(
      PROCESS_PHASES.length - 1,
      Math.floor((progress / 100) * PROCESS_PHASES.length)
    )
  }, [progress])

  const aiProgress = useMemo(() => {
    if (plannedAiResponses > 0) {
      return Math.min(100, Math.round((completedAiResponses / plannedAiResponses) * 100))
    }
    return progress
  }, [completedAiResponses, plannedAiResponses, progress])

  const loadingNarrative = useMemo(() => {
    if (prepareFailed) return 'Se detuvo la creación del documento por un error.'
    if (activeSectionLabel && activeStageLabel) {
      return `Estamos trabajando "${activeSectionLabel}" en etapa de ${activeStageLabel}. La IA está conectando ideas, mejorando estructura y manteniendo coherencia del documento.`
    }
    if (activeSectionLabel) {
      return `La IA está construyendo "${activeSectionLabel}" con el contexto completo para que no se vea como texto suelto.`
    }
    return 'Tu documento se está armando sección por sección: entendemos requisitos, organizamos capítulos y redactamos contenido académico consistente.'
  }, [activeSectionLabel, activeStageLabel, prepareFailed])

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
              <div className="mt-1 flex flex-col items-center justify-center gap-3 rounded-xl border border-[#E6E6E6] bg-gradient-to-b from-white to-[#F8FBFF] p-5">
                <div className="relative grid h-28 w-28 place-items-center">
                  <motion.div
                    className="absolute inset-0 rounded-full border-4 border-primary/20 border-t-primary"
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}
                  />
                  <motion.div
                    className="absolute inset-3 rounded-full border border-emerald-300/60"
                    animate={{ scale: [1, 1.05, 1], opacity: [0.6, 1, 0.6] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                  />
                  <motion.div
                    className="h-3 w-3 rounded-full bg-primary"
                    animate={{ scale: [0.9, 1.2, 0.9], opacity: [0.65, 1, 0.65] }}
                    transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                  />
                </div>
                <div className="text-center">
                  <p className="text-sm font-semibold text-slate-700">
                    Generando documento... {aiProgress}%
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Respuestas IA completadas: {completedAiResponses}/{plannedAiResponses || '...'}
                  </p>
                </div>
              </div>
              {prepareFailed && (
                <p className="mt-2 text-sm font-semibold text-red-600">{prepareFailed}</p>
              )}
              {!prepareFailed && (
                <p className="mt-2 text-sm text-slate-600">{statusMessage}</p>
              )}
              {!prepareFailed && (
                <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                  {loadingNarrative}
                </p>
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
                  <p>
                    <span className="font-semibold">Progreso real IA:</span> {aiProgress}%
                  </p>
                </div>
              )}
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

            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
