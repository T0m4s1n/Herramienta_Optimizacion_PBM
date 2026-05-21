'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Circle,
  FileSearch,
  ListChecks,
  Loader2,
  OctagonX,
  RotateCcw,
  Sparkles,
  Wand2,
  XCircle,
} from 'lucide-react'
import { getProject, updateProject } from '@/lib/projectsStorage'
import {
  cancelPrepareJob,
  createPrepareJob,
  getPrepareStatus,
  getProjectRequirements,
  getProjectRequirementsStatus,
  type ReasoningEffort,
  sendAiEditMessageStream,
  streamPrepareEvents,
} from '@/lib/projectApi'
import { getGenerationPreferences } from '@/lib/generationPreferences'
import { templateHasStyledSections } from '@/lib/editor/documentTemplateStyles'
import { projectNeedsStylesStep, stylesRoute } from '@/lib/projectStylesFlow'
import {
  ProjectCreationStepper,
  projectCreationStepLabel,
} from '@/components/project-creation/ProjectCreationStepper'
import { ApiError } from '@/lib/pbmApi'
import { PROJECT_BRIEF_SENTINEL, projectHasRequiredBrief } from '@/lib/projectBrief'
import {
  clearProjectCreationState,
  getProjectCreationState,
  setProjectCreationState,
} from '@/lib/projectCreationState'

type Phase = {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}

type SectionStatus = {
  title: string
  status: 'pending' | 'running' | 'done' | 'failed'
  words: number
}

const PROCESS_PHASES: Phase[] = [
  { id: 'receive', label: 'Recibiendo requisitos del proyecto', icon: Sparkles },
  { id: 'docs', label: 'Leyendo documentos y anexos', icon: FileSearch },
  { id: 'sections', label: 'Acomodando estructura y secciones', icon: ListChecks },
  { id: 'thinking', label: 'IA razonando sobre el documento', icon: BrainCircuit },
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

const AUTO_RETRY_DELAYS_MS = [5000, 12000, 25000]

const CHARS_PER_FRAME = 2
const FRAME_INTERVAL_MS = 32

function ReasoningPanel({ text }: { text: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const revealedRef = useRef(0)
  const [displayedLen, setDisplayedLen] = useState(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    timerRef.current = setInterval(() => {
      if (revealedRef.current < text.length) {
        revealedRef.current = Math.min(revealedRef.current + CHARS_PER_FRAME, text.length)
        setDisplayedLen(revealedRef.current)
      }
    }, FRAME_INTERVAL_MS)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [text])

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: containerRef.current.scrollHeight, behavior: 'smooth' })
    }
  }, [displayedLen])

  const visible = text.slice(0, displayedLen)

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      className="mt-1.5 overflow-hidden"
    >
      <div
        ref={containerRef}
        className="max-h-[3.75rem] overflow-y-auto scroll-smooth scrollbar-none"
        style={{ scrollbarWidth: 'none' }}
      >
        <p className="text-xs leading-relaxed text-slate-400/80 italic">
          {visible}
          <span className="ml-0.5 inline-block h-3 w-[3px] animate-pulse rounded-sm bg-slate-300/60" />
        </p>
      </div>
    </motion.div>
  )
}

function SectionStatusIcon({ status }: { status: SectionStatus['status'] }) {
  if (status === 'done') {
    return (
      <motion.span
        key="done"
        initial={{ scale: 0, rotate: -45 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
        className="flex shrink-0"
      >
        <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden />
      </motion.span>
    )
  }
  if (status === 'failed') {
    return (
      <motion.span
        key="failed"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
        className="flex shrink-0"
      >
        <XCircle className="h-4 w-4 text-red-500" aria-hidden />
      </motion.span>
    )
  }
  if (status === 'running') {
    return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#185ABD]" aria-hidden />
  }
  return <Circle className="h-4 w-4 shrink-0 text-slate-300" aria-hidden />
}

function sectionStatusLabel(sec: SectionStatus): string {
  switch (sec.status) {
    case 'pending':
      return 'En cola'
    case 'running':
      return 'Generando…'
    case 'done':
      return sec.words > 0 ? `${sec.words} palabras` : 'Lista'
    case 'failed':
      return 'No se pudo generar'
    default:
      return ''
  }
}

function SectionsPanel({
  statuses,
  completed,
  total,
}: {
  statuses: SectionStatus[]
  completed: number
  total: number
}) {
  const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0
  const allDone = completed === total && total > 0
  const hasFailed = statuses.some((s) => s.status === 'failed')

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className="mt-3 overflow-hidden rounded-lg border border-[#E1DFDD] bg-[#FAFAFA] p-3"
    >
      <motion.div
        className="mb-2 flex items-center justify-between gap-2"
        layout
      >
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Secciones
        </p>
        <span
          className={`text-[11px] font-semibold tabular-nums ${
            allDone ? 'text-emerald-600' : hasFailed ? 'text-red-600' : 'text-slate-500'
          }`}
        >
          {completed}/{total}
        </span>
      </motion.div>

      <div className="mb-3 h-1 overflow-hidden rounded-full bg-slate-200/90">
        <motion.div
          className={`h-full rounded-full ${
            hasFailed ? 'bg-red-400' : 'bg-gradient-to-r from-[#185ABD] to-emerald-500'
          }`}
          initial={{ width: 0 }}
          animate={{ width: `${progressPct}%` }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
        />
      </div>

      <ul className="max-h-[min(280px,40vh)] space-y-0.5 overflow-y-auto pr-0.5">
        <AnimatePresence mode="popLayout" initial={false}>
          {statuses.map((sec) => {
            const label = sectionStatusLabel(sec)
            const title = sec.title.replace(/^#{1,6}\s*/, '')
            return (
              <motion.li
                key={sec.title}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                className={`flex items-center gap-2.5 rounded-md px-1 py-1.5 text-sm ${
                  sec.status === 'running' ? 'bg-white/80 ring-1 ring-[#185ABD]/15' : ''
                }`}
              >
                <SectionStatusIcon status={sec.status} />
                <span
                  className={`min-w-0 flex-1 truncate ${
                    sec.status === 'done'
                      ? 'text-slate-500'
                      : sec.status === 'running'
                        ? 'font-medium text-slate-800'
                        : sec.status === 'failed'
                          ? 'text-red-700'
                          : 'text-slate-400'
                  }`}
                >
                  {title}
                </span>
                <motion.span
                  key={`${sec.status}-${label}`}
                  initial={{ opacity: 0, x: 4 }}
                  animate={{ opacity: 1, x: 0 }}
                  className={`shrink-0 text-xs ${
                    sec.status === 'done'
                      ? 'tabular-nums text-emerald-600/80'
                      : sec.status === 'running'
                        ? 'font-medium text-[#185ABD]'
                        : sec.status === 'failed'
                          ? 'font-medium text-red-600'
                          : 'text-slate-400'
                  }`}
                >
                  {sec.status === 'running' ? (
                    <span className="inline-flex items-center gap-1">
                      {label}
                      <span className="inline-flex gap-px" aria-hidden>
                        {[0, 1, 2].map((dot) => (
                          <motion.span
                            key={dot}
                            className="h-1 w-1 rounded-full bg-[#185ABD]/70"
                            animate={{ opacity: [0.25, 1, 0.25] }}
                            transition={{
                              duration: 1,
                              repeat: Infinity,
                              delay: dot * 0.18,
                            }}
                          />
                        ))}
                      </span>
                    </span>
                  ) : (
                    label
                  )}
                </motion.span>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
    </motion.div>
  )
}

/** Encola trabajo con límite de concurrencia (evita disparar decenas de hilos IA a la vez). */
async function runPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let nextIndex = 0
  const runWorker = async () => {
    while (true) {
      const i = nextIndex++
      if (i >= items.length) break
      results[i] = await worker(items[i], i)
    }
  }
  const workers = Math.max(1, Math.min(concurrency, items.length))
  await Promise.all(Array.from({ length: workers }, () => runWorker()))
  return results
}

export default function PreparandoProyectoPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = typeof params.id === 'string' ? params.id : ''

  const [booting, setBooting] = useState(true)
  const [projectName, setProjectName] = useState('')
  const [projectTemplate, setProjectTemplate] = useState('thesis')
  const [showIntro, setShowIntro] = useState(false)
  const [slide, setSlide] = useState(0)
  const [progress, setProgress] = useState(0)
  const [statusMessage, setStatusMessage] = useState('Iniciando…')
  const [prepareFailed, setPrepareFailed] = useState<string | null>(null)
  const [sectionStatuses, setSectionStatuses] = useState<SectionStatus[]>([])
  const [completedSections, setCompletedSections] = useState(0)
  const [totalSections, setTotalSections] = useState(0)
  const [runNonce, setRunNonce] = useState(0)
  const [retryCountdownSec, setRetryCountdownSec] = useState<number | null>(null)
  const [attemptNumber, setAttemptNumber] = useState(0)
  const [stoppingPrepare, setStoppingPrepare] = useState(false)
  const [reasoningText, setReasoningText] = useState('')
  const [currentPhase, setCurrentPhase] = useState<string>('receive')
  const composingRef = useRef(false)
  const cancelledByErrorRef = useRef(false)
  const userCancelledPrepareRef = useRef(false)
  const pollingIntervalRef = useRef<number | undefined>(undefined)
  const retryTimeoutRef = useRef<number | undefined>(undefined)
  const retryCountdownIntervalRef = useRef<number | undefined>(undefined)
  const stopStreamRef = useRef<(() => void) | null>(null)
  /** Evita doble POST /prepare y doble composición (p. ej. React Strict Mode). */
  const prepareOrchestratedForProjectRef = useRef<string | null>(null)
  const prevPrepareProjectIdRef = useRef<string | null>(null)
  /** Referencias estables para no re-disparar el efecto de orquestación al variar identidad de callbacks. */
  const finalizeDraftRef = useRef<() => Promise<void>>(async () => {})
  const cancelProcessRef = useRef<(message: string) => void>(() => {})
  const scheduleRetryRef = useRef<(reason: string, nextAttempt: number) => void>(() => {})
  const toPrepareErrorRef = useRef<(error: unknown) => string>(() => '')
  const abandonProcessRef = useRef<(message: string) => void>(() => {})
  const isMissingResourceErrorRef = useRef<(error: unknown) => boolean>(() => false)
  /** Espejo monotónico del progreso (0–100). El backend devuelve 0–100 y la composición de
   * secciones añade su propia escala; usamos un ref para no permitir retrocesos visuales
   * cuando cambia la fase (p. ej. backend done=100 → composición empezando en sección 0). */
  const progressRef = useRef(0)
  const attemptNumberRef = useRef(0)

  /** Setter único de progreso para toda la página:
   * - Monotónico (Math.max contra el valor previo) → la barra nunca retrocede.
   * - Espejea a `setProjectCreationState` para que el sidebar y otras vistas
   *   vean el mismo % en vivo, incluso durante la composición de secciones.
   * - `opts.final = true` evita reescribir el creation state cuando ya se va
   *   a limpiar (paso de cierre justo antes de redirigir al editor).
   */
  const applyUiProgress = useCallback(
    (target: number, opts?: { message?: string | null; final?: boolean }) => {
      if (!Number.isFinite(target)) return progressRef.current
      const clamped = Math.max(0, Math.min(100, Math.round(target)))
      const next = Math.max(progressRef.current, clamped)
      progressRef.current = next
      setProgress(next)
      if (!opts?.final && projectId) {
        setProjectCreationState(projectId, {
          phase: 'creating',
          attempt: attemptNumberRef.current,
          lastError: null,
          nextRetryAt: null,
          progress: next,
          message: opts?.message ?? undefined,
        })
      }
      return next
    },
    [projectId]
  )

  const resetProgressBaseline = useCallback(() => {
    progressRef.current = 0
    setProgress(0)
  }, [])

  const haltTimersAndStream = useCallback(() => {
    cancelledByErrorRef.current = true
    if (pollingIntervalRef.current) {
      window.clearInterval(pollingIntervalRef.current)
      pollingIntervalRef.current = undefined
    }
    if (retryTimeoutRef.current) {
      window.clearTimeout(retryTimeoutRef.current)
      retryTimeoutRef.current = undefined
    }
    if (retryCountdownIntervalRef.current) {
      window.clearInterval(retryCountdownIntervalRef.current)
      retryCountdownIntervalRef.current = undefined
    }
    stopStreamRef.current?.()
    stopStreamRef.current = null
  }, [])

  /** Errores irrecuperables: el proyecto o su prepare job ya no existen en el backend.
   * Detiene polling/SSE, limpia estado local y devuelve al usuario al listado de proyectos. */
  const isMissingResourceError = useCallback((error: unknown): boolean => {
    if (!(error instanceof ApiError)) return false
    // Solo NOT_FOUND ⇒ proyecto ajeno/eliminado. Un 404 de /prepare/events con
    // PROCESSING_NOT_FOUND (“aún no hay job”) debe ir a polling/reintento, no al dashboard.
    return error.code === 'NOT_FOUND'
  }, [])

  const abandonProcess = useCallback(
    (message: string) => {
      haltTimersAndStream()
      clearProjectCreationState(projectId)
      setPrepareFailed(null)
      setRetryCountdownSec(null)
      setStatusMessage(message)
      router.replace('/proyectos')
    },
    [haltTimersAndStream, projectId, router]
  )

  const cancelProcess = useCallback(
    (message: string) => {
      haltTimersAndStream()
      setPrepareFailed(message)
      setRetryCountdownSec(null)
      setStatusMessage('Proceso pausado por error.')
    },
    [haltTimersAndStream]
  )

  const scheduleRetry = useCallback(
    (reason: string, nextAttempt: number) => {
      cancelProcess(reason)
      const delay = AUTO_RETRY_DELAYS_MS[nextAttempt - 1]
      if (!delay) {
        setProjectCreationState(projectId, {
          phase: 'retry_wait',
          attempt: nextAttempt,
          lastError: reason,
          nextRetryAt: null,
          message: reason,
        })
        setStatusMessage('No se pudo completar. Puedes reintentar manualmente.')
        return
      }
      const nextRetryAt = new Date(Date.now() + delay)
      setRetryCountdownSec(Math.ceil(delay / 1000))
      setProjectCreationState(projectId, {
        phase: 'retry_wait',
        attempt: nextAttempt,
        lastError: reason,
        nextRetryAt: nextRetryAt.toISOString(),
        message: reason,
      })
      setStatusMessage(
        `Falló el intento ${nextAttempt}. Reintentaremos automáticamente en ${Math.ceil(
          delay / 1000
        )}s.`
      )
      retryTimeoutRef.current = window.setTimeout(() => {
        setPrepareFailed(null)
        setRetryCountdownSec(null)
        setAttemptNumber(nextAttempt)
        setRunNonce((prev) => prev + 1)
      }, delay)
      retryCountdownIntervalRef.current = window.setInterval(() => {
        setRetryCountdownSec((prev) => {
          if (prev === null) return null
          if (prev <= 1) {
            if (retryCountdownIntervalRef.current) {
              window.clearInterval(retryCountdownIntervalRef.current)
              retryCountdownIntervalRef.current = undefined
            }
            return null
          }
          return prev - 1
        })
      }, 1000)
    },
    [cancelProcess, projectId]
  )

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

    let project = await getProject(projectId)
    for (let syncAttempt = 0; syncAttempt < 10 && (!project?.sections?.length); syncAttempt += 1) {
      await new Promise((r) => setTimeout(r, 400))
      project = await getProject(projectId)
    }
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
    let sectionsForGeneration = sections.filter((s) => {
      const body = s.body.trim()
      if (!body) return true
      if (s.title.trim().toLowerCase() === 'brief inicial') return false
      return !body.includes(PROJECT_BRIEF_SENTINEL)
    })
    if (sectionsForGeneration.length === 0) {
      sectionsForGeneration = [
        {
          id:
            typeof crypto !== 'undefined' && 'randomUUID' in crypto
              ? crypto.randomUUID()
              : `sec_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
          title: 'Contenido principal',
          body: '',
        },
      ]
    }
    const initialBodies = sections.map((s) => ({
      id: s.id,
      title: s.title,
      body: s.body.trim(),
    }))

    setTotalSections(sectionsForGeneration.length)
    setCompletedSections(0)
    setSectionStatuses(
      sectionsForGeneration.map((s) => ({ title: s.title, status: 'pending' as const, words: 0 }))
    )
    const outline = sectionsForGeneration.map((s, i) => `${i + 1}. ${s.title}`).join('\n')

    const generationPrefs = getGenerationPreferences(projectId)
    const extensiveMode = !!generationPrefs.extensiveMode
    const sectionReasoningEffort: ReasoningEffort = extensiveMode ? 'high' : 'medium'
    const sectionRequestTimeoutMs = extensiveMode ? 240000 : 120000

    const updateSection = (idx: number, patch: Partial<SectionStatus>) => {
      setSectionStatuses((prev) =>
        prev.map((s, j) => (j === idx ? { ...s, ...patch } : s))
      )
    }

    const countWords = (text: string) =>
      (text || '')
        .replace(/[#>*`_-]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length

    const cleanSectionHeading = (text: string, title: string) => {
      const normalized = (text || '').trim()
      const headingRegex = new RegExp(`^#{1,3}\\s*${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i')
      return normalized.replace(headingRegex, '').trim()
    }

    const stripModelMeta = (s: string) =>
      s
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/\[(?:[^\[\]]|[\r\n]){40,}\]/g, '')
        .replace(/I'll respond with that\.?/gi, '')
        .replace(/\[the markdown text\]/gi, '')
        .trim()

    const extractAiSectionPayload = (raw: string, fallbackTitle: string) => {
      const text = stripModelMeta(extractMarkdown(raw || ''))
      const titleMatch = text.match(/(?:^|\n)Titulo(?:\s+sugerido)?\s*:\s*(.+)/i)
      const contentMatch = text.match(/(?:^|\n)Contenido\s*:\s*([\s\S]*)$/i)
      const nextTitle = (titleMatch?.[1] ?? fallbackTitle).trim().replace(/^#{1,6}\s*/, '') || fallbackTitle
      const contentSource = (contentMatch?.[1] ?? text).trim()
      const cleaned = cleanSectionHeading(contentSource, nextTitle)
      return { title: nextTitle, body: cleaned || contentSource }
    }

    const docContextForSection = (sectionIndex: number, selfWorking: string) =>
      initialBodies
        .map((snap, j) => {
          const body = j === sectionIndex ? selfWorking : snap.body
          return `## ${snap.title}\n${body || '(vacío)'}`
        })
        .join('\n\n')

    const buildFallbackChain = (preferred: ReasoningEffort): ReasoningEffort[] => {
      const chain: ReasoningEffort[] = []
      for (const effort of [preferred, 'medium', 'low', 'minimal', 'none'] as ReasoningEffort[]) {
        if (!chain.includes(effort)) chain.push(effort)
      }
      return chain
    }

    /** Genera una sección consumiendo el SSE de `?stream=1` directo desde el provider:
     * - sin POST async + polling (evita 100 KB cada 1.1 s)
     * - sin idle-cut de CloudFront porque los chunks fluyen continuos
     * - cada delta repinta palabras/etiqueta en vivo en la UI
     * Mantiene la fallback chain de reasoning effort original. */
    // Composición ocupa el tramo 70..99 de la UI (deja 100 para el cierre final).
    // Usamos los contadores reales `sectionsCompletedCounter` (no `i`) porque las
    // secciones se generan en paralelo y `i` puede saltar fuera de orden.
    const COMPOSE_BASE = 70
    const COMPOSE_RANGE = 29
    let sectionsCompletedCounter = 0
    let sectionsStartedCounter = 0
    const computeComposeProgress = () => {
      const total = Math.max(1, sectionsForGeneration.length)
      // Cuenta cada inicio como 30% de avance de su sección, cada fin como el 70% restante.
      const fractional = sectionsCompletedCounter + sectionsStartedCounter * 0.3
      return COMPOSE_BASE + Math.min(COMPOSE_RANGE, (fractional / total) * COMPOSE_RANGE)
    }

    const runOneSection = async (i: number) => {
      if (cancelledByErrorRef.current) return
      const section = sectionsForGeneration[i]
      const existing = section.body.trim()

      updateSection(i, { status: 'running', words: 0 })
      const startMsg = `Generando ${i + 1}/${sectionsForGeneration.length}: ${section.title}`
      setStatusMessage(startMsg)
      sectionsStartedCounter += 1
      applyUiProgress(computeComposeProgress(), { message: startMsg })

      const sectionPref = generationPrefs.plannedSections.find(
        (pref) => pref.title.trim().toLowerCase() === section.title.trim().toLowerCase()
      )
      const minParagraphs = sectionPref?.minParagraphs ?? (extensiveMode ? 7 : 3)
      const prompt = [
        'Eres un redactor experto.',
        'Redacta la versión final y completa de esta sección en markdown.',
        'Requisito de salida (obligatorio): el bloque bajo "Contenido:" debe tener como mínimo 8 renglones de texto corrido (8 líneas sustantivas con ideas; no cuentes líneas vacías ni encabezados). Si hace falta, amplía con detalle hasta cumplirlo.',
        `Además: mínimo ${minParagraphs} párrafos sustantivos, con buena coherencia, desarrollo y transiciones.`,
        'No incluyas explicaciones ni prefacios, solo markdown final de la sección.',
        'Devuelve formato: "Titulo sugerido: ...\\nContenido:\\n..."',
        '',
        `Sección objetivo: ${section.title}`,
        '',
        'Estructura completa del documento:',
        outline,
        '',
        context ? `Contexto del proyecto:\n${context}` : '',
        `Estado del documento (todas las secciones; la tuya se actualiza en esta tarea):\n${docContextForSection(i, existing)}`,
        existing ? `Versión actual de esta sección:\n${existing}` : '',
      ]
        .filter(Boolean)
        .join('\n')

      const fallbackChain = buildFallbackChain(sectionReasoningEffort)
      let lastError: unknown = null

      for (let attempt = 0; attempt < fallbackChain.length; attempt += 1) {
        if (cancelledByErrorRef.current) return
        const effort = fallbackChain[attempt]
        try {
          if (attempt > 0) {
            setStatusMessage(
              `Reintentando "${section.title}" con modo ${effort} (${attempt + 1}/${fallbackChain.length})…`
            )
          } else {
            setStatusMessage(`Streaming "${section.title}" (${effort})…`)
          }

          const result = await sendAiEditMessageStream(
            {
              projectId,
              prompt,
              timeoutMs: sectionRequestTimeoutMs,
            },
            {
              onEvent: () => {
                if (cancelledByErrorRef.current) return
              },
            }
          )

          const text = (result.response ?? '').trim()
          if (!text) {
            throw new ApiError('La IA devolvió texto vacío en el stream.', 'UNKNOWN', 502)
          }
          const generated = extractAiSectionPayload(text, section.title)
          if (generated.body) {
            section.title = generated.title
            section.body = generated.body
            setCompletedSections((prev) => prev + 1)
          }
          updateSection(i, { status: 'done', title: section.title, words: countWords(section.body) })
          sectionsStartedCounter = Math.max(0, sectionsStartedCounter - 1)
          sectionsCompletedCounter += 1
          applyUiProgress(computeComposeProgress(), {
            message: `Sección "${section.title}" lista (${sectionsCompletedCounter}/${sectionsForGeneration.length}).`,
          })
          return
        } catch (error) {
          lastError = error
          const rateLimited = error instanceof ApiError && error.status === 429
          if (rateLimited && attempt < fallbackChain.length - 1) {
            await new Promise((r) => setTimeout(r, 900 * (attempt + 1)))
            // re-intentar mismo effort no aporta valor; dejamos que avance al siguiente del chain.
          }
          const retryable =
            error instanceof ApiError &&
            (['TIMEOUT', 'AI_PROVIDER_TIMEOUT', 'AI_PROVIDER_ERROR', 'NETWORK', 'UNKNOWN'].includes(
              error.code
            ) ||
              error.status === 429)
          if (!retryable || attempt === fallbackChain.length - 1) break
        }
      }
      updateSection(i, { status: 'failed', words: 0 })
      sectionsStartedCounter = Math.max(0, sectionsStartedCounter - 1)
      throw lastError ??
        new ApiError(`No se pudo generar la sección "${section.title}".`, 'UNKNOWN', 502)
    }

    const sectionAiConcurrency = extensiveMode ? 2 : 3
    setStatusMessage(
      `Generando ${sectionsForGeneration.length} secciones (${sectionAiConcurrency} en paralelo)…`
    )

    await runPool(sectionsForGeneration, sectionAiConcurrency, (_, i) => runOneSection(i))

    if (cancelledByErrorRef.current) return false

    setCompletedSections(sectionsForGeneration.length)
    applyUiProgress(99, { message: 'Guardando borrador en el servidor…' })
    await updateProject(projectId, {
      sections: sectionsForGeneration.map((s) => ({ id: s.id, title: s.title, body: s.body })),
    })

    return true
  }, [applyUiProgress, extractMarkdown, projectId])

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
      applyUiProgress(100, { final: true })
      await updateProject(projectId, { status: 'draft' }).catch(() => null)
      clearProjectCreationState(projectId)
      router.replace(`/proyectos/${projectId}/editar`)
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error al generar contenido por secciones.'
      scheduleRetry(message, attemptNumber + 1)
    } finally {
      composingRef.current = false
    }
  }, [
    applyUiProgress,
    attemptNumber,
    cancelProcess,
    composeDocumentBySections,
    projectId,
    router,
    scheduleRetry,
  ])

  useLayoutEffect(() => {
    finalizeDraftRef.current = finalizeDraftAndOpenEditor
    cancelProcessRef.current = cancelProcess
    scheduleRetryRef.current = scheduleRetry
    toPrepareErrorRef.current = toPrepareErrorMessage
    abandonProcessRef.current = abandonProcess
    isMissingResourceErrorRef.current = isMissingResourceError
    attemptNumberRef.current = attemptNumber
  }, [
    finalizeDraftAndOpenEditor,
    cancelProcess,
    scheduleRetry,
    toPrepareErrorMessage,
    abandonProcess,
    isMissingResourceError,
    attemptNumber,
  ])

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
      const creationState = getProjectCreationState(projectId)
      if (creationState?.attempt) setAttemptNumber(creationState.attempt)
      if (creationState?.phase === 'retry_wait' && creationState.nextRetryAt) {
        const retryAtMs = new Date(creationState.nextRetryAt).getTime()
        const remainingMs = retryAtMs - Date.now()
        if (remainingMs > 0) {
          setPrepareFailed(creationState.lastError || 'Último intento falló.')
          setRetryCountdownSec(Math.ceil(remainingMs / 1000))
          retryTimeoutRef.current = window.setTimeout(() => {
            setPrepareFailed(null)
            setRetryCountdownSec(null)
            setRunNonce((prev) => prev + 1)
          }, remainingMs)
          retryCountdownIntervalRef.current = window.setInterval(() => {
            setRetryCountdownSec((prev) => {
              if (prev === null) return null
              if (prev <= 1) return null
              return prev - 1
            })
          }, 1000)
        }
      }
      if (creationState?.phase === 'retry_wait' && !creationState.nextRetryAt) {
        setPrepareFailed(creationState.lastError || 'Último intento falló.')
      }
      try {
        const requirements = await getProjectRequirementsStatus(projectId)
        const canContinueByLocalState =
          !!creationState && ['creating', 'retry_wait'].includes(creationState.phase)
        if (!requirements.hasRequirements && !projectHasRequiredBrief(project) && !canContinueByLocalState) {
          router.replace(`/proyectos/${projectId}/requisitos`)
          return
        }
      } catch {
        const canContinueByLocalState =
          !!creationState && ['creating', 'retry_wait'].includes(creationState.phase)
        if (!projectHasRequiredBrief(project) && !canContinueByLocalState) {
          router.replace(`/proyectos/${projectId}/requisitos`)
          return
        }
      }
      if (projectNeedsStylesStep(projectId, project.template)) {
        router.replace(stylesRoute(projectId))
        return
      }
      setProjectName(project.name)
      setProjectTemplate(project.template)
      setBooting(false)
    }
    void load()
  }, [projectId, router])

  useEffect(() => {
    const prev = prevPrepareProjectIdRef.current
    if (prev !== null && prev !== projectId) {
      prepareOrchestratedForProjectRef.current = null
    }
    prevPrepareProjectIdRef.current = projectId
  }, [projectId])

  useEffect(() => {
    if (booting || showIntro) return
    if (retryCountdownSec !== null) return
    const orchestrationKey = `${projectId}:${runNonce}`
    if (prepareOrchestratedForProjectRef.current === orchestrationKey) return
    prepareOrchestratedForProjectRef.current = orchestrationKey

    let cancelled = false
    cancelledByErrorRef.current = false
    userCancelledPrepareRef.current = false
    setPrepareFailed(null)
    pollingIntervalRef.current = undefined
    stopStreamRef.current = null
    if (retryTimeoutRef.current) {
      window.clearTimeout(retryTimeoutRef.current)
      retryTimeoutRef.current = undefined
    }
    if (retryCountdownIntervalRef.current) {
      window.clearInterval(retryCountdownIntervalRef.current)
      retryCountdownIntervalRef.current = undefined
    }
    setRetryCountdownSec(null)
    // El backend usa 0..100 para "prepare", pero la UI reserva 0..70 para esa fase
    // y 70..99 para la composición de secciones (la parte larga). 100 se setea al
    // terminar todo. Así evitamos que la barra salte hacia atrás entre fases.
    resetProgressBaseline()
    setSectionStatuses([])
    setCompletedSections(0)
    setTotalSections(0)
    const PREPARE_RANGE = 70
    const startPollingFallback = () => {
      pollingIntervalRef.current = window.setInterval(async () => {
        if (cancelled || cancelledByErrorRef.current) return
        try {
          const job = await getPrepareStatus(projectId)
          if (cancelled || cancelledByErrorRef.current) return
          const message = job.message || 'Procesando...'
          applyUiProgress(((job.progress || 0) * PREPARE_RANGE) / 100, { message })
          setStatusMessage(message)
          if (job.phase) setCurrentPhase(job.phase)
          if (job.reasoningText) {
            setReasoningText(job.reasoningText)
          }
          if (job.status === 'done') {
            setReasoningText('')
            if (pollingIntervalRef.current) {
              window.clearInterval(pollingIntervalRef.current)
              pollingIntervalRef.current = undefined
            }
            void finalizeDraftRef.current()
          } else if (job.status === 'cancelled') {
            if (pollingIntervalRef.current) {
              window.clearInterval(pollingIntervalRef.current)
              pollingIntervalRef.current = undefined
            }
            if (userCancelledPrepareRef.current) return
            cancelProcessRef.current(job.message || 'La preparación se canceló.')
          } else if (job.status === 'failed') {
            scheduleRetryRef.current(job.message || 'La preparación IA falló.', attemptNumber + 1)
          }
        } catch (error) {
          if (isMissingResourceErrorRef.current(error)) {
            abandonProcessRef.current(
              'El proyecto ya no existe en el servidor. Volviendo al listado.'
            )
            return
          }
          scheduleRetryRef.current(
            error instanceof Error ? error.message : 'No se pudo consultar la preparación.',
            attemptNumber + 1
          )
        }
      }, 2000)
    }
    const run = async () => {
      try {
        const startMsg = `Iniciando intento ${attemptNumber + 1} de preparación…`
        setStatusMessage(startMsg)
        applyUiProgress(4, { message: startMsg })
        await updateProject(projectId, { status: 'review' }).catch(() => null)
        const generationPrefs = getGenerationPreferences(projectId)
        const prepareReasoningEffort: ReasoningEffort = generationPrefs.extensiveMode ? 'high' : 'low'
        const createdJob = await createPrepareJob(projectId, {
          reasoning: { effort: prepareReasoningEffort },
          timeoutMs: 90_000,
        })
        const createdMsg = createdJob.message || 'Preparando...'
        setStatusMessage(createdMsg)
        applyUiProgress(((createdJob.progress || 0) * PREPARE_RANGE) / 100, { message: createdMsg })
      } catch (error) {
        if (error instanceof ApiError && error.code === 'REQUIREMENTS_REQUIRED') {
          setStatusMessage('Continuando con composición por secciones…')
          void finalizeDraftRef.current()
          return
        }
        if (isMissingResourceErrorRef.current(error)) {
          abandonProcessRef.current(
            'El proyecto ya no existe en el servidor. Volviendo al listado.'
          )
          return
        }
        scheduleRetryRef.current(toPrepareErrorRef.current(error), attemptNumber + 1)
        return
      }
      try {
        stopStreamRef.current = await streamPrepareEvents(projectId, {
          onEvent: (event, payload) => {
            if (cancelled || cancelledByErrorRef.current) return
            if (typeof payload.progress === 'number') {
              applyUiProgress((payload.progress * PREPARE_RANGE) / 100, {
                message: payload.message || null,
              })
            } else if (payload.message) {
              applyUiProgress(progressRef.current, { message: payload.message })
            }
            if (payload.phase) setCurrentPhase(payload.phase)
            if (payload.reasoningText) {
              setReasoningText(payload.reasoningText)
            }
            if (payload.message) setStatusMessage(payload.message)
            if (event === 'completed') {
              setReasoningText('')
              void finalizeDraftRef.current()
            }
            if (event === 'failed') {
              if (payload.status === 'cancelled') {
                if (userCancelledPrepareRef.current) return
                cancelProcessRef.current(payload.message || 'La preparación se canceló.')
                return
              }
              if (payload.errorCode === 'NOT_FOUND') {
                abandonProcessRef.current(
                  'El proyecto ya no existe en el servidor. Volviendo al listado.'
                )
                return
              }
              scheduleRetryRef.current(
                payload.message ||
                  'La IA no respondió correctamente durante la preparación. Intenta nuevamente.',
                attemptNumber + 1
              )
            }
          },
          onError: () => {
            if (!cancelled && !cancelledByErrorRef.current) startPollingFallback()
          },
        })
      } catch (streamError) {
        if (isMissingResourceErrorRef.current(streamError)) {
          abandonProcessRef.current(
            'El proyecto ya no existe en el servidor. Volviendo al listado.'
          )
          return
        }
        if (!cancelledByErrorRef.current) startPollingFallback()
      }
    }
    void run()
    return () => {
      cancelled = true
      if (prepareOrchestratedForProjectRef.current === orchestrationKey) {
        prepareOrchestratedForProjectRef.current = null
      }
      if (pollingIntervalRef.current) {
        window.clearInterval(pollingIntervalRef.current)
        pollingIntervalRef.current = undefined
      }
      stopStreamRef.current?.()
      stopStreamRef.current = null
    }
  }, [
    applyUiProgress,
    attemptNumber,
    booting,
    projectId,
    resetProgressBaseline,
    retryCountdownSec,
    runNonce,
    showIntro,
  ])

  const activePhaseIndex = useMemo(() => {
    const idx = PROCESS_PHASES.findIndex((p) => p.id === currentPhase)
    return idx >= 0 ? idx : 0
  }, [currentPhase])

  const handleManualRetry = useCallback(() => {
    if (retryTimeoutRef.current) {
      window.clearTimeout(retryTimeoutRef.current)
      retryTimeoutRef.current = undefined
    }
    if (retryCountdownIntervalRef.current) {
      window.clearInterval(retryCountdownIntervalRef.current)
      retryCountdownIntervalRef.current = undefined
    }
    setPrepareFailed(null)
    setRetryCountdownSec(null)
    setReasoningText('')
    setCurrentPhase('receive')
    setSectionStatuses([])
    resetProgressBaseline()
    setAttemptNumber((prev) => prev + 1)
    setRunNonce((prev) => prev + 1)
  }, [resetProgressBaseline])

  const handleStopPreparation = useCallback(async () => {
    if (stoppingPrepare) return
    if (
      !confirm(
        '¿Detener la preparación? Se cancela el trabajo en el servidor y dejarás de consultar el estado hasta que vuelvas a iniciar.'
      )
    ) {
      return
    }
    setStoppingPrepare(true)
    userCancelledPrepareRef.current = true
    try {
      await cancelPrepareJob(projectId)
    } catch {
      // seguimos: igual cortamos polling en el cliente
    }
    haltTimersAndStream()
    clearProjectCreationState(projectId)
    router.replace('/proyectos')
  }, [haltTimersAndStream, projectId, router, stoppingPrepare])

  useEffect(() => {
    return () => {
      if (retryTimeoutRef.current) window.clearTimeout(retryTimeoutRef.current)
      if (retryCountdownIntervalRef.current) window.clearInterval(retryCountdownIntervalRef.current)
    }
  }, [])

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
        <ProjectCreationStepper
          current="generacion"
          showStylesStep={templateHasStyledSections(projectTemplate)}
          className="mb-3"
        />
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#605E5C]">
          {projectCreationStepLabel('generacion', templateHasStyledSections(projectTemplate))}
          {' · '}
          {projectName || 'Sin título'}
        </p>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#323130]">
              Preparando documento con IA
            </h1>
            <p className="mt-1 text-sm text-[#605E5C]">
              Estamos construyendo un borrador robusto sección por sección.
            </p>
          </div>
          {!showIntro && (
            <button
              type="button"
              disabled={stoppingPrepare || !!prepareFailed}
              onClick={() => void handleStopPreparation()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-800 shadow-sm transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {stoppingPrepare ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <OctagonX className="h-4 w-4" />
              )}
              {stoppingPrepare ? 'Deteniendo…' : 'Detener preparación'}
            </button>
          )}
        </div>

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
              <div className="mt-1 rounded-xl border border-[#E6E6E6] bg-gradient-to-b from-white to-[#F8FBFF] p-5">
                <div className="flex items-center gap-4">
                  <div className="relative h-16 w-16 shrink-0">
                    <motion.div
                      className="absolute inset-0 rounded-full bg-gradient-to-br from-primary/20 via-[#185ABD]/20 to-primary/30 blur-[2px]"
                      animate={{ scale: [0.95, 1.05, 0.95], opacity: [0.55, 0.95, 0.55] }}
                      transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                    />
                    <svg viewBox="0 0 120 120" className="relative h-16 w-16 -rotate-90">
                      <circle cx="60" cy="60" r="48" stroke="#DFE7F4" strokeWidth="10" fill="none" />
                      <motion.circle
                        cx="60"
                        cy="60"
                        r="48"
                        stroke="url(#loadProgress)"
                        strokeWidth="10"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={301.6}
                        animate={{
                          strokeDashoffset: 301.6 - (Math.max(2, progress) / 100) * 301.6,
                        }}
                        transition={{ duration: 0.45, ease: 'easeOut' }}
                      />
                      <defs>
                        <linearGradient id="loadProgress" x1="0" y1="0" x2="120" y2="120">
                          <stop offset="0%" stopColor="#185ABD" />
                          <stop offset="100%" stopColor="#42b883" />
                        </linearGradient>
                      </defs>
                    </svg>
                    <div className="absolute inset-0 grid place-items-center text-[11px] font-bold text-slate-700">
                      {progress}%
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-semibold tracking-tight text-slate-800">
                      Generando documento... {progress}%
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {sectionStatuses.length > 0
                        ? `Secciones: ${completedSections}/${totalSections} completadas`
                        : 'Preparando estructura…'}
                    </p>
                    <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-200/80">
                      <motion.div
                        className="h-full rounded-full bg-gradient-to-r from-[#185ABD] via-[#2d6fd1] to-primary"
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.max(6, progress)}%` }}
                        transition={{ ease: 'easeOut', duration: 0.35 }}
                      />
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                      <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-primary" />
                      IA trabajando activamente en estructura y redacción
                    </div>
                  </div>
                </div>
              </div>
              {prepareFailed && (
                <div className="mt-3 space-y-3 rounded-lg border border-red-200 bg-red-50/70 p-3">
                  <p className="text-sm font-semibold text-red-700">{prepareFailed}</p>
                  <p className="text-xs text-red-700/90">
                    {retryCountdownSec !== null
                      ? `Reintento automático en ${retryCountdownSec}s.`
                      : 'La creación sigue pendiente. Puedes lanzar un nuevo intento ahora.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleManualRetry}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#185ABD] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reintentar ahora
                    </button>
                    <Link
                      href="/proyectos"
                      className="inline-flex items-center rounded-md border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs font-semibold text-[#323130]"
                    >
                      Ir a proyectos
                    </Link>
                  </div>
                </div>
              )}
              {!prepareFailed && (
                <p className="mt-2 text-sm text-slate-600">{statusMessage}</p>
              )}
              <AnimatePresence>
                {!prepareFailed && reasoningText && (
                  <ReasoningPanel key="reasoning" text={reasoningText} />
                )}
              </AnimatePresence>
              {!prepareFailed && sectionStatuses.length > 0 && (
                <SectionsPanel statuses={sectionStatuses} completed={completedSections} total={totalSections} />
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
