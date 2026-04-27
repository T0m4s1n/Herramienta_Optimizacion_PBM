'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
 ArrowDownWideNarrow,
 AlignCenter,
 AlignJustify,
 AlignLeft,
 AlignRight,
 AlertCircle,
 Bold,
 CheckCircle2,
 ChevronDown,
 ChevronLeft,
 ChevronRight,
 ChevronUp,
 CircleDot,
 Columns2,
 Copy,
 ClipboardPaste,
 Eraser,
 FileSearch,
 History,
 Heading2,
 Heading3,
 Highlighter,
 Home,
 IndentDecrease,
 IndentIncrease,
 Italic,
 LayoutTemplate,
 List,
 ListChecks,
 ListOrdered,
 Loader2,
 MessageSquare,
 PaintBucket,
 Palette,
 Pilcrow,
 Plus,
 Redo2,
 Replace,
 Save,
 Scissors,
 Search,
 Strikethrough,
 Subscript,
 Superscript,
 Send,
 Table,
 Text,
 TextCursorInput,
 Trash2,
 Type,
 Undo2,
 Underline,
 Bot,
 BookText,
} from 'lucide-react'
import { getProject, updateProject } from '@/lib/projectsStorage'
import {
 PROJECT_STATUSES,
 type Project,
 type ProjectSection,
 type ProjectStatus,
 type ProjectTemplateId,
} from '@/lib/projectTypes'
import { isProjectTemplateId } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'
import { ensureProjectSections, newSectionId } from '@/lib/documentStructure'
import { WordTemplatePicker, WORD_TEMPLATE_CARDS } from '@/components/WordTemplatePicker'
import { sendAiEditMessage } from '@/lib/projectApi'

const STATUS_LABEL: Record<ProjectStatus, string> = {
 draft: 'Borrador',
 review: 'En revisión',
 ready: 'Listo',
}

type SidebarTab = 'home' | 'templates' | 'sections' | 'references' | 'history' | 'ai'
type ChatMessage = {
 id: string
 role: 'user' | 'system' | 'assistant'
 text: string
 scopeLabel?: string
 pending?: boolean
 createdAt: string
}

type ChangeHistoryEntry = {
 id: string
 text: string
 createdAt: string
}

type ReferenceItem = {
 id: string
 author: string
 year: string
 title: string
 source: string
 url?: string
}

/** Pausa tras la última edición antes de persistir en localStorage. */
const AUTO_SAVE_DEBOUNCE_MS = 900
const PAPER_SIZES = {
 carta: {
  label: 'Carta',
  pageHeightPx: 980,
  unitsPerPage: 56,
 },
 oficio: {
  label: 'Oficio',
  pageHeightPx: 1120,
  unitsPerPage: 64,
 },
} as const
type PaperSizeId = keyof typeof PAPER_SIZES

function estimateDocumentUnitsFromHtml(html: string): number {
 const paragraphCount = (html.match(/<(p|li|blockquote)\b/gi) ?? []).length
 const headingCount = (html.match(/<h[1-6]\b/gi) ?? []).length
 const lineBreakCount = (html.match(/<br\s*\/?>/gi) ?? []).length
 const plain = html
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
 const charUnits = Math.ceil(plain.length / 90)
 return Math.max(1, paragraphCount + headingCount * 2 + lineBreakCount + charUnits)
}

function estimatePageCountFromHtml(html: string, paperSize: PaperSizeId): number {
 const units = estimateDocumentUnitsFromHtml(html)
 const perPage = PAPER_SIZES[paperSize].unitsPerPage
 return Math.max(1, Math.ceil(units / perPage))
}

function escapeHtml(input: string): string {
 return input
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;')
}

function markdownToRichHtml(raw: string): string {
 const t = raw.trim()
 if (!t) return '<p><br></p>'
 if (/<\/?[a-z][\s\S]*>/i.test(t)) return raw
 const lines = raw.split('\n')
 const html = lines.map((line) => {
  const h = line.match(/^##\s+(.+)$/)
  if (h) return `<h2>${escapeHtml(h[1])}</h2>`
  const ul = line.match(/^-+\s+(.+)$/)
  if (ul) return `<li data-list="ul">${escapeHtml(ul[1])}</li>`
  const ol = line.match(/^\d+\.\s+(.+)$/)
  if (ol) return `<li data-list="ol">${escapeHtml(ol[1])}</li>`
  const strong = escapeHtml(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
  return `<p>${strong || '<br>'}</p>`
 })
 const joined = html.join('')
  .replace(/(<li data-list="ul">[\s\S]*?<\/li>)+/g, (m) => `<ul>${m.replaceAll(' data-list="ul"', '')}</ul>`)
  .replace(/(<li data-list="ol">[\s\S]*?<\/li>)+/g, (m) => `<ol>${m.replaceAll(' data-list="ol"', '')}</ol>`)
 return joined
}

function richHtmlToMarkdown(html: string): string {
 const withBreaks = html
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/p>/gi, '\n\n')
  .replace(/<\/h2>/gi, '\n\n')
  .replace(/<\/h3>/gi, '\n\n')
  .replace(/<\/li>/gi, '\n')
  .replace(/<\/ul>/gi, '\n')
  .replace(/<\/ol>/gi, '\n')
  .replace(/<li[^>]*>/gi, '- ')
  .replace(/<h2[^>]*>/gi, '## ')
  .replace(/<h3[^>]*>/gi, '### ')
  .replace(/<strong[^>]*>/gi, '**')
  .replace(/<\/strong>/gi, '**')
  .replace(/<em[^>]*>/gi, '*')
  .replace(/<\/em>/gi, '*')
  .replace(/<u[^>]*>/gi, '')
  .replace(/<\/u>/gi, '')
  .replace(/<[^>]*>/g, '')
 const div = typeof window !== 'undefined' ? document.createElement('div') : null
 if (div) {
  div.innerHTML = withBreaks
  return div.innerText.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
 }
 return withBreaks.replace(/\n{3,}/g, '\n\n').trim()
}

function htmlPreview(html: string): string {
 const plain = html
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
 return plain
}

function normalizeRichInputHtml(html: string): string {
 if (typeof window === 'undefined') return html
 const div = document.createElement('div')
 div.innerHTML = html
 const plain = div.innerText.replace(/\r/g, '')
 const hasMdSyntax =
  /^##\s+/m.test(plain) ||
  /\*\*[^*\n]+\*\*/.test(plain) ||
  /(^|\s)\*[^*\n]+\*/.test(plain) ||
  /^\d+\.\s+/m.test(plain) ||
  /^-\s+/m.test(plain)
 if (!hasMdSyntax) return html
 return markdownToRichHtml(plain)
}

function extractAiRewriteText(responseText: string): string {
 const proposalMatch = responseText.match(/Propuesta:\s*([\s\S]*)$/i)
 if (proposalMatch?.[1]?.trim()) return proposalMatch[1].trim()
 const cleaned = responseText
  .replace(/Explicacion:\s*[\s\S]*?(?=\n+Propuesta:|$)/i, '')
  .replace(/^Propuesta:\s*/i, '')
  .trim()
 return cleaned || responseText.trim()
}

function extractMarkdownFromAiResponse(responseText: string): string {
 const fenced = responseText.match(/```(?:markdown|md)?\s*([\s\S]*?)```/i)
 if (fenced?.[1]?.trim()) return fenced[1].trim()
 return responseText.trim()
}

function inlineMarkdownToHtml(input: string): string {
 return escapeHtml(input)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/__(.+?)__/g, '<strong>$1</strong>')
  .replace(/\*(.+?)\*/g, '<em>$1</em>')
  .replace(/_(.+?)_/g, '<em>$1</em>')
  .replace(/`(.+?)`/g, '<code>$1</code>')
}

function inferRequestedSectionTitle(prompt: string): string | null {
 const p = prompt.toLowerCase()
 if (p.includes('introducci')) return 'Introducción'
 if (p.includes('conclusion')) return 'Conclusiones'
 if (p.includes('resumen')) return 'Resumen'
 if (p.includes('metodolog')) return 'Metodología'
 if (p.includes('objetivo')) return 'Objetivos'
 if (p.includes('desarrollo')) return 'Desarrollo'
 if (p.includes('referencia') || p.includes('bibliograf')) return 'Referencias'
 return null
}

type AiSelectionAction = 'suggest' | 'rewrite'
type AiApplyMode = 'suggest' | 'rewrite' | 'add'

function inferAiApplyMode(prompt: string, action: AiSelectionAction): AiApplyMode {
 if (action === 'rewrite') return 'rewrite'
 const p = prompt.toLowerCase()
 if (
  p.includes('agrega') ||
  p.includes('agregar') ||
  p.includes('añade') ||
  p.includes('anade') ||
  p.includes('crear') ||
  p.includes('crea') ||
  p.includes('inserta')
 ) {
  return 'add'
 }
 if (p.includes('reescribe') || p.includes('reescribir') || p.includes('reformula')) {
  return 'rewrite'
 }
 return action === 'suggest' ? 'suggest' : 'add'
}

function normalizeSectionTitle(title: string): string {
 return title
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toLowerCase()
}

function isTableOfContentsTitle(title: string): boolean {
 const t = normalizeSectionTitle(title)
 return t.includes('tabla de contenido') || t === 'indice' || t === 'índice'
}

function toRoman(value: number): string {
 const map: Array<[number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
 ]
 let n = Math.max(1, Math.floor(value))
 let out = ''
 for (const [num, sym] of map) {
  while (n >= num) {
   out += sym
   n -= num
  }
 }
 return out
}

export function ProjectEditorWorkspace({ projectId }: { projectId: string }) {
 const router = useRouter()
 const sectionEditorRefs = useRef<Record<string, HTMLDivElement | null>>({})
 const sectionContainerRefs = useRef<Record<string, HTMLDivElement | null>>({})
 const dirtyGenerationRef = useRef(0)
 const persistRef = useRef<() => boolean>(() => false)
 const selectedRangeRef = useRef<Range | null>(null)
 const selectedRangeSectionIdRef = useRef<string | null>(null)
 const activeSectionIdRef = useRef<string | null>(null)

 const [loadError, setLoadError] = useState(false)
 const [project, setProject] = useState<Project | null | undefined>(undefined)
 const [name, setName] = useState('')
 const [template, setTemplate] = useState<ProjectTemplateId>('blank')
 const [pendingTemplate, setPendingTemplate] = useState<ProjectTemplateId>('blank')
 const [status, setStatus] = useState<ProjectStatus>('draft')
 const [sections, setSections] = useState<ProjectSection[]>([])
 const [selectedId, setSelectedId] = useState<string | null>(null)
 const [sidebarTab, setSidebarTab] = useState<SidebarTab>('home')
 const [openMenu, setOpenMenu] = useState<string | null>(null)
 const [mobileSidebar, setMobileSidebar] = useState(false)
 const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
 const [dirty, setDirty] = useState(false)
 const [paperSize, setPaperSize] = useState<PaperSizeId>('carta')
 const [aiInput, setAiInput] = useState('')
 const [aiMessages, setAiMessages] = useState<ChatMessage[]>([])
 const [selectionBubble, setSelectionBubble] = useState<{ text: string; x: number; y: number } | null>(null)
 const [changeHistory, setChangeHistory] = useState<ChangeHistoryEntry[]>([])
 const [references, setReferences] = useState<ReferenceItem[]>([])
 const [refAuthor, setRefAuthor] = useState('')
 const [refYear, setRefYear] = useState('')
 const [refTitle, setRefTitle] = useState('')
 const [refSource, setRefSource] = useState('')
 const [refUrl, setRefUrl] = useState('')

 const pushHistory = useCallback((text: string) => {
  setChangeHistory((prev) => [
   {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    text,
    createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
   },
   ...prev,
  ].slice(0, 60))
 }, [])

 const buildApaReference = useCallback((r: ReferenceItem) => {
  const author = r.author.trim() || 'Autor, A. A.'
  const year = r.year.trim() || 's. f.'
  const title = r.title.trim() || 'Título'
  const source = r.source.trim() || 'Fuente'
  const url = r.url?.trim()
  return `${author} (${year}). ${title}. ${source}.${url ? ` ${url}` : ''}`
 }, [])

 const addReference = () => {
  if (!refAuthor.trim() && !refTitle.trim() && !refSource.trim()) return
  const item: ReferenceItem = {
   id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
   author: refAuthor.trim(),
   year: refYear.trim(),
   title: refTitle.trim(),
   source: refSource.trim(),
   url: refUrl.trim() || undefined,
  }
  setReferences((prev) => [item, ...prev])
  setRefAuthor('')
  setRefYear('')
  setRefTitle('')
  setRefSource('')
  setRefUrl('')
  pushHistory('Se agregó una referencia al gestor de citas.')
 }

 const buildTableOfContentsBody = useCallback((list: ProjectSection[]) => {
  const entries = list.filter((s) => !isTableOfContentsTitle(s.title))
  if (!entries.length) return 'No hay secciones para mostrar en la tabla de contenido.'
  const useChapterStyle =
   normalizeSectionTitle(template).includes('thesis') ||
   entries.some((s) =>
    ['introduccion', 'planteamiento de problema', 'metodologia', 'conclusiones', 'bibliografia'].includes(
      normalizeSectionTitle(s.title)
    )
   )
  const tocLines: string[] = []
  entries.forEach((s, idx) => {
   const major = idx + 1
   const mainLabel = useChapterStyle
    ? `Capítulo ${toRoman(major)}. ${s.title.trim() || `Apartado ${major}`}`
    : `${major}. ${s.title.trim() || `Apartado ${major}`}`
   tocLines.push(mainLabel)

   // Subniveles automáticos desde encabezados markdown dentro de la sección.
   const lines = (s.body || '').split('\n')
   let sub = 0
   let subsubBySub: Record<number, number> = {}
   for (const line of lines) {
    const h3 = line.match(/^###\s+(.+)$/)
    if (h3) {
      sub += 1
      subsubBySub[sub] = 0
      tocLines.push(`   ${major}.${sub}. ${h3[1].trim()}`)
      continue
    }
    const h4 = line.match(/^####\s+(.+)$/)
    if (h4 && sub > 0) {
      subsubBySub[sub] = (subsubBySub[sub] ?? 0) + 1
      tocLines.push(`      ${major}.${sub}.${subsubBySub[sub]}. ${h4[1].trim()}`)
    }
   }
  })
  return [
   '## Índice',
   '',
   ...tocLines,
   '',
   '_Actualiza esta tabla cuando cambies el orden o nombres de los apartados._',
  ].join('\n')
 }, [])

 const syncTableOfContentsSection = useCallback(
  (baseSections: ProjectSection[], options?: { persistChange?: boolean }) => {
   const tocIndex = baseSections.findIndex((s) => isTableOfContentsTitle(s.title))
   if (tocIndex < 0) return baseSections
   const tocBody = buildTableOfContentsBody(baseSections)
   if (baseSections[tocIndex].body.trim() === tocBody.trim()) return baseSections
   const next = [...baseSections]
   next[tocIndex] = { ...next[tocIndex], body: tocBody }
   setSections(next)
   if (options?.persistChange !== false) {
    markDirty()
    pushHistory('Se actualizó la tabla de contenido.')
   }
   const editor = sectionEditorRefs.current[next[tocIndex].id]
   if (editor) editor.innerHTML = markdownToRichHtml(tocBody)
   return next
  },
  [buildTableOfContentsBody, markDirty, pushHistory]
 )

 const removeReference = (id: string) => {
  setReferences((prev) => prev.filter((r) => r.id !== id))
  pushHistory('Se eliminó una referencia del gestor de citas.')
 }

 const insertReferencesIntoDocument = () => {
  if (!sections.length || !references.length) return
  const block = [
   '### Referencias',
   '',
   ...references.map((r) => `- ${buildApaReference(r)}`),
   '',
  ].join('\n')
  const targetIdx = sections.findIndex((s) => s.title.trim().toLowerCase().includes('referenc'))
  if (targetIdx >= 0) {
   const sec = sections[targetIdx]
   const nextBody = `${sec.body}\n\n${block}`.trim()
   updateSection(sec.id, { body: nextBody })
   const editor = sectionEditorRefs.current[sec.id]
   if (editor) editor.innerHTML = markdownToRichHtml(nextBody)
   setSelectedId(sec.id)
   sectionContainerRefs.current[sec.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  } else {
   const fallback = sections[sections.length - 1]
   const nextBody = `${fallback.body}\n\n${block}`.trim()
   updateSection(fallback.id, { body: nextBody })
   const editor = sectionEditorRefs.current[fallback.id]
   if (editor) editor.innerHTML = markdownToRichHtml(nextBody)
   setSelectedId(fallback.id)
   sectionContainerRefs.current[fallback.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  pushHistory('Se insertó el bloque de referencias automáticas en el documento.')
 }

 const load = useCallback(async () => {
  if (!projectId) {
   setLoadError(true)
   setProject(null)
   return
  }
  const p = await getProject(projectId)
  if (!p || !isProjectTemplateId(p.template)) {
   setLoadError(true)
   setProject(null)
   return
  }
  setLoadError(false)
  setProject(p)
  setName(p.name)
  setTemplate(p.template)
  setPendingTemplate(p.template)
  setStatus(p.status ?? 'draft')
  const sec = ensureProjectSections(p)
  setSections(sec)
  setSelectedId(sec[0]?.id ?? null)
  dirtyGenerationRef.current = 0
  setDirty(false)
 }, [projectId])

 const markDirty = useCallback(() => {
  dirtyGenerationRef.current += 1
  setDirty(true)
 }, [])

 useEffect(() => {
  void load()
 }, [load])

 const selected = useMemo(
  () => sections.find((s) => s.id === selectedId) ?? sections[0] ?? null,
  [sections, selectedId]
 )

 const structurePreview = useMemo(() => {
  const t = WORD_TEMPLATE_CARDS.find((c) => c.id === template)
  return t?.structure ?? ''
 }, [template])
 const estimatedPageCount = useMemo(() => {
  const all = sections.map((s) => s.body).join('\n\n')
  return estimatePageCountFromHtml(all, paperSize)
 }, [sections, paperSize])

 const updateSection = (id: string, patch: Partial<Pick<ProjectSection, 'title' | 'body'>>) => {
  setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  markDirty()
 }

 const applyPendingTemplate = () => {
  setTemplate(pendingTemplate)
  markDirty()
  pushHistory(`Plantilla aplicada como guía: ${pendingTemplate}.`)
  void setTimeout(() => syncTableOfContentsSection(sections, { persistChange: true }), 0)
 }

 const addSection = () => {
  const title = `Apartado ${sections.length + 1}`
  const s: ProjectSection = { id: newSectionId(), title, body: '' }
  setSections((prev) => [...prev, s])
  setSelectedId(s.id)
  markDirty()
 pushHistory(`Se creó el apartado "${title}".`)
  void setTimeout(() => syncTableOfContentsSection([...sections, s], { persistChange: true }), 0)
 }

 const moveSection = (id: string, dir: -1 | 1) => {
  let moved: ProjectSection[] | null = null
  setSections((prev) => {
   const i = prev.findIndex((s) => s.id === id)
   const j = i + dir
   if (i < 0 || j < 0 || j >= prev.length) return prev
   const c = [...prev]
   ;[c[i], c[j]] = [c[j], c[i]]
   moved = c
   return c
  })
  markDirty()
  pushHistory(`Se reordenó un apartado (${dir === -1 ? 'subir' : 'bajar'}).`)
  if (moved) syncTableOfContentsSection(moved, { persistChange: true })
 }

 const removeSection = (id: string) => {
  if (sections.length <= 1) return
  if (!confirm('¿Eliminar este apartado?')) return
  const filtered = sections.filter((s) => s.id !== id)
  setSections(filtered)
  setSelectedId((cur) => {
   if (cur !== id) return cur
   const rest = sections.filter((s) => s.id !== id)
   return rest[0]?.id ?? null
  })
  markDirty()
 pushHistory('Se eliminó un apartado.')
  syncTableOfContentsSection(filtered, { persistChange: true })
 }

 const syncSectionEditorToState = (sectionId: string) => {
  const editor = sectionEditorRefs.current[sectionId]
  const sec = sections.find((s) => s.id === sectionId)
  if (!editor || !sec) return
  const normalized = normalizeRichInputHtml(editor.innerHTML)
  if (normalized !== editor.innerHTML) {
   editor.innerHTML = normalized
  }
  updateSection(sectionId, { body: richHtmlToMarkdown(normalized) })
  pushHistory(`Se editó el contenido de "${sec.title}".`)
 }

 const exec = (command: string, value?: string) => {
  const activeId = activeSectionIdRef.current ?? selectedId ?? sections[0]?.id ?? null
  if (!activeId) return
  const editor = sectionEditorRefs.current[activeId]
  if (!editor) return
  editor.focus()
  document.execCommand(command, false, value)
  syncSectionEditorToState(activeId)
 }

 const insertFormat = (command: 'bold' | 'italic' | 'underline' | 'strikeThrough' | 'subscript' | 'superscript') => {
  exec(command)
 }

 const insertHeading = () => exec('formatBlock', 'h2')
 const insertList = (ordered: boolean) => exec(ordered ? 'insertOrderedList' : 'insertUnorderedList')
 const applyFontName = (name: string) => exec('fontName', name)
 const applyFontSize = (size: string) => exec('fontSize', size)

 const applyApaBase = () => {
  if (!selected) return
  const prefix = [
   '## Título del documento',
   '',
   'Autor: ',
   'Afiliación: ',
   '',
   '### Resumen',
   '',
   'Escribe aquí el resumen en estilo académico.',
   '',
   '### Referencias (APA 7)',
   '',
   '- Apellido, A. A. (Año). Título. Editorial o Revista.',
   '',
  ].join('\n')
  updateSection(selected.id, {
   body: selected.body.trim() ? `${prefix}\n${selected.body}` : prefix,
  })
  const editor = sectionEditorRefs.current[selected.id]
  if (editor) {
   editor.innerHTML = markdownToRichHtml(selected.body.trim() ? `${prefix}\n${selected.body}` : prefix)
  }
  pushHistory('Se aplicó estructura base APA en el apartado activo.')
 }

 const syncAllEditorsToSections = useCallback((): ProjectSection[] => {
  return sections.map((section) => {
   const editor = sectionEditorRefs.current[section.id]
   if (!editor) return section
   const normalized = normalizeRichInputHtml(editor.innerHTML)
   if (normalized !== editor.innerHTML) {
    editor.innerHTML = normalized
   }
   const body = richHtmlToMarkdown(normalized)
   return body === section.body ? section : { ...section, body }
  })
 }, [sections])

 const persistToStorage = useCallback(async (sectionsOverride?: ProjectSection[]): Promise<boolean> => {
  if (!projectId) return false
  const n = name.trim()
  const sectionsToSave = sectionsOverride ?? sections
  if (n.length < 3 || !sectionsToSave.length) return false
  const genAtStart = dirtyGenerationRef.current
  setSaveState('saving')
  const updated = await updateProject(projectId, {
   name: n,
   template,
   status,
   sections: sectionsToSave,
  })
  if (!updated) {
   setSaveState('error')
   return false
  }
  setProject(updated)
  setSections(ensureProjectSections(updated))
  if (dirtyGenerationRef.current === genAtStart) {
   setDirty(false)
  }
  setSaveState('saved')
  window.setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 2200)
  return true
 }, [projectId, name, template, status, sections])

 const saveAndGoHome = useCallback(
  async (e?: React.MouseEvent) => {
   e?.preventDefault()
   const synced = syncAllEditorsToSections()
   setSections(synced)
   const ok = await persistToStorage(synced)
   if (!ok) {
    setSaveState('error')
    alert('No se pudo guardar antes de salir. Revisa la conexión e intenta de nuevo.')
    return
   }
   router.push('/proyectos')
  },
  [persistToStorage, router, syncAllEditorsToSections]
 )

 persistRef.current = () => {
  void persistToStorage()
  return true
 }

 useEffect(() => {
  if (!dirty) return
  if (!projectId || name.trim().length < 3 || !sections.length) return
  const t = window.setTimeout(() => {
   void persistToStorage()
  }, AUTO_SAVE_DEBOUNCE_MS)
  return () => window.clearTimeout(t)
 }, [dirty, projectId, name, template, status, sections])

 const dirtyRef = useRef(dirty)
 dirtyRef.current = dirty
 const nameRef = useRef(name)
 const sectionsRef = useRef(sections)
 nameRef.current = name
 sectionsRef.current = sections

 useEffect(() => {
  if (!projectId) return
  const flush = () => {
   if (!dirtyRef.current) return
   const n = nameRef.current.trim()
   if (n.length < 3 || !sectionsRef.current.length) return
   void persistToStorage()
  }
  const onVis = () => {
   if (document.visibilityState === 'hidden') flush()
  }
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', onVis)
  return () => {
   window.removeEventListener('pagehide', flush)
   document.removeEventListener('visibilitychange', onVis)
  }
 }, [projectId])

 useEffect(() => {
  if (!openMenu) return
  const onDoc = (e: MouseEvent) => {
   const target = e.target as HTMLElement | null
   if (target?.closest('[data-menubar-root]')) return
   setOpenMenu(null)
  }
  const onKey = (e: KeyboardEvent) => {
   if (e.key === 'Escape') setOpenMenu(null)
  }
  document.addEventListener('mousedown', onDoc)
  document.addEventListener('keydown', onKey)
  return () => {
   document.removeEventListener('mousedown', onDoc)
   document.removeEventListener('keydown', onKey)
  }
 }, [openMenu])

 useEffect(() => {
  const onSelectionChange = () => {
   const selection = window.getSelection()
   if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    setSelectionBubble(null)
    selectedRangeRef.current = null
    return
   }

   const selectedText = selection.toString().trim()
   if (!selectedText) {
    setSelectionBubble(null)
    selectedRangeRef.current = null
    selectedRangeSectionIdRef.current = null
    return
   }

   const range = selection.getRangeAt(0)
   const container = range.commonAncestorContainer
   const parent = container.nodeType === Node.TEXT_NODE ? container.parentElement : (container as Element | null)
   const editorRoot = parent?.closest('[data-section-editor="true"]') as HTMLElement | null
   const sectionId = editorRoot?.getAttribute('data-section-id') ?? null
   if (!parent || !editorRoot || !sectionId) {
    setSelectionBubble(null)
    selectedRangeRef.current = null
    selectedRangeSectionIdRef.current = null
    return
   }

   const rect = range.getBoundingClientRect()
   if (rect.width < 2 && rect.height < 2) {
    setSelectionBubble(null)
    selectedRangeRef.current = null
    return
   }
   selectedRangeRef.current = range.cloneRange()
   selectedRangeSectionIdRef.current = sectionId
   activeSectionIdRef.current = sectionId
   setSelectedId(sectionId)
   setSelectionBubble({
    text: selectedText,
    x: rect.left + rect.width / 2,
    y: Math.max(72, rect.top - 10),
   })
  }

  const onPointerDown = () => setSelectionBubble(null)
  document.addEventListener('selectionchange', onSelectionChange)
  document.addEventListener('mousedown', onPointerDown)
  return () => {
   document.removeEventListener('selectionchange', onSelectionChange)
   document.removeEventListener('mousedown', onPointerDown)
  }
 }, [])

 const queueAiRequest = async (
  prompt: string,
  selectedText?: string,
  action: AiSelectionAction = 'suggest'
 ) => {
  const value = prompt.trim()
  if (!value || !selected || !projectId) return

  const id = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const scope = selectedText?.trim()
  const mode = inferAiApplyMode(value, action)

  setAiMessages((prev) => [
   ...prev,
   {
    id,
    role: 'user',
    text: value,
   scopeLabel: scope ? `Selección: "${scope.slice(0, 120)}${scope.length > 120 ? '…' : ''}"` : 'Documento completo',
   createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
   },
   {
    id: `${id}_pending`,
    role: 'assistant',
   text: 'Entendido. Estoy revisando tu solicitud y te explico enseguida qué voy a cambiar y por qué.',
   pending: true,
   createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
   },
  ])

  setAiInput('')
  setSelectionBubble(null)
  setSidebarTab('ai')
  setMobileSidebar(true)

  try {
   const behaviorInstruction = scope
    ? mode === 'rewrite'
      ? 'Devuelve únicamente el texto final reescrito para reemplazar SOLO el fragmento seleccionado, sin explicaciones adicionales. NO reescribas el documento completo.'
      : mode === 'add'
       ? 'Devuelve contenido NUEVO para agregar después del fragmento seleccionado. NO reemplaces ni borres contenido previo.'
       : 'Devuelve una sugerencia explicada para este fragmento con este formato estricto: "Explicacion: ...\\nPropuesta: ...". No borres el resto del documento.'
    : mode === 'add'
      ? 'Devuelve contenido NUEVO para agregar como sección o bloque adicional. NO reemplaces ni reescribas el documento completo.'
      : 'Devuelve contenido para agregar como nueva sección al documento (no reemplaces el documento completo).'

   const result = await sendAiEditMessage({
    projectId,
    prompt: `${value}\n\n${behaviorInstruction}`,
    selectedText: scope,
   })
   const responseText = (result.response || '').trim()
   let actionSummary = 'No se aplicaron cambios.'
   if (responseText) {
    const targetSectionId =
     selectedRangeSectionIdRef.current ?? activeSectionIdRef.current ?? selected.id
    const targetSection = sections.find((s) => s.id === targetSectionId) ?? selected
    const source = targetSection.body || ''
    const aiMarkdown = extractMarkdownFromAiResponse(responseText)
    if (scope && mode === 'suggest') {
     const explanationMatch = aiMarkdown.match(/Explicacion:\s*([\s\S]*?)(?:\n+Propuesta:|$)/i)
     const proposalMatch = aiMarkdown.match(/Propuesta:\s*([\s\S]*)$/i)
     const explanation = (explanationMatch?.[1] ?? 'Mejora de claridad y coherencia sobre el fragmento seleccionado.').trim()
     const proposal = (proposalMatch?.[1] ?? aiMarkdown).trim()
     const suggestionBlock = [
      '',
      '### Sugerencia IA sobre selección',
      '',
      `**Fragmento original**\n> ${scope.replace(/\n/g, '\n> ')}`,
      '',
      `**Por qué sugiere este cambio**\n${explanation}`,
      '',
      `**Propuesta de redacción**\n${proposal}`,
      '',
     ].join('\n')
     const nextBody = `${source}${suggestionBlock}`
     updateSection(targetSection.id, { body: nextBody })
     const editor = sectionEditorRefs.current[targetSection.id]
     if (editor) {
      editor.innerHTML = markdownToRichHtml(nextBody)
     }
     actionSummary =
      'Inserté en el documento una sugerencia explicada de la IA (motivo + propuesta) sin reemplazar tu texto original.'
     pushHistory('IA agregó sugerencia explicada para la selección.')
   } else if (scope && mode === 'rewrite') {
    const rewritten = extractAiRewriteText(aiMarkdown)
    const editor = sectionEditorRefs.current[targetSection.id] ?? null
    const savedRange = selectedRangeRef.current
    if (editor && savedRange) {
     const sel = window.getSelection()
     if (sel) {
      sel.removeAllRanges()
      sel.addRange(savedRange)
      const inlineHtml = inlineMarkdownToHtml(rewritten).replace(/\n/g, '<br>')
      const wrapper = document.createElement('span')
      wrapper.innerHTML = inlineHtml
      const frag = document.createDocumentFragment()
      while (wrapper.firstChild) frag.appendChild(wrapper.firstChild)
      savedRange.deleteContents()
      savedRange.insertNode(frag)
      sel.removeAllRanges()
     }
      syncSectionEditorToState(targetSection.id)
     actionSummary =
      'Apliqué la reescritura directamente sobre la selección marcada, manteniendo intacto el resto del documento.'
     pushHistory('IA reescribió exactamente la selección activa.')
    } else if (scope && source.includes(scope)) {
     const nextBody = source.replace(scope, rewritten)
     updateSection(targetSection.id, { body: nextBody })
     const fallbackEditor = sectionEditorRefs.current[targetSection.id]
     if (fallbackEditor) {
      fallbackEditor.innerHTML = markdownToRichHtml(nextBody)
     }
     actionSummary =
      'Apliqué la reescritura sobre el texto seleccionado para mantener el resto del documento intacto.'
     pushHistory('IA reescribió un fragmento seleccionado.')
    } else {
     const nextBody = `${source}\n\n${rewritten}`
     updateSection(targetSection.id, { body: nextBody })
     const fallbackEditor = sectionEditorRefs.current[targetSection.id]
     if (fallbackEditor) {
      fallbackEditor.innerHTML = markdownToRichHtml(nextBody)
     }
     actionSummary =
      'No pude recuperar el rango exacto de selección, así que agregué la propuesta al final del apartado sin borrar contenido previo.'
     pushHistory('IA agregó reescritura al final por falta de rango válido.')
    }
    } else if (scope && mode === 'add') {
     const addition = extractAiRewriteText(aiMarkdown)
     const nextBody = `${source}\n\n### Bloque agregado por IA\n\n${addition}`
     updateSection(targetSection.id, { body: nextBody })
     const editor = sectionEditorRefs.current[targetSection.id]
     if (editor) {
      editor.innerHTML = markdownToRichHtml(nextBody)
     }
     actionSummary =
      'Agregué un nuevo bloque después del contenido actual, sin reemplazar ni borrar texto previo.'
     pushHistory('IA agregó contenido nuevo sin sobrescribir.')
    } else {
     const addition = extractAiRewriteText(aiMarkdown)
     const requestedTitle = inferRequestedSectionTitle(value)
     if (requestedTitle) {
      const requestedIdx = sections.findIndex(
       (s) => s.title.trim().toLowerCase() === requestedTitle.toLowerCase()
      )
      if (requestedIdx >= 0) {
       const sec = sections[requestedIdx]
       const nextBody =
        requestedTitle.toLowerCase().includes('introducci')
         ? `${addition}\n\n${sec.body}`.trim()
         : `${sec.body}\n\n${addition}`.trim()
       updateSection(sec.id, { body: nextBody })
       const editor = sectionEditorRefs.current[sec.id]
       if (editor) editor.innerHTML = markdownToRichHtml(nextBody)
       actionSummary =
        `Agregué el contenido en "${requestedTitle}" respetando el flujo del documento.`
       pushHistory(`IA agregó contenido en "${requestedTitle}".`)
      } else {
       const newSec: ProjectSection = {
        id: newSectionId(),
        title: requestedTitle,
        body: addition,
       }
       const insertAtStart = requestedTitle.toLowerCase().includes('introducci')
       setSections((prev) => (insertAtStart ? [newSec, ...prev] : [...prev, newSec]))
       setSelectedId(newSec.id)
       actionSummary =
        insertAtStart
         ? 'Creé la sección "Introducción" al inicio del documento y agregué ahí el contenido.'
         : `Creé la sección "${requestedTitle}" y agregué ahí el contenido.`
       pushHistory(`IA creó "${requestedTitle}" y agregó contenido.`)
      }
     } else {
      const nextBody = `${source}\n\n### Contenido agregado por IA\n\n${addition}`
      updateSection(targetSection.id, { body: nextBody })
      const editor = sectionEditorRefs.current[targetSection.id]
      if (editor) {
       editor.innerHTML = markdownToRichHtml(nextBody)
      }
      actionSummary =
       'Agregué el contenido de IA al flujo del documento en el apartado actual, sin crear secciones automáticas ni sobrescribir contenido previo.'
      pushHistory('IA agregó contenido al flujo del documento.')
     }
    }
   }
   const humanReply = responseText
    ? `${actionSummary}\n\nPropuesta IA:\n${responseText}`
    : 'No recibí contenido útil de la IA para aplicar cambios en el documento.'
   setAiMessages((prev) =>
    prev.map((m) =>
     m.id === `${id}_pending`
      ? {
         ...m,
         text: humanReply,
         pending: false,
       }
      : m
    )
   )
  } catch (error) {
   setAiMessages((prev) =>
    prev.map((m) =>
     m.id === `${id}_pending`
      ? {
         ...m,
         text: error instanceof Error ? error.message : 'No se pudo completar la edición con IA.',
         pending: false,
       }
      : m
    )
   )
  }
 }

 if (loadError || project === null) {
  return (
   <div className="flex min-h-screen flex-col items-center justify-center bg-[#F3F3F3] px-6 font-poppins">
    <p className="text-center text-lg font-bold text-[#323130]">No encontramos este proyecto</p>
    <Link href="/proyectos" className="mt-6 rounded-md bg-[#185ABD] px-6 py-3 text-sm font-semibold text-white">
     Volver a mis proyectos
    </Link>
   </div>
  )
 }

 if (project === undefined) {
  return (
   <div className="flex min-h-screen items-center justify-center bg-[#F3F3F3]">
    <Loader2 className="h-8 w-8 animate-spin text-primary" />
   </div>
  )
 }

 const ribbonBtn =
  'flex h-9 min-w-[2.25rem] items-center justify-center rounded border border-transparent px-2 text-[#323130] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D1D1D1] hover:bg-white disabled:opacity-40'

 const navIcon = (tab: SidebarTab, Icon: typeof Home, label: string) => (
  <button
   key={tab}
   type="button"
   title={label}
   onClick={() => {
    setSidebarTab(tab)
    setMobileSidebar(tab !== 'home')
   }}
   className={cn(
    'flex h-11 w-11 items-center justify-center rounded-md transition-all duration-200 hover:scale-[1.03]',
    sidebarTab === tab ? 'bg-[#E1DFDD] text-[#185ABD]' : 'text-[#605E5C] hover:bg-black/[0.06]'
   )}
  >
   <Icon className="h-5 w-5" strokeWidth={1.75} />
  </button>
 )

 const menuBar: { id: string; label: string; items: string[] }[] = [
  { id: 'archivo', label: 'Archivo', items: ['Nuevo', 'Abrir', 'Guardar', 'Guardar como', 'Exportar PDF', 'Imprimir', 'Cerrar'] },
  { id: 'editar', label: 'Editar', items: ['Deshacer', 'Rehacer', 'Cortar', 'Copiar', 'Pegar', 'Pegar sin formato', 'Seleccionar todo', 'Buscar', 'Reemplazar'] },
  { id: 'ver', label: 'Ver', items: ['Zoom', 'Regla', 'Cuadrícula', 'Panel de navegación', 'Modo lectura', 'Pantalla completa'] },
  { id: 'insertar', label: 'Insertar', items: ['Imagen', 'Tabla', 'Enlace', 'Comentario', 'Nota al pie', 'Número de página', 'Encabezado', 'Pie de página', 'Salto de página', 'Forma', 'Gráfico', 'Ecuación'] },
  { id: 'formato', label: 'Formato', items: ['Fuente', 'Párrafo', 'Listas', 'Tabulaciones', 'Bordes y sombreado', 'Columnas', 'Marca de agua'] },
  { id: 'herramientas', label: 'Herramientas', items: ['Ortografía y gramática', 'Contar palabras', 'Idioma', 'Macros', 'Opciones'] },
  { id: 'tabla', label: 'Tabla', items: ['Insertar tabla', 'Eliminar', 'Combinar celdas', 'Dividir celdas', 'Propiedades de tabla'] },
  { id: 'ayuda', label: 'Ayuda', items: ['Centro de ayuda', 'Atajos', 'Soporte'] },
 ]

 return (
 <div className="flex h-screen flex-col overflow-hidden bg-[#E7E6E6] font-poppins text-[#323130]">
   {/* Barra título */}
   <header className="sticky top-0 z-40 flex h-11 shrink-0 items-center gap-2 border-b border-[#D1D1D1] bg-[#F3F3F3] px-2 sm:h-12 sm:px-3">
    <Link
     href="/proyectos"
     onClick={(e) => {
      void saveAndGoHome(e)
     }}
     className="rounded p-1.5 text-[#605E5C] hover:bg-black/[0.05]"
    >
     <ChevronLeft className="h-5 w-5" />
    </Link>
    <input
     value={name}
     onChange={(e) => {
      setName(e.target.value)
      markDirty()
     }}
     className="min-w-0 flex-1 truncate border-0 bg-transparent text-sm font-semibold outline-none sm:text-base"
    />
   <div data-menubar-root className="relative ml-1 hidden items-center gap-0.5 xl:flex">
    {menuBar.map((m) => (
     <button
      key={m.id}
      type="button"
      onClick={() => setOpenMenu((cur) => (cur === m.id ? null : m.id))}
      className={cn(
       'rounded px-2 py-1 text-[11px] font-semibold transition-all hover:bg-white hover:text-[#323130]',
       openMenu === m.id ? 'bg-white text-[#185ABD] shadow-sm' : 'text-[#605E5C]'
      )}
     >
      {m.label}
     </button>
    ))}
    <AnimatePresence>
     {openMenu && (
      <motion.div
       initial={{ opacity: 0, y: 6 }}
       animate={{ opacity: 1, y: 0 }}
       exit={{ opacity: 0, y: 6 }}
       transition={{ duration: 0.15 }}
       className="absolute right-0 top-[calc(100%+4px)] z-50 max-h-[260px] w-[260px] overflow-y-auto rounded-md border border-[#D1D1D1] bg-white p-1 shadow-lg"
      >
       {menuBar.find((m) => m.id === openMenu)?.items.map((item) => (
        <button
         key={item}
         type="button"
         onClick={() => setOpenMenu(null)}
         className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs text-[#323130] hover:bg-[#F3F3F3]"
        >
         {item}
         <ChevronRight className="h-3 w-3 text-[#8A8886]" />
        </button>
       ))}
      </motion.div>
     )}
    </AnimatePresence>
   </div>
    <div className="hidden items-center gap-1 text-xs text-[#605E5C] lg:flex">
     <CircleDot className="h-3.5 w-3.5 text-primary" />
     {WORD_TEMPLATE_CARDS.find((c) => c.id === template)?.name}
    </div>
    <select
     value={status}
     onChange={(e) => {
      setStatus(e.target.value as ProjectStatus)
      markDirty()
     }}
     className="max-w-[7rem] rounded border border-[#D1D1D1] bg-white px-1.5 py-1 text-[11px] font-semibold sm:max-w-none sm:text-xs"
    >
     {PROJECT_STATUSES.map((s) => (
      <option key={s} value={s}>
       {STATUS_LABEL[s]}
      </option>
     ))}
    </select>
    <select
     value={paperSize}
     onChange={(e) => setPaperSize(e.target.value as PaperSizeId)}
     className="max-w-[7rem] rounded border border-[#D1D1D1] bg-white px-1.5 py-1 text-[11px] font-semibold sm:max-w-none sm:text-xs"
     title="Tamaño de página"
    >
     {Object.entries(PAPER_SIZES).map(([id, cfg]) => (
      <option key={id} value={id}>
       {cfg.label}
      </option>
     ))}
    </select>
    <div
     className="flex shrink-0 items-center gap-1.5 rounded border border-[#E1DFDD] bg-white/90 px-2 py-1 text-[10px] font-semibold text-[#605E5C] sm:gap-2 sm:px-3 sm:text-xs"
     title="El documento se guarda solo en este dispositivo"
    >
    <AnimatePresence mode="wait" initial={false}>
     <motion.span
      key={saveState}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.18 }}
      className="flex items-center gap-1.5"
     >
      {saveState === 'saving' && (
       <>
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        <span className="hidden sm:inline">Guardando…</span>
       </>
      )}
      {saveState === 'saved' && (
       <>
        <Save className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="hidden sm:inline">Guardado</span>
       </>
      )}
      {saveState === 'error' && (
       <>
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
        <span className="text-red-600">Error</span>
       </>
      )}
      {saveState === 'idle' && (
       <>
        <CheckCircle2 className={cn('h-3.5 w-3.5 shrink-0', dirty ? 'text-amber-600' : 'text-emerald-600')} />
        <span className="max-w-[7rem] truncate sm:max-w-none">{dirty ? 'Pendiente…' : 'Listo'}</span>
       </>
      )}
     </motion.span>
    </AnimatePresence>
    </div>
   </header>

  {/* Cinta tipo Word */}
  <div className="sticky top-11 z-30 border-b border-[#D1D1D1] bg-[#FAFAFA] shadow-sm sm:top-12">
   <div className="px-2 py-2 sm:px-4">
    <div className="mx-auto max-w-[1600px] overflow-x-auto overflow-y-hidden pb-1 [scrollbar-color:#CBD5E1_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#CBD5E1] [&::-webkit-scrollbar-track]:bg-transparent">
     <div className="flex min-w-max items-start gap-2 sm:gap-3">
     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Deshacer" onClick={() => exec('undo')}><Undo2 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Rehacer" onClick={() => exec('redo')}><Redo2 className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Pegar"><ClipboardPaste className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Cortar" onClick={() => exec('cut')}><Scissors className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Copiar" onClick={() => exec('copy')}><Copy className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Copiar formato"><PaintBucket className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-2 text-xs" onChange={(e) => applyFontName(e.target.value)} defaultValue="Arial">
       <option>Arial</option><option>Times New Roman</option><option>Calibri</option><option>Georgia</option><option>Verdana</option>
      </select>
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-1 text-xs" onChange={(e) => applyFontSize(e.target.value)} defaultValue="3">
       <option value="2">10</option><option value="3">12</option><option value="4">14</option><option value="5">18</option>
      </select>
      <button type="button" className={ribbonBtn} title="Aumentar tamaño"><Type className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Reducir tamaño"><TextCursorInput className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Borrar formato" onClick={() => exec('removeFormat')}><Eraser className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Negrita" onClick={() => insertFormat('bold')}><Bold className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Cursiva" onClick={() => insertFormat('italic')}><Italic className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Subrayado" onClick={() => insertFormat('underline')}><Underline className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Tachado" onClick={() => insertFormat('strikeThrough')}><Strikethrough className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Subíndice" onClick={() => insertFormat('subscript')}><Subscript className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Superíndice" onClick={() => insertFormat('superscript')}><Superscript className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Color de texto"><Palette className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Resaltado"><Highlighter className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Viñetas" onClick={() => insertList(false)}><List className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Numeración" onClick={() => insertList(true)}><ListOrdered className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Multinivel"><ListChecks className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Disminuir sangría"><IndentDecrease className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Aumentar sangría"><IndentIncrease className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Ordenar"><ArrowDownWideNarrow className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Marcas de formato"><Pilcrow className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Alinear izquierda" onClick={() => exec('justifyLeft')}><AlignLeft className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Centrar" onClick={() => exec('justifyCenter')}><AlignCenter className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Alinear derecha" onClick={() => exec('justifyRight')}><AlignRight className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Justificar" onClick={() => exec('justifyFull')}><AlignJustify className="h-4 w-4" /></button>
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-1 text-xs"><option>1.0</option><option>1.15</option><option>1.5</option><option>2.0</option></select>
      <button type="button" className={ribbonBtn} title="Sombreado"><PaintBucket className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Bordes"><Table className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Normal" onClick={() => exec('formatBlock', 'p')}><Text className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Título 2" onClick={insertHeading}><Heading2 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Título 3" onClick={() => exec('formatBlock', 'h3')}><Heading3 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Cambiar estilos"><Columns2 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Aplicar base APA" onClick={applyApaBase}><Text className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1">
      <button type="button" className={ribbonBtn} title="Buscar"><Search className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Reemplazar"><Replace className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Seleccionar todo" onClick={() => exec('selectAll')}><FileSearch className="h-4 w-4" /></button>
     </div>
     </div>
    </div>
    {sidebarTab === 'home' && (
     <p className="mt-1 w-full border-t border-[#F3F2F1] pt-1.5 text-[10px] text-[#605E5C] sm:text-[11px]">
      Vista tipo Word: menús y cinta avanzada activos. El contenido se edita en formato visual (sin Markdown visible).
     </p>
    )}
   </div>
  </div>

   <div className="relative flex min-h-0 flex-1 overflow-hidden">
    {/* Overlay móvil */}
    <button
     type="button"
     className={cn(
      'fixed inset-0 z-30 bg-black/40 transition-opacity md:hidden',
      mobileSidebar && sidebarTab !== 'home' ? 'opacity-100' : 'pointer-events-none opacity-0'
     )}
     aria-hidden={!mobileSidebar || sidebarTab === 'home'}
     onClick={() => setMobileSidebar(false)}
    />

    {/* Franja iconos */}
    <aside className="z-40 flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-[#D1D1D1] bg-[#F3F3F3] py-2">
     {navIcon('home', Home, 'Inicio')}
     {navIcon('templates', LayoutTemplate, 'Plantillas')}
     {navIcon('sections', List, 'Apartados')}
     {navIcon('references', BookText, 'Referencias')}
     {navIcon('history', History, 'Historial')}
     {navIcon('ai', MessageSquare, 'Asistente IA')}
    </aside>

    {/* Panel lateral */}
    <aside
     className={cn(
      'z-40 flex w-[min(100%,360px)] shrink-0 flex-col border-r border-[#D1D1D1] bg-white max-md:fixed max-md:inset-y-0 max-md:left-[52px] max-md:z-40 max-md:shadow-xl max-md:transition-transform md:relative md:translate-x-0',
      sidebarTab === 'home' ? 'hidden' : '',
      mobileSidebar ? 'max-md:translate-x-0' : 'max-md:-translate-x-full'
     )}
    >
     <div className={cn('flex-1 p-3 sm:p-4', sidebarTab === 'ai' ? 'overflow-hidden' : 'overflow-y-auto')}>
      <AnimatePresence mode="wait" initial={false}>
       {sidebarTab === 'templates' && (
        <motion.div
         key="panel-templates"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="space-y-4"
        >
        <div>
         <p className="text-[11px] font-bold uppercase tracking-wide text-[#605E5C]">Plantillas </p>
         <p className="mt-1 text-xs text-[#605E5C]">
          La plantilla funciona como guía de formato para IA. No regenera apartados automáticamente.
         </p>
        </div>
        <WordTemplatePicker
         mode="select"
         variant="sidebar"
         selectedId={pendingTemplate}
         showFullStructure
         onSelect={(id) => setPendingTemplate(id)}
        />
        <div className="rounded-md border border-[#E1DFDD] bg-[#FAFAFA] p-3 text-xs text-[#605E5C]">
         <p className="font-semibold text-[#323130]">Apartados actuales (se mantienen)</p>
         <ol className="mt-2 list-decimal space-y-1 pl-4">
          {sections.map((s, i) => (
           <li key={s.id}>
            {i + 1}. {s.title}
           </li>
          ))}
         </ol>
        </div>
        <div className="flex flex-col gap-2">
         <button
          type="button"
          className="rounded-md bg-[#185ABD] px-3 py-2 text-xs font-bold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#124a9c]"
          onClick={() => applyPendingTemplate()}
         >
          Aplicar plantilla como guía IA
         </button>
         <p className="text-[10px] text-[#605E5C]">
          Plantilla guardada en el proyecto: <strong>{template}</strong>. Pendiente:{' '}
          <strong>{pendingTemplate}</strong>
         </p>
        </div>
        </motion.div>
       )}

       {sidebarTab === 'sections' && (
        <motion.div
         key="panel-sections"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="space-y-3"
        >
        <p className="text-[11px] font-bold uppercase tracking-wide text-[#605E5C]">Apartados </p>
        <button
         type="button"
         onClick={addSection}
         className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 py-2 text-xs font-bold text-primary transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/10"
        >
         <Plus className="h-4 w-4" />
         Nuevo apartado
        </button>
        <button
         type="button"
         onClick={() => syncTableOfContentsSection(sections, { persistChange: true })}
         className="flex w-full items-center justify-center gap-2 rounded-md border border-[#D1D1D1] bg-white py-2 text-xs font-bold text-[#323130] transition hover:bg-[#F3F3F3]"
        >
         Actualizar tabla de contenido
        </button>
        <ul className="space-y-1">
         {sections.map((s, idx) => (
          <li
           key={s.id}
           className={cn(
            'rounded-md border p-2 text-left transition-all duration-200 hover:-translate-y-0.5',
            selectedId === s.id ? 'border-primary bg-primary/5' : 'border-[#E1DFDD] hover:bg-[#FAFAFA]'
           )}
          >
           <button
            type="button"
            className="w-full text-left"
            onClick={() => {
             setSelectedId(s.id)
             activeSectionIdRef.current = s.id
             sectionContainerRefs.current[s.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }}
           >
            <span className="text-xs font-bold text-[#323130]">{s.title}</span>
            <span className="mt-0.5 block line-clamp-2 text-[10px] text-[#605E5C]">{htmlPreview(s.body) || 'Vacío'}</span>
           </button>
           <div className="mt-2 flex items-center justify-between gap-1 border-t border-[#F3F2F1] pt-2">
            <div className="flex gap-0.5">
             <button
              type="button"
              className="rounded p-1 text-[#605E5C] hover:bg-slate-100"
              disabled={idx === 0}
              onClick={() => moveSection(s.id, -1)}
              aria-label="Subir"
             >
              <ChevronUp className="h-4 w-4" />
             </button>
             <button
              type="button"
              className="rounded p-1 text-[#605E5C] hover:bg-slate-100"
              disabled={idx === sections.length - 1}
              onClick={() => moveSection(s.id, 1)}
              aria-label="Bajar"
             >
              <ChevronDown className="h-4 w-4" />
             </button>
            </div>
            <button
             type="button"
             className="rounded p-1 text-red-600 hover:bg-red-50"
             onClick={() => removeSection(s.id)}
             aria-label="Eliminar apartado"
            >
             <Trash2 className="h-4 w-4" />
            </button>
           </div>
          </li>
         ))}
        </ul>
        </motion.div>
       )}

       {sidebarTab === 'references' && (
        <motion.div
         key="panel-references"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="space-y-3"
        >
         <p className="text-[11px] font-bold uppercase tracking-wide text-[#605E5C]">
          Referencias automáticas
         </p>
         <p className="text-xs text-[#605E5C]">
          Gestiona citas y genera bloque en formato APA base dentro del documento.
         </p>
         <div className="rounded-md border border-[#E1DFDD] bg-[#FAFAFA] p-2.5 space-y-2">
          <input
           value={refAuthor}
           onChange={(e) => setRefAuthor(e.target.value)}
           placeholder="Autor(es) · Ej: Pérez, J."
           className="w-full rounded border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <input
           value={refYear}
           onChange={(e) => setRefYear(e.target.value)}
           placeholder="Año · Ej: 2024"
           className="w-full rounded border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <input
           value={refTitle}
           onChange={(e) => setRefTitle(e.target.value)}
           placeholder="Título"
           className="w-full rounded border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <input
           value={refSource}
           onChange={(e) => setRefSource(e.target.value)}
           placeholder="Fuente / Revista / Editorial"
           className="w-full rounded border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <input
           value={refUrl}
           onChange={(e) => setRefUrl(e.target.value)}
           placeholder="URL (opcional)"
           className="w-full rounded border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <button
           type="button"
           onClick={addReference}
           className="w-full rounded bg-[#185ABD] px-3 py-2 text-xs font-semibold text-white hover:bg-[#124a9c]"
          >
           Agregar referencia
          </button>
         </div>
         <div className="rounded-md border border-[#E1DFDD] bg-[#FAFAFA] p-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#605E5C]">Lista</p>
          {references.length === 0 ? (
           <p className="mt-1 text-xs text-[#605E5C]">No hay referencias cargadas todavía.</p>
          ) : (
           <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {references.map((r) => (
             <li key={r.id} className="rounded bg-white px-2 py-1.5 text-xs text-[#323130]">
              <p>{buildApaReference(r)}</p>
              <button
               type="button"
               onClick={() => removeReference(r.id)}
               className="mt-1 text-[10px] font-semibold text-red-600 hover:underline"
              >
               Eliminar
              </button>
             </li>
            ))}
           </ul>
          )}
          <button
           type="button"
           onClick={insertReferencesIntoDocument}
           disabled={references.length === 0}
           className="mt-2 w-full rounded border border-[#D1D1D1] bg-white px-3 py-2 text-xs font-semibold text-[#323130] hover:bg-[#F3F3F3] disabled:opacity-50"
          >
           Insertar referencias en documento
          </button>
         </div>
        </motion.div>
       )}

       {sidebarTab === 'history' && (
        <motion.div
         key="panel-history"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="space-y-3"
        >
         <p className="text-[11px] font-bold uppercase tracking-wide text-[#605E5C]">
          Historial de cambios
         </p>
         <p className="text-xs text-[#605E5C]">
          Aquí puedes ver versiones recientes de esta sesión de edición.
         </p>
         <div className="rounded-md border border-[#E1DFDD] bg-[#FAFAFA] p-2.5">
          {changeHistory.length === 0 ? (
           <p className="text-xs text-[#605E5C]">
            Aún no hay cambios registrados en esta sesión.
           </p>
          ) : (
           <ul className="max-h-[60vh] space-y-1.5 overflow-y-auto pr-1">
            {changeHistory.map((entry) => (
             <li key={entry.id} className="rounded bg-white px-2 py-1.5 text-xs text-[#323130]">
              <p>{entry.text}</p>
              <p className="mt-0.5 text-[10px] text-[#8A8886]">{entry.createdAt}</p>
             </li>
            ))}
           </ul>
          )}
         </div>
        </motion.div>
       )}

       {sidebarTab === 'ai' && (
        <motion.div
         key="panel-ai"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="flex h-full min-h-0 flex-col"
        >
         <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {aiMessages.length > 0 &&
           aiMessages.map((message) => (
            <div
             key={message.id}
             className={cn(
              'rounded-xl px-3 py-2 text-xs',
              message.role === 'user'
               ? 'ml-7 bg-[#EEF4FF] text-[#1f2937]'
               : 'mr-7 bg-[#F8FAFC] text-[#475569]'
             )}
            >
             <p className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-[#334155]">
               {message.role === 'user' ? <MessageSquare className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
               {message.role === 'user' ? 'prompt' : 'agent'}
              </span>
              <span className="text-[10px] text-[#94A3B8]">{message.createdAt}</span>
             </p>
             {message.scopeLabel && (
              <p className="mt-1 inline-flex rounded bg-white/80 px-1.5 py-0.5 text-[10px] text-[#64748B]">
               {message.scopeLabel}
              </p>
             )}
             <p className="mt-1.5 whitespace-pre-wrap text-[11px] leading-relaxed">{message.text}</p>
             {message.pending && (
              <p className="mt-2 inline-flex items-center gap-1 rounded bg-[#EAF2FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8]">
               <Loader2 className="h-3 w-3 animate-spin" />
               running
              </p>
             )}
            </div>
           ))}
         </div>

         <form
          className="mt-1 border-t border-[#E5E7EB] pt-1.5"
          onSubmit={(e) => {
           e.preventDefault()
           void queueAiRequest(aiInput)
          }}
         >
          <div className="flex items-end gap-2">
           <textarea
            value={aiInput}
            onChange={(e) => setAiInput(e.target.value)}
            rows={1}
            placeholder="Escribe instrucción para el agente..."
           className="min-h-[46px] flex-1 resize-none rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs outline-none transition focus:border-[#C8D7F2]"
           />
           <button
            type="submit"
            disabled={!aiInput.trim()}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-[#185ABD] text-white transition hover:bg-[#124a9c] disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Enviar mensaje"
           >
            <Send className="h-4 w-4" />
           </button>
          </div>
         </form>
        </motion.div>
       )}

      </AnimatePresence>
     </div>
    </aside>

    {/* Lienzo */}
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
     {saveState === 'error' && (
      <p className="mx-3 mt-2 text-xs font-semibold text-red-600 sm:mx-6">No se pudo guardar.</p>
     )}

     <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[816px] rounded-sm border border-[#D1D1D1] bg-white px-6 py-8 shadow-[0_2px_12px_rgba(0,0,0,0.1)] sm:px-12 sm:py-10">
       <p className="mb-4 text-xs text-[#605E5C]">
        Plantilla del proyecto: <strong>{template}</strong> · {structurePreview.slice(0, 120)}
        {structurePreview.length > 120 ? '…' : ''}
       </p>
       <div className="relative">
        {sections.map((section, idx) => (
         <div
          key={section.id}
          ref={(el) => {
           sectionContainerRefs.current[section.id] = el
          }}
          className={cn(
           'mb-8 scroll-mt-20',
           selectedId === section.id && 'rounded-md ring-1 ring-primary/25'
          )}
         >
          <label className="sr-only" htmlFor={`section-title-${section.id}`}>
           Título del apartado
          </label>
          <input
           id={`section-title-${section.id}`}
           value={section.title}
           onFocus={() => {
            setSelectedId(section.id)
            activeSectionIdRef.current = section.id
           }}
           onChange={(e) => updateSection(section.id, { title: e.target.value })}
            onBlur={() => {
              syncTableOfContentsSection(sections, { persistChange: true })
            }}
           className="mb-3 w-full border-0 border-b-2 border-[#E1DFDD] bg-transparent pb-2 font-serif text-xl font-bold text-[#201F1E] outline-none focus:border-primary sm:text-2xl"
          />
          <div
           ref={(el) => {
            sectionEditorRefs.current[section.id] = el
            if (el && el.innerHTML !== markdownToRichHtml(section.body)) {
             el.innerHTML = markdownToRichHtml(section.body)
            }
           }}
           data-section-editor="true"
           data-section-id={section.id}
           contentEditable
           suppressContentEditableWarning
           onFocus={() => {
            setSelectedId(section.id)
            activeSectionIdRef.current = section.id
           }}
           onInput={() => syncSectionEditorToState(section.id)}
           onBlur={() => syncSectionEditorToState(section.id)}
           className="w-full border-0 bg-transparent font-serif text-[15px] leading-[1.75] text-[#201F1E] outline-none [&_h2]:mt-4 [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mt-3 [&_h3]:text-xl [&_h3]:font-semibold [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-1"
           style={{ minHeight: `${idx === sections.length - 1 ? 220 : 120}px` }}
           spellCheck
           role="textbox"
           aria-label={`Contenido del apartado ${section.title}`}
          />
         </div>
        ))}
        {estimatedPageCount > 1 &&
         Array.from({ length: estimatedPageCount - 1 }).map((_, idx) => {
          const y = (idx + 1) * PAPER_SIZES[paperSize].pageHeightPx
          return (
           <div
            key={`page-break-${idx}`}
            className="pointer-events-none absolute inset-x-0"
            style={{ top: `${y}px` }}
            aria-hidden
           >
            <div className="relative border-t border-dashed border-[#D1D1D1]">
             <span className="absolute -top-2 right-0 rounded bg-white px-1.5 text-[10px] font-semibold tracking-wide text-[#8A8886]">
              Página {idx + 2} · {PAPER_SIZES[paperSize].label}
             </span>
            </div>
           </div>
          )
         })}
       </div>
      </div>
      <div className="mx-auto mt-4 flex max-w-[816px] justify-between gap-3 text-xs text-[#605E5C]">
       <span>
        {name.trim().length < 3
         ? 'Añade al menos 3 caracteres al título para poder guardar.'
         : dirty
          ? 'Guardado automático al dejar de escribir…'
          : 'Guardado en este dispositivo'}
       </span>
       <Link
        href="/proyectos"
        onClick={(e) => {
         void saveAndGoHome(e)
        }}
        className="font-semibold text-[#185ABD] hover:underline"
       >
        Volver al inicio
       </Link>
      </div>
     </div>
    </div>
   </div>
  {selectionBubble && (
   <div
    className="fixed z-[120] -translate-x-1/2 -translate-y-full rounded-xl border border-primary/20 bg-white/95 p-1.5 shadow-[0_10px_25px_rgba(0,0,0,0.14)] backdrop-blur"
    style={{ left: selectionBubble.x, top: selectionBubble.y }}
    onMouseDown={(e) => e.preventDefault()}
   >
    <button
     type="button"
     className="block w-full rounded-lg border border-transparent bg-primary/5 px-2.5 py-2 text-left text-[11px] font-semibold text-primary transition hover:-translate-y-0.5 hover:border-primary/20 hover:bg-primary/10"
     onClick={() =>
      void queueAiRequest(
       'Genera sugerencias para mejorar claridad y estilo de este fragmento.',
       selectionBubble.text,
       'suggest'
      )
     }
    >
     Ver mejora IA de esta selección
    </button>
    <button
     type="button"
     className="mt-1 block w-full rounded-lg border border-transparent px-2.5 py-2 text-left text-[11px] font-semibold text-[#475569] transition hover:border-[#D1D1D1] hover:bg-[#F8FAFC]"
     onClick={() =>
      void queueAiRequest(
       'Reescribe este fragmento con mejor redacción manteniendo intención.',
       selectionBubble.text,
       'rewrite'
      )
     }
    >
     Reescribir selección
    </button>
   </div>
  )}
  </div>
 )
}
