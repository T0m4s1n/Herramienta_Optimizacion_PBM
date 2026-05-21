'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowRight, Loader2, Palette } from 'lucide-react'

import {
  ProjectCreationStepper,
  projectCreationStepLabel,
} from '@/components/project-creation/ProjectCreationStepper'
import { ThesisCoverStyleEditor } from '@/components/project-creation/ThesisCoverStyleEditor'
import { templateHasStyledSections } from '@/lib/editor/documentTemplateStyles'
import {
  getGenerationPreferences,
  setGenerationPreferences,
} from '@/lib/generationPreferences'
import { getProject, updateProject } from '@/lib/projectsStorage'
import { preparingRoute } from '@/lib/projectStylesFlow'
import {
  buildThesisCoverMarkdown,
  defaultThesisCoverFields,
  mergeThesisCoverFields,
  parseThesisCoverMarkdown,
  type ThesisCoverFields,
} from '@/lib/thesisCoverContent'
import { setProjectCreationState } from '@/lib/projectCreationState'

const PAGE_BG =
  'relative min-h-[calc(100vh-3rem)] bg-[radial-gradient(1200px_600px_at_15%_-10%,rgba(148,163,184,0.16),transparent_60%),radial-gradient(900px_500px_at_90%_0%,rgba(56,189,248,0.10),transparent_62%),linear-gradient(145deg,#f8fafc_0%,#f7fafc_35%,#f2f7f5_70%,#eef4f2_100%)] px-6 py-10 sm:px-10 lg:px-16'

function findPortadaSection(sections: { title: string; body: string; id?: string }[]) {
  return sections.find((s) => s.title.trim().toUpperCase() === 'PORTADA')
}

export default function EstilosProyectoPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = typeof params.id === 'string' ? params.id : ''

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [projectName, setProjectName] = useState('')
  const [templateId, setTemplateId] = useState('thesis')
  const [coverFields, setCoverFields] = useState<ThesisCoverFields>(() => defaultThesisCoverFields(''))

  const showStylesStep = templateHasStyledSections(templateId)

  useEffect(() => {
    const load = async () => {
      if (!projectId) {
        router.replace('/proyectos')
        return
      }
      const p = await getProject(projectId)
      if (!p) {
        router.replace('/proyectos')
        return
      }
      setProjectName(p.name)
      setTemplateId(p.template)

      if (!templateHasStyledSections(p.template)) {
        router.replace(preparingRoute(projectId))
        return
      }

      const prefs = getGenerationPreferences(projectId)
      if (prefs.stylesConfigured) {
        router.replace(preparingRoute(projectId))
        return
      }

      const portada = findPortadaSection(p.sections ?? [])
      const fromBody = portada?.body
        ? parseThesisCoverMarkdown(portada.body, p.name)
        : defaultThesisCoverFields(p.name)
      const merged = mergeThesisCoverFields(fromBody, prefs.documentStyles.thesisCover)
      setCoverFields(merged)
      setLoading(false)
    }
    void load()
  }, [projectId, router])

  const handleContinue = useCallback(async () => {
    if (!projectId || saving) return
    setSubmitError('')
    setSaving(true)
    try {
      const p = await getProject(projectId)
      if (!p) {
        router.replace('/proyectos')
        return
      }

      const coverMarkdown = buildThesisCoverMarkdown(coverFields)
      const sections = (p.sections ?? []).map((s) => {
        if (s.title.trim().toUpperCase() === 'PORTADA') {
          return { ...s, body: coverMarkdown }
        }
        return s
      })

      await updateProject(projectId, {
        sections,
        status: 'review',
      })

      setGenerationPreferences(projectId, {
        stylesConfigured: true,
        documentStyles: { thesisCover: coverFields },
      })

      setProjectCreationState(projectId, {
        phase: 'creating',
        attempt: 0,
        lastError: null,
        nextRetryAt: null,
      })

      router.replace(preparingRoute(projectId))
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'No se pudieron guardar los estilos. Intenta de nuevo.'
      )
    } finally {
      setSaving(false)
    }
  }, [projectId, saving, coverFields, router])

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className={PAGE_BG}>
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute right-[-140px] top-[-110px] h-[460px] w-[460px] rounded-full bg-sky-200/20 blur-3xl" />
        <div className="absolute left-[-180px] top-[24%] h-[460px] w-[460px] rounded-full bg-slate-200/35 blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="mx-auto max-w-6xl"
      >
        <ProjectCreationStepper current="estilos" showStylesStep={showStylesStep} className="mb-4" />
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#605E5C]">
          {projectCreationStepLabel('estilos', showStylesStep)}
        </p>
        <h1 className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight text-[#323130] sm:text-3xl">
          <Palette className="h-7 w-7 text-primary" aria-hidden />
          Define los estilos de tu documento
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#605E5C]">
          Proyecto: <strong>{projectName}</strong>. Configura la portada con el formato de la plantilla
          (Times New Roman 12 pt, centrado, espaciado académico) antes de que la IA genere el resto del
          contenido.
        </p>

        <div className="mt-8">
          {templateId === 'thesis' ? (
            <ThesisCoverStyleEditor
              templateId={templateId}
              fields={coverFields}
              onChange={setCoverFields}
            />
          ) : (
            <p className="text-sm text-[#605E5C]">Esta plantilla no tiene estilos configurables aún.</p>
          )}
        </div>

        {submitError ? (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {submitError}
          </p>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#E1DFDD] pt-6">
          <Link
            href={`/proyectos/${projectId}/requisitos`}
            className="text-sm font-medium text-[#605E5C] underline-offset-2 hover:text-[#323130] hover:underline"
          >
            Volver a requisitos
          </Link>
          <button
            type="button"
            onClick={() => void handleContinue()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-primary/90 disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Guardando…
              </>
            ) : (
              <>
                Continuar a generación con IA
                <ArrowRight className="h-4 w-4" aria-hidden />
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  )
}
