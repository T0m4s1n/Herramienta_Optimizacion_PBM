'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Sparkles, FileSearch, ListChecks, Wand2, ArrowRight } from 'lucide-react'
import { getProject } from '@/lib/projectsStorage'
import { hasProjectRequirements } from '@/lib/projectRequirementsLocal'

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
  const [showIntro, setShowIntro] = useState(true)
  const [slide, setSlide] = useState(0)
  const [progress, setProgress] = useState(0)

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
      if (!hasProjectRequirements(projectId)) {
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
    const t = window.setInterval(() => {
      setProgress((p) => {
        const next = Math.min(100, p + 2)
        if (next === 100) {
          window.clearInterval(t)
          window.setTimeout(() => {
            router.replace(`/proyectos/${projectId}/editar`)
          }, 350)
        }
        return next
      })
    }, 110)
    return () => window.clearInterval(t)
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
