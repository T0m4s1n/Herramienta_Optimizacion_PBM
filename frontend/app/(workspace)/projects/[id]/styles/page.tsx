'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { AlertCircle, ArrowLeft, ArrowRight, Loader2 } from 'lucide-react'

import {
  ProjectCreationStepper,
  projectCreationStepLabel,
} from '@/components/project-creation/ProjectCreationStepper'
import { CoverStyleEditor } from '@/components/project-creation/ThesisCoverStyleEditor'
import {
  getCoverSectionTitle,
  getStyledSectionProfile,
  templateHasStyledSections,
} from '@/lib/editor/documentTemplateStyles'
import {
  getGenerationPreferences,
  setGenerationPreferences,
} from '@/lib/generationPreferences'
import { suggestProjectCover } from '@/lib/projectApi'
import { getProject, updateProject } from '@/lib/projectsStorage'
import { preparingRoute } from '@/lib/projectStylesFlow'
import {
  buildCoverMarkdownFromRecord,
  defaultThesisCoverFields,
  fieldsFromCoverWithConfidence,
  isFieldSuggested,
  mergeThesisCoverFields,
  parseThesisCoverMarkdown,
  type CoverLayoutProfile,
  type ThesisCoverConfidence,
  type ThesisCoverFields,
  type ThesisCoverWithConfidence,
} from '@/lib/thesisCoverContent'

const PAGE_BG = 'min-h-[calc(100vh-3rem)] bg-[#F7F7F8] px-4 pb-16 pt-8 font-poppins sm:px-8 lg:px-12'

function findCoverSection(
  sections: { title: string; body: string; id?: string }[],
  sectionTitle: string
) {
  const key = sectionTitle.trim().toUpperCase()
  return sections.find((s) => s.title.trim().toUpperCase() === key)
}

export default function EstilosProyectoPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = typeof params.id === 'string' ? params.id : ''

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [suggestNotice, setSuggestNotice] = useState('')
  const [projectName, setProjectName] = useState('')
  const [templateId, setTemplateId] = useState('thesis')
  const [coverFields, setCoverFields] = useState<ThesisCoverFields>(() => defaultThesisCoverFields(''))
  const [coverConfidence, setCoverConfidence] = useState<ThesisCoverConfidence | undefined>()
  const [layoutId, setLayoutId] = useState('thesis_ucc')
  const [bodyMarkdown, setBodyMarkdown] = useState('')
  const editedFieldsRef = useRef<Set<keyof ThesisCoverFields>>(new Set())

  const coverSectionTitle = useMemo(() => getCoverSectionTitle(templateId) ?? 'PORTADA', [templateId])

  const coverLayout: CoverLayoutProfile | null = useMemo(() => {
    const profile = getStyledSectionProfile(templateId, coverSectionTitle)
    return (
      profile?.coverLayout ?? {
        id: layoutId,
        label: 'Portada',
        mode: 'structured',
        typography: profile?.typography,
        fields: [],
      }
    )
  }, [templateId, coverSectionTitle, layoutId])

  const showStylesStep = templateHasStyledSections(templateId)

  useEffect(() => {
    const load = async () => {
      if (!projectId) {
        router.replace('/projects')
        return
      }
      const p = await getProject(projectId)
      if (!p) {
        router.replace('/projects')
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

      const sectionTitle = getCoverSectionTitle(p.template) ?? 'PORTADA'
      const styled = getStyledSectionProfile(p.template, sectionTitle)
      const lid = styled?.coverLayoutId ?? 'thesis_ucc'
      setLayoutId(lid)

      let fromApi: ThesisCoverFields | undefined
      let conf: ThesisCoverConfidence | undefined
      if (p.thesisCover && typeof p.thesisCover === 'object') {
        const tc = p.thesisCover as ThesisCoverWithConfidence
        fromApi = fieldsFromCoverWithConfidence(tc)
        conf = tc.confidence
        if (typeof tc.layoutId === 'string') setLayoutId(tc.layoutId)
        if (typeof tc.bodyMarkdown === 'string') setBodyMarkdown(tc.bodyMarkdown)
      }

      const portada = findCoverSection(p.sections ?? [], sectionTitle)
      const fromBody =
        fromApi ??
        (portada?.body ? parseThesisCoverMarkdown(portada.body, p.name) : defaultThesisCoverFields(p.name))

      const merged = mergeThesisCoverFields(fromBody, prefs.documentStyles.thesisCover)
      setCoverFields(merged)
      setCoverConfidence(conf)
      setLoading(false)
    }
    void load()
  }, [projectId, router])

  const handleChange = useCallback(
    (next: ThesisCoverFields) => {
      const changed = (Object.keys(next) as Array<keyof ThesisCoverFields>).filter(
        (k) => next[k] !== coverFields[k]
      )
      if (changed.length > 0) {
        changed.forEach((k) => editedFieldsRef.current.add(k))
        // A typed value is the user's, not an AI guess: drop the «Sugerido por IA» badge now.
        setCoverConfidence((prev) => {
          const nextConf: ThesisCoverConfidence = { ...(prev ?? {}) }
          changed.forEach((k) => {
            nextConf[k] = 1
          })
          return nextConf
        })
        // The rendered text from an earlier AI suggestion no longer matches the fields: rebuild from them.
        if (coverLayout?.mode !== 'freeform') setBodyMarkdown('')
      }
      setCoverFields(next)
    },
    [coverFields, coverLayout]
  )

  const handleSuggestAi = useCallback(async () => {
    if (!projectId || suggesting) return
    setSuggesting(true)
    setSubmitError('')
    try {
      const before = coverFields as unknown as Record<string, string>
      // Only what the user edited is locked; automatic values (e.g. title = project name) can be improved.
      const edited = Object.fromEntries(
        Array.from(editedFieldsRef.current).map((k) => [k, String(coverFields[k] ?? '')])
      )
      const result = await suggestProjectCover(projectId, edited)
      const tc = result.thesisCover as ThesisCoverWithConfidence
      setLayoutId(result.layoutId || layoutId)
      const next = fieldsFromCoverWithConfidence(tc)
      setCoverFields(next)
      setCoverConfidence(tc.confidence)
      const keys = (coverLayout?.fields ?? []).map((f) => f.id)
      const text = (rec: Record<string, unknown>, k: string) => (typeof rec[k] === 'string' ? (rec[k] as string).trim() : '')
      const nextRec = next as unknown as Record<string, unknown>
      const filled = keys.filter((k) => text(nextRec, k) && text(nextRec, k) !== text(before, k)).length
      const stillEmpty = keys.filter(
        (k) => !text(nextRec, k) && !(coverLayout?.fields ?? []).find((f) => f.id === k)?.optional
      ).length
      setSuggestNotice(
        filled === 0
          ? 'La IA no encontró datos nuevos. Adjunta tu anteproyecto en el paso de requisitos o completa los campos a mano.'
          : stillEmpty > 0
            ? `La IA completó ${filled} ${filled === 1 ? 'campo' : 'campos'}. ${stillEmpty} quedaron vacíos porque no hay datos en tu brief ni en tus archivos.`
            : `La IA completó ${filled} ${filled === 1 ? 'campo' : 'campos'}. Revísalos antes de continuar.`
      )
      if (typeof tc.bodyMarkdown === 'string') {
        setBodyMarkdown(tc.bodyMarkdown)
      } else {
        setBodyMarkdown(result.coverBody ?? '')
      }
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'No se pudo generar la sugerencia de portada.'
      )
    } finally {
      setSuggesting(false)
    }
  }, [projectId, suggesting, layoutId, coverFields, coverLayout])

  const handleContinue = useCallback(async () => {
    if (!projectId || saving || !coverLayout) return
    setSubmitError('')
    setSaving(true)
    try {
      const p = await getProject(projectId)
      if (!p) {
        router.replace('/projects')
        return
      }

      const coverRecord: ThesisCoverWithConfidence = {
        ...coverFields,
        layoutId,
        confidence: { ...(coverConfidence ?? {}) },
      }
      // Structured covers are built from their fields; an empty text tells the server to do the same
      // (a stale AI text here used to hide every field typed after «Completar con IA»).
      coverRecord.bodyMarkdown = coverLayout.mode === 'freeform' ? bodyMarkdown.trim() : ''

      const coverMarkdown = buildCoverMarkdownFromRecord(coverRecord)
      const sectionTitle = getCoverSectionTitle(p.template) ?? 'PORTADA'
      const sections = (p.sections ?? []).map((s) =>
        s.title.trim().toUpperCase() === sectionTitle.trim().toUpperCase()
          ? { ...s, body: coverMarkdown }
          : s
      )

      const newConfidence: ThesisCoverConfidence = { ...(coverConfidence ?? {}) }
      editedFieldsRef.current.forEach((field) => {
        newConfidence[field] = 1.0
      })
      const allFields = Object.keys(coverFields) as Array<keyof ThesisCoverFields>
      allFields.forEach((field) => {
        if (!isFieldSuggested(field, coverConfidence) && newConfidence[field] === undefined) {
          newConfidence[field] = coverConfidence?.[field] ?? 0.5
        }
      })
      coverRecord.confidence = newConfidence

      await updateProject(projectId, {
        sections,
        status: 'review',
        thesisCover: coverRecord,
      })

      setGenerationPreferences(projectId, {
        stylesConfigured: true,
        documentStyles: { thesisCover: coverFields },
      })

      router.replace(preparingRoute(projectId))
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'No se pudieron guardar los estilos. Intenta de nuevo.'
      )
    } finally {
      setSaving(false)
    }
  }, [
    projectId,
    saving,
    coverFields,
    coverConfidence,
    coverLayout,
    layoutId,
    bodyMarkdown,
    router,
  ])

  if (loading || !coverLayout) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className={PAGE_BG}>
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
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#323130] sm:text-3xl">
          Portada del documento
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#605E5C]">
          Así se presentará <strong className="text-[#323130]">{projectName}</strong>. Completa los datos o deja que
          la IA los busque en tus archivos; podrás cambiarlos después en el editor.
        </p>

        <div className="mt-8">
          <CoverStyleEditor
            templateId={templateId}
            sectionTitle={coverSectionTitle}
            layout={coverLayout}
            fields={coverFields}
            onChange={handleChange}
            confidence={coverConfidence}
            bodyMarkdown={bodyMarkdown}
            onBodyMarkdownChange={
              coverLayout.mode === 'freeform' ? setBodyMarkdown : undefined
            }
            onSuggestAi={handleSuggestAi}
            suggesting={suggesting}
            aiNotice={submitError ? undefined : suggestNotice}
          />
        </div>

        {submitError ? (
          <p className="mt-4 flex items-start gap-2 rounded-md bg-[#FDE7E9] px-3 py-2.5 text-sm text-[#A4262C]" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {submitError}
          </p>
        ) : null}

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-[#E1DFDD] pt-6 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href={`/projects/${projectId}/requirements`}
            className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-[#605E5C] hover:text-[#323130]"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al brief
          </Link>
          <button
            type="button"
            onClick={() => void handleContinue()}
            disabled={saving || suggesting}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-[#185ABD] px-6 text-sm font-semibold text-white shadow-md transition hover:bg-[#124a9c] disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Guardando…
              </>
            ) : (
              <>
                Continuar y generar el documento
                <ArrowRight className="h-4 w-4" aria-hidden />
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  )
}
