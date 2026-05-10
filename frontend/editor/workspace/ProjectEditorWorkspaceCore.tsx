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
 Heading2,
 Heading3,
 Highlighter,
 IndentDecrease,
 IndentIncrease,
 Italic,
 List,
 ListChecks,
 ListOrdered,
 Loader2,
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
 Table,
 Text,
 TextCursorInput,
 Trash2,
 Type,
 Undo2,
 Underline,
 Sparkles,
 Shrink,
 Expand,
 Languages,
 Check,
 X,
 Command,
} from 'lucide-react'
import { getProject, updateProject } from '@/lib/projectsStorage'
import {
 PROJECT_STATUSES,
 isProjectTemplateRef,
 isUserTemplateRef,
 type Project,
 type ProjectSection,
 type ProjectStatus,
 type ProjectTemplateId,
 type ProjectTemplateRef,
} from '@/lib/projectTypes'
import { cn } from '@/lib/utils'
import { ensureProjectSections, newSectionId } from '@/lib/documentStructure'
import { WORD_TEMPLATE_CARDS } from '@/components/WordTemplatePicker'
import {
 DocumentAnalysisPanel,
 buildDocumentAnalysisPrompt,
 type DocumentAnalysisOptionId,
 type DocumentAnalysisResult,
} from '@/components/ai/DocumentAnalysisPanel'
import { EditorAIChatPanel } from '@/components/ai/EditorAIChatPanel'
import {
 EditorChatPanelResizeHandle,
 readStoredChatPanelWidth,
} from '@/components/editor/EditorChatPanelResizeHandle'
import { CHAT_PANEL_ANIMATION_MS, useChatPanelAnimation } from '@/hooks/useChatPanelAnimation'
import { tryParseAnalysisJsonFromAi } from '@/lib/editor/analysisParse'
import { splitSectionMarkdownIntoBlocks } from '@/lib/editor/blockSplitter'
import { AUTO_SAVE_DEBOUNCE_MS, PAGE_GAP_PX } from '@/lib/editor/constants'
import {
  buildCursorSnapshotFromSelection,
  getCaretOffsetInElement,
  restoreCursorPosition,
  setCaretOffsetInElement,
} from '@/lib/editor/cursorUtils'
import type {
  ChangeHistoryEntry,
  EditorCursorSnapshot,
  EditorDocumentState,
  EditorPagedBlockMeta,
  InlineDiff,
  ReferenceItem,
  ReferenceStyle,
  SidebarTab,
  ViewMode,
} from '@/lib/editor/editorTypes'
import type { ParagraphGapSize, PaperSizeId } from '@/lib/editor/paperSizes'
import { PARAGRAPH_GAP_REM, PAPER_SIZES } from '@/lib/editor/paperSizes'
import {
  extractAiRewriteText,
  extractMarkdownFromAiResponse,
  type SelectionAssistIntent,
  selectionIntentUserCommand,
} from '@/lib/editor/aiTextHelpers'
import { htmlPreview, markdownToRichHtml, normalizeRichInputHtml, richHtmlToMarkdown } from '@/lib/editor/htmlNormalizer'
import { isTableOfContentsTitle, normalizeSectionTitle, toRoman } from '@/lib/editor/tocUtils'
import { EDITOR_NAV_ITEMS } from '@/editor/nav/navItems'
import { SIDEBAR_PANEL_SHELL, SIDEBAR_PANEL_SUBTITLE, SIDEBAR_PANEL_TITLE } from '@/editor/constants'
import { isDocumentSelectionAssistEndpointMissing, requestDocumentSelectionAssist, sendAiEditMessage } from '@/lib/projectApi'
import { useEditorAIChat } from '@/hooks/ai/useEditorAIChat'

const STATUS_LABEL: Record<ProjectStatus, string> = {
 draft: 'Borrador',
 review: 'En revisión',
 ready: 'Listo',
}

export function ProjectEditorWorkspaceCore({ projectId }: { projectId: string }) {
 const router = useRouter()
 const sectionEditorRefs = useRef<Record<string, HTMLDivElement | null>>({})
 const sectionBlockEditorRefs = useRef<Record<string, HTMLDivElement | null>>({})
 const sectionContainerRefs = useRef<Record<string, HTMLDivElement | null>>({})
 const sectionBodyCacheRef = useRef<Record<string, string>>({})
 const dirtyGenerationRef = useRef(0)
 const persistRef = useRef<() => boolean>(() => false)
 const repaginationTimeoutRef = useRef<number | null>(null)
 const selectedRangeRef = useRef<Range | null>(null)
 const selectedRangeSectionIdRef = useRef<string | null>(null)
 const selectedRangeBlockIndexRef = useRef<number | null>(null)
 const lastCursorRef = useRef<{ sectionId: string; blockIndex: number; offset: number } | null>(null)
 const activeSectionIdRef = useRef<string | null>(null)
 /** Debounced sync timers per section (`contentEditable` DOM must not reconcile from React on every keystroke). */
 const sectionSyncDebounceTimersRef = useRef<Record<string, number>>({})
 /** Tracks sections that received a silent debounced sync (needs one history entry on blur if body was already flushed). */
 const sectionPendingContentHistoryRef = useRef<Record<string, boolean>>({})
 const [loadError, setLoadError] = useState(false)
 const [project, setProject] = useState<Project | null | undefined>(undefined)
 const [name, setName] = useState('')
 const [template, setTemplate] = useState<ProjectTemplateRef>('blank')
 const [pendingTemplate, setPendingTemplate] = useState<ProjectTemplateRef>('blank')
 const [status, setStatus] = useState<ProjectStatus>('draft')
 const [sections, setSections] = useState<ProjectSection[]>([])
 const [selectedId, setSelectedId] = useState<string | null>(null)
 const [sidebarTab, setSidebarTab] = useState<SidebarTab>('home')
 const [openMenu, setOpenMenu] = useState<string | null>(null)
 const [mobileSidebar, setMobileSidebar] = useState(false)
 const [hoveredSidebarTab, setHoveredSidebarTab] = useState<SidebarTab | null>(null)
 const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
 const [dirty, setDirty] = useState(false)
 const [paperSize, setPaperSize] = useState<PaperSizeId>('carta')
 const [lineHeight, setLineHeight] = useState<'1' | '1.5' | '1.75' | '2'>('1.75')
 const [paragraphGap, setParagraphGap] = useState<ParagraphGapSize>('M')
 const [fontFamily, setFontFamily] = useState('Arial')
 const [fontSizePt, setFontSizePt] = useState(12)
 const [viewMode, setViewMode] = useState<ViewMode>('diseño')
const [focusModeEnabled, setFocusModeEnabled] = useState(false)
 const [repaginationVersion, setRepaginationVersion] = useState(0)
 const [formatState, setFormatState] = useState({
  bold: false,
  italic: false,
  underline: false,
  strikeThrough: false,
  subscript: false,
  superscript: false,
 })
 const [measuredBlockHeights, setMeasuredBlockHeights] = useState<Record<string, number>>({})
 const selectedIdRef = useRef<string | null>(null)
 const [aiChatDraft, setAiChatDraft] = useState('')
 const [editorViewportWide, setEditorViewportWide] = useState(false)
 const [chatPanelWidthPx, setChatPanelWidthPx] = useState(460)

 const navRailStepPx = editorViewportWide ? 48 : 56
 const chatDockAnimation = useChatPanelAnimation(editorViewportWide, sidebarTab === 'ai')
 /** Mientras el dock existe (entrada, abierto o salida con width→0), el lienzo sigue modo “al lado del chat”. Si usáramos solo `isAnimatingIn`, al cerrar pasaría a centrado antes de tiempo y el papel saltaba a la izquierda y luego se movía a la derecha. */
 const docAiDockExpanded =
  editorViewportWide && chatDockAnimation.mounted
 const showWideAiDock = editorViewportWide && chatDockAnimation.mounted
 const hideAsideFully = sidebarTab === 'home'
 const hideAsideOnMdUpForAiDock = editorViewportWide && sidebarTab === 'ai'
 const [selectionToolbar, setSelectionToolbar] = useState<{
  text: string
  x: number
  y: number
  sectionId: string
  blockIndex: number
 } | null>(null)
 const [inlineComposer, setInlineComposer] = useState<{
  x: number
  y: number
  sectionId: string
  blockIndex: number
  mode: 'inline' | 'selection'
 } | null>(null)
 const [inlinePrompt, setInlinePrompt] = useState('')
 const [inlineProcessing, setInlineProcessing] = useState(false)
 const [inlineDiffs, setInlineDiffs] = useState<InlineDiff[]>([])

 const saveEditorCursorSnapshot = useCallback((): EditorCursorSnapshot | null => {
  return buildCursorSnapshotFromSelection({ lastCursor: lastCursorRef.current })
 }, [])

 const restoreEditorCursorFromSnapshot = useCallback(
  (snapshot: EditorCursorSnapshot | null) => {
   restoreCursorPosition(snapshot, { readOnlyMode: viewMode === 'lectura' })
  },
  [viewMode]
 )

 const manualSaveTimersRef = useRef<{ toast?: number; success?: number }>({})
 const analysisCursorSnapRef = useRef<EditorCursorSnapshot | null>(null)
 const [manualSaveToast, setManualSaveToast] = useState<
  'hidden' | 'confirm' | 'saving_doc' | 'success'
 >('hidden')
 const [manualSaveProgressToken, setManualSaveProgressToken] = useState(0)
 const manualSaveCursorSnapRef = useRef<EditorCursorSnapshot | null>(null)

 const [ribbonAiBanner, setRibbonAiBanner] = useState<string | null>(null)
 const ribbonAiBannerTimerRef = useRef<number | null>(null)
 const [sectionHighlightId, setSectionHighlightId] = useState<string | null>(null)
 const sectionHighlightTimerRef = useRef<number | null>(null)

 const [analysisPanelMode, setAnalysisPanelMode] = useState<
  'awaiting-confirmation' | 'processing' | 'results'
 >('awaiting-confirmation')
 const [analysisSilentSaveAck, setAnalysisSilentSaveAck] = useState(false)
 const [analysisSelectedType, setAnalysisSelectedType] = useState<DocumentAnalysisOptionId>('general')
 const [analysisScopeUi, setAnalysisScopeUi] = useState<'full-document' | 'active-section'>('full-document')
 const [analysisProcessingMessage, setAnalysisProcessingMessage] = useState('Procesando secciones…')
 const [analysisProgress, setAnalysisProgress] = useState(8)
 const [analysisError, setAnalysisError] = useState<string | null>(null)
 const [analysisResult, setAnalysisResult] = useState<DocumentAnalysisResult | null>(null)
 const [analysisResultTab, setAnalysisResultTab] = useState<'coherence' | 'grammar' | 'style' | 'structure'>('coherence')

 const dismissManualSaveTimers = () => {
  if (manualSaveTimersRef.current.toast !== undefined) {
   window.clearTimeout(manualSaveTimersRef.current.toast)
   manualSaveTimersRef.current.toast = undefined
  }
  if (manualSaveTimersRef.current.success !== undefined) {
   window.clearTimeout(manualSaveTimersRef.current.success)
   manualSaveTimersRef.current.success = undefined
  }
 }

 const [changeHistory, setChangeHistory] = useState<ChangeHistoryEntry[]>([])
 const [references, setReferences] = useState<ReferenceItem[]>([])
const [referenceStyle, setReferenceStyle] = useState<ReferenceStyle>('apa7')
 const [refAuthor, setRefAuthor] = useState('')
 const [refYear, setRefYear] = useState('')
 const [refTitle, setRefTitle] = useState('')
 const [refSource, setRefSource] = useState('')
 const [refUrl, setRefUrl] = useState('')
 const [sectionBlockDrafts, setSectionBlockDrafts] = useState<Record<string, string[]>>({})

 useEffect(() => {
  setSectionBlockDrafts((prev) => {
   const next: Record<string, string[]> = {}
   for (const section of sections) {
    const parsed = splitSectionMarkdownIntoBlocks(section.body)
    const existing = prev[section.id]
    if (existing && existing.join('\n\n') === parsed.join('\n\n')) {
     next[section.id] = existing
    } else {
     next[section.id] = parsed
    }
   }
   const prevKeys = Object.keys(prev)
   const nextKeys = Object.keys(next)
   if (prevKeys.length === nextKeys.length && nextKeys.every((k) => (prev[k] ?? []).join('\n\n') === (next[k] ?? []).join('\n\n'))) {
    return prev
   }
   return next
  })
 }, [sections])

 useEffect(() => {
  selectedIdRef.current = selectedId
 }, [selectedId])

 useEffect(() => {
  if (typeof window === 'undefined') return
  const mq = window.matchMedia('(min-width: 1100px)')
  const sync = () => setEditorViewportWide(mq.matches)
  sync()
  mq.addEventListener('change', sync)
  return () => mq.removeEventListener('change', sync)
 }, [])

 useEffect(() => {
  setChatPanelWidthPx(readStoredChatPanelWidth(460))
 }, [])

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

 const buildIeeeReference = useCallback((r: ReferenceItem, index: number) => {
  const author = r.author.trim() || 'Autor'
  const title = r.title.trim() || 'Título'
  const source = r.source.trim() || 'Fuente'
  const year = r.year.trim() || 's. f.'
  const url = r.url?.trim()
  return `[${index + 1}] ${author}, "${title}," ${source}, ${year}.${url ? ` ${url}` : ''}`
 }, [])

 const formatReference = useCallback(
  (r: ReferenceItem, index: number) =>
    referenceStyle === 'ieee'
      ? buildIeeeReference(r, index)
      : buildApaReference(r),
  [buildApaReference, buildIeeeReference, referenceStyle]
 )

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
   const subsubBySub: Record<number, number> = {}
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

const markDirty = useCallback(() => {
 dirtyGenerationRef.current += 1
 setDirty(true)
}, [])

const scheduleRepagination = useCallback((trigger: 'content' | 'style' | 'paperSize') => {
 if (repaginationTimeoutRef.current) {
  window.clearTimeout(repaginationTimeoutRef.current)
  repaginationTimeoutRef.current = null
 }
 if (trigger === 'paperSize') {
  setRepaginationVersion((v) => v + 1)
  return
 }
 const delay = trigger === 'style' ? 150 : 400
 repaginationTimeoutRef.current = window.setTimeout(() => {
  setRepaginationVersion((v) => v + 1)
  repaginationTimeoutRef.current = null
 }, delay)
}, [])

useEffect(() => {
 const syncTimers = sectionSyncDebounceTimersRef
 return () => {
  if (repaginationTimeoutRef.current) window.clearTimeout(repaginationTimeoutRef.current)
  const pendingBySection = syncTimers.current
  for (const k of Object.keys(pendingBySection)) {
   window.clearTimeout(pendingBySection[k]!)
   delete pendingBySection[k]
  }
 }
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
   ...references.map((r, idx) => `- ${formatReference(r, idx)}`),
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
  if (!p || !isProjectTemplateRef(p.template)) {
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

 useEffect(() => {
  void load()
 }, [load])

useEffect(() => {
 if (!projectId) return
 const key = `wordy-editor-state:${projectId}`
 try {
  const raw = localStorage.getItem(key)
  if (!raw) return
  const parsed = JSON.parse(raw) as Partial<EditorDocumentState>
  if (parsed.paperSize && parsed.paperSize in PAPER_SIZES) setPaperSize(parsed.paperSize as PaperSizeId)
  if (parsed.typography?.fontFamily) setFontFamily(parsed.typography.fontFamily)
  if (typeof parsed.typography?.fontSize === 'number' && parsed.typography.fontSize >= 8) {
   setFontSizePt(parsed.typography.fontSize)
  }
  if (typeof parsed.typography?.lineHeight === 'number') {
   const next = String(parsed.typography.lineHeight) as '1' | '1.5' | '1.75' | '2'
   if (['1', '1.5', '1.75', '2'].includes(next)) setLineHeight(next)
  }
  if (parsed.typography?.paragraphGap && parsed.typography.paragraphGap in PARAGRAPH_GAP_REM) {
   setParagraphGap(parsed.typography.paragraphGap as ParagraphGapSize)
  }
  if (parsed.viewMode && ['borrador', 'diseño', 'lectura'].includes(parsed.viewMode)) {
   setViewMode(parsed.viewMode as ViewMode)
  }
 } catch {
  // ignore malformed local state
 }
}, [projectId])

useEffect(() => {
 if (!projectId) return
 const key = `wordy-editor-state:${projectId}`
 const payload: EditorDocumentState = {
  paperSize,
  typography: {
   fontFamily,
   fontSize: fontSizePt,
   lineHeight: Number.parseFloat(lineHeight),
   paragraphGap,
  },
  viewMode,
 }
 localStorage.setItem(key, JSON.stringify(payload))
}, [projectId, paperSize, fontFamily, fontSizePt, lineHeight, paragraphGap, viewMode])

 const selected = useMemo(
  () => sections.find((s) => s.id === selectedId) ?? sections[0] ?? null,
  [sections, selectedId]
 )

 const structurePreview = useMemo(() => {
  if (isUserTemplateRef(template)) {
   return 'Plantilla personalizada guardada (estructura definida por ti).'
  }
  const t = WORD_TEMPLATE_CARDS.find((c) => c.id === template)
  return t?.structure ?? ''
 }, [template])
const pageSize = PAPER_SIZES[paperSize]
const pageWidthPx = pageSize.pageWidthPx
const pageHeightPx = pageSize.pageHeightPx
const pageContentHeightPx = pageHeightPx - pageSize.marginTop - pageSize.marginBottom
const sectionIndexById = useMemo(() => {
 const map = new Map<string, number>()
 sections.forEach((section, index) => map.set(section.id, index))
 return map
}, [sections])
type BlockItem = EditorPagedBlockMeta
const editorBlocks = useMemo(() => {
 const allBlocks: BlockItem[] = []
 for (const section of sections) {
  const blocks = sectionBlockDrafts[section.id] ?? splitSectionMarkdownIntoBlocks(section.body)
  blocks.forEach((block, blockIndex) => {
   allBlocks.push({
    virtualKey: `${section.id}__${blockIndex}`,
    sectionId: section.id,
    sectionTitle: section.title,
    sectionIndex: sectionIndexById.get(section.id) ?? 0,
    blockIndex,
    sourceBlockIndex: blockIndex,
    partIndex: 0,
    blockText: block,
    isFirstBlock: blockIndex === 0,
   })
  })
 }
 return allBlocks
}, [sections, sectionBlockDrafts, sectionIndexById])

useEffect(() => {
 if (!editorBlocks.length) {
  setMeasuredBlockHeights({})
  return
 }
 const pageContentWidthPx = pageWidthPx - pageSize.marginLeft - pageSize.marginRight
 const host = document.createElement('div')
 host.style.position = 'fixed'
 host.style.left = '-9999px'
 host.style.top = '0'
 host.style.visibility = 'hidden'
 host.style.pointerEvents = 'none'
 host.style.width = `${pageContentWidthPx}px`
 host.style.fontFamily = fontFamily
 host.style.fontSize = `${fontSizePt}pt`
 host.style.lineHeight = lineHeight
 host.style.setProperty('--wordy-paragraph-gap', `${PARAGRAPH_GAP_REM[paragraphGap]}rem`)
 document.body.appendChild(host)
 const next: Record<string, number> = {}
 let cancelled = false
 const chunkSize = 20
 let offset = 0
 const measureChunk = () => {
  if (cancelled) return
  const slice = editorBlocks.slice(offset, offset + chunkSize)
  for (const block of slice) {
   const key = `${block.sectionId}__${block.blockIndex}`
   const wrapper = document.createElement('div')
   wrapper.style.fontFamily = fontFamily
   wrapper.style.fontSize = `${fontSizePt}pt`
   wrapper.style.lineHeight = lineHeight
   wrapper.style.marginBottom = '1rem'
   wrapper.innerHTML = markdownToRichHtml(block.blockText)
   host.appendChild(wrapper)
   const measured = Math.max(block.isFirstBlock ? 150 : 110, Math.ceil(wrapper.offsetHeight + (block.isFirstBlock ? 56 : 0)))
   next[key] = measured
   host.removeChild(wrapper)
  }
  offset += chunkSize
  if (offset < editorBlocks.length) {
   window.requestAnimationFrame(measureChunk)
   return
  }
  setMeasuredBlockHeights((prev) => {
   const prevKeys = Object.keys(prev)
   const nextKeys = Object.keys(next)
   if (prevKeys.length === nextKeys.length && nextKeys.every((k) => prev[k] === next[k])) return prev
   return next
  })
 }
 window.requestAnimationFrame(measureChunk)
 return () => {
  cancelled = true
  host.remove()
 }
}, [editorBlocks, pageWidthPx, pageSize.marginLeft, pageSize.marginRight, fontFamily, fontSizePt, lineHeight, paragraphGap, repaginationVersion])

const pagedSectionBlocks = useMemo(() => {
 if (!editorBlocks.length) return [[]] as BlockItem[][]
 const expandedBlocks: BlockItem[] = []
 for (const block of editorBlocks) {
  const key = `${block.sectionId}__${block.blockIndex}`
  const blockHeight = measuredBlockHeights[key] ?? Math.max(block.isFirstBlock ? 150 : 110, Math.ceil(block.blockText.length / 80) * 20)
  if (blockHeight <= pageContentHeightPx) {
   expandedBlocks.push(block)
   continue
  }
  const sentences = block.blockText
   .split(/(?<=[\.\!\?])\s+/)
   .map((chunk) => chunk.trim())
   .filter(Boolean)
  const targetParts = Math.max(2, Math.ceil(blockHeight / pageContentHeightPx))
  const chunkSize = Math.max(1, Math.ceil(sentences.length / targetParts))
  if (!sentences.length) {
   expandedBlocks.push(block)
   continue
  }
  for (let partIndex = 0; partIndex < targetParts; partIndex += 1) {
   const partSentences = sentences.slice(partIndex * chunkSize, (partIndex + 1) * chunkSize)
   if (!partSentences.length) continue
   expandedBlocks.push({
    ...block,
    virtualKey: `${block.sectionId}__${block.blockIndex}__part${partIndex}`,
    partIndex,
    sourceBlockIndex: block.blockIndex,
    blockText: partSentences.join(' '),
    isFirstBlock: block.isFirstBlock && partIndex === 0,
   })
  }
 }
 const pages: BlockItem[][] = [[]]
 let usedHeight = 0
 for (const block of expandedBlocks) {
  const currentPage = pages[pages.length - 1]
  const key = `${block.sectionId}__${block.sourceBlockIndex}`
  const measuredOriginal = measuredBlockHeights[key]
  const blockHeight =
   block.partIndex > 0
    ? Math.max(110, Math.ceil(block.blockText.length / 80) * 20)
    : measuredOriginal ?? Math.max(block.isFirstBlock ? 150 : 110, Math.ceil(block.blockText.length / 80) * 20)
  if (currentPage.length > 0 && usedHeight + blockHeight > pageContentHeightPx) {
   pages.push([block])
   usedHeight = blockHeight
   continue
  }
  currentPage.push(block)
  usedHeight += blockHeight
 }
 return pages
}, [editorBlocks, measuredBlockHeights, pageContentHeightPx])
const renderedPageCount = Math.max(1, pagedSectionBlocks.length)
const pageCanvasMinHeight =
 Math.max(1, renderedPageCount) * pageHeightPx + Math.max(0, renderedPageCount - 1) * PAGE_GAP_PX

 /** Firma estable (string) para re-ejecutar el caret tras repaginar sin deps de tamaño inconsistente durante HMR. */
 const caretLayoutSig = useMemo(
  () =>
   `${repaginationVersion}|${pagedSectionBlocks.map((pg) => pg.map((b) => b.virtualKey).join('|')).join('¶')}`,
  [repaginationVersion, pagedSectionBlocks]
 )

 useEffect(() => {
  const saved = lastCursorRef.current
  if (!saved) return
  const key = `${saved.sectionId}__${saved.blockIndex}`
  const el = sectionBlockEditorRefs.current[key]
  if (!el) return
  const raf = window.requestAnimationFrame(() => {
   setCaretOffsetInElement(el, saved.offset)
  })
  return () => window.cancelAnimationFrame(raf)
 }, [caretLayoutSig])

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

 /**
  * Une fragmentos del mismo bloque lógico repartidos en varias páginas (`virtualKey` …__partN).
  */
 const mergeMarkdownFromBlockEditors = useCallback(
  (sectionId: string, blockIndex: number, fallbackBlock: string): string => {
   const refs = sectionBlockEditorRefs.current
   const prefix = `${sectionId}__${blockIndex}`
   const keys = Object.keys(refs).filter((k) => k === prefix || k.startsWith(`${prefix}__part`))
   if (keys.length === 0) return fallbackBlock
   keys.sort((a, b) => {
    const ma = a.match(/__part(\d+)$/)
    const mb = b.match(/__part(\d+)$/)
    if (ma && mb) return Number(ma[1]) - Number(mb[1])
    if (!ma && mb) return -1
    if (ma && !mb) return 1
    return a.localeCompare(b)
   })
   const parts: string[] = []
   for (const k of keys) {
    const editor = refs[k]
    if (!editor) continue
    const normalized = normalizeRichInputHtml(editor.innerHTML)
    const typingHere = document.activeElement === editor
    if (!typingHere && normalized !== editor.innerHTML) {
     editor.innerHTML = normalized
    }
    const htmlForMarkdown = typingHere ? editor.innerHTML : normalized
    parts.push(richHtmlToMarkdown(htmlForMarkdown))
   }
   return parts.length ? parts.join(' ') : fallbackBlock
  },
  []
 )

 /**
  * Merges `contentEditable` nodes for a section into markdown state.
  * While the user is actively typing in a block, normalization must NOT replace `innerHTML` or the caret jumps.
  * Debounced input sync uses `silentHistory` so undo history stays on blur/exec, not each debounce tick.
  */
 const syncSectionEditorToState = (
  sectionId: string,
  opts?: {
   silentHistory?: boolean
   /** When true (blur), flush a single history entry after debounced edits that matched `sec.body`. */
   commitTypingHistory?: boolean
  }
 ) => {
  const sec = sections.find((s) => s.id === sectionId)
  if (!sec) return
  const blocks = sectionBlockDrafts[sectionId] ?? splitSectionMarkdownIntoBlocks(sec.body)
  const nextBlocks = blocks.map((fallbackBlock, blockIndex) =>
   mergeMarkdownFromBlockEditors(sectionId, blockIndex, fallbackBlock)
  )
  const nextBody = nextBlocks.map((chunk) => chunk.trim()).filter(Boolean).join('\n\n')
  if (nextBody === sec.body) {
   if (
    opts?.commitTypingHistory &&
    sectionPendingContentHistoryRef.current[sectionId]
   ) {
    sectionPendingContentHistoryRef.current[sectionId] = false
    pushHistory(`Se editó el contenido de "${sec.title}".`)
   }
   return
  }
  setSectionBlockDrafts((prev) => ({ ...prev, [sectionId]: nextBlocks.length ? nextBlocks : [''] }))
  sectionBodyCacheRef.current[sectionId] = nextBody
  updateSection(sectionId, { body: nextBody })
  if (opts?.silentHistory) {
   sectionPendingContentHistoryRef.current[sectionId] = true
  } else {
   sectionPendingContentHistoryRef.current[sectionId] = false
   pushHistory(`Se editó el contenido de "${sec.title}".`)
  }
 }

 const flushSectionContentSyncDebounced = (sectionId: string) => {
  const t = sectionSyncDebounceTimersRef.current[sectionId]
  if (!t) return
  window.clearTimeout(t)
  delete sectionSyncDebounceTimersRef.current[sectionId]
 }

 const queueSectionContentSyncDebounced = (sectionId: string) => {
  flushSectionContentSyncDebounced(sectionId)
  sectionSyncDebounceTimersRef.current[sectionId] = window.setTimeout(() => {
   delete sectionSyncDebounceTimersRef.current[sectionId]
   syncSectionEditorToState(sectionId, { silentHistory: true })
  }, 400)
 }

const applyInlineDiffPreview = useCallback(
 (input: { sectionId: string; blockIndex: number; proposedText: string; kind?: 'replace' | 'insert' }): string | undefined => {
  const section = sections.find((s) => s.id === input.sectionId)
  if (!section) return undefined
  const currentBlocks = sectionBlockDrafts[input.sectionId] ?? splitSectionMarkdownIntoBlocks(section.body)
  const originalText = currentBlocks[input.blockIndex] ?? ''
  const id = `diff_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  let added = false
  setInlineDiffs((prev) => {
   if (prev.length >= 10) return prev
   added = true
   return [
    ...prev,
    {
     id,
     sectionId: input.sectionId,
     blockIndex: input.blockIndex,
     originalText,
     proposedText: input.proposedText.trim(),
     kind: input.kind ?? 'replace',
     status: 'pending',
    },
   ]
  })
  return added ? id : undefined
 },
 [sections, sectionBlockDrafts]
)

const acceptInlineDiff = useCallback(
 (diffId: string) => {
  const diff = inlineDiffs.find((item) => item.id === diffId)
  if (!diff) return
  const section = sections.find((s) => s.id === diff.sectionId)
  if (!section) return
  const blocks = [...(sectionBlockDrafts[diff.sectionId] ?? splitSectionMarkdownIntoBlocks(section.body))]
  if (diff.kind === 'insert') {
   blocks.splice(diff.blockIndex + 1, 0, diff.proposedText)
  } else {
   blocks[diff.blockIndex] = diff.proposedText
  }
  const nextBody = blocks.map((chunk) => chunk.trim()).filter(Boolean).join('\n\n')
  setSectionBlockDrafts((prev) => ({ ...prev, [diff.sectionId]: blocks }))
  updateSection(diff.sectionId, { body: nextBody })
  setInlineDiffs((prev) => prev.filter((item) => item.id !== diffId))
  pushHistory('Aceptaste un cambio inline de IA.')
 },
 [inlineDiffs, sections, sectionBlockDrafts]
)

const rejectInlineDiff = useCallback((diffId: string) => {
 setInlineDiffs((prev) => prev.filter((item) => item.id !== diffId))
}, [])

 const resolveRibbonExecEditor = (): HTMLElement | null => {
  const ae = document.activeElement
  if (ae instanceof HTMLElement && ae.getAttribute('data-section-editor') === 'true') {
   return ae
  }
  const sid = activeSectionIdRef.current ?? selectedId ?? sections[0]?.id ?? null
  if (!sid) return null
  const cur = lastCursorRef.current
  const bi = cur?.sectionId === sid ? cur.blockIndex : 0
  const primaryKey = `${sid}__${bi}`
  if (sectionBlockEditorRefs.current[primaryKey]) {
   return sectionBlockEditorRefs.current[primaryKey]
  }
  const partKeys = Object.keys(sectionBlockEditorRefs.current)
   .filter((k) => k.startsWith(`${primaryKey}__part`))
   .sort((a, b) => {
    const ma = a.match(/__part(\d+)$/)
    const mb = b.match(/__part(\d+)$/)
    return Number(ma?.[1] ?? 0) - Number(mb?.[1] ?? 0)
   })
  for (const pk of partKeys) {
   const el = sectionBlockEditorRefs.current[pk]
   if (el) return el
  }
  return sectionEditorRefs.current[sid] ?? null
 }

 const exec = (command: string, value?: string, repaginate: 'none' | 'content' | 'style' | 'paperSize' = 'none') => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  const activeId = editor.getAttribute('data-section-id')
  if (!activeId) return
  editor.focus()
  document.execCommand(command, false, value)
  syncSectionEditorToState(activeId)
  if (repaginate !== 'none') scheduleRepagination(repaginate)
 }

 const insertFormat = (command: 'bold' | 'italic' | 'underline' | 'strikeThrough' | 'subscript' | 'superscript') => {
  exec(command)
 }

 const insertHeading = () => exec('formatBlock', 'h2')
 const insertList = (ordered: boolean) => exec(ordered ? 'insertOrderedList' : 'insertUnorderedList', undefined, 'content')
 const applyFontName = (name: string) => {
  setFontFamily(name)
  exec('fontName', name, 'style')
 }
 const applyFontSize = (size: string) => {
  const map: Record<string, number> = { '1': 8, '2': 10, '3': 12, '4': 14, '5': 18, '6': 24, '7': 32 }
  const nextPt = map[size] ?? 12
  setFontSizePt(nextPt)
  exec('fontSize', size, 'style')
 }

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
  const nextBody = selected.body.trim() ? `${prefix}\n${selected.body}` : prefix
  updateSection(selected.id, { body: nextBody })
  const editor = sectionBlockEditorRefs.current[`${selected.id}__0`] ?? sectionEditorRefs.current[selected.id]
  if (editor) {
   editor.innerHTML = markdownToRichHtml(nextBody)
  }
  pushHistory('Se aplicó estructura base APA en el apartado activo.')
 }

 const syncAllEditorsToSections = useCallback((): ProjectSection[] => {
  return sections.map((section) => {
   const blocks = sectionBlockDrafts[section.id] ?? splitSectionMarkdownIntoBlocks(section.body)
   const mergedBlocks = blocks.map((fallbackBlock, blockIndex) =>
    mergeMarkdownFromBlockEditors(section.id, blockIndex, fallbackBlock)
   )
   const body = mergedBlocks.map((chunk) => chunk.trim()).filter(Boolean).join('\n\n')
   return body === section.body ? section : { ...section, body }
  })
 }, [sections, sectionBlockDrafts, mergeMarkdownFromBlockEditors])

 const persistToStorage = useCallback(
  async (
   sectionsOverride?: ProjectSection[],
   opts?: { silent?: boolean; reconcileSections?: boolean }
  ): Promise<boolean> => {
   if (!projectId) return false
   const n = name.trim()
   const sectionsToSave = sectionsOverride ?? sections
   if (n.length < 3 || !sectionsToSave.length) return false
   const genAtStart = dirtyGenerationRef.current
   const silent = !!opts?.silent
   if (!silent) setSaveState('saving')
   const updated = await updateProject(projectId, {
    name: n,
    template,
    status,
    sections: sectionsToSave,
   })
   if (!updated) {
    if (!silent) setSaveState('error')
    return false
   }
   setProject(updated)
   /**
    * Evita reconciliar `sections` en cada auto-save: eso reinstala HTML/refs de contentEditable
    * y puede romper selección/caret/formato mientras se escribe.
    */
   if (opts?.reconcileSections) {
    setSections(ensureProjectSections(updated))
   }
   if (dirtyGenerationRef.current === genAtStart) {
    setDirty(false)
   }
   if (!silent) {
    setSaveState('saved')
    window.setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 2200)
   }
   return true
  },
  [projectId, name, template, status, sections]
 )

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

 const analysisRunAbortRef = useRef(false)

 const buildAnalysisDocumentJson = useCallback((): string => {
  const wc = (t: string) => (t.trim() ? t.trim().split(/\s+/).filter(Boolean).length : 0)
  const activeSid = selectedId ?? activeSectionIdRef.current ?? ''
  let scopeSecs =
   analysisScopeUi === 'full-document'
    ? sections
    : sections.filter((s) => s.id === activeSid)
  if (analysisScopeUi === 'active-section' && scopeSecs.length === 0) {
   scopeSecs = sections
  }
  const secs = scopeSecs.map((s) => ({
   id: s.id,
   title: s.title,
   content: s.body,
   wordCount: wc(s.body),
  }))
  const totalWords = secs.reduce((a, x) => a + x.wordCount, 0)
  const paperLabel = paperSize === 'oficio' ? ('oficio' as const) : ('carta' as const)
  return JSON.stringify({
   trigger: 'manual-cmd-shift-a',
   analysisType: analysisSelectedType,
   scope: analysisScopeUi === 'full-document' ? 'full-document' : 'active-section',
   document: {
    title: name.trim(),
    sections: secs,
    paperSize: paperLabel,
    totalWords,
    totalPages: renderedPageCount,
   },
  })
 }, [
  analysisScopeUi,
  analysisSelectedType,
  sections,
  selectedId,
  name,
  paperSize,
  renderedPageCount,
 ])

 const persistAnalysisPrep = useCallback(async () => {
  setAnalysisSilentSaveAck(false)
  const synced = syncAllEditorsToSections()
  setSections(synced)
  const ok = await persistToStorage(synced, { silent: true })
  if (analysisRunAbortRef.current) return
  setAnalysisSilentSaveAck(ok)
  if (!ok) {
   setAnalysisError(
    'No se pudo guardar el documento. Revisa conexión o que el título tenga al menos 3 caracteres.'
   )
  }
 }, [persistToStorage, syncAllEditorsToSections])

 const activateDocumentAnalysisShortcut = useCallback(async () => {
  if (!projectId || sidebarTab === 'analysis') return
  analysisRunAbortRef.current = false
  analysisCursorSnapRef.current = saveEditorCursorSnapshot()
  setSidebarTab('analysis')
  setMobileSidebar(true)
  setAnalysisPanelMode('awaiting-confirmation')
  setAnalysisError(null)
  setAnalysisResult(null)
  setAnalysisSilentSaveAck(false)
  setAnalysisProgress(8)
  setAnalysisProcessingMessage('Guardando en segundo plano…')
  await persistAnalysisPrep()
 }, [
  projectId,
  sidebarTab,
  persistAnalysisPrep,
  saveEditorCursorSnapshot,
 ])

 const closeDocumentAnalysisPanel = useCallback(() => {
  analysisRunAbortRef.current = true
  setSidebarTab('home')
  setMobileSidebar(false)
  setAnalysisPanelMode('awaiting-confirmation')
  setAnalysisProcessingMessage('Procesando secciones…')
  restoreEditorCursorFromSnapshot(analysisCursorSnapRef.current)
  analysisCursorSnapRef.current = null
 }, [restoreEditorCursorFromSnapshot])

 const goToAnalysisSectionInDocument = useCallback(
  (sectionId: string) => {
   closeDocumentAnalysisPanel()
   setSelectedId(sectionId)
   activeSectionIdRef.current = sectionId
   window.requestAnimationFrame(() => {
    const wrap = sectionContainerRefs.current[sectionId]
    wrap?.scrollIntoView({ behavior: 'smooth', block: 'center' })
   })
   if (sectionHighlightTimerRef.current) window.clearTimeout(sectionHighlightTimerRef.current)
   setSectionHighlightId(sectionId)
   sectionHighlightTimerRef.current = window.setTimeout(() => {
    setSectionHighlightId(null)
    sectionHighlightTimerRef.current = null
   }, 2400)
  },
  [closeDocumentAnalysisPanel]
 )

 const openAiChatSidebar = useCallback(() => {
  setSidebarTab('ai')
  setMobileSidebar(true)
  setSelectionToolbar(null)
 }, [])

 const aiEditorChat = useEditorAIChat({
  projectId,
  sections,
  sectionBlockDrafts,
  documentName: name,
  paperSize,
  selectedIdRef,
  selectedRangeSectionIdRef,
  selectedRangeBlockIndexRef,
  activeSectionIdRef,
  inlineDiffs,
  applyInlineDiffPreview,
  acceptInlineDiff,
  rejectInlineDiff,
  pushHistory,
  onOpenChatTab: openAiChatSidebar,
  onRevealSection: goToAnalysisSectionInDocument,
 })

 const applyFirstAnalysisSuggestionBatch = useCallback(() => {
  if (!analysisResult) return
  let applied = false
  outer: for (const sec of analysisResult.sections) {
   for (const issue of sec.issues) {
    const prop = issue.suggestedText?.trim()
    if (!prop) continue
    const section = sections.find((s) => s.id === sec.sectionId)
    if (!section) continue
    const blocks =
     sectionBlockDrafts[sec.sectionId] ?? splitSectionMarkdownIntoBlocks(section.body)
    let blockIndex = blocks.findIndex(
     (chunk) =>
      issue.originalText && chunk.includes(issue.originalText.trim())
    )
    if (blockIndex < 0) blockIndex = 0
    applyInlineDiffPreview({
     sectionId: sec.sectionId,
     blockIndex,
     proposedText: prop,
     kind: 'replace',
    })
    applied = true
    break outer
   }
  }
  if (applied) {
   pushHistory('Se generó un diff desde sugerencias de análisis (revisa antes de aplicar más).')
  } else {
   alert(
    'No se encontraron sugerencias con texto aplicable automáticamente. Revisa cada ítem desde el resultado.'
   )
  }
 }, [analysisResult, sections, sectionBlockDrafts, applyInlineDiffPreview, pushHistory])

 const runDocumentAnalysisExecute = useCallback(async () => {
  if (!projectId) return
  analysisRunAbortRef.current = false
  setAnalysisError(null)
  setAnalysisProgress(14)
  setAnalysisPanelMode('processing')
  setAnalysisProcessingMessage('Procesando secciones…')

  let tick: number | null = null

  tick = window.setInterval(() => {
   setAnalysisProgress((p) => (p >= 92 ? p : Math.min(p + 5 + Math.round(Math.random() * 6), 92)))
  }, 420)

  try {
   const synced = syncAllEditorsToSections()
   setSections(synced)
   const payload = buildAnalysisDocumentJson()
   const prompt = buildDocumentAnalysisPrompt(analysisSelectedType, analysisScopeUi, payload)
   const msg = await sendAiEditMessage({ projectId, prompt, timeoutMs: 280_000 })
   if (analysisRunAbortRef.current) return

   const raw = msg.response ?? ''
   const parsed = tryParseAnalysisJsonFromAi(raw)
   if (!parsed) {
    setAnalysisError(
     raw.trim()
      ? 'La IA no devolvió JSON válido. Prueba otro alcance o en unos segundos.'
      : 'Respuesta vacía del proveedor de IA.'
    )
    setAnalysisPanelMode('awaiting-confirmation')
    setAnalysisProgress(14)
    return
   }

   setAnalysisResult(parsed)
   setAnalysisProgress(100)
   setAnalysisPanelMode('results')
   pushHistory(`Análisis de documento listo (${analysisSelectedType}).`)

   if (ribbonAiBannerTimerRef.current) window.clearTimeout(ribbonAiBannerTimerRef.current)
   setRibbonAiBanner('Análisis listo · pestaña lateral «Análisis» ✦')
   ribbonAiBannerTimerRef.current = window.setTimeout(() => {
    setRibbonAiBanner(null)
    ribbonAiBannerTimerRef.current = null
   }, 6000)
  } catch (err) {
   if (analysisRunAbortRef.current) return
   setAnalysisPanelMode('awaiting-confirmation')
   setAnalysisProgress(14)
   setAnalysisError(
    err instanceof Error ? err.message : 'No se pudo completar el análisis. Intenta de nuevo.'
   )
  } finally {
   if (tick !== null) window.clearInterval(tick)
  }
 }, [
  projectId,
  analysisSelectedType,
  analysisScopeUi,
  syncAllEditorsToSections,
  buildAnalysisDocumentJson,
  pushHistory,
 ])

 const openManualSaveConfirmation = useCallback(() => {
  dismissManualSaveTimers()
  manualSaveCursorSnapRef.current = saveEditorCursorSnapshot()
  setManualSaveToast('confirm')
  setManualSaveProgressToken((k) => k + 1)
 }, [saveEditorCursorSnapshot])

 const executeManualSaveConfirmed = useCallback(async () => {
  dismissManualSaveTimers()
  setManualSaveToast('saving_doc')
  const synced = syncAllEditorsToSections()
  setSections(synced)
  const ok = await persistToStorage(synced)
  if (!ok) {
   setManualSaveToast('hidden')
   restoreEditorCursorFromSnapshot(manualSaveCursorSnapRef.current)
   manualSaveCursorSnapRef.current = null
   return
  }
  manualSaveCursorSnapRef.current = null
  setManualSaveToast('success')
  manualSaveTimersRef.current.success = window.setTimeout(() => {
   setManualSaveToast('hidden')
   manualSaveTimersRef.current.success = undefined
  }, 2000)
 }, [persistToStorage, restoreEditorCursorFromSnapshot, syncAllEditorsToSections])

 const cancelManualSaveConfirmation = useCallback(() => {
  dismissManualSaveTimers()
  setManualSaveToast('hidden')
  restoreEditorCursorFromSnapshot(manualSaveCursorSnapRef.current)
  manualSaveCursorSnapRef.current = null
 }, [restoreEditorCursorFromSnapshot])

 useEffect(() => {
  if (manualSaveToast !== 'confirm') return
  dismissManualSaveTimers()
  manualSaveTimersRef.current.toast = window.setTimeout(() => {
   setManualSaveToast('hidden')
   restoreEditorCursorFromSnapshot(manualSaveCursorSnapRef.current)
   manualSaveCursorSnapRef.current = null
   manualSaveTimersRef.current.toast = undefined
  }, 8000)
  return () => {
   if (manualSaveTimersRef.current.toast !== undefined) {
    window.clearTimeout(manualSaveTimersRef.current.toast)
    manualSaveTimersRef.current.toast = undefined
   }
  }
 }, [manualSaveToast, manualSaveProgressToken, restoreEditorCursorFromSnapshot])

 useEffect(() => {
  if (!dirty) return
  if (!projectId || name.trim().length < 3 || !sections.length) return
  const t = window.setTimeout(() => {
  /** Auto-save silencioso: sin toast visible ni reconciliación de secciones. */
  void persistToStorage(undefined, { silent: true })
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
  void persistToStorage(undefined, { silent: true })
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
  if (!selection || selection.rangeCount === 0) {
   setSelectionToolbar(null)
   selectedRangeRef.current = null
   selectedRangeBlockIndexRef.current = null
   return
  }
  if (selection.isCollapsed) {
   const range = selection.getRangeAt(0)
   const container = range.commonAncestorContainer
   const parent = container.nodeType === Node.TEXT_NODE ? container.parentElement : (container as Element | null)
   const editorRoot = parent?.closest('[data-section-editor="true"]') as HTMLElement | null
   const sectionId = editorRoot?.getAttribute('data-section-id')
   const blockIndex = Number.parseInt(editorRoot?.getAttribute('data-block-index') ?? '-1', 10)
   if (editorRoot && sectionId && Number.isFinite(blockIndex)) {
    lastCursorRef.current = {
     sectionId,
     blockIndex,
     offset: getCaretOffsetInElement(editorRoot),
    }
   }
   setSelectionToolbar(null)
    selectedRangeRef.current = null
   selectedRangeBlockIndexRef.current = null
    return
   }

   const selectedText = selection.toString().trim()
   if (!selectedText) {
   setSelectionToolbar(null)
    selectedRangeRef.current = null
    selectedRangeSectionIdRef.current = null
   selectedRangeBlockIndexRef.current = null
    return
   }

   const range = selection.getRangeAt(0)
   const container = range.commonAncestorContainer
   const parent = container.nodeType === Node.TEXT_NODE ? container.parentElement : (container as Element | null)
   const editorRoot = parent?.closest('[data-section-editor="true"]') as HTMLElement | null
   const sectionId = editorRoot?.getAttribute('data-section-id') ?? null
  const blockIndex = Number.parseInt(editorRoot?.getAttribute('data-block-index') ?? '-1', 10)
   if (!parent || !editorRoot || !sectionId) {
   setSelectionToolbar(null)
    selectedRangeRef.current = null
    selectedRangeSectionIdRef.current = null
   selectedRangeBlockIndexRef.current = null
    return
   }

   const rect = range.getBoundingClientRect()
   if (rect.width < 2 && rect.height < 2) {
   setSelectionToolbar(null)
    selectedRangeRef.current = null
   selectedRangeBlockIndexRef.current = null
    return
   }
   selectedRangeRef.current = range.cloneRange()
   selectedRangeSectionIdRef.current = sectionId
  selectedRangeBlockIndexRef.current = Number.isFinite(blockIndex) ? blockIndex : 0
  setFormatState({
   bold: document.queryCommandState('bold'),
   italic: document.queryCommandState('italic'),
   underline: document.queryCommandState('underline'),
   strikeThrough: document.queryCommandState('strikeThrough'),
   subscript: document.queryCommandState('subscript'),
   superscript: document.queryCommandState('superscript'),
  })
   activeSectionIdRef.current = sectionId
   setSelectedId(sectionId)
  setSelectionToolbar({
   text: selectedText,
   x: rect.left + rect.width / 2,
   y: Math.max(96, rect.top - 12),
   sectionId,
   blockIndex: Number.isFinite(blockIndex) ? blockIndex : 0,
  })
  }

 const onPointerDown = () => {
  setSelectionToolbar(null)
 }
  document.addEventListener('selectionchange', onSelectionChange)
  document.addEventListener('mousedown', onPointerDown)
  return () => {
   document.removeEventListener('selectionchange', onSelectionChange)
   document.removeEventListener('mousedown', onPointerDown)
  }
 }, [])

useEffect(() => {
 const onKeyDown = (event: KeyboardEvent) => {
  const mod = event.metaKey || event.ctrlKey
  const k = event.key
  const target = event.target as HTMLElement | null
  const inPlainFormControl =
   !!(
    (target instanceof HTMLInputElement ||
     target instanceof HTMLTextAreaElement ||
     target instanceof HTMLSelectElement) &&
    !target.closest('[data-section-editor="true"]')
   )

  if (
   manualSaveToast === 'confirm' &&
   k === 'Enter' &&
   !(event.altKey || event.shiftKey || event.repeat)
  ) {
   const ae = document.activeElement as HTMLElement | null
   const inSectionEditor = !!(ae?.closest?.('[data-section-editor="true"]'))
   const canConfirmToast = !inPlainFormControl && !inSectionEditor && !event.isComposing
   if (canConfirmToast) {
    event.preventDefault()
    event.stopPropagation()
    void executeManualSaveConfirmed()
   }
   return
  }

  if (mod && !event.shiftKey && k.toLowerCase() === 's') {
   event.preventDefault()
   event.stopPropagation()
   if (manualSaveToast === 'confirm' || manualSaveToast === 'saving_doc') return
   openManualSaveConfirmation()
   return
  }

  if (mod && event.shiftKey && k.toLowerCase() === 'a') {
   event.preventDefault()
   event.stopPropagation()
   void activateDocumentAnalysisShortcut()
   return
  }

  if (mod && k.toLowerCase() === 'k') {
   event.preventDefault()
   const range = selectedRangeRef.current
   const sectionId = selectedRangeSectionIdRef.current ?? activeSectionIdRef.current ?? sections[0]?.id
   const blockIndex = selectedRangeBlockIndexRef.current ?? 0
   if (!sectionId) return
   const rect = range?.getBoundingClientRect()
   setInlineComposer({
    x: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
    y: rect ? rect.bottom + 10 : 120,
    sectionId,
    blockIndex,
    mode: event.shiftKey ? 'selection' : 'inline',
   })
   setInlinePrompt('')
   return
  }
  if (event.key === 'Tab' && inlineDiffs.length > 0) {
   event.preventDefault()
   void acceptInlineDiff(inlineDiffs[0].id)
   return
  }
  if (event.key === 'Escape') {
   if (manualSaveToast === 'confirm') {
    event.preventDefault()
    cancelManualSaveConfirmation()
    return
   }
   if (sidebarTab === 'analysis') {
    event.preventDefault()
    closeDocumentAnalysisPanel()
    return
   }
   if (inlineComposer) {
    event.preventDefault()
    setInlineComposer(null)
    return
   }
   if (inlineDiffs.length > 0) {
    event.preventDefault()
    rejectInlineDiff(inlineDiffs[0].id)
   }
  }
 }
 document.addEventListener('keydown', onKeyDown, true)
 return () => document.removeEventListener('keydown', onKeyDown, true)
}, [
 sections,
 inlineComposer,
 inlineDiffs,
 acceptInlineDiff,
 rejectInlineDiff,
 manualSaveToast,
 sidebarTab,
 executeManualSaveConfirmed,
 openManualSaveConfirmation,
 cancelManualSaveConfirmation,
 activateDocumentAnalysisShortcut,
 closeDocumentAnalysisPanel,
])

const runInlineCommand = useCallback(
 async (
  intent: SelectionAssistIntent,
  mode: 'inline' | 'selection',
  sectionId: string,
  blockIndex: number,
  selectedText?: string
 ) => {
  if (!projectId) return
  if (intent.kind === 'custom' && !intent.instruction.trim()) return
  if (inlineDiffs.length >= 10) {
   alert('Tienes demasiados diffs pendientes. Resuelve algunos antes de continuar.')
   return
  }
  const section = sections.find((item) => item.id === sectionId)
  if (!section) return
  const blocks = sectionBlockDrafts[sectionId] ?? splitSectionMarkdownIntoBlocks(section.body)
  const blockText = blocks[blockIndex] ?? ''
  const effectiveSelection = (selectedText?.trim() || blockText).trim()
  if (!effectiveSelection) {
   alert('No hay texto para enviar a la IA.')
   return
  }
  const before = blockText.slice(0, 300)
  const after = blockText.slice(Math.max(0, blockText.length - 300))
  const userCommandLine = selectionIntentUserCommand(intent)
  const contextPrompt = [
   'Eres un asistente de escritura integrado en un editor profesional.',
   'Responde SOLO con el texto resultante, sin explicaciones ni markdown.',
   `Modo: ${mode}`,
   `Comando del usuario: ${userCommandLine}`,
   `Texto seleccionado: ${effectiveSelection}`,
   `Contexto antes (300): ${before}`,
   `Contexto después (300): ${after}`,
   `Sección activa: ${section.title}`,
   `Meta documento: title="${name}", secciones=${sections.length}, paper=${paperSize}, diffsPendientes=${inlineDiffs.length}`,
  ].join('\n')
  const assistAction = intent.kind === 'quick' ? intent.action : 'custom'
  const customInstruction = intent.kind === 'custom' ? intent.instruction.trim() : undefined
  setInlineProcessing(true)
  try {
   let output = ''
   try {
    const assist = await requestDocumentSelectionAssist({
     projectId,
     sectionId,
     blockIndex,
     selectedText: effectiveSelection,
     action: assistAction,
     ...(assistAction === 'custom' ? { customInstruction } : {}),
     context: {
      sectionTitle: section.title,
      before,
      after,
      documentName: name,
      paperSize,
     },
     timeoutMs: 120_000,
    })
    output = extractAiRewriteText(extractMarkdownFromAiResponse(assist.replacementText))
   } catch (error) {
    if (!isDocumentSelectionAssistEndpointMissing(error)) {
     throw error
    }
    const result = await sendAiEditMessage({
     projectId,
     prompt: contextPrompt,
     selectedText: effectiveSelection,
     timeoutMs: 120_000,
    })
    output = extractAiRewriteText(extractMarkdownFromAiResponse(result.response || ''))
   }
   if (!output.trim()) throw new Error('La IA no devolvió texto utilizable.')
   applyInlineDiffPreview({
    sectionId,
    blockIndex,
    proposedText: output,
    kind: mode === 'selection' ? 'replace' : 'insert',
   })
   setInlineComposer(null)
   setSelectionToolbar(null)
   setInlinePrompt('')
  } catch (error) {
   alert(error instanceof Error ? error.message : 'No se pudo generar el diff inline.')
  } finally {
   setInlineProcessing(false)
  }
 },
 [projectId, inlineDiffs.length, sections, sectionBlockDrafts, name, paperSize, applyInlineDiffPreview]
)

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

const navActiveTab = hoveredSidebarTab ?? sidebarTab
const navActiveIndex = Math.max(0, EDITOR_NAV_ITEMS.findIndex((item) => item.tab === navActiveTab))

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
<div className="grid-paper-bg flex h-screen flex-col overflow-hidden font-poppins text-[#323130]">
   {/* Barra título */}
  <header className="sticky top-0 z-40 flex h-11 shrink-0 items-center gap-2 border-b border-[#D1D1D1]/80 bg-gradient-to-r from-[#F8FAFD] via-[#F3F6FC] to-[#EDF3FB] px-2 shadow-[0_6px_24px_-18px_rgba(24,90,189,0.55)] backdrop-blur sm:h-12 sm:px-3">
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
     onChange={(e) => {
      setPaperSize(e.target.value as PaperSizeId)
      scheduleRepagination('paperSize')
     }}
     className="max-w-[7rem] rounded border border-[#D1D1D1] bg-white px-1.5 py-1 text-[11px] font-semibold sm:max-w-none sm:text-xs"
     title="Tamaño de página"
    >
     {Object.entries(PAPER_SIZES).map(([id, cfg]) => (
      <option key={id} value={id}>
       {cfg.label}
      </option>
     ))}
    </select>
   <select
    value={lineHeight}
    onChange={(e) => {
     setLineHeight(e.target.value as '1' | '1.5' | '1.75' | '2')
     scheduleRepagination('style')
    }}
    className="max-w-[7rem] rounded border border-[#D1D1D1] bg-white px-1.5 py-1 text-[11px] font-semibold sm:max-w-none sm:text-xs"
    title="Interlineado"
   >
    <option value="1">Interlineado 1.0</option>
    <option value="1.5">Interlineado 1.5</option>
    <option value="1.75">Interlineado 1.75</option>
    <option value="2">Interlineado 2.0</option>
   </select>
   <select
    value={paragraphGap}
    onChange={(e) => {
     setParagraphGap(e.target.value as ParagraphGapSize)
     scheduleRepagination('style')
    }}
    className="max-w-[7rem] rounded border border-[#D1D1D1] bg-white px-1.5 py-1 text-[11px] font-semibold sm:max-w-none sm:text-xs"
    title="Espaciado entre párrafos"
   >
    <option value="S">Espacio párrafo S</option>
    <option value="M">Espacio párrafo M</option>
    <option value="L">Espacio párrafo L</option>
    <option value="XL">Espacio párrafo XL</option>
   </select>
   <select
    value={viewMode}
    onChange={(e) => setViewMode(e.target.value as ViewMode)}
    className="max-w-[7rem] rounded border border-[#D1D1D1] bg-white px-1.5 py-1 text-[11px] font-semibold sm:max-w-none sm:text-xs"
    title="Modo de vista"
   >
    <option value="borrador">Borrador</option>
    <option value="diseño">Diseño de impresión</option>
    <option value="lectura">Lectura</option>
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
    {ribbonAiBanner && (
     <div
      className="mx-2 hidden max-w-[200px] truncate rounded-xl border border-emerald-100 bg-emerald-50/95 px-2.5 py-1 text-[10px] font-bold text-emerald-900 shadow-sm sm:inline-block sm:max-w-[min(380px,calc(100vw-560px))] sm:truncate"
      role="status"
      title={ribbonAiBanner}
     >
      {ribbonAiBanner}
     </div>
    )}
   </header>

  <AnimatePresence>
   {manualSaveToast !== 'hidden' && (
    <motion.div
     key={`${manualSaveToast}-${manualSaveProgressToken}`}
     initial={{ opacity: 0, y: -16 }}
     animate={{ opacity: 1, y: 0 }}
     exit={{ opacity: 0, y: -16 }}
     transition={{ duration: 0.22, ease: 'easeOut' }}
     className="pointer-events-none fixed right-4 top-14 z-[140] flex w-[min(22rem,calc(100vw-2rem))] flex-col items-stretch gap-2 sm:right-6 sm:top-16"
     role="region"
     aria-live="polite"
     aria-label="Confirmación de guardado manual"
    >
     <div className="pointer-events-auto relative overflow-hidden rounded-2xl border border-[#D1D1D1] bg-white/96 shadow-xl backdrop-blur-md">
      <div className="flex gap-3 px-4 pb-4 pt-3">
       <Save className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden />
       <div className="flex-1 text-sm">
        {manualSaveToast === 'confirm' && (
         <>
          <p className="font-bold text-[#323130]">¿Guardar documento ahora?</p>
          <div
           data-manual-save-toast-actions
           className="mt-3 flex flex-wrap items-center justify-between gap-2"
          >
           <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
             e.stopPropagation()
             cancelManualSaveConfirmation()
            }}
            className="rounded-xl border border-[#E7EEF5] px-3 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
           >
            Cancelar
           </button>
           <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => {
             e.preventDefault()
             void executeManualSaveConfirmed()
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#185ABD] px-3 py-1.5 text-xs font-bold text-white hover:brightness-105"
           >
            Guardar →
           </button>
          </div>
         </>
        )}
        {manualSaveToast === 'saving_doc' && (
         <>
          <p className="font-bold text-[#323130]">Guardando…</p>
          <p className="mt-2 flex items-center gap-2 text-xs text-[#64748B]">
           <Loader2 className="h-4 w-4 animate-spin" />
           Persistiendo cambios locales.
          </p>
         </>
        )}
        {manualSaveToast === 'success' && (
         <>
          <p className="flex items-center gap-2 font-bold text-emerald-800">
           <Check className="h-5 w-5 text-emerald-600" aria-hidden /> Documento guardado
          </p>
          <p className="mt-2 text-[11px] text-[#64748B]">Listo por unos instantes más.</p>
         </>
        )}
       </div>
      </div>
      {manualSaveToast === 'confirm' && (
       <motion.div
        key={`bar-${manualSaveProgressToken}`}
        className="h-1 w-full origin-left bg-emerald-500"
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: 8, ease: 'linear' }}
       />
      )}
     </div>
    </motion.div>
   )}
  </AnimatePresence>

  {/* Cinta tipo Word */}
  {viewMode !== 'lectura' && (
  <div className="sticky top-11 z-30 border-b border-[#D1D1D1] bg-[#FAFAFA] shadow-sm sm:top-12">
   <div className="px-2 py-2 sm:px-4">
    <div className="mx-auto max-w-[1600px] overflow-x-auto overflow-y-hidden pb-1 [scrollbar-color:#CBD5E1_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#CBD5E1] [&::-webkit-scrollbar-track]:bg-transparent">
     <div
      className="flex min-w-max items-start gap-2 sm:gap-3"
      onMouseDownCapture={(e) => {
       const t = e.target as HTMLElement
       if (t.closest('select')) return
       if (t.closest('button[type="button"]')) e.preventDefault()
      }}
     >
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
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-2 text-xs" onChange={(e) => applyFontName(e.target.value)} value={fontFamily}>
       <option>Arial</option><option>Times New Roman</option><option>Calibri</option><option>Georgia</option><option>Verdana</option>
      </select>
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-1 text-xs" onChange={(e) => applyFontSize(e.target.value)} value={fontSizePt <= 10 ? '2' : fontSizePt <= 12 ? '3' : fontSizePt <= 14 ? '4' : '5'}>
       <option value="2">10</option><option value="3">12</option><option value="4">14</option><option value="5">18</option>
      </select>
      <button type="button" className={ribbonBtn} title="Aumentar tamaño"><Type className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Reducir tamaño"><TextCursorInput className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Borrar formato" onClick={() => exec('removeFormat')}><Eraser className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.bold && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Negrita" onClick={() => insertFormat('bold')}><Bold className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.italic && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Cursiva" onClick={() => insertFormat('italic')}><Italic className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.underline && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Subrayado" onClick={() => insertFormat('underline')}><Underline className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.strikeThrough && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Tachado" onClick={() => insertFormat('strikeThrough')}><Strikethrough className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.subscript && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Subíndice" onClick={() => insertFormat('subscript')}><Subscript className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.superscript && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Superíndice" onClick={() => insertFormat('superscript')}><Superscript className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Color de texto"><Palette className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Resaltado"><Highlighter className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Viñetas" onClick={() => insertList(false)}><List className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Numeración" onClick={() => insertList(true)}><ListOrdered className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Multinivel"><ListChecks className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Disminuir sangría" onClick={() => exec('outdent')}><IndentDecrease className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Aumentar sangría" onClick={() => exec('indent')}><IndentIncrease className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Ordenar"><ArrowDownWideNarrow className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Marcas de formato"><Pilcrow className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Alinear izquierda" onClick={() => exec('justifyLeft')}><AlignLeft className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Centrar" onClick={() => exec('justifyCenter')}><AlignCenter className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Alinear derecha" onClick={() => exec('justifyRight')}><AlignRight className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Justificar" onClick={() => exec('justifyFull', undefined, 'style')}><AlignJustify className="h-4 w-4" /></button>
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-1 text-xs" value={lineHeight} onChange={(e) => { setLineHeight(e.target.value as '1' | '1.5' | '1.75' | '2'); scheduleRepagination('style') }}><option value="1">1.0</option><option value="1.5">1.5</option><option value="1.75">1.75</option><option value="2">2.0</option></select>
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
   </div>
  </div>
  )}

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

    {/* Franja iconos (compacta si viewport ≥1100px) */}
    <aside
     className={cn(
      'z-40 flex shrink-0 items-start justify-center overflow-visible bg-transparent py-4',
      editorViewportWide ? 'w-[52px]' : 'w-[92px]'
     )}
    >
     <nav
      className={cn('editor-navbar', editorViewportWide && 'editor-navbar--compact')}
      aria-label="Navegación del editor"
     >
      <ul className="editor-navbar__menu">
       <motion.li
        aria-hidden
        className="editor-navbar__gooey"
        animate={{ y: navActiveIndex * navRailStepPx, scale: hoveredSidebarTab ? 1.03 : 1 }}
        transition={
          hoveredSidebarTab
            ? { type: 'spring', stiffness: 520, damping: 32, mass: 0.42 }
            : { type: 'spring', stiffness: 180, damping: 28, mass: 0.75 }
        }
       />
       {EDITOR_NAV_ITEMS.map((item) => {
        const Icon = item.icon
        const isSelected = sidebarTab === item.tab
        const isVisualActive = navActiveTab === item.tab
        return (
         <li key={item.tab} className="editor-navbar__item">
          <button
           type="button"
            className={cn(
              'editor-navbar__link',
              isSelected && 'is-selected',
              isVisualActive && 'is-visual-active'
            )}
           onMouseEnter={() => setHoveredSidebarTab(item.tab)}
           onMouseLeave={() => setHoveredSidebarTab(null)}
           onFocus={() => setHoveredSidebarTab(item.tab)}
           onBlur={() => setHoveredSidebarTab(null)}
           onClick={() => {
            if (item.tab === 'analysis') {
             analysisRunAbortRef.current = false
             setSidebarTab('analysis')
             setMobileSidebar(true)
             if (analysisPanelMode !== 'processing') void persistAnalysisPrep()
             return
            }
            setSidebarTab(item.tab)
            setMobileSidebar(item.tab !== 'home')
           }}
          >
           <Icon className="h-[19px] w-[19px] transition-colors duration-200" strokeWidth={1.9} />
           <span>{item.label}</span>
          </button>
         </li>
        )
       })}
      </ul>
     </nav>
    </aside>

    {/* Dock IA (solo escritorio ancho ≥1100px): slide desde la izquierda */}
    {showWideAiDock && (
     <aside
      aria-hidden={!chatDockAnimation.isAnimatingIn}
      className="editor-chat-dock relative z-40 flex min-h-0 shrink-0 flex-col overflow-hidden border-r border-[#D1D1D1] bg-[#F9FAFB]"
      style={{
       width: chatDockAnimation.isAnimatingIn ? chatPanelWidthPx : 0,
       transitionDuration: `${CHAT_PANEL_ANIMATION_MS}ms`,
       transitionProperty: 'width',
       transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
      }}
     >
      <div
       className={cn(
        'flex h-full min-h-0 min-w-0 flex-1 flex-col border-r border-[#E8EDEF] bg-[#F9FAFB]',
        chatDockAnimation.isAnimatingIn
         ? 'translate-x-0 opacity-100'
         : 'pointer-events-none -translate-x-full opacity-0'
       )}
       style={{
        width: chatPanelWidthPx,
        transitionDuration: `${CHAT_PANEL_ANIMATION_MS}ms`,
        transitionProperty: 'transform, opacity',
        transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
       }}
      >
       <EditorAIChatPanel
        docked
        sections={sections}
        messages={aiEditorChat.messages}
        isHydrated={aiEditorChat.isHydrated}
        contextSummary={aiEditorChat.contextSummary}
        isStreaming={aiEditorChat.isStreaming}
        includedSectionIds={aiEditorChat.includedSectionIds}
        toggleSectionContext={aiEditorChat.toggleSectionContext}
        pendingDiffSectionIds={new Set(inlineDiffs.map((d) => d.sectionId))}
        draft={aiChatDraft}
        setDraft={setAiChatDraft}
        onSendMessage={(text) => void aiEditorChat.sendMessage(text)}
        onAbortStream={aiEditorChat.abortStream}
        onClearHistory={aiEditorChat.clearHistory}
        analysisShortcutLabel="Análisis HU041"
        onOpenAnalysisTab={() => {
         setSidebarTab('analysis')
         setMobileSidebar(true)
        }}
        onClosePanel={() => {
         setSidebarTab('home')
         setMobileSidebar(false)
        }}
        chatActions={{
         acceptProposal: aiEditorChat.chatActions.acceptProposal,
         rejectProposal: aiEditorChat.chatActions.rejectProposal,
         viewDiff: aiEditorChat.chatActions.viewDiff,
        }}
        sentInputHistory={aiEditorChat.sentInputHistory}
       />
      </div>
     </aside>
    )}

    {docAiDockExpanded && sidebarTab === 'ai' && (
     <EditorChatPanelResizeHandle
      currentWidth={chatPanelWidthPx}
      onWidthChange={setChatPanelWidthPx}
     />
    )}

    {/* Panel lateral (todas las pestañas salvo IA en escritorio ancho IA) */}
    <aside
     className={cn(
      'z-40 flex w-[min(100%,360px)] shrink-0 flex-col border-r border-[#D1D1D1] bg-white max-md:fixed max-md:inset-y-0 max-md:left-[92px] max-md:z-40 max-md:shadow-xl max-md:transition-transform md:relative md:translate-x-0',
      hideAsideFully && 'hidden',
      hideAsideOnMdUpForAiDock && 'flex max-md:flex md:hidden',
      mobileSidebar ? 'max-md:translate-x-0' : 'max-md:-translate-x-full'
     )}
    >
     <div
      className={cn(
       'flex-1',
       sidebarTab === 'ai' || sidebarTab === 'analysis' ? 'overflow-hidden p-0' : 'overflow-y-auto p-3 sm:p-4'
      )}
     >
      <AnimatePresence mode="wait" initial={false}>
       {sidebarTab === 'templates' && (
        <motion.div
         key="panel-templates"
         initial={{ opacity: 0, y: 14, scale: 0.985, filter: 'blur(4px)' }}
         animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
         exit={{ opacity: 0, y: -8, scale: 0.992, filter: 'blur(2px)' }}
         transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className={cn(SIDEBAR_PANEL_SHELL, 'space-y-4')}
        >
        <div>
         <p className={SIDEBAR_PANEL_TITLE}>Modo enfoque</p>
         <p className={SIDEBAR_PANEL_SUBTITLE}>
          Reemplaza Plantillas: reduce ruido visual y te deja trabajar con el apartado activo.
         </p>
        </div>
        <div className="rounded-xl border border-[#DCE3EF] bg-white/85 p-3 text-xs text-[#5F6C80] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]">
         <p className="font-semibold text-[#323130]">Qué hace al activarlo</p>
         <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>Solo renderiza el apartado seleccionado en el lienzo.</li>
          <li>Mantiene intacto tu contenido y el orden original.</li>
          <li>No altera atajos, guardado ni chat IA.</li>
         </ul>
        </div>
        <div className="flex flex-col gap-2.5">
         <button
          type="button"
          className={cn(
           'rounded-xl px-3 py-2 text-xs font-bold text-white transition-all duration-200 hover:-translate-y-0.5',
           focusModeEnabled ? 'bg-[#334155] hover:bg-[#1e293b]' : 'bg-[#185ABD] hover:bg-[#124a9c]'
          )}
          onClick={() => setFocusModeEnabled((v) => !v)}
         >
          {focusModeEnabled ? 'Desactivar modo enfoque' : 'Activar modo enfoque'}
         </button>
         <button
          type="button"
          className="rounded-xl border border-[#D1D1D1] bg-white px-3 py-2 text-xs font-semibold text-[#323130] transition hover:bg-[#F8FAFC]"
          onClick={() => {
           if (!selectedId && sections[0]) setSelectedId(sections[0].id)
           if (selectedId) sectionContainerRefs.current[selectedId]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }}
         >
          Ir al apartado activo
         </button>
         <p className="text-[10px] text-[#5F6C80]">
          Estado actual: <strong>{focusModeEnabled ? 'Enfoque activado' : 'Enfoque desactivado'}</strong>
         </p>
        </div>
        </motion.div>
       )}

       {sidebarTab === 'sections' && (
        <motion.div
         key="panel-sections"
         initial={{ opacity: 0, y: 14, scale: 0.985, filter: 'blur(4px)' }}
         animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
         exit={{ opacity: 0, y: -8, scale: 0.992, filter: 'blur(2px)' }}
         transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
         className={cn(SIDEBAR_PANEL_SHELL, 'space-y-3')}
        >
        <p className={SIDEBAR_PANEL_TITLE}>Apartados</p>
        <button
         type="button"
         onClick={addSection}
         className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 py-2 text-xs font-bold text-primary transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/10"
        >
         <Plus className="h-4 w-4" />
         Nuevo apartado
        </button>
        <button
         type="button"
         onClick={() => syncTableOfContentsSection(sections, { persistChange: true })}
         className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#D1D1D1] bg-white py-2 text-xs font-bold text-[#323130] transition hover:bg-[#F3F3F3]"
        >
         Actualizar tabla de contenido
        </button>
        <ul className="space-y-1">
         {sections.map((s, idx) => (
          <li
           key={s.id}
           className={cn(
            'rounded-xl border p-2.5 text-left transition-all duration-200 hover:-translate-y-0.5',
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
         initial={{ opacity: 0, y: 14, scale: 0.985, filter: 'blur(4px)' }}
         animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
         exit={{ opacity: 0, y: -8, scale: 0.992, filter: 'blur(2px)' }}
         transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
         className={cn(SIDEBAR_PANEL_SHELL, 'space-y-3')}
        >
         <div className="flex items-start gap-2">
          <button
           type="button"
           title="Volver al inicio"
           aria-label="Volver al inicio del panel"
           className="mt-0.5 shrink-0 rounded-lg border border-transparent p-1.5 text-[#4B5C77] transition hover:border-[#D1D7E6] hover:bg-white/70"
           onClick={() => {
            setSidebarTab('home')
            setMobileSidebar(false)
           }}
          >
           <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
           <p className={SIDEBAR_PANEL_TITLE}>
            Referencias automáticas
           </p>
           <p className={SIDEBAR_PANEL_SUBTITLE}>
            Gestiona citas y genera bloque en formato APA/IEEE dentro del documento (fallback local).
           </p>
          </div>
         </div>
         <div className="rounded-xl border border-[#DCE3EF] bg-white/85 p-2.5">
          <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.14em] text-[#4B5C77]">
           Formato de referencias
          </label>
          <select
            value={referenceStyle}
            onChange={(e) => setReferenceStyle(e.target.value as ReferenceStyle)}
            className="w-full rounded-lg border border-[#D1D1D1] bg-white px-2 py-2 text-xs text-[#323130] outline-none"
          >
            <option value="apa7">APA 7</option>
            <option value="ieee">IEEE</option>
          </select>
         </div>
         <div className="rounded-xl border border-[#DCE3EF] bg-white/85 p-2.5 space-y-2">
          <input
           value={refAuthor}
           onChange={(e) => setRefAuthor(e.target.value)}
           placeholder="Autor(es) · Ej: Pérez, J."
           className="w-full rounded-lg border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <input
           value={refYear}
           onChange={(e) => setRefYear(e.target.value)}
           placeholder="Año · Ej: 2024"
           className="w-full rounded-lg border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <input
           value={refTitle}
           onChange={(e) => setRefTitle(e.target.value)}
           placeholder="Título"
           className="w-full rounded-lg border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <input
           value={refSource}
           onChange={(e) => setRefSource(e.target.value)}
           placeholder="Fuente / Revista / Editorial"
           className="w-full rounded-lg border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <input
           value={refUrl}
           onChange={(e) => setRefUrl(e.target.value)}
           placeholder="URL (opcional)"
           className="w-full rounded-lg border border-[#D1D1D1] bg-white px-2 py-1.5 text-xs outline-none"
          />
          <button
           type="button"
           onClick={addReference}
           className="w-full rounded-xl bg-[#185ABD] px-3 py-2 text-xs font-semibold text-white hover:bg-[#124a9c]"
          >
           Agregar referencia
          </button>
         </div>
         <div className="rounded-xl border border-[#DCE3EF] bg-white/85 p-2.5">
          <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[#4B5C77]">Lista</p>
          {references.length === 0 ? (
           <p className="mt-1 text-xs text-[#605E5C]">No hay referencias cargadas todavía.</p>
          ) : (
           <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {references.map((r, idx) => (
             <li key={r.id} className="rounded-lg border border-[#E3E8F2] bg-white px-2 py-1.5 text-xs text-[#323130]">
              <p>{formatReference(r, idx)}</p>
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
           className="mt-2 w-full rounded-xl border border-[#D1D1D1] bg-white px-3 py-2 text-xs font-semibold text-[#323130] hover:bg-[#F3F3F3] disabled:opacity-50"
          >
           Insertar referencias en documento
          </button>
         </div>
        </motion.div>
       )}

       {sidebarTab === 'history' && (
        <motion.div
         key="panel-history"
         initial={{ opacity: 0, y: 14, scale: 0.985, filter: 'blur(4px)' }}
         animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
         exit={{ opacity: 0, y: -8, scale: 0.992, filter: 'blur(2px)' }}
         transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
         className={cn(SIDEBAR_PANEL_SHELL, 'space-y-3')}
        >
         <p className={SIDEBAR_PANEL_TITLE}>
          Historial de cambios
         </p>
         <p className={SIDEBAR_PANEL_SUBTITLE}>
          Aquí puedes ver versiones recientes de esta sesión de edición.
         </p>
         <div className="rounded-xl border border-[#DCE3EF] bg-white/85 p-2.5">
          {changeHistory.length === 0 ? (
           <p className="text-xs text-[#605E5C]">
            Aún no hay cambios registrados en esta sesión.
           </p>
          ) : (
           <ul className="max-h-[60vh] space-y-1.5 overflow-y-auto pr-1">
            {changeHistory.map((entry) => (
             <li key={entry.id} className="rounded-lg border border-[#E3E8F2] bg-white px-2 py-1.5 text-xs text-[#323130]">
              <p>{entry.text}</p>
              <p className="mt-0.5 text-[10px] text-[#8A8886]">{entry.createdAt}</p>
             </li>
            ))}
           </ul>
          )}
         </div>
        </motion.div>
       )}

       {sidebarTab === 'ai' && !editorViewportWide && (
        <motion.div
         key="panel-ai"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className={cn(
          'editor-ai-chat-shell flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-transparent bg-transparent p-2 shadow-none sm:p-3'
         )}
        >
         <EditorAIChatPanel
          docked={false}
          sections={sections}
          messages={aiEditorChat.messages}
          isHydrated={aiEditorChat.isHydrated}
          contextSummary={aiEditorChat.contextSummary}
          isStreaming={aiEditorChat.isStreaming}
          includedSectionIds={aiEditorChat.includedSectionIds}
          toggleSectionContext={aiEditorChat.toggleSectionContext}
          pendingDiffSectionIds={new Set(inlineDiffs.map((d) => d.sectionId))}
          draft={aiChatDraft}
          setDraft={setAiChatDraft}
          onSendMessage={(text) => void aiEditorChat.sendMessage(text)}
          onAbortStream={aiEditorChat.abortStream}
          onClearHistory={aiEditorChat.clearHistory}
          analysisShortcutLabel="Análisis HU041"
          onOpenAnalysisTab={() => {
           setSidebarTab('analysis')
           setMobileSidebar(true)
          }}
          onClosePanel={() => {
           setSidebarTab('home')
           setMobileSidebar(false)
          }}
          chatActions={{
           acceptProposal: aiEditorChat.chatActions.acceptProposal,
           rejectProposal: aiEditorChat.chatActions.rejectProposal,
           viewDiff: aiEditorChat.chatActions.viewDiff,
          }}
          sentInputHistory={aiEditorChat.sentInputHistory}
         />
        </motion.div>
       )}

       {sidebarTab === 'analysis' && (
        <motion.div
         key="panel-analysis"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="flex h-full min-h-0 flex-col overflow-hidden"
        >
         <DocumentAnalysisPanel
          layout="sidebar"
          open
          mode={analysisPanelMode}
          selectedAnalysisType={analysisSelectedType}
          onAnalysisTypeChange={setAnalysisSelectedType}
          analysisScope={analysisScopeUi}
          onAnalysisScopeChange={setAnalysisScopeUi}
          sectionLabels={sections.map((s) => ({ id: s.id, title: s.title }))}
          selectedSectionId={selectedId}
          silentSaveAck={analysisSilentSaveAck}
          processingMessage={analysisProcessingMessage}
          analysisProgress={analysisProgress}
          analysisError={analysisError}
          result={analysisResult}
          resultTab={analysisResultTab}
          onResultTabChange={setAnalysisResultTab}
          onClose={() => closeDocumentAnalysisPanel()}
          onCancel={() => closeDocumentAnalysisPanel()}
          onRun={() => void runDocumentAnalysisExecute()}
          onViewInDocument={(sid) => goToAnalysisSectionInDocument(sid)}
          onApplySuggestions={() => applyFirstAnalysisSuggestionBatch()}
         />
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

     <div
      className={cn(
       /** Columna: items-center alinea el lienzo en el eje horizontal (como Word). */
       'flex min-h-0 flex-1 flex-col overflow-x-auto overflow-y-auto bg-transparent ease-[cubic-bezier(0.4,0,0.2,1)]',
       'transition-[padding] duration-[380ms]',
       editorViewportWide &&
        cn('py-8 pb-20', docAiDockExpanded ? 'items-start pl-8 pr-6 sm:pr-8' : 'items-center px-6'),
       !editorViewportWide && 'items-start px-3 py-4 sm:px-6 sm:py-6'
      )}
      data-editor-scroll-root="true"
     >
      <div
       className={cn(
        'flex min-h-0 shrink-0 flex-col items-start',
        editorViewportWide && docAiDockExpanded && 'mr-auto'
       )}
       style={{
        width: `${pageWidthPx}px`,
        transition: `margin-left ${CHAT_PANEL_ANIMATION_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`,
       }}
      >
       <p className="mb-4 text-xs text-[#605E5C]">
        Plantilla del proyecto: <strong>{template}</strong> · {structurePreview.slice(0, 120)}
        {structurePreview.length > 120 ? '…' : ''}
       </p>
       <div className="relative" style={{ minHeight: `${pageCanvasMinHeight}px` }}>
        <div className="relative z-10 space-y-10">
         {pagedSectionBlocks.map((pageBlocks, pageIndex) => {
          const visibleBlocks =
           focusModeEnabled && selectedId ? pageBlocks.filter((b) => b.sectionId === selectedId) : pageBlocks
          if (focusModeEnabled && selectedId && visibleBlocks.length === 0) return null
          return (
          <div
           key={`page-${pageIndex}`}
           className={cn(
            'relative shrink-0 bg-white',
            viewMode === 'diseño' && 'border border-[#D1D1D1] shadow-[0_3px_10px_-8px_rgba(0,0,0,0.18)]',
            viewMode === 'borrador' && 'border border-transparent shadow-none'
           )}
           style={{ width: `${pageWidthPx}px`, minHeight: `${pageHeightPx}px` }}
          >
           <div
            className="relative"
            style={{
             minHeight: `${pageHeightPx - pageSize.marginTop - pageSize.marginBottom}px`,
             paddingTop: `${pageSize.marginTop}px`,
             paddingBottom: `${pageSize.marginBottom}px`,
             paddingLeft: `${pageSize.marginLeft}px`,
             paddingRight: `${pageSize.marginRight}px`,
            }}
           >
            {visibleBlocks.map((block) => {
             const section = sections.find((s) => s.id === block.sectionId)
             if (!section) return null
             const sectionIndex = block.sectionIndex
             const blockKey = block.virtualKey
             const sourceBlockKey = `${section.id}__${block.sourceBlockIndex}`
             const activeDiff = inlineDiffs.find(
              (diff) => diff.sectionId === section.id && diff.blockIndex === block.sourceBlockIndex
             )
             return (
              <div
               key={blockKey}
               ref={(el) => {
                if (block.isFirstBlock) {
                 sectionContainerRefs.current[section.id] = el
                }
               }}
               className={cn(
                'mb-8 scroll-mt-20 transition-shadow duration-500',
                selectedId === section.id && 'rounded-md ring-1 ring-primary/25',
                sectionHighlightId === section.id && 'rounded-md shadow-[0_0_0_4px_rgba(234,179,8,0.35)] ring-amber-400/90'
               )}
              >
               {block.isFirstBlock && (
                <>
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
                </>
               )}
               <div
                ref={(el) => {
                 sectionBlockEditorRefs.current[blockKey] = el
                 if (block.partIndex === 0) {
                  sectionBlockEditorRefs.current[sourceBlockKey] = el
                 }
                 sectionEditorRefs.current[section.id] = el
                 if (!el) return
                 const currentBlocks = sectionBlockDrafts[section.id] ?? splitSectionMarkdownIntoBlocks(section.body)
                 const targetBlock = currentBlocks[block.sourceBlockIndex] ?? block.blockText
                const targetHtml = markdownToRichHtml(targetBlock)
               const isFocused = document.activeElement === el
               if (!isFocused && el.innerHTML !== targetHtml) {
                 el.innerHTML = targetHtml
                 }
                }}
                data-section-editor="true"
                data-section-id={section.id}
                data-block-index={block.sourceBlockIndex}
                contentEditable={viewMode !== 'lectura'}
                suppressContentEditableWarning
                onFocus={() => {
                 setSelectedId(section.id)
                 activeSectionIdRef.current = section.id
                }}
                onKeyDown={(event) => {
                 const sel = window.getSelection()
                 const text = sel?.toString().trim() ?? ''
                 if (event.key === '/' && !event.shiftKey) {
                  const plain = (event.currentTarget.textContent ?? '').trim()
                  if (!plain) {
                   event.preventDefault()
                   const rect = event.currentTarget.getBoundingClientRect()
                   setInlineComposer({
                    x: rect.left + 20,
                    y: rect.top + 28,
                    sectionId: section.id,
                    blockIndex: block.sourceBlockIndex,
                    mode: 'inline',
                   })
                   setInlinePrompt('')
                  }
                 }
                 if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
                  event.preventDefault()
                  const rect = event.currentTarget.getBoundingClientRect()
                  setInlineComposer({
                   x: rect.left + rect.width / 2,
                   y: rect.top + 36,
                   sectionId: section.id,
                   blockIndex: block.sourceBlockIndex,
                   mode: event.shiftKey ? 'selection' : 'inline',
                  })
                  if (event.shiftKey && text) {
                   selectedRangeSectionIdRef.current = section.id
                   selectedRangeBlockIndexRef.current = block.sourceBlockIndex
                  }
                 }
                }}
                onInput={() => {
                 markDirty()
                 queueSectionContentSyncDebounced(section.id)
                }}
                onBlur={() => {
                 flushSectionContentSyncDebounced(section.id)
                 syncSectionEditorToState(section.id, { commitTypingHistory: true })
                 scheduleRepagination('content')
                }}
                className="w-full border-0 bg-transparent font-serif text-[15px] text-[#201F1E] outline-none [&_h2]:mt-4 [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mt-3 [&_h3]:text-xl [&_h3]:font-semibold [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6"
                style={{
                 minHeight: `${sectionIndex === sections.length - 1 && block.sourceBlockIndex === (sectionBlockDrafts[section.id]?.length ?? 1) - 1 ? 220 : 120}px`,
                 lineHeight,
                 fontFamily,
                 fontSize: `${fontSizePt}pt`,
                 ['--wordy-paragraph-gap' as string]: `${PARAGRAPH_GAP_REM[paragraphGap]}rem`,
                }}
                spellCheck
                role="textbox"
                aria-label={`Contenido del apartado ${section.title}`}
               />
               {activeDiff && (
                <div className="mt-2 rounded-xl border border-[#DCE3EF] bg-[#F8FAFF] p-2.5">
                 <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#64748B]">Diff IA pendiente</p>
                 <p className="mt-1 rounded bg-[#FEE2E2] px-2 py-1 text-xs leading-relaxed text-[#991B1B] line-through">
                  {activeDiff.originalText || '(vacío)'}
                 </p>
                 <p className="mt-1 rounded bg-[#DCFCE7] px-2 py-1 text-xs leading-relaxed text-[#166534] underline decoration-[#16A34A]/60">
                  {activeDiff.proposedText}
                 </p>
                 <div className="mt-2 flex items-center justify-end gap-2">
                  <button
                   type="button"
                   onClick={() => rejectInlineDiff(activeDiff.id)}
                   className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#475569]"
                  >
                   <X className="h-3 w-3" />
                   Rechazar
                  </button>
                  <button
                   type="button"
                   onClick={() => acceptInlineDiff(activeDiff.id)}
                   className="inline-flex items-center gap-1 rounded-lg border border-[#86EFAC] bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-semibold text-[#166534]"
                  >
                   <Check className="h-3 w-3" />
                   Aceptar
                  </button>
                 </div>
                </div>
               )}
              </div>
             )
            })}
           </div>
           <div className="pointer-events-none absolute bottom-4 right-5 text-[11px] font-medium text-[#9AA0A6]">
            Página {pageIndex + 1}
           </div>
           </div>
          )
         })}
        </div>
       </div>
      </div>
      <div className="mt-4 flex w-full shrink-0 justify-between gap-3 text-xs text-[#605E5C]">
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

  {selectionToolbar && (
   <div
    className="fixed z-[120] -translate-x-1/2 -translate-y-full rounded-2xl border border-[#1E293B]/40 bg-[#0F172A]/75 p-1.5 text-white shadow-[0_12px_30px_rgba(2,6,23,0.35)] backdrop-blur"
    style={{ left: selectionToolbar.x, top: selectionToolbar.y }}
    onMouseDown={(e) => e.preventDefault()}
   >
    <div className="flex items-center gap-1">
     <button
      type="button"
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-white/10"
      onClick={() =>
       void runInlineCommand(
        { kind: 'quick', action: 'improve' },
        'selection',
        selectionToolbar.sectionId,
        selectionToolbar.blockIndex,
        selectionToolbar.text
       )
      }
     >
      <Sparkles className="h-3 w-3" /> Mejorar
     </button>
     {selectionToolbar.text.split(/\s+/).length >= 5 && (
      <>
       <button
        type="button"
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-white/10"
        onClick={() =>
         void runInlineCommand(
          { kind: 'quick', action: 'shorten' },
          'selection',
          selectionToolbar.sectionId,
          selectionToolbar.blockIndex,
          selectionToolbar.text
         )
        }
       >
        <Shrink className="h-3 w-3" /> Acortar
       </button>
       <button
        type="button"
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-white/10"
        onClick={() =>
         void runInlineCommand(
          { kind: 'quick', action: 'expand' },
          'selection',
          selectionToolbar.sectionId,
          selectionToolbar.blockIndex,
          selectionToolbar.text
         )
        }
       >
        <Expand className="h-3 w-3" /> Expandir
       </button>
      </>
     )}
     <button
      type="button"
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-white/10"
      onClick={() =>
       void runInlineCommand(
        { kind: 'quick', action: 'proofread' },
        'selection',
        selectionToolbar.sectionId,
        selectionToolbar.blockIndex,
        selectionToolbar.text
       )
      }
     >
      <Check className="h-3 w-3" /> Corregir
     </button>
     <button
      type="button"
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-white/10"
      onClick={() =>
       void runInlineCommand(
        { kind: 'quick', action: 'translate' },
        'selection',
        selectionToolbar.sectionId,
        selectionToolbar.blockIndex,
        selectionToolbar.text
       )
      }
     >
      <Languages className="h-3 w-3" /> Traducir
     </button>
     <button
      type="button"
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-white/10"
      onClick={() =>
       setInlineComposer({
        x: selectionToolbar.x,
        y: selectionToolbar.y + 12,
        sectionId: selectionToolbar.sectionId,
        blockIndex: selectionToolbar.blockIndex,
        mode: 'selection',
       })
      }
     >
      <Command className="h-3 w-3" /> ...
     </button>
    </div>
   </div>
  )}
  {inlineComposer && (
   <div
    className="fixed z-[130] w-[min(480px,92vw)] -translate-x-1/2 rounded-2xl border border-[#1E293B]/50 bg-[#0F172A]/80 p-3 text-white shadow-[0_16px_35px_rgba(2,6,23,0.45)] backdrop-blur"
    style={{ left: inlineComposer.x, top: inlineComposer.y }}
   >
    <form
     onSubmit={(e) => {
      e.preventDefault()
      void runInlineCommand(
       { kind: 'custom', instruction: inlinePrompt },
       inlineComposer.mode,
       inlineComposer.sectionId,
       inlineComposer.blockIndex,
       selectionToolbar?.text
      )
     }}
    >
     <div className="flex items-center gap-2">
      <Sparkles className="h-4 w-4 text-[#93C5FD]" />
      <input
       autoFocus
       value={inlinePrompt}
       onChange={(e) => setInlinePrompt(e.target.value)}
       placeholder="Escribe un comando o pregunta..."
       className="h-9 flex-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs text-white outline-none placeholder:text-white/60"
      />
      <button
       type="submit"
       disabled={!inlinePrompt.trim() || inlineProcessing}
       className="rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50"
      >
       {inlineProcessing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Enter'}
      </button>
     </div>
     <div className="mt-2 flex flex-wrap gap-1.5">
      {['Expande', 'Formaliza', 'Agrega ejemplo', 'Simplifica'].map((chip) => (
       <button
        key={chip}
        type="button"
        onClick={() => setInlinePrompt(chip)}
        className="rounded-full border border-white/20 px-2 py-0.5 text-[10px] text-white/90"
       >
        {chip}
       </button>
      ))}
     </div>
    </form>
   </div>
  )}
  </div>
 )
}
