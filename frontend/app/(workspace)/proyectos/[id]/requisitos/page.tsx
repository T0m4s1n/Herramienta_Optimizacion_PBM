'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Loader2,
  Sparkles,
  ArrowRight,
  ChevronRight,
  Paperclip,
  FileText,
  Eye,
  Wand2,
  X,
} from 'lucide-react'
import { getProject, updateProject } from '@/lib/projectsStorage'
import { PROJECT_BRIEF_SENTINEL } from '@/lib/projectBrief'
import {
  deleteRequirementAttachment,
  getRequirementAttachmentContent,
  getProjectRequirements,
  getProjectRequirementsStatus,
  putProjectRequirements,
  autofillRequirementsFromAttachments,
  uploadRequirementAttachment,
  type RequirementAttachment,
} from '@/lib/projectApi'
import {
  getGenerationPreferences,
  setGenerationPreferences,
} from '@/lib/generationPreferences'
import { templateHasStyledSections } from '@/lib/editor/documentTemplateStyles'
import { preparingRoute, stylesRoute } from '@/lib/projectStylesFlow'
import { setProjectCreationState } from '@/lib/projectCreationState'
import {
  ProjectCreationStepper,
  projectCreationStepLabel,
} from '@/components/project-creation/ProjectCreationStepper'

function buildBriefBody(input: {
  contexto: string
  historias: string
  documentos: string
  ideas: string
  objetivo: string
  audiencia: string
  tono: string
  adjuntos: string[]
}) {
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

type ParsedReferenceInput = {
  contexto?: string
  historias?: string
  documentos?: string
  ideas?: string
  objetivo?: string
  audiencia?: string
  tono?: string
}

function parseReferenceTxt(raw: string): ParsedReferenceInput {
  const text = raw.replace(/\r\n/g, '\n').trim()
  if (!text) return {}
  const normalized = `\n${text}`
  const pickBlock = (labels: string[]) => {
    const keyPattern = labels
      .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|')
    const regex = new RegExp(
      `\\n(?:${keyPattern})\\s*:\\s*([\\s\\S]*?)(?=\\n(?:contexto|historias|antecedentes|documentos|referencias|ideas|objetivo|audiencia|tono)\\s*:|$)`,
      'i'
    )
    const match = normalized.match(regex)
    return (match?.[1] ?? '').trim()
  }

  const parsed: ParsedReferenceInput = {
    contexto: pickBlock(['contexto']),
    historias: pickBlock(['historias', 'antecedentes']),
    documentos: pickBlock(['documentos', 'referencias']),
    ideas: pickBlock(['ideas']),
    objetivo: pickBlock(['objetivo']),
    audiencia: pickBlock(['audiencia']),
    tono: pickBlock(['tono']),
  }

  const hasStructured = Object.values(parsed).some((value) => !!value)
  if (!hasStructured) return { documentos: text }
  return parsed
}

export default function RequisitosProyectoPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = typeof params.id === 'string' ? params.id : ''

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [projectTemplate, setProjectTemplate] = useState('thesis')
  const [contexto, setContexto] = useState('')
  const [historias, setHistorias] = useState('')
  const [documentos, setDocumentos] = useState('')
  const [ideas, setIdeas] = useState('')
  const [objetivo, setObjetivo] = useState('')
  const [audiencia, setAudiencia] = useState('')
  const [tono, setTono] = useState('')
  const [attachments, setAttachments] = useState<RequirementAttachment[]>([])
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [submitError, setSubmitError] = useState('')
  const [extensiveMode, setExtensiveMode] = useState(false)
  const [txtImportNotice, setTxtImportNotice] = useState('')
  const [txtDropActive, setTxtDropActive] = useState(false)
  const [autofillLoading, setAutofillLoading] = useState(false)
  const [readingAttachmentId, setReadingAttachmentId] = useState<string | null>(null)
  const [attachmentPreview, setAttachmentPreview] = useState<{
    title: string
    content: string
  } | null>(null)
  const completedCount = [contexto, historias, documentos, ideas, objetivo, audiencia, tono].filter(
    (x) => x.trim().length > 0
  ).length

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const mergeField = (current: string, nextValue?: string) => {
    const next = (nextValue ?? '').trim()
    if (!next) return current
    const base = current.trim()
    if (!base) return next
    if (base.toLowerCase().includes(next.toLowerCase())) return current
    return `${base}\n\n${next}`
  }

  const handleReferenceTxtImport = async (file: File) => {
    setSubmitError('')
    setTxtImportNotice('')
    try {
      const raw = await file.text()
      const parsed = parseReferenceTxt(raw)
      setContexto((prev) => mergeField(prev, parsed.contexto))
      setHistorias((prev) => mergeField(prev, parsed.historias))
      setDocumentos((prev) => mergeField(prev, parsed.documentos))
      setIdeas((prev) => mergeField(prev, parsed.ideas))
      setObjetivo((prev) => mergeField(prev, parsed.objetivo))
      setAudiencia((prev) => mergeField(prev, parsed.audiencia))
      setTono((prev) => mergeField(prev, parsed.tono))
      const touchedCount = Object.values(parsed).filter((v) => (v ?? '').trim().length > 0).length
      setTxtImportNotice(
        touchedCount > 1
          ? `TXT procesado correctamente. Se actualizaron ${touchedCount} campos del brief.`
          : 'TXT agregado en referencias. Puedes editar los campos antes de continuar.'
      )
    } catch {
      setSubmitError('No se pudo leer el archivo TXT. Verifica el formato e intenta nuevamente.')
    }
  }

  const applyParsedToForm = (parsed: ParsedReferenceInput) => {
    setContexto((prev) => mergeField(prev, parsed.contexto))
    setHistorias((prev) => mergeField(prev, parsed.historias))
    setDocumentos((prev) => mergeField(prev, parsed.documentos))
    setIdeas((prev) => mergeField(prev, parsed.ideas))
    setObjetivo((prev) => mergeField(prev, parsed.objetivo))
    setAudiencia((prev) => mergeField(prev, parsed.audiencia))
    setTono((prev) => mergeField(prev, parsed.tono))
  }

  const runAutofillFromAttachments = async () => {
    if (!projectId || autofillLoading) return
    setSubmitError('')
    setTxtImportNotice('')
    setAutofillLoading(true)
    try {
      const savedIds = attachments.map((a) => a.id)
      const apiResult = await autofillRequirementsFromAttachments(projectId, {
        attachmentIds: savedIds,
        mergeMode: 'overwrite_empty',
      })
      if (apiResult) {
        applyParsedToForm(apiResult)
        setTxtImportNotice('Autollenado aplicado desde anexos (API). Revisa y ajusta antes de continuar.')
        return
      }

      // Fallback local: procesa solo archivos de texto aún no subidos.
      const readablePending = pendingFiles.filter((f) =>
        /\.(txt|md|csv)$/i.test(f.name)
      )
      if (!readablePending.length) {
        if (attachments.length) {
          setDocumentos((prev) =>
            mergeField(
              prev,
              attachments.map((a) => `${a.filename} (${a.mimeType || 'archivo'})`).join('\n')
            )
          )
          setTxtImportNotice('API no disponible. Se agregó resumen de anexos por fallback local.')
        } else {
          setSubmitError('No hay anexos de texto para autollenado local.')
        }
        return
      }
      for (const file of readablePending) {
        const raw = await file.text()
        applyParsedToForm(parseReferenceTxt(raw))
      }
      setTxtImportNotice(
        `Autollenado local aplicado con ${readablePending.length} anexo(s) de texto (fallback).`
      )
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo autollenar desde anexos.')
    } finally {
      setAutofillLoading(false)
    }
  }

  const readSavedAttachment = async (file: RequirementAttachment) => {
    if (!projectId) return
    setSubmitError('')
    setReadingAttachmentId(file.id)
    try {
      const fromApi = await getRequirementAttachmentContent(projectId, file.id, {
        mode: 'preview',
        maxChars: 12000,
      })
      if (fromApi?.content?.trim()) {
        setAttachmentPreview({ title: file.filename, content: fromApi.content })
        return
      }
      setAttachmentPreview({
        title: file.filename,
        content:
          `No se pudo obtener contenido textual de este anexo desde API.\n\n` +
          `Tipo: ${file.mimeType || 'desconocido'}\n` +
          `Tamaño: ${formatBytes(file.sizeBytes)}\n\n` +
          `Cuando backend implemente el endpoint de lectura, aquí verás el texto extraído.`,
      })
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo leer el anexo.')
    } finally {
      setReadingAttachmentId(null)
    }
  }

  const readPendingAttachment = async (file: File) => {
    setSubmitError('')
    setReadingAttachmentId(`${file.name}-${file.lastModified}`)
    try {
      if (/\.(txt|md|csv)$/i.test(file.name) || file.type.startsWith('text/')) {
        const content = await file.text()
        setAttachmentPreview({
          title: file.name,
          content: content.slice(0, 16000) || '(archivo vacío)',
        })
      } else {
        setAttachmentPreview({
          title: file.name,
          content:
            `Este formato aún no tiene lectura local.\n\n` +
            `Tipo: ${file.type || 'desconocido'}\n` +
            `Tamaño: ${formatBytes(file.size)}\n\n` +
            `Fallback actual: lectura local solo para TXT/MD/CSV.`,
        })
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo leer el archivo local.')
    } finally {
      setReadingAttachmentId(null)
    }
  }

  const handleTxtDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setTxtDropActive(false)
    const file = Array.from(e.dataTransfer.files ?? []).find((f) => {
      const byType = f.type === 'text/plain'
      const byExt = f.name.toLowerCase().endsWith('.txt')
      return byType || byExt
    })
    if (!file) {
      setSubmitError('El archivo arrastrado no es .txt válido.')
      return
    }
    void handleReferenceTxtImport(file)
  }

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
      setProjectTemplate(p.template)
      const requirementsStatus = await getProjectRequirementsStatus(projectId).catch(() => ({
        hasRequirements: false,
        missingFields: [],
      }))
      if (requirementsStatus.hasRequirements) {
        const requirements = await getProjectRequirements(projectId)
        if (requirements) {
          setContexto(requirements.contexto)
          setHistorias(requirements.historias)
          setDocumentos(requirements.documentos)
          setIdeas(requirements.ideas)
          setObjetivo(requirements.objetivo)
          setAudiencia(requirements.audiencia)
          setTono(requirements.tono)
          setAttachments(requirements.attachments ?? [])
        }
      }
      const prefs = getGenerationPreferences(projectId)
      setExtensiveMode(!!prefs.extensiveMode)
      setLoading(false)
    }
    void load()
  }, [projectId, router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!projectId || saving) return
    setSubmitError('')
    setSaving(true)
    try {
      const savedRequirements = await putProjectRequirements(projectId, {
        contexto,
        historias,
        documentos,
        ideas,
        objetivo,
        audiencia,
        tono,
      }).catch(() => null)
      setGenerationPreferences(projectId, { extensiveMode })
      let uploaded: RequirementAttachment[] = []
      try {
        uploaded = await Promise.all(
          pendingFiles.map((f) => uploadRequirementAttachment(projectId, f))
        )
      } catch {
        // Si los adjuntos fallan, no bloqueamos todo el flujo de creación.
      }
      const allAttachments = [...(savedRequirements?.attachments ?? []), ...uploaded]
      const sectionBody = buildBriefBody({
        contexto,
        historias,
        documentos,
        ideas,
        objetivo,
        audiencia,
        tono,
        adjuntos: allAttachments.map(
          (a) => `${a.filename} · ${formatBytes(a.sizeBytes)} · ${a.mimeType || 'tipo-desconocido'}`
        ),
      })
      const generationPrefs = getGenerationPreferences(projectId)
      const currentProject = await getProject(projectId)
      const bodyByTitle = new Map(
        (currentProject?.sections ?? []).map((s) => [s.title.trim().toLowerCase(), s.body])
      )
      const plannedSectionPayload = generationPrefs.plannedSections
        .map((s) => {
          const title = s.title.trim()
          return {
            title,
            body: bodyByTitle.get(title.toLowerCase()) ?? '',
          }
        })
        .filter((s) => s.title.length > 0)
      // No enviamos un id fijo no-UUID para evitar 500 en backend al persistir sections.
      const sectionPayload = [
        { title: 'Brief inicial', body: sectionBody },
        ...plannedSectionPayload,
      ]
      const needsStyles = templateHasStyledSections(currentProject?.template ?? 'blank')
      await updateProject(projectId, {
        sections: sectionPayload,
        status: 'review',
      })
      setGenerationPreferences(projectId, {
        stylesConfigured: !needsStyles,
      })
      setProjectCreationState(projectId, {
        phase: 'creating',
        attempt: 0,
        lastError: null,
        nextRetryAt: null,
      })
      setAttachments(allAttachments)
      setPendingFiles([])
      if (!savedRequirements) {
        setSubmitError(
          'El backend no guardó requisitos (500), pero continuamos con el borrador para que no pierdas avance.'
        )
      }
      router.replace(
        needsStyles ? stylesRoute(projectId) : preparingRoute(projectId)
      )
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'No se pudieron guardar requisitos. Intenta nuevamente.'
      )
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

  return (
    <div className="relative min-h-[calc(100vh-3rem)] bg-[radial-gradient(1200px_600px_at_15%_-10%,rgba(148,163,184,0.16),transparent_60%),radial-gradient(900px_500px_at_90%_0%,rgba(56,189,248,0.10),transparent_62%),linear-gradient(145deg,#f8fafc_0%,#f7fafc_35%,#f2f7f5_70%,#eef4f2_100%)] px-6 py-10 sm:px-10 lg:px-16">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute right-[-140px] top-[-110px] h-[460px] w-[460px] rounded-full bg-sky-200/20 blur-3xl" />
        <div className="absolute left-[-180px] top-[24%] h-[460px] w-[460px] rounded-full bg-slate-200/35 blur-3xl" />
        <div className="absolute bottom-[-180px] left-[22%] h-[520px] w-[520px] rounded-full bg-emerald-100/30 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(255,255,255,0.45),rgba(255,255,255,0.12)_38%,rgba(255,255,255,0.35))]" />
        <div className="absolute right-[18%] top-[18%] h-44 w-44 rounded-full bg-white/35 blur-2xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="mx-auto max-w-5xl"
      >
        <motion.div className="pb-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.06 }}>
          <ProjectCreationStepper
            current="requisitos"
            showStylesStep={templateHasStyledSections(projectTemplate)}
            className="mb-4"
          />
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#605E5C]">
            {projectCreationStepLabel(
              'requisitos',
              templateHasStyledSections(projectTemplate)
            )}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#323130] sm:text-3xl">
            Define requisitos para que la IA construya mejor el documento
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#605E5C]">
            Proyecto: <strong>{projectName}</strong>. Aquí capturas contexto y restricciones antes del editor.
            La plantilla se usa como guía de formato, no para crear secciones automáticas.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <div className="h-2 w-52 overflow-hidden rounded-full bg-[#EDEBE9]">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(completedCount / 7) * 100}%` }} />
            </div>
            <span className="text-xs font-semibold text-[#605E5C]">{completedCount}/7 campos completos</span>
          </div>
        </motion.div>

        <motion.form
          onSubmit={handleSubmit}
          className="space-y-8 pt-3"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.08 }}
        >
          <div className="space-y-7">
            <label className="group block">
              <span className="mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.14em] text-[#8A8886] transition group-focus-within:text-primary">
                <ChevronRight className="h-3.5 w-3.5" />
                Contexto del proyecto
              </span>
              <textarea
                value={contexto}
                onChange={(e) => setContexto(e.target.value)}
                placeholder="Qué está pasando, por qué se crea este documento, alcance y situación actual."
                className="h-24 w-full resize-none border-0 border-b-2 border-[#E1DFDD] bg-transparent px-0 py-2 text-sm text-[#323130] outline-none transition placeholder:text-[#B3B0AD] focus:border-primary"
              />
            </label>

            <label className="group block">
              <span className="mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.14em] text-[#8A8886] transition group-focus-within:text-primary">
                <ChevronRight className="h-3.5 w-3.5" />
                Historias y antecedentes
              </span>
              <textarea
                value={historias}
                onChange={(e) => setHistorias(e.target.value)}
                placeholder="Decisiones previas, eventos importantes, restricciones heredadas."
                className="h-24 w-full resize-none border-0 border-b-2 border-[#E1DFDD] bg-transparent px-0 py-2 text-sm text-[#323130] outline-none transition placeholder:text-[#B3B0AD] focus:border-primary"
              />
            </label>

            <label className="group block">
              <span className="mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.14em] text-[#8A8886] transition group-focus-within:text-primary">
                <ChevronRight className="h-3.5 w-3.5" />
                Documentos de referencia
              </span>
              <textarea
                value={documentos}
                onChange={(e) => setDocumentos(e.target.value)}
                placeholder="Links, normativas, reportes, fuentes o materiales que la IA debe considerar."
                className="h-20 w-full resize-none border-0 border-b-2 border-[#E1DFDD] bg-transparent px-0 py-2 text-sm text-[#323130] outline-none transition placeholder:text-[#B3B0AD] focus:border-primary"
              />
            </label>

            <div
              className={`rounded-lg border px-4 py-3 transition ${
                txtDropActive
                  ? 'border-primary bg-primary/[0.06] ring-2 ring-primary/20'
                  : 'border-[#E1DFDD] bg-white/75'
              }`}
              onDragOver={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (!txtDropActive) setTxtDropActive(true)
              }}
              onDragEnter={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setTxtDropActive(true)
              }}
              onDragLeave={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setTxtDropActive(false)
              }}
              onDrop={handleTxtDrop}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[#605E5C]">
                    <FileText className="h-3.5 w-3.5" />
                    Importar referencias desde TXT
                  </p>
                  <p className="mt-1 text-xs text-[#8A8886]">
                    Arrastra y suelta un `.txt` aquí, o cárgalo con el botón. Si trae bloques como Contexto:, Objetivo:, Audiencia:, etc., se completa automáticamente.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center rounded-md border border-[#D2D0CE] bg-white px-3 py-2 text-xs font-semibold text-[#323130] hover:border-primary/40 hover:text-primary">
                  Cargar .txt
                  <input
                    type="file"
                    className="hidden"
                    accept=".txt,text/plain"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      void handleReferenceTxtImport(file)
                      e.currentTarget.value = ''
                    }}
                  />
                </label>
              </div>
              {txtImportNotice && (
                <p className="mt-2 text-xs font-medium text-emerald-700">{txtImportNotice}</p>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#8A8886]">
                  <Paperclip className="h-3.5 w-3.5" />
                  Adjuntar archivos
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void runAutofillFromAttachments()}
                    disabled={autofillLoading || (attachments.length === 0 && pendingFiles.length === 0)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#D2D0CE] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#323130] hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {autofillLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                    Autollenar desde anexos
                  </button>
                  <span className="text-xs text-[#8A8886]">PDF · Word · Excel · PPT · TXT · CSV</span>
                </div>
              </div>
              <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-[#C8C6C4] bg-[#FAFAFA] px-4 py-6 text-center hover:border-primary/40 hover:bg-primary/[0.03]">
                <input
                  type="file"
                  multiple
                  className="hidden"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.rtf,.odt,.ods"
                  onChange={(e) => {
                    const incoming = Array.from(e.target.files ?? [])
                    if (!incoming.length) return
                    setPendingFiles((prev) => {
                      const byKey = new Map(prev.map((f) => [`${f.name}-${f.size}-${f.lastModified}`, f]))
                      for (const f of incoming) {
                        byKey.set(`${f.name}-${f.size}-${f.lastModified}`, f)
                      }
                      return Array.from(byKey.values())
                    })
                    e.currentTarget.value = ''
                  }}
                />
                <div>
                  <p className="text-sm font-semibold text-[#323130]">Haz clic para agregar archivos</p>
                  <p className="mt-1 text-xs text-[#8A8886]">
                    Se registran en el brief previo al editor para usarlos como insumo.
                  </p>
                </div>
              </label>
              {(attachments.length > 0 || pendingFiles.length > 0) && (
                <ul className="space-y-2">
                  {attachments.map((file) => {
                    const key = `saved-${file.id}`
                    return (
                      <li
                        key={key}
                        className="flex items-center justify-between rounded-md border border-[#E1DFDD] bg-white px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#323130]">{file.filename}</p>
                          <p className="text-xs text-[#8A8886]">
                            {formatBytes(file.sizeBytes)} · {file.mimeType || 'tipo-desconocido'}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="ml-3 rounded p-1 text-[#8A8886] hover:bg-slate-100 hover:text-[#323130]"
                          onClick={() => void readSavedAttachment(file)}
                          aria-label={`Leer ${file.filename}`}
                          title="Leer anexo"
                        >
                          {readingAttachmentId === file.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="ml-1 rounded p-1 text-[#8A8886] hover:bg-slate-100 hover:text-[#323130]"
                          onClick={async () => {
                            try {
                              await deleteRequirementAttachment(projectId, file.id)
                              setAttachments((prev) => prev.filter((a) => a.id !== file.id))
                            } catch (error) {
                              setSubmitError(
                                error instanceof Error
                                  ? error.message
                                  : 'No se pudo eliminar el adjunto.'
                              )
                            }
                          }}
                          aria-label={`Quitar ${file.filename}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    )
                  })}
                  {pendingFiles.map((file) => {
                    const key = `${file.name}-${file.size}-${file.lastModified}`
                    return (
                      <li
                        key={key}
                        className="flex items-center justify-between rounded-md border border-[#E1DFDD] bg-white px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#323130]">{file.name}</p>
                          <p className="text-xs text-[#8A8886]">
                            {formatBytes(file.size)} · {file.type || 'tipo-desconocido'}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="ml-3 rounded p-1 text-[#8A8886] hover:bg-slate-100 hover:text-[#323130]"
                          onClick={() => void readPendingAttachment(file)}
                          aria-label={`Leer ${file.name}`}
                          title="Leer anexo local"
                        >
                          {readingAttachmentId === `${file.name}-${file.lastModified}` ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="ml-1 rounded p-1 text-[#8A8886] hover:bg-slate-100 hover:text-[#323130]"
                          onClick={() =>
                            setPendingFiles((prev) =>
                              prev.filter(
                                (f) => `${f.name}-${f.size}-${f.lastModified}` !== key
                              )
                            )
                          }
                          aria-label={`Quitar ${file.name}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            <label className="group block">
              <span className="mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.14em] text-[#8A8886] transition group-focus-within:text-primary">
                <ChevronRight className="h-3.5 w-3.5" />
                Ideas clave
              </span>
              <textarea
                value={ideas}
                onChange={(e) => setIdeas(e.target.value)}
                placeholder="Puntos obligatorios, hipótesis, mensajes clave o enfoques sugeridos."
                className="h-20 w-full resize-none border-0 border-b-2 border-[#E1DFDD] bg-transparent px-0 py-2 text-sm text-[#323130] outline-none transition placeholder:text-[#B3B0AD] focus:border-primary"
              />
            </label>

            <div className="rounded-lg border border-[#E1DFDD] bg-white/80 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#605E5C]">
                    Modo extenso de redacción
                  </p>
                  <p className="mt-1 text-xs text-[#605E5C]">
                    Genera contenido más robusto por sección (mínimo ~7 párrafos) durante la preparación IA.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={extensiveMode}
                  onClick={() => setExtensiveMode((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
                    extensiveMode ? 'bg-primary' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                      extensiveMode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-7 md:grid-cols-3">
            <label className="group block md:col-span-2">
              <span className="mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.14em] text-[#8A8886] transition group-focus-within:text-primary">
                <ChevronRight className="h-3.5 w-3.5" />
                Objetivo del documento
              </span>
              <input
                value={objetivo}
                onChange={(e) => setObjetivo(e.target.value)}
                placeholder="Qué resultado concreto debe producir el documento."
                className="w-full border-0 border-b-2 border-[#E1DFDD] bg-transparent px-0 py-2 text-sm text-[#323130] outline-none transition placeholder:text-[#B3B0AD] focus:border-primary"
              />
            </label>

            <label className="group block">
              <span className="mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.14em] text-[#8A8886] transition group-focus-within:text-primary">
                <ChevronRight className="h-3.5 w-3.5" />
                Audiencia
              </span>
              <input
                value={audiencia}
                onChange={(e) => setAudiencia(e.target.value)}
                placeholder="Para quién se escribe."
                className="w-full border-0 border-b-2 border-[#E1DFDD] bg-transparent px-0 py-2 text-sm text-[#323130] outline-none transition placeholder:text-[#B3B0AD] focus:border-primary"
              />
            </label>
          </div>

          <label className="group block">
            <span className="mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.14em] text-[#8A8886] transition group-focus-within:text-primary">
              <ChevronRight className="h-3.5 w-3.5" />
              Tono y estilo
            </span>
            <input
              value={tono}
              onChange={(e) => setTono(e.target.value)}
              placeholder="Ej: formal, técnico, ejecutivo, cercano, persuasivo."
              className="w-full border-0 border-b-2 border-[#E1DFDD] bg-transparent px-0 py-2 text-sm text-[#323130] outline-none transition placeholder:text-[#B3B0AD] focus:border-primary"
            />
          </label>

          <div className="flex flex-col gap-3 border-t border-[#E1DFDD] pt-5 sm:flex-row sm:items-center sm:justify-between">
            <Link href="/proyectos" className="inline-flex items-center gap-2 text-sm font-semibold text-[#605E5C] hover:text-[#323130] hover:underline">
              Cancelar
            </Link>
            {submitError && (
              <p className="text-sm font-semibold text-red-600">{submitError}</p>
            )}
            <motion.button
              type="submit"
              disabled={saving}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.99 }}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#185ABD] to-[#0E4B9D] px-6 py-3 text-sm font-semibold text-white shadow-md transition hover:translate-y-[-1px] hover:shadow-lg disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Guardar requisitos e ir al editor
              <ArrowRight className="h-4 w-4" />
            </motion.button>
          </div>
        </motion.form>
      </motion.div>
      <AnimatePresence>
        {attachmentPreview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/35 p-4"
            onClick={() => setAttachmentPreview(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              className="w-full max-w-3xl overflow-hidden rounded-xl border border-[#D1D1D1] bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[#E1DFDD] px-4 py-3">
                <p className="truncate text-sm font-semibold text-[#323130]">{attachmentPreview.title}</p>
                <button
                  type="button"
                  onClick={() => setAttachmentPreview(null)}
                  className="rounded p-1 text-[#8A8886] hover:bg-slate-100 hover:text-[#323130]"
                  aria-label="Cerrar vista de anexo"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[65vh] overflow-y-auto bg-[#FAFAFA] p-4">
                <pre className="whitespace-pre-wrap text-xs leading-relaxed text-[#323130]">
                  {attachmentPreview.content}
                </pre>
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
                Guardando requisitos...
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
