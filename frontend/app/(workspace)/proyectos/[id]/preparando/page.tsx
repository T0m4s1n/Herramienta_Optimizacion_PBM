'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Sparkles, FileSearch, ListChecks, Wand2, ArrowRight } from 'lucide-react'
import { getProject } from '@/lib/projectsStorage'
import {
  createPrepareJob,
  getPrepareStatus,
  getProjectRequirementsStatus,
  streamPrepareEvents,
} from '@/lib/projectApi'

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
            router.replace(`/proyectos/${projectId}/editar`)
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
        const createdJob = await createPrepareJob(projectId)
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
              router.replace(`/proyectos/${projectId}/editar`)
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
  }, [booting, showIntro, projectId, router])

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
    <div className="relative min-h-[calc(100vh-3rem)] bg-[#F7F7F8] px-6 py-10 sm:px-10">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#605E5C]">
          Proyecto: {projectName || 'Sin título'}
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-[#323130]">
          Preparando documento con IA
        </h1>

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
              className="mt-6 border border-[#D1D1D1] bg-white p-6"
            >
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
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#ECECEC]">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <ul className="mt-5 space-y-2">
                {PROCESS_PHASES.map((phase, idx) => {
                  const Icon = phase.icon
                  const isDone = idx < activePhaseIndex
                  const isActive = idx === activePhaseIndex
                  return (
                    <li
                      key={phase.id}
                      className={`flex items-center gap-2 text-sm ${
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
