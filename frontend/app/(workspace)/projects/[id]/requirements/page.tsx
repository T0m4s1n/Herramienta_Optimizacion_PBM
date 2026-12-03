'use client'

import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { EditorConfirmDialog } from '@/components/editor/EditorConfirmDialog'
import { motion, AnimatePresence } from 'framer-motion'
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  FileText,
  Info,
  Loader2,
  Sparkles,
  Undo2,
  UploadCloud,
  X,
} from 'lucide-react'
import { getProject, updateProject } from '@/lib/projectsStorage'
import { PROJECT_BRIEF_SENTINEL, isBriefSection } from '@/lib/projectBrief'
import { ApiError } from '@/lib/pbmApi'
import {
  deleteRequirementAttachment,
  getRequirementAttachmentContent,
  getProjectRequirements,
  getProjectRequirementsStatus,
  putProjectRequirements,
  suggestRequirementsWithAI,
  uploadRequirementAttachment,
  type BriefField,
  type ProjectRequirementsPayload,
  type RequirementAttachment,
} from '@/lib/projectApi'
import { getGenerationPreferences, setGenerationPreferences } from '@/lib/generationPreferences'
import { templateHasStyledSections } from '@/lib/editor/documentTemplateStyles'
import { preparingRoute, stylesRoute } from '@/lib/projectStylesFlow'
import { ProjectCreationStepper, projectCreationStepLabel } from '@/components/project-creation/ProjectCreationStepper'
import { cn } from '@/lib/utils'
import { clearDraft, readDraft, useDraftAutosave } from '@/lib/localDraft'

/* ------------------------------------------------------------------------- */
/* Config                                                                     */
/* ------------------------------------------------------------------------- */

type Brief = ProjectRequirementsPayload

const EMPTY_BRIEF: Brief = {
  objetivo: '',
  audiencia: '',
  tono: '',
  contexto: '',
  historias: '',
  ideas: '',
  documentos: '',
}

type FieldDef = {
  key: BriefField
  label: string
  hint: string
  placeholder: string
  rows: number
}

const ESSENTIAL_FIELDS: FieldDef[] = [
  {
    key: 'objetivo',
    label: 'Objetivo',
    hint: 'Qué debe lograr el documento.',
    placeholder: 'Ej. Proponer un sistema de riego que reduzca el consumo de agua en pequeños cultivos.',
    rows: 2,
  },
  {
    key: 'audiencia',
    label: 'Audiencia',
    hint: 'Quién lo leerá y qué sabe del tema.',
    placeholder: 'Ej. Jurado académico de ingeniería agrícola.',
    rows: 1,
  },
  {
    key: 'tono',
    label: 'Tono y estilo',
    hint: 'Cómo debe sonar. Elige uno o varios, o escríbelo.',
    placeholder: 'Ej. formal, académico',
    rows: 1,
  },
]

const CONTEXT_FIELDS: FieldDef[] = [
  {
    key: 'contexto',
    label: 'Contexto',
    hint: 'Situación actual, por qué se escribe y su alcance.',
    placeholder: 'Ej. La finca usa riego por inundación y pierde gran parte del agua…',
    rows: 3,
  },
  {
    key: 'historias',
    label: 'Antecedentes',
    hint: 'Decisiones previas, eventos importantes o restricciones.',
    placeholder: 'Ej. En 2024 se probó un piloto que no prosperó por costos…',
    rows: 3,
  },
  {
    key: 'ideas',
    label: 'Ideas clave',
    hint: 'Puntos, hipótesis o mensajes que no pueden faltar.',
    placeholder: '- Comparar costos de instalación\n- Medir ahorro de agua',
    rows: 3,
  },
  {
    key: 'documentos',
    label: 'Fuentes y referencias',
    hint: 'Enlaces, normas, reportes o materiales a considerar.',
    placeholder: 'Ej. Norma técnica de riego, informe del ministerio 2023…',
    rows: 2,
  },
]

const ALL_FIELDS = [...ESSENTIAL_FIELDS, ...CONTEXT_FIELDS]

const TONE_OPTIONS = ['formal', 'académico', 'técnico', 'ejecutivo', 'cercano', 'persuasivo']

const ACCEPTED_EXT = ['.pdf', '.docx', '.doc', '.txt', '.md']
const MAX_FILE_BYTES = 10 * 1024 * 1024

/* ------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* ------------------------------------------------------------------------- */

function buildBriefBody(input: Brief & { adjuntos: string[] }) {
  return [
    PROJECT_BRIEF_SENTINEL,
    '',
    '## Brief para IA',
    '',
    `**Contexto**\n${input.contexto || 'Sin contexto adicional.'}`,
    '',
    `**Historias / antecedentes**\n${input.historias || 'Sin historias definidas.'}`,
    '',
    `**Documentos de referencia**\n${input.documentos || 'Sin documentos adjuntos.'}`,
    '',
    `**Adjuntos registrados**\n${
      input.adjuntos.length ? input.adjuntos.map((x) => `- ${x}`).join('\n') : 'Sin adjuntos.'
    }`,
    '',
    `**Ideas clave**\n${input.ideas || 'Sin ideas iniciales.'}`,
    '',
    `**Objetivo del documento**\n${input.objetivo || 'Sin objetivo definido.'}`,
    '',
    `**Audiencia**\n${input.audiencia || 'Audiencia general.'}`,
    '',
    `**Tono esperado**\n${input.tono || 'Profesional neutro.'}`,
    '',
    '---',
    '',
    'Debajo de este bloque inicia el contenido editable del documento.',
  ].join('\n')
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function aiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const code = String(error.code)
    if (code === 'RATE_LIMITED' || error.status === 429)
      return 'Hiciste varias solicitudes seguidas. Espera un minuto e intenta de nuevo.'
    if (code === 'AI_PARSE_ERROR') return 'La IA devolvió una respuesta inesperada. Intenta de nuevo.'
    if (code === 'TIMEOUT' || code === 'AI_PROVIDER_TIMEOUT')
      return 'La IA tardó demasiado en responder. Intenta de nuevo en unos segundos.'
    if (code === 'NETWORK') return error.message
    if (error.status >= 500 || code.startsWith('AI_'))
      return 'La IA no está disponible en este momento. Intenta de nuevo en unos segundos.'
  }
  return 'No se pudo completar con IA. Intenta de nuevo.'
}

function uploadErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const code = String(error.code)
    if (code === 'UNSUPPORTED_MEDIA' || error.status === 415) return 'Formato no compatible'
    if (code === 'FILE_TOO_LARGE' || error.status === 413) return 'Supera 10 MB'
    if (code === 'NETWORK') return 'Sin conexión'
  }
  return 'No se pudo subir'
}

function toneTokens(value: string) {
  return value
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
}

type UploadItem = {
  id: string
  name: string
  size: number
  status: 'uploading' | 'ready' | 'error'
  error?: string
  attachment?: RequirementAttachment
}

type BriefDraft = { brief: Brief; description: string; aiFilled: BriefField[]; extensiveMode: boolean }

const briefDraftKey = (projectId: string) => `brief:${projectId}`

type AiNotice =
  | { kind: 'success'; text: string; warn?: string; undo: { brief: Brief; aiFilled: BriefField[] } }
  | { kind: 'info' | 'error'; text: string; warn?: string }

/* ------------------------------------------------------------------------- */
/* Small UI pieces                                                            */
/* ------------------------------------------------------------------------- */

function Card({
  title,
  description,
  children,
  className,
}: {
  title: string
  description?: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-xl border border-[#E1DFDD] bg-white shadow-sm', className)}>
      <header className="border-b border-[#EDEBE9] px-5 py-4 sm:px-6">
        <h2 className="text-[15px] font-semibold text-[#323130]">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-[#605E5C]">{description}</p>}
      </header>
      <div className="space-y-6 px-5 py-5 sm:px-6">{children}</div>
    </section>
  )
}

/* ------------------------------------------------------------------------- */
/* Page                                                                       */
/* ------------------------------------------------------------------------- */

export default function RequisitosProyectoPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = typeof params.id === 'string' ? params.id : ''

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [projectTemplate, setProjectTemplate] = useState('thesis')
  const [brief, setBrief] = useState<Brief>(EMPTY_BRIEF)
  const [aiFilled, setAiFilled] = useState<Set<BriefField>>(new Set())
  const [description, setDescription] = useState('')
  const [files, setFiles] = useState<UploadItem[]>([])
  const [dragging, setDragging] = useState(false)
  const [extensiveMode, setExtensiveMode] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [draftRestored, setDraftRestored] = useState(false)

  const [aiRunning, setAiRunning] = useState(false)
  const [aiNotice, setAiNotice] = useState<AiNotice | null>(null)
  const [suggestingField, setSuggestingField] = useState<BriefField | null>(null)
  const [proposal, setProposal] = useState<{ key: BriefField; text: string } | null>(null)
  const [fieldNote, setFieldNote] = useState<{ key: BriefField; text: string } | null>(null)

  const [readingId, setReadingId] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ title: string; content: string } | null>(null)
  const previewOpen = !!preview
  useEffect(() => {
    if (!previewOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreview(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [previewOpen])

  const fileInputRef = useRef<HTMLInputElement>(null)
  const briefRef = useRef(brief)
  useEffect(() => {
    briefRef.current = brief
  })

  /* ---------- load ---------- */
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
      setProjectTemplate(p.template)
      const status = await getProjectRequirementsStatus(projectId).catch(() => ({
        hasRequirements: false,
        missingFields: [],
      }))
      let serverBrief: Brief = EMPTY_BRIEF
      // An incomplete brief still has a row once a file is uploaded: load it so attachments show up.
      if (status.hasRequirements || ('hasRecord' in status && status.hasRecord)) {
        const r = await getProjectRequirements(projectId)
        if (r) {
          serverBrief = {
            objetivo: r.objetivo,
            audiencia: r.audiencia,
            tono: r.tono,
            contexto: r.contexto,
            historias: r.historias,
            ideas: r.ideas,
            documentos: r.documentos,
          }
          setBrief({
            objetivo: r.objetivo,
            audiencia: r.audiencia,
            tono: r.tono,
            contexto: r.contexto,
            historias: r.historias,
            ideas: r.ideas,
            documentos: r.documentos,
          })
          setFiles(
            (r.attachments ?? []).map((a) => ({
              id: a.id,
              name: a.filename,
              size: a.sizeBytes,
              status: 'ready' as const,
              attachment: a,
            }))
          )
        }
      }
      setExtensiveMode(!!getGenerationPreferences(projectId).extensiveMode)
      const draft = readDraft<BriefDraft>(briefDraftKey(projectId))
      if (draft) {
        const draftBrief = { ...EMPTY_BRIEF, ...draft.brief }
        const hasUnsavedChanges =
          JSON.stringify(draftBrief) !== JSON.stringify(serverBrief) || !!draft.description?.trim()
        if (hasUnsavedChanges) {
          setBrief(draftBrief)
          setDescription(draft.description ?? '')
          setAiFilled(new Set(draft.aiFilled ?? []))
          setExtensiveMode(!!draft.extensiveMode)
          setDraftRestored(true)
        }
      }
      setLoading(false)
    }
    void load()
  }, [projectId, router])

  /* ---------- local draft (survives reloads / closed tabs until "Continuar") ---------- */
  const draftValue = useMemo<BriefDraft>(
    () => ({ brief, description, aiFilled: Array.from(aiFilled), extensiveMode }),
    [brief, description, aiFilled, extensiveMode]
  )
  useDraftAutosave(
    projectId ? briefDraftKey(projectId) : null,
    draftValue,
    !loading && !saving,
    (d) => !d.description.trim() && Object.values(d.brief).every((v) => !v.trim())
  )

  /* ---------- derived ---------- */
  const completed = ALL_FIELDS.filter((f) => brief[f.key].trim()).length
  const essentialsDone = ESSENTIAL_FIELDS.every((f) => brief[f.key].trim())
  const uploading = files.some((f) => f.status === 'uploading')
  const hasBriefContent =
    !!description.trim() || Object.values(brief).some((v) => v.trim()) || files.length > 0
  const readyAttachments = files.filter((f) => f.status === 'ready' && f.attachment).map((f) => f.attachment!)
  const plannedSectionTitles = () =>
    getGenerationPreferences(projectId)
      .plannedSections.map((s) => s.title.trim())
      .filter(Boolean)

  /* ---------- field editing ---------- */
  const setField = (key: BriefField, value: string, fromAI = false) => {
    setBrief((prev) => ({ ...prev, [key]: value }))
    setAiFilled((prev) => {
      const next = new Set(prev)
      if (fromAI) next.add(key)
      else next.delete(key)
      return next
    })
  }

  const toggleTone = (option: string) => {
    const tokens = toneTokens(brief.tono)
    const has = tokens.some((t) => t.toLowerCase() === option)
    const next = has ? tokens.filter((t) => t.toLowerCase() !== option) : [...tokens, option]
    setField('tono', next.join(', '))
  }

  /* ---------- attachments ---------- */
  const addFiles = (incoming: File[]) => {
    for (const file of incoming) {
      const id = `local-${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
      const base: UploadItem = { id, name: file.name, size: file.size, status: 'uploading' }
      if (!ACCEPTED_EXT.includes(ext)) {
        setFiles((prev) => [...prev, { ...base, status: 'error', error: 'Formato no compatible' }])
        continue
      }
      if (file.size > MAX_FILE_BYTES) {
        setFiles((prev) => [...prev, { ...base, status: 'error', error: 'Supera 10 MB' }])
        continue
      }
      setFiles((prev) => [...prev, base])
      uploadRequirementAttachment(projectId, file)
        .then((attachment) =>
          setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'ready', attachment } : f)))
        )
        .catch((error) =>
          setFiles((prev) =>
            prev.map((f) => (f.id === id ? { ...f, status: 'error', error: uploadErrorMessage(error) } : f))
          )
        )
    }
  }

  const removeFile = async (item: UploadItem) => {
    if (item.attachment) {
      try {
        await deleteRequirementAttachment(projectId, item.attachment.id)
      } catch {
        setSubmitError(`No se pudo quitar «${item.name}». Intenta de nuevo.`)
        return
      }
    }
    setFiles((prev) => prev.filter((f) => f.id !== item.id))
  }

  const openPreview = async (item: UploadItem) => {
    if (!item.attachment) return
    setReadingId(item.id)
    try {
      const res = await getRequirementAttachmentContent(projectId, item.attachment.id, {
        mode: 'preview',
        maxChars: 12000,
      })
      setPreview({
        title: item.name,
        content: res?.content?.trim()
          ? res.content
          : 'No pudimos extraer texto de este archivo. Si es un .doc antiguo o un PDF escaneado, conviértelo a .docx o a un PDF con texto seleccionable.',
      })
    } catch {
      setSubmitError('No se pudo abrir la vista previa del archivo.')
    } finally {
      setReadingId(null)
    }
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    addFiles(Array.from(e.dataTransfer.files ?? []))
  }

  /* ---------- AI ---------- */
  const unreadableWarning = (sources: Array<{ filename: string; readable: boolean }>) => {
    const names = sources.filter((s) => !s.readable).map((s) => `«${s.filename}»`)
    return names.length ? `No pudimos leer el texto de ${names.join(', ')}.` : undefined
  }

  const runAIFill = async () => {
    if (aiRunning) return
    const empty = ALL_FIELDS.filter((f) => !brief[f.key].trim()).map((f) => f.key)
    if (!empty.length) {
      setAiNotice({
        kind: 'info',
        text: 'Todos los campos ya tienen contenido. Usa «Sugerir» en un campo para pedir otra propuesta.',
      })
      return
    }
    setAiRunning(true)
    setAiNotice(null)
    setProposal(null)
    try {
      const res = await suggestRequirementsWithAI(projectId, {
        description: description.trim() || undefined,
        current: brief,
        fields: empty,
        sections: plannedSectionTitles(),
        attachmentIds: readyAttachments.map((a) => a.id),
      })
      // Only fill fields that are still empty: the user may have typed while waiting.
      const latest = briefRef.current
      const applied = (Object.entries(res.suggestions) as Array<[BriefField, string]>).filter(
        ([key, value]) => value?.trim() && !latest[key].trim()
      )
      const warn = unreadableWarning(res.sources)
      if (!applied.length) {
        setAiNotice({
          kind: 'info',
          text: 'La IA no encontró información suficiente. Agrega una descripción o archivos con más detalle.',
          warn,
        })
        return
      }
      const undo = { brief: latest, aiFilled: Array.from(aiFilled) }
      setBrief({ ...latest, ...Object.fromEntries(applied) })
      setAiFilled((prev) => new Set([...prev, ...applied.map(([k]) => k)]))
      setAiNotice({
        kind: 'success',
        text: `La IA completó ${applied.length} ${applied.length === 1 ? 'campo' : 'campos'}. Revísalos: están marcados con ✨.`,
        warn,
        undo,
      })
    } catch (error) {
      setAiNotice({ kind: 'error', text: aiErrorMessage(error) })
    } finally {
      setAiRunning(false)
    }
  }

  const undoAIFill = () => {
    if (aiNotice?.kind !== 'success') return
    setBrief(aiNotice.undo.brief)
    setAiFilled(new Set(aiNotice.undo.aiFilled))
    setAiNotice(null)
  }

  const suggestField = async (key: BriefField) => {
    if (suggestingField) return
    setSuggestingField(key)
    setFieldNote(null)
    setProposal(null)
    try {
      const res = await suggestRequirementsWithAI(projectId, {
        description: description.trim() || undefined,
        current: brief,
        fields: [key],
        sections: plannedSectionTitles(),
        attachmentIds: readyAttachments.map((a) => a.id),
      })
      const text = res.suggestions[key]?.trim()
      if (!text) {
        setFieldNote({ key, text: 'La IA no encontró información suficiente para este campo.' })
      } else if (!briefRef.current[key].trim()) {
        setField(key, text, true)
      } else {
        setProposal({ key, text })
      }
    } catch (error) {
      setFieldNote({ key, text: aiErrorMessage(error) })
    } finally {
      setSuggestingField(null)
    }
  }

  const applyProposal = (mode: 'replace' | 'append') => {
    if (!proposal) return
    const current = brief[proposal.key].trim()
    setField(proposal.key, mode === 'replace' ? proposal.text : `${current}\n\n${proposal.text}`, true)
    setProposal(null)
  }

  /* ---------- submit ---------- */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!projectId || saving || uploading) return
    setSubmitError('')
    setSaving(true)
    // Don't lose the quick description if the user never ran the AI.
    const finalBrief: Brief =
      !brief.contexto.trim() && description.trim() ? { ...brief, contexto: description.trim() } : brief
    try {
      const savedRequirements = await putProjectRequirements(projectId, finalBrief).catch(() => null)
      setGenerationPreferences(projectId, { extensiveMode })
      const allAttachments = savedRequirements?.attachments ?? readyAttachments
      const sectionBody = buildBriefBody({
        ...finalBrief,
        adjuntos: allAttachments.map(
          (a) => `${a.filename} · ${formatBytes(a.sizeBytes)} · ${a.mimeType || 'tipo-desconocido'}`
        ),
      })
      const generationPrefs = getGenerationPreferences(projectId)
      const currentProject = await getProject(projectId)
      const bodyByTitle = new Map(
        (currentProject?.sections ?? []).map((s) => [s.title.trim().toLowerCase(), s.body])
      )
      // Planned titles come from localStorage; another browser/domain falls back to the server's sections.
      const plannedTitles = generationPrefs.plannedSections.length
        ? generationPrefs.plannedSections.map((s) => s.title)
        : (currentProject?.sections ?? []).filter((s) => !isBriefSection(s)).map((s) => s.title)
      const plannedSectionPayload = plannedTitles
        .map((t) => {
          const title = t.trim()
          return { title, body: bodyByTitle.get(title.toLowerCase()) ?? '' }
        })
        .filter((s) => s.title.length > 0)
      if (plannedSectionPayload.length === 0) {
        // Only the brief would be saved and generation would have nothing to draft.
        setSubmitError(
          'Este proyecto no tiene secciones definidas. Crea el proyecto de nuevo y agrega al menos una sección.'
        )
        return
      }
      // No fixed non-UUID id: the backend would fail to persist the sections.
      const sectionPayload = [{ title: 'Brief inicial', body: sectionBody }, ...plannedSectionPayload]
      const needsStyles = templateHasStyledSections(currentProject?.template ?? 'blank')
      await updateProject(projectId, { sections: sectionPayload, status: 'review' })
      setGenerationPreferences(projectId, { stylesConfigured: !needsStyles })
      if (!savedRequirements) {
        setSubmitError(
          'No pudimos guardar los requisitos, pero continuamos con el borrador para que no pierdas tu avance.'
        )
      }
      clearDraft(briefDraftKey(projectId))
      router.replace(needsStyles ? stylesRoute(projectId) : preparingRoute(projectId))
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudieron guardar los requisitos. Intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  /* ---------- field renderer ---------- */
  const renderField = (f: FieldDef) => {
    const value = brief[f.key]
    const isAI = aiFilled.has(f.key) && !!value.trim()
    const busy = suggestingField === f.key
    const inputId = `brief-${f.key}`
    const inputClass = cn(
      'w-full rounded-md border bg-white px-3 py-2 text-sm leading-relaxed text-[#323130] placeholder:text-[#A19F9D] transition focus:outline-none focus:ring-2',
      isAI
        ? 'border-[#185ABD]/40 bg-[#F5F8FD] focus:border-[#185ABD] focus:ring-[#185ABD]/15'
        : 'border-[#C8C6C4] hover:border-[#8A8886] focus:border-[#185ABD] focus:ring-[#185ABD]/15'
    )
    return (
      <div key={f.key} className="space-y-1.5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <label htmlFor={inputId} className="flex items-center gap-2 text-[13px] font-semibold text-[#323130]">
              {f.label}
              {isAI && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#185ABD]/10 px-2 py-0.5 text-[10px] font-semibold text-[#185ABD]">
                  <Sparkles className="h-3 w-3" />
                  Sugerido por IA
                </span>
              )}
            </label>
            <p className="text-xs text-[#605E5C]">{f.hint}</p>
          </div>
          <button
            type="button"
            onClick={() => void suggestField(f.key)}
            disabled={!!suggestingField || aiRunning}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#185ABD] transition hover:bg-[#185ABD]/10 disabled:opacity-40"
            title={value.trim() ? 'Pedir otra propuesta a la IA' : 'Completar este campo con IA'}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {busy ? 'Pensando…' : 'Sugerir'}
          </button>
        </div>

        {f.key === 'tono' && (
          <div className="flex flex-wrap gap-1.5 pb-1">
            {TONE_OPTIONS.map((opt) => {
              const on = toneTokens(value).some((t) => t.toLowerCase() === opt)
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleTone(opt)}
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs transition',
                    on
                      ? 'border-[#185ABD] bg-[#185ABD] text-white'
                      : 'border-[#E1DFDD] bg-white text-[#323130] hover:border-[#185ABD]/50 hover:bg-[#F5F8FD]'
                  )}
                >
                  {on && <Check className="h-3 w-3" strokeWidth={2.5} />}
                  {opt.charAt(0).toUpperCase() + opt.slice(1)}
                </button>
              )
            })}
          </div>
        )}

        {f.rows === 1 ? (
          <input
            id={inputId}
            value={value}
            onChange={(e) => setField(f.key, e.target.value)}
            placeholder={f.placeholder}
            className={cn(inputClass, 'h-10')}
          />
        ) : (
          <textarea
            id={inputId}
            value={value}
            onChange={(e) => setField(f.key, e.target.value)}
            placeholder={f.placeholder}
            rows={f.rows}
            className={cn(inputClass, 'min-h-[2.75rem] resize-y [field-sizing:content]')}
          />
        )}

        <AnimatePresence>
          {proposal?.key === f.key && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="rounded-md border border-[#185ABD]/30 bg-[#F5F8FD] p-3"
            >
              <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#185ABD]">
                <Sparkles className="h-3.5 w-3.5" />
                Propuesta de la IA
              </p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#323130]">{proposal.text}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => applyProposal('replace')}
                  className="h-8 rounded-md bg-[#185ABD] px-3 text-xs font-semibold text-white hover:bg-[#124a9c]"
                >
                  Reemplazar
                </button>
                <button
                  type="button"
                  onClick={() => applyProposal('append')}
                  className="h-8 rounded-md border border-[#C8C6C4] bg-white px-3 text-xs font-semibold text-[#323130] hover:bg-[#F3F2F1]"
                >
                  Añadir al final
                </button>
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="h-8 rounded-md px-3 text-xs font-semibold text-[#605E5C] hover:bg-[#EDEBE9]"
                >
                  Descartar
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {fieldNote?.key === f.key && (
          <p className="flex items-center gap-1 text-xs text-[#605E5C]" role="status">
            <Info className="h-3.5 w-3.5 shrink-0" />
            {fieldNote.text}
          </p>
        )}
      </div>
    )
  }

  const showStyles = templateHasStyledSections(projectTemplate)

  return (
    <div className="min-h-[calc(100vh-3rem)] bg-[#F7F7F8] px-4 pb-16 pt-8 font-poppins sm:px-8 lg:px-12">
      <div className="mx-auto max-w-6xl">
        {/* Heading */}
        <ProjectCreationStepper current="requisitos" showStylesStep={showStyles} className="mb-4" />
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#605E5C]">
          {projectCreationStepLabel('requisitos', showStyles)}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#323130] sm:text-3xl">
          Cuéntanos sobre tu documento
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#605E5C]">
          La IA usará esta información para redactar <strong className="text-[#323130]">{projectName}</strong>.
          Completa lo que sepas, o describe tu documento y deja que la IA proponga el resto.
        </p>

        {draftRestored && (
          <p
            role="status"
            className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#F5F8FD] px-3 py-2 text-xs text-[#323130]"
          >
            <Info className="h-3.5 w-3.5 text-[#185ABD]" />
            Recuperamos los cambios que no alcanzaste a guardar en este dispositivo.
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-6">
            {/* AI quick start */}
            <section className="overflow-hidden rounded-xl border border-[#185ABD]/25 bg-white shadow-sm">
              <div className="border-b border-[#185ABD]/15 bg-gradient-to-r from-[#F5F8FD] to-white px-5 py-4 sm:px-6">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#323130]">
                  <Sparkles className="h-4 w-4 text-[#185ABD]" />
                  Empieza más rápido con IA
                </h2>
                <p className="mt-0.5 text-xs text-[#605E5C]">
                  Describe tu documento y/o adjunta material de apoyo. La IA completará los campos vacíos; lo que ya
                  escribiste no se toca.
                </p>
              </div>

              <div className="space-y-5 px-5 py-5 sm:px-6">
                <div className="space-y-1.5">
                  <label htmlFor="brief-description" className="text-[13px] font-semibold text-[#323130]">
                    ¿De qué trata tu documento?
                  </label>
                  <textarea
                    id="brief-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder="Ej. Tesis de grado sobre riego por goteo en pequeños cultivos de mi región. Quiero comparar costos y ahorro de agua frente al riego tradicional."
                    className="min-h-[4.5rem] w-full resize-y rounded-md border border-[#C8C6C4] bg-white px-3 py-2 text-sm leading-relaxed text-[#323130] placeholder:text-[#A19F9D] transition [field-sizing:content] hover:border-[#8A8886] focus:border-[#185ABD] focus:outline-none focus:ring-2 focus:ring-[#185ABD]/15"
                  />
                </div>

                {/* Attachments */}
                <div className="space-y-2">
                  <p className="text-[13px] font-semibold text-[#323130]">
                    Material de apoyo <span className="font-normal text-[#8A8886]">· opcional</span>
                  </p>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        fileInputRef.current?.click()
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDragging(true)
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                    className={cn(
                      'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#185ABD]/30',
                      dragging
                        ? 'border-[#185ABD] bg-[#F5F8FD]'
                        : 'border-[#C8C6C4] bg-[#FAF9F8] hover:border-[#185ABD]/50 hover:bg-[#F5F8FD]'
                    )}
                  >
                    <UploadCloud className={cn('h-6 w-6', dragging ? 'text-[#185ABD]' : 'text-[#8A8886]')} />
                    <p className="text-sm font-medium text-[#323130]">
                      {dragging ? 'Suelta los archivos aquí' : 'Arrastra archivos o haz clic para elegirlos'}
                    </p>
                    <p className="text-xs text-[#8A8886]">PDF, Word (.docx) o texto (.txt, .md) · máx. 10 MB</p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      className="sr-only"
                      tabIndex={-1}
                      accept={ACCEPTED_EXT.join(',')}
                      onChange={(e) => {
                        addFiles(Array.from(e.target.files ?? []))
                        e.currentTarget.value = ''
                      }}
                    />
                  </div>

                  {files.length > 0 && (
                    <ul className="space-y-1.5">
                      {files.map((item) => (
                        <li
                          key={item.id}
                          className={cn(
                            'flex items-center gap-3 rounded-md border px-3 py-2',
                            item.status === 'error' ? 'border-[#F1BBBC] bg-[#FDF3F4]' : 'border-[#E1DFDD] bg-white'
                          )}
                        >
                          <FileText
                            className={cn('h-4 w-4 shrink-0', item.status === 'error' ? 'text-[#A4262C]' : 'text-[#605E5C]')}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-[#323130]">{item.name}</p>
                            <p
                              className={cn(
                                'text-[11px]',
                                item.status === 'error' ? 'font-medium text-[#A4262C]' : 'text-[#8A8886]'
                              )}
                            >
                              {item.status === 'uploading'
                                ? 'Subiendo…'
                                : item.status === 'error'
                                  ? item.error
                                  : formatBytes(item.size)}
                            </p>
                          </div>
                          {item.status === 'uploading' && <Loader2 className="h-4 w-4 animate-spin text-[#185ABD]" />}
                          {item.status === 'ready' && (
                            <button
                              type="button"
                              onClick={() => void openPreview(item)}
                              className="rounded p-1 text-[#605E5C] hover:bg-[#F3F2F1] hover:text-[#323130]"
                              aria-label={`Ver contenido de ${item.name}`}
                              title="Ver texto extraído"
                            >
                              {readingId === item.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          )}
                          {item.status !== 'uploading' && (
                            <button
                              type="button"
                              onClick={() => void removeFile(item)}
                              className="rounded p-1 text-[#605E5C] hover:bg-[#F3F2F1] hover:text-[#A4262C]"
                              aria-label={`Quitar ${item.name}`}
                              title="Quitar"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-col gap-3 border-t border-[#EDEBE9] pt-4 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => void runAIFill()}
                    disabled={aiRunning || uploading || !!suggestingField}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#185ABD] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c] disabled:opacity-60"
                  >
                    {aiRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {aiRunning ? 'Leyendo tu material…' : 'Completar el brief con IA'}
                  </button>
                  <p className="text-xs text-[#605E5C]">
                    {uploading
                      ? 'Espera a que terminen de subir los archivos.'
                      : aiRunning
                        ? 'Puede tardar unos segundos si adjuntaste archivos largos.'
                        : 'Podrás revisar y editar todo antes de continuar.'}
                  </p>
                </div>

                <AnimatePresence>
                  {aiNotice && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      role="status"
                      className={cn(
                        'flex items-start gap-2 rounded-md px-3 py-2.5 text-sm',
                        aiNotice.kind === 'success' && 'bg-[#DFF6DD] text-[#0B5A08]',
                        aiNotice.kind === 'info' && 'bg-[#F3F2F1] text-[#323130]',
                        aiNotice.kind === 'error' && 'bg-[#FDE7E9] text-[#A4262C]'
                      )}
                    >
                      {aiNotice.kind === 'error' ? (
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : aiNotice.kind === 'success' ? (
                        <Check className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : (
                        <Info className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p>{aiNotice.text}</p>
                        {aiNotice.warn && <p className="mt-0.5 text-xs opacity-80">{aiNotice.warn}</p>}
                      </div>
                      {aiNotice.kind === 'success' && (
                        <button
                          type="button"
                          onClick={undoAIFill}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          Deshacer
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </section>

            <Card title="Lo esencial" description="Lo que más influye en cómo la IA escribe el documento.">
              {ESSENTIAL_FIELDS.map(renderField)}
            </Card>

            <Card title="Contexto y contenido" description="Opcional, pero mejora mucho la precisión del borrador.">
              {CONTEXT_FIELDS.map(renderField)}
            </Card>
          </div>

          {/* Sidebar */}
          <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
            <section className="rounded-xl border border-[#E1DFDD] bg-white p-5 shadow-sm">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[15px] font-semibold text-[#323130]">Tu brief</h2>
                <span className="text-xs font-medium tabular-nums text-[#605E5C]">
                  {completed}/{ALL_FIELDS.length}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EDEBE9]">
                <motion.div
                  className="h-full rounded-full bg-[#185ABD]"
                  animate={{ width: `${(completed / ALL_FIELDS.length) * 100}%` }}
                  transition={{ type: 'spring', stiffness: 200, damping: 30 }}
                />
              </div>
              <ul className="mt-4 space-y-0.5">
                {ALL_FIELDS.map((f) => {
                  const done = !!brief[f.key].trim()
                  const ai = done && aiFilled.has(f.key)
                  return (
                    <li key={f.key}>
                      <button
                        type="button"
                        onClick={() => {
                          const el = document.getElementById(`brief-${f.key}`)
                          el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                          el?.focus({ preventScroll: true })
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition hover:bg-[#F3F2F1]"
                      >
                        <span
                          className={cn(
                            'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                            done ? 'border-[#185ABD] bg-[#185ABD] text-white' : 'border-[#C8C6C4] bg-white'
                          )}
                        >
                          {done && (ai ? <Sparkles className="h-2.5 w-2.5" /> : <Check className="h-2.5 w-2.5" strokeWidth={3} />)}
                        </span>
                        <span className={cn('flex-1', done ? 'text-[#323130]' : 'text-[#605E5C]')}>{f.label}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {/* Always rendered: removing the line shrank the sidebar and moved «Cancelar» under the cursor. */}
              <p className="mt-3 text-[11px] leading-snug text-[#8A8886]">
                {essentialsDone
                  ? 'Ya tienes lo esencial. Los demás campos afinan el resultado.'
                  : 'Te recomendamos completar al menos objetivo, audiencia y tono.'}
              </p>
            </section>

            <section className="rounded-xl border border-[#E1DFDD] bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#323130]">Redacción extensa</p>
                  <p className="mt-0.5 text-xs leading-snug text-[#605E5C]">
                    Secciones más desarrolladas (unos 7 párrafos o más). Tarda más en generarse.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={extensiveMode}
                  aria-label="Redacción extensa"
                  onClick={() => setExtensiveMode((v) => !v)}
                  className={cn(
                    'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition',
                    extensiveMode ? 'bg-[#185ABD]' : 'bg-[#C8C6C4]'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-4 w-4 rounded-full bg-white shadow transition',
                      extensiveMode ? 'translate-x-6' : 'translate-x-1'
                    )}
                  />
                </button>
              </div>
            </section>

            <div className="space-y-2">
              {submitError && (
                <p className="flex items-start gap-1.5 text-xs font-medium text-[#A4262C]" role="alert">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {submitError}
                </p>
              )}
              <button
                type="submit"
                disabled={saving || uploading || aiRunning}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#185ABD] px-4 text-sm font-semibold text-white shadow-md transition hover:bg-[#124a9c] disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Continuar
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => (hasBriefContent ? setConfirmLeave(true) : router.push('/projects'))}
                className="block w-full text-center text-xs font-semibold text-[#605E5C] hover:text-[#323130] hover:underline"
              >
                Cancelar
              </button>
            </div>
          </aside>
        </form>
      </div>

      <EditorConfirmDialog
        open={confirmLeave}
        title="¿Salir del brief?"
        message="Lo que escribiste queda guardado como borrador en este dispositivo y podrás retomarlo desde el proyecto."
        confirmLabel="Salir"
        cancelLabel="Seguir editando"
        onConfirm={() => {
          setConfirmLeave(false)
          router.push('/projects')
        }}
        onCancel={() => setConfirmLeave(false)}
      />

      <AnimatePresence>
        {preview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/35 p-4"
            onClick={() => setPreview(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-label={`Contenido de ${preview.title}`}
              className="w-full max-w-3xl overflow-hidden rounded-xl border border-[#D1D1D1] bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[#E1DFDD] px-4 py-3">
                <p className="truncate text-sm font-semibold text-[#323130]">{preview.title}</p>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded p-1 text-[#8A8886] hover:bg-slate-100 hover:text-[#323130]"
                  aria-label="Cerrar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[65vh] overflow-y-auto bg-[#FAFAFA] p-4">
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#323130]">{preview.content}</pre>
              </div>
            </motion.div>
          </motion.div>
        )}
        {saving && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-white/60 backdrop-blur-[2px]"
          >
            <div className="rounded-md border border-[#D1D1D1] bg-white px-4 py-3 text-sm font-semibold text-[#323130] shadow-sm">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Guardando…
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
