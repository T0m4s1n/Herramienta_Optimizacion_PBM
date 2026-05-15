'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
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
import { isDocumentSelectionAssistEndpointMissing, requestDocumentSelectionAssist, sendAiEditMessage, streamInlineEdit, uploadProjectAsset } from '@/lib/projectApi'
import { ApiError } from '@/lib/pbmApi'
import { useEditorAIChat } from '@/hooks/ai/useEditorAIChat'

const STATUS_LABEL: Record<ProjectStatus, string> = {
 draft: 'Borrador',
 review: 'En revisión',
 ready: 'Listo',
}

/** Paleta de colores estilo Word para el selector de color de texto / resaltado / sombreado. */
const COLOR_PICKER_PRESETS: string[] = [
 // Negros/grises
 '#000000', '#404040', '#7F7F7F', '#BFBFBF', '#D9D9D9', '#F2F2F2', '#FFFFFF',
 // Primarios apagados
 '#C0504D', '#F79646', '#F7C744', '#9BBB59', '#4BACC6', '#4F81BD', '#8064A2',
 // Saturados
 '#E11D48', '#F97316', '#EAB308', '#22C55E', '#06B6D4', '#3B82F6', '#A855F7',
 // Claros
 '#FECACA', '#FED7AA', '#FEF08A', '#BBF7D0', '#A5F3FC', '#BFDBFE', '#E9D5FF',
]

function ColorPickerPopover({
 label,
 current,
 onPick,
 onClose,
 onClear,
}: {
 label: string
 current: string
 onPick: (color: string) => void
 onClose: () => void
 onClear: () => void
}) {
 const [customColor, setCustomColor] = useState(current)
 useEffect(() => {
  const onDocClick = (e: MouseEvent) => {
   const t = e.target as HTMLElement
   if (t.closest('[data-color-popover="true"]')) return
   onClose()
  }
  document.addEventListener('mousedown', onDocClick)
  return () => document.removeEventListener('mousedown', onDocClick)
 }, [onClose])
 return (
  <div
   data-color-popover="true"
   className="absolute left-0 top-full z-50 mt-1 w-56 rounded-md border border-[#D1D1D1] bg-white p-2 shadow-lg"
   onMouseDown={(e) => e.preventDefault()}
  >
   <div className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wide text-[#605E5C]">{label}</div>
   <div className="grid grid-cols-7 gap-1">
    {COLOR_PICKER_PRESETS.map((c) => (
     <button
      key={c}
      type="button"
      className={cn(
       'h-5 w-5 rounded border border-[#D1D1D1] transition-transform hover:scale-110',
       current.toLowerCase() === c.toLowerCase() && 'ring-2 ring-[#185ABD] ring-offset-1'
      )}
      style={{ background: c }}
      title={c}
      onClick={() => onPick(c)}
     />
    ))}
   </div>
   <div className="mt-2 flex items-center gap-1.5 border-t border-[#E1DFDD] pt-2">
    <input
     type="color"
     value={customColor}
     onChange={(e) => setCustomColor(e.target.value)}
     className="h-7 w-9 cursor-pointer rounded border border-[#D1D1D1] bg-transparent p-0"
    />
    <button
     type="button"
     className="flex h-7 flex-1 items-center justify-center rounded border border-[#D1D1D1] bg-white px-2 text-[11px] hover:bg-[#F3F2F1]"
     onClick={() => onPick(customColor)}
    >
     Aplicar personalizado
    </button>
   </div>
   <button
    type="button"
    className="mt-1.5 flex h-7 w-full items-center justify-center rounded text-[11px] text-[#605E5C] hover:bg-[#F3F2F1]"
    onClick={onClear}
   >
    Quitar
   </button>
  </div>
 )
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
 // Estado para los nuevos controles de la ribbon estilo Word.
 const [textColor, setTextColor] = useState<string>('#000000')
 const [highlightColor, setHighlightColor] = useState<string>('#FFEB3B')
 /** ID del popover abierto en la ribbon (color, highlight, paragraphStyle, shading, borders). */
 const [ribbonPopover, setRibbonPopover] = useState<
  null | 'textColor' | 'highlight' | 'paragraphStyle' | 'shading' | 'borders' | 'paragraphMore'
 >(null)
 /** Marcas de formato (pilcrows + tabs visibles), como el toggle de Word. */
 const [showFormatMarks, setShowFormatMarks] = useState(false)
 /** Panel Buscar/Reemplazar abierto. */
 const [findReplaceOpen, setFindReplaceOpen] = useState(false)
 /** Popover único del header para los ajustes de diseño del documento (tamaño/interlineado/espacio/vista).
  *  Antes eran 4 `<select>` consecutivos en la barra superior, lo que la saturaba visualmente. */
 const [documentDesignOpen, setDocumentDesignOpen] = useState(false)
 /** Toast transitorio del header (acciones de menú: "Próximamente", "5 palabras", etc.). */
 const [menuToast, setMenuToast] = useState<{ kind: 'info' | 'success' | 'warn'; text: string } | null>(null)
 const menuToastTimerRef = useRef<number | null>(null)
 const showMenuToast = useCallback((text: string, kind: 'info' | 'success' | 'warn' = 'info') => {
  setMenuToast({ text, kind })
  if (menuToastTimerRef.current) window.clearTimeout(menuToastTimerRef.current)
  menuToastTimerRef.current = window.setTimeout(() => setMenuToast(null), 3000)
 }, [])
 useEffect(() => () => {
  if (menuToastTimerRef.current) window.clearTimeout(menuToastTimerRef.current)
 }, [])
 const [findQuery, setFindQuery] = useState('')
 const [replaceWith, setReplaceWith] = useState('')
 const [findMatchCount, setFindMatchCount] = useState<number | null>(null)
 /** Format painter: cuando está activo, el próximo clic en texto aplica el formato copiado. */
 const formatPainterRef = useRef<{
  fontFamily: string
  fontSize: string | null
  bold: boolean
  italic: boolean
  underline: boolean
  color: string | null
  background: string | null
 } | null>(null)
 const [formatPainterArmed, setFormatPainterArmed] = useState(false)
 const [activeParagraphStyle, setActiveParagraphStyle] = useState<string>('normal')
 const [measuredBlockHeights, setMeasuredBlockHeights] = useState<Record<string, number>>({})
 const selectedIdRef = useRef<string | null>(null)
 const [aiChatDraft, setAiChatDraft] = useState('')
 const [editorViewportWide, setEditorViewportWide] = useState(false)
 const [chatPanelWidthPx, setChatPanelWidthPx] = useState(460)

 const navRailStepPx = editorViewportWide ? 48 : 56
 const chatDockAnimation = useChatPanelAnimation(editorViewportWide, sidebarTab === 'ai')
 /**
  * Panel lateral compartido (Apartados / Plantillas / Análisis / Referencias). Reusa la
  * misma mecánica de slide-in width del chat dock para que la apertura/cierre sea
  * consistente y el lienzo se desplace suavemente (sin saltos). En narrow viewport, el
  * panel sigue siendo overlay con translateX — esa lógica vive en las clases Tailwind.
  */
 const sidePanelLogicallyOpen =
  sidebarTab === 'sections' ||
  sidebarTab === 'templates' ||
  sidebarTab === 'analysis' ||
  sidebarTab === 'references'
 const sidePanelAnimation = useChatPanelAnimation(editorViewportWide, sidePanelLogicallyOpen)
 const sidePanelWidthPx = 340
 /** Mientras el dock existe (entrada, abierto o salida con width→0), el lienzo sigue modo “al lado del chat”. Si usáramos solo `isAnimatingIn`, al cerrar pasaría a centrado antes de tiempo y el papel saltaba a la izquierda y luego se movía a la derecha. */
 const docAiDockExpanded =
  editorViewportWide && chatDockAnimation.mounted
 const showWideAiDock = editorViewportWide && chatDockAnimation.mounted
 const hideAsideFully = sidebarTab === 'home'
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
 /** Etiqueta de la acción rápida activa (improve/shorten/...) mientras la IA responde.
  *  Sirve para pintar spinner solo en el botón pulsado en lugar de toda la toolbar. */
 const [inlineProcessingAction, setInlineProcessingAction] = useState<string | null>(null)
 const [inlineError, setInlineError] = useState<string | null>(null)
 /** Texto que la IA va emitiendo por SSE en el endpoint inline-edit; lo pintamos en vivo en la toolbar. */
 const [inlinePreviewText, setInlinePreviewText] = useState<string>('')
 /**
  * Fase de la operación inline. `idle`: nada activo. `dispatching`: request enviado al backend.
  * `connecting`: backend confirmó y está pidiendo al proveedor IA (TTFT). `streaming`: ya hay
  * tokens fluyendo. Mostramos el spinner con un mensaje distinto en cada fase para que el
  * usuario no sienta que "se quedó colgado" durante la latencia normal del proveedor.
  */
 const [inlinePhase, setInlinePhase] = useState<'idle' | 'dispatching' | 'connecting' | 'streaming'>('idle')
 const [inlineDiffs, setInlineDiffs] = useState<InlineDiff[]>([])
 /**
  * Typewriter del preview de streaming inline.
  *
  * Problema: DeepSeek emite chunks SSE relativamente grandes (~30–80 chars). Si pintamos cada
  * chunk de golpe, la UI se siente "salta–pausa–salta" y el usuario reporta que la barra
  * "se queda estática en carga". La solución es desacoplar el target (último texto recibido)
  * del valor mostrado: el target se actualiza vía ref (sin setState), y un loop con
  * `requestAnimationFrame` avanza el valor displayed hacia el target de forma suave a una
  * velocidad alta pero perceptible (~700–1200 chars/s).
  *
  * `inlinePreviewText` sigue siendo la fuente de verdad que renderiza la UI; solo cambia
  * el path de actualización.
  */
 const inlinePreviewTargetRef = useRef<string>('')
 const inlineTypewriterRafRef = useRef<number | null>(null)
 const inlinePreviewScrollRef = useRef<HTMLDivElement | null>(null)
 const inlineComposerPreviewScrollRef = useRef<HTMLDivElement | null>(null)
 const stopInlineTypewriter = useCallback(() => {
  if (inlineTypewriterRafRef.current != null) {
   cancelAnimationFrame(inlineTypewriterRafRef.current)
   inlineTypewriterRafRef.current = null
  }
 }, [])
 /**
  * Loop del typewriter. Es una `function` declarada con nombre (hoisted en la closure del
  * componente) en vez de una arrow asignada a `const`, para que pueda referenciarse a sí
  * misma dentro del cuerpo sin disparar TDZ ni warnings de `no-use-before-define`. Solo
  * toca refs y usa el updater funcional de `setInlinePreviewText`, así que no captura
  * estado obsoleto entre renders.
  */
 function tickInlineTypewriter(): void {
  const target = inlinePreviewTargetRef.current
  setInlinePreviewText((cur) => {
   if (cur === target) {
    inlineTypewriterRafRef.current = null
    return cur
   }
   // Strategy: el step crece con el gap pendiente para que el typewriter no quede
   // demasiado atrás cuando el stream va rápido, pero hay un mínimo (3 chars/frame)
   // y un máximo (48 chars/frame ≈ ~2900 chars/s @60fps) para mantener la percepción de
   // typing. Esto hace que un chunk DeepSeek de 80 chars se pinte en ~2-3 frames en
   // vez de un solo paint instantáneo.
   const gap = target.length - cur.length
   if (gap <= 0) {
    inlineTypewriterRafRef.current = null
    return cur
   }
   const step = Math.min(48, Math.max(3, Math.ceil(gap / 4)))
   const nextLen = Math.min(target.length, cur.length + step)
   return target.slice(0, nextLen)
  })
  // Auto-scroll a la cola para que el cursor siempre se vea moviéndose.
  if (inlinePreviewScrollRef.current) {
   inlinePreviewScrollRef.current.scrollTop = inlinePreviewScrollRef.current.scrollHeight
  }
  if (inlineComposerPreviewScrollRef.current) {
   inlineComposerPreviewScrollRef.current.scrollTop = inlineComposerPreviewScrollRef.current.scrollHeight
  }
  inlineTypewriterRafRef.current = requestAnimationFrame(tickInlineTypewriter)
 }
 const updateInlinePreviewTarget = useCallback((text: string) => {
  inlinePreviewTargetRef.current = text
  if (inlineTypewriterRafRef.current == null) {
   inlineTypewriterRafRef.current = requestAnimationFrame(tickInlineTypewriter)
  }
  // tickInlineTypewriter intencionalmente fuera de deps: es una fn hoisted, estable por
  // referencia para el RAF aunque se redefina cada render (todas versiones son equivalentes).
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [])
 const resetInlineStreamUi = useCallback(() => {
  stopInlineTypewriter()
  inlinePreviewTargetRef.current = ''
  setInlinePreviewText('')
 }, [stopInlineTypewriter])
 useEffect(() => {
  return () => {
   if (inlineTypewriterRafRef.current != null) {
    cancelAnimationFrame(inlineTypewriterRafRef.current)
    inlineTypewriterRafRef.current = null
   }
  }
 }, [])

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
 /**
  * Snapshots de undo/redo para cambios "lógicos" (AI accept, reorder/add/delete de secciones).
  * Para tipeo libre dentro de contenteditable se delega al undo nativo del navegador. Mantenemos
  * los snapshots en `useRef` para evitar re-renders innecesarios; las operaciones de pop usan
  * `forceUndoTick` para refrescar la UI dependiente.
  */
 type EditorSnapshot = {
  label: string
  sections: ProjectSection[]
  sectionBlockDrafts: Record<string, string[]>
 }
 const undoStackRef = useRef<EditorSnapshot[]>([])
 const redoStackRef = useRef<EditorSnapshot[]>([])
 const [, setUndoTick] = useState(0)
 const forceUndoTick = useCallback(() => setUndoTick((n) => (n + 1) & 0xff), [])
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

 /**
  * Captura un snapshot del estado de secciones ANTES de aplicar una mutación lógica
  * (no de tipeo libre). Limitamos a 50 snapshots para acotar memoria. Cualquier nuevo
  * snapshot invalida la pila de redo (mismo modelo que VSCode/Word).
  */
 const pushUndoSnapshot = useCallback(
  (label: string) => {
   const snapshot: EditorSnapshot = {
    label,
    sections: sections.map((s) => ({ ...s })),
    sectionBlockDrafts: Object.fromEntries(
     Object.entries(sectionBlockDrafts).map(([k, v]) => [k, [...v]])
    ),
   }
   undoStackRef.current.push(snapshot)
   if (undoStackRef.current.length > 50) undoStackRef.current.shift()
   if (redoStackRef.current.length > 0) redoStackRef.current = []
   forceUndoTick()
  },
  [sections, sectionBlockDrafts, forceUndoTick]
 )

 const popUndo = useCallback(() => {
  const snap = undoStackRef.current.pop()
  if (!snap) return false
  const current: EditorSnapshot = {
   label: snap.label,
   sections: sections.map((s) => ({ ...s })),
   sectionBlockDrafts: Object.fromEntries(
    Object.entries(sectionBlockDrafts).map(([k, v]) => [k, [...v]])
   ),
  }
  redoStackRef.current.push(current)
  if (redoStackRef.current.length > 50) redoStackRef.current.shift()
  setSections(snap.sections.map((s) => ({ ...s })))
  setSectionBlockDrafts(
   Object.fromEntries(Object.entries(snap.sectionBlockDrafts).map(([k, v]) => [k, [...v]]))
  )
  // Limpiamos diffs pendientes: ya no son válidos sobre el estado restaurado.
  setInlineDiffs([])
  pushHistory(`Deshecho: ${snap.label}`)
  forceUndoTick()
  return true
 }, [sections, sectionBlockDrafts, pushHistory, forceUndoTick])

 const popRedo = useCallback(() => {
  const snap = redoStackRef.current.pop()
  if (!snap) return false
  const current: EditorSnapshot = {
   label: snap.label,
   sections: sections.map((s) => ({ ...s })),
   sectionBlockDrafts: Object.fromEntries(
    Object.entries(sectionBlockDrafts).map(([k, v]) => [k, [...v]])
   ),
  }
  undoStackRef.current.push(current)
  if (undoStackRef.current.length > 50) undoStackRef.current.shift()
  setSections(snap.sections.map((s) => ({ ...s })))
  setSectionBlockDrafts(
   Object.fromEntries(Object.entries(snap.sectionBlockDrafts).map(([k, v]) => [k, [...v]]))
  )
  setInlineDiffs([])
  pushHistory(`Rehecho: ${snap.label}`)
  forceUndoTick()
  return true
 }, [sections, sectionBlockDrafts, pushHistory, forceUndoTick])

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
  pushUndoSnapshot('Crear apartado')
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
  let didMove = false
  setSections((prev) => {
   const i = prev.findIndex((s) => s.id === id)
   const j = i + dir
   if (i < 0 || j < 0 || j >= prev.length) return prev
   const c = [...prev]
   ;[c[i], c[j]] = [c[j], c[i]]
   moved = c
   didMove = true
   return c
  })
  if (didMove) {
   pushUndoSnapshot('Reordenar apartado')
   markDirty()
   pushHistory(`Se reordenó un apartado (${dir === -1 ? 'subir' : 'bajar'}).`)
  }
  if (moved) syncTableOfContentsSection(moved, { persistChange: true })
 }

 const removeSection = (id: string) => {
  if (sections.length <= 1) return
  if (!confirm('¿Eliminar este apartado?')) return
  pushUndoSnapshot('Eliminar apartado')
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
 (input: {
  sectionId: string
  blockIndex: number
  proposedText: string
  kind?: 'replace' | 'insert'
  selectedSubstring?: string
 }): string | undefined => {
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
     selectedSubstring: input.selectedSubstring?.trim() ? input.selectedSubstring : undefined,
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
   // Reemplazo quirúrgico: si tenemos la subcadena exacta seleccionada y aparece una sola vez
   // dentro del bloque, reemplazamos SOLO esa subcadena. Si aparece varias veces o no aparece
   // (típico cuando el formato markdown rodea la selección, ej. **dolor**), caemos al
   // reemplazo de bloque completo para no producir un resultado ambiguo.
   const original = blocks[diff.blockIndex] ?? ''
   const sub = diff.selectedSubstring
   if (sub && sub.length > 0) {
    const firstIdx = original.indexOf(sub)
    const lastIdx = original.lastIndexOf(sub)
    if (firstIdx !== -1 && firstIdx === lastIdx) {
     blocks[diff.blockIndex] =
      original.slice(0, firstIdx) + diff.proposedText + original.slice(firstIdx + sub.length)
    } else {
     blocks[diff.blockIndex] = diff.proposedText
    }
   } else {
    blocks[diff.blockIndex] = diff.proposedText
   }
  }
  // Snapshot ANTES de mutar el estado (para Cmd+Z).
  pushUndoSnapshot('Cambio inline de IA')
  const nextBody = blocks.map((chunk) => chunk.trim()).filter(Boolean).join('\n\n')
  setSectionBlockDrafts((prev) => ({ ...prev, [diff.sectionId]: blocks }))
  updateSection(diff.sectionId, { body: nextBody })
  setInlineDiffs((prev) => prev.filter((item) => item.id !== diffId))
  pushHistory('Aceptaste un cambio inline de IA.')
 },
 [inlineDiffs, sections, sectionBlockDrafts, pushUndoSnapshot, pushHistory]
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
 /** Inserta un hipervínculo. Prompt para URL; mantiene el texto seleccionado como anchor.
  *  Si no hay selección, inserta el URL como texto-link. */
 const insertHyperlink = () => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  const url = window.prompt('Introduce la URL:', 'https://')?.trim()
  if (!url) return
  // Saneo mínimo para evitar javascript: y data: como vectores XSS via paste.
  const safe = /^(https?:|mailto:|tel:|\/)/i.test(url) ? url : `https://${url}`
  editor.focus()
  const sel = window.getSelection()
  if (sel && sel.toString().trim()) {
   document.execCommand('createLink', false, safe)
  } else {
   // Sin selección: insertHTML con un <a> que contiene el URL como texto.
   const escaped = safe.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
   document.execCommand('insertHTML', false, `<a href="${escaped}" target="_blank" rel="noopener noreferrer">${escaped}</a>`)
  }
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
 }
 /** Inserta una imagen via URL externa. */
 const insertImageFromUrl = () => {
  const url = window.prompt('URL de la imagen:', 'https://')?.trim()
  if (!url) return
  const safe = /^(https?:|\/)/i.test(url) ? url : `https://${url}`
  exec('insertImage', safe, 'content')
 }
 /**
  * Sube `file` al storage del proyecto y lo inserta como `<img>` en la posición
  * actual del cursor. Muestra placeholder mientras sube y lo reemplaza al
  * recibir la URL definitiva. Maneja errores con toast.
  */
 const uploadAndInsertImage = useCallback(
  async (file: File, opts?: { editor?: HTMLElement | null }) => {
   if (!projectId) {
    showMenuToast('No se puede subir: proyecto no cargado.', 'warn')
    return
   }
   const editor = opts?.editor ?? resolveRibbonExecEditor()
   if (!editor) return

   // 1) Validación cliente — duplicada en backend pero acelera UX rechazando
   //    archivos obviamente malos antes del round-trip.
   const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']
   if (!allowed.includes(file.type)) {
    showMenuToast(`Formato no soportado: ${file.type || 'desconocido'}.`, 'warn')
    return
   }
   if (file.size > 10 * 1024 * 1024) {
    showMenuToast('La imagen supera el límite de 10 MB.', 'warn')
    return
   }

   // 2) Insertar placeholder local (objectURL) para feedback inmediato.
   //    `data-asset-uploading="1"` marca el nodo para reemplazo posterior.
   editor.focus()
   const placeholderId = `asset-upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
   const localUrl = URL.createObjectURL(file)
   const escapedAlt = (file.name || 'image').replace(/&/g, '&amp;').replace(/"/g, '&quot;')
   const placeholderHtml = `<img id="${placeholderId}" data-asset-uploading="1" src="${localUrl}" alt="${escapedAlt}" style="max-width:100%;height:auto;opacity:0.55;filter:grayscale(0.4);" />`
   document.execCommand('insertHTML', false, placeholderHtml)

   // 3) Subir al backend. Si falla, eliminamos el placeholder y avisamos.
   try {
    showMenuToast('Subiendo imagen…', 'info')
    const asset = await uploadProjectAsset(projectId, file)

    // 4) Reemplazar src en el <img> placeholder con la URL persistente.
    //    Si el nodo desapareció (usuario lo borró durante la subida), no hacemos nada.
    const node = editor.querySelector<HTMLImageElement>(`img#${placeholderId}`)
    URL.revokeObjectURL(localUrl)
    if (node) {
     node.removeAttribute('data-asset-uploading')
     node.setAttribute('data-asset-id', asset.id)
     node.src = asset.url
     node.style.opacity = ''
     node.style.filter = ''
     if (asset.altText) node.alt = asset.altText
    }

    const activeId = editor.getAttribute('data-section-id')
    if (activeId) syncSectionEditorToState(activeId)
    showMenuToast('Imagen insertada.', 'success')
   } catch (error) {
    URL.revokeObjectURL(localUrl)
    const node = editor.querySelector<HTMLImageElement>(`img#${placeholderId}`)
    node?.remove()
    const msg =
     error instanceof ApiError && error.code === 'FILE_TOO_LARGE'
      ? 'La imagen supera el límite del servidor.'
      : error instanceof ApiError && error.code === 'UNSUPPORTED_MEDIA'
      ? 'Formato de imagen no soportado.'
      : error instanceof ApiError && error.code === 'UNAUTHORIZED'
      ? 'Debes iniciar sesión.'
      : 'No se pudo subir la imagen.'
    showMenuToast(msg, 'warn')
   }
  },
  // showMenuToast / resolveRibbonExecEditor / syncSectionEditorToState son estables
  // (definidos en este mismo componente). Solo `projectId` cambia entre proyectos.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [projectId]
 )
 /** Abre un file picker nativo y dispara `uploadAndInsertImage` con la imagen elegida. */
 const insertImageFromFile = useCallback(() => {
  if (typeof document === 'undefined') return
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/png,image/jpeg,image/webp,image/gif'
  input.style.display = 'none'
  input.addEventListener('change', () => {
   const file = input.files?.[0]
   if (file) void uploadAndInsertImage(file)
   input.remove()
  })
  document.body.appendChild(input)
  input.click()
 }, [uploadAndInsertImage])
 /** Inserta una tabla básica 3x3 con bordes APA-friendly. */
 const insertBasicTable = (rows = 3, cols = 3) => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  editor.focus()
  const cellHtml = '<td style="border:1px solid #94A3B8;padding:6px 8px;min-width:60px;">&nbsp;</td>'
  const rowHtml = `<tr>${Array.from({ length: cols }).map(() => cellHtml).join('')}</tr>`
  const tableHtml = `<table style="border-collapse:collapse;margin:6px 0;">${Array.from({ length: rows }).map(() => rowHtml).join('')}</table><p><br></p>`
  document.execCommand('insertHTML', false, tableHtml)
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
 }
 /** Inserta un salto de página visible en el lienzo (CSS print-friendly). */
 const insertPageBreak = () => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  editor.focus()
  // `page-break-after: always` cuando exportes a PDF o imprimas Word lo respeta. En el
  // lienzo lo pintamos como una franja sutil para que el usuario sepa que está ahí.
  const html = '<div style="page-break-after:always;border-top:1px dashed #CBD5E1;margin:8px 0;color:#94A3B8;font-size:10px;text-align:center;">— Salto de página —</div><p><br></p>'
  document.execCommand('insertHTML', false, html)
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
 }
 /** Cuenta las palabras totales del documento (todas las secciones). */
 const countDocumentWords = (): { words: number; chars: number; sections: number } => {
  let words = 0
  let chars = 0
  for (const sec of sections) {
   const blocks = sectionBlockDrafts[sec.id] ?? splitSectionMarkdownIntoBlocks(sec.body)
   for (const b of blocks) {
    const txt = b.replace(/<[^>]*>/g, '').trim()
    if (!txt) continue
    chars += txt.length
    words += txt.split(/\s+/).filter(Boolean).length
   }
  }
  return { words, chars, sections: sections.length }
 }
 /** Toggle de pantalla completa del documento. */
 const toggleFullscreen = () => {
  if (typeof document === 'undefined') return
  if (!document.fullscreenElement) {
   document.documentElement.requestFullscreen?.().catch(() => {})
  } else {
   document.exitFullscreen?.().catch(() => {})
  }
 }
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
 /** Mapa pt → execCommand fontSize bucket (`1..7`). Necesitamos esta inversa para los botones A↑/A↓. */
 const fontSizePtToBucket = (pt: number): string => {
  if (pt <= 9) return '1'
  if (pt <= 11) return '2'
  if (pt <= 13) return '3'
  if (pt <= 16) return '4'
  if (pt <= 21) return '5'
  if (pt <= 28) return '6'
  return '7'
 }
 const stepFontSize = (delta: 1 | -1) => {
  const stops = [8, 10, 12, 14, 18, 24, 32]
  const idx = stops.findIndex((p) => p >= fontSizePt)
  const nextIdx = delta === 1
   ? Math.min(stops.length - 1, (idx === -1 ? stops.length - 1 : idx) + (stops[idx] === fontSizePt ? 1 : 0))
   : Math.max(0, (idx === -1 ? stops.length - 1 : idx) - 1)
  const nextPt = stops[nextIdx]
  setFontSizePt(nextPt)
  exec('fontSize', fontSizePtToBucket(nextPt), 'style')
 }
 /** Aplica color al texto seleccionado (foreColor). */
 const applyTextColor = (color: string) => {
  setTextColor(color)
  exec('foreColor', color)
 }
 /** Aplica resaltado al texto seleccionado. Algunos navegadores requieren `hiliteColor`,
  *  otros `backColor`. Probamos ambos para máxima compatibilidad. */
 const applyHighlight = (color: string) => {
  setHighlightColor(color)
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  editor.focus()
  // `styleWithCSS` para que use inline styles en vez de tags `<font>` deprecados.
  try { document.execCommand('styleWithCSS', false, 'true') } catch { /* ignore */ }
  // Intento moderno; si falla fallbackeamos.
  const ok = document.execCommand('hiliteColor', false, color)
  if (!ok) document.execCommand('backColor', false, color)
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
 }
 /** Estilos de párrafo estilo Word: normal / título 1-3 / cita / código. */
 const applyParagraphStyle = (style: 'normal' | 'h1' | 'h2' | 'h3' | 'h4' | 'blockquote' | 'pre') => {
  setActiveParagraphStyle(style)
  const tag = style === 'normal' ? 'p' : style
  exec('formatBlock', tag, 'content')
 }
 const PARAGRAPH_STYLE_LABELS: Record<string, string> = {
  normal: 'Normal',
  h1: 'Título 1',
  h2: 'Título 2',
  h3: 'Título 3',
  h4: 'Título 4',
  blockquote: 'Cita',
  pre: 'Código',
 }
 /** Sombreado: aplica background-color al párrafo (no a la selección). */
 const applyParagraphShading = (color: string | null) => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  // Subimos hasta el bloque (P/H1-6/LI/BLOCKQUOTE) que contiene la selección.
  let node: Node | null = sel.getRangeAt(0).commonAncestorContainer
  while (node && node !== editor) {
   if (node instanceof HTMLElement && /^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE|DIV)$/.test(node.tagName)) {
    if (color) node.style.backgroundColor = color
    else node.style.removeProperty('background-color')
    break
   }
   node = node.parentNode
  }
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
 }
 /** Border bottom como el botón "Bordes" simplificado de Word. */
 const applyParagraphBorder = (placement: 'bottom' | 'top' | 'all' | 'none') => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  let node: Node | null = sel.getRangeAt(0).commonAncestorContainer
  while (node && node !== editor) {
   if (node instanceof HTMLElement && /^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE|DIV)$/.test(node.tagName)) {
    node.style.borderTop = ''
    node.style.borderBottom = ''
    node.style.borderLeft = ''
    node.style.borderRight = ''
    node.style.paddingTop = ''
    node.style.paddingBottom = ''
    if (placement === 'all') {
     node.style.border = '1px solid #94A3B8'
     node.style.padding = '6px 8px'
    } else if (placement === 'bottom') {
     node.style.borderBottom = '1px solid #94A3B8'
     node.style.paddingBottom = '4px'
    } else if (placement === 'top') {
     node.style.borderTop = '1px solid #94A3B8'
     node.style.paddingTop = '4px'
    }
    break
   }
   node = node.parentNode
  }
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
 }
 /** Pegar desde el clipboard del sistema (no podemos solo confiar en execCommand('paste')
  *  porque algunos navegadores lo bloquean por seguridad). */
 const handlePaste = async () => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  editor.focus()
  try {
   const text = await navigator.clipboard.readText()
   if (!text) return
   document.execCommand('insertText', false, text)
   const activeId = editor.getAttribute('data-section-id')
   if (activeId) syncSectionEditorToState(activeId)
  } catch {
   // Sin permisos de clipboard: fallback al execCommand directo. Si tampoco funciona,
   // el usuario verá silenciosamente que no pasó nada — esperable por la API.
   document.execCommand('paste')
  }
 }
 /** Format painter (copiar formato): captura el formato del cursor actual y lo guarda.
  *  El siguiente clic/selección lo aplica. */
 const captureFormatting = () => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  let el: HTMLElement | null = null
  const node = sel.getRangeAt(0).startContainer
  el = (node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)) as HTMLElement | null
  if (!el) return
  const cs = window.getComputedStyle(el)
  formatPainterRef.current = {
   fontFamily: cs.fontFamily,
   fontSize: cs.fontSize,
   bold: cs.fontWeight === '700' || parseInt(cs.fontWeight) >= 600,
   italic: cs.fontStyle === 'italic',
   underline: cs.textDecorationLine.includes('underline'),
   color: cs.color || null,
   background: cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : null,
  }
  setFormatPainterArmed(true)
 }
 const applyCapturedFormatting = () => {
  const fmt = formatPainterRef.current
  if (!fmt) return
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  editor.focus()
  try { document.execCommand('styleWithCSS', false, 'true') } catch { /* ignore */ }
  // Aplicamos secuencialmente sobre la nueva selección.
  document.execCommand('fontName', false, fmt.fontFamily.replace(/['"]/g, '').split(',')[0].trim())
  if (fmt.bold) document.execCommand('bold')
  if (fmt.italic) document.execCommand('italic')
  if (fmt.underline) document.execCommand('underline')
  if (fmt.color) document.execCommand('foreColor', false, fmt.color)
  if (fmt.background) document.execCommand('hiliteColor', false, fmt.background)
  setFormatPainterArmed(false)
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
 }
 /** Ordena las líneas de la selección alfabéticamente. Word style "Sort". */
 const sortSelection = () => {
  const editor = resolveRibbonExecEditor()
  if (!editor) return
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  const text = range.toString()
  if (!text.includes('\n')) return
  const sorted = text.split('\n').map((l) => l.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es')).join('\n')
  document.execCommand('insertText', false, sorted)
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
 }
 /** Multinivel: convertir la lista actual en un nivel anidado. */
 const insertMultilevelList = () => {
  exec('insertOrderedList', undefined, 'content')
  setTimeout(() => exec('indent', undefined, 'content'), 0)
 }
 /** Buscar y resaltar todos los matches en el editor activo. Devuelve count. */
 const runFind = (query: string): number => {
  const editor = resolveRibbonExecEditor()
  if (!editor || !query.trim()) {
   setFindMatchCount(null)
   return 0
  }
  // Limpiar resaltados previos (mark.wordy-find-hit). No usamos document.execCommand('findReplace')
  // porque no es estándar; en su lugar hacemos un walk con TreeWalker.
  const root = editor as HTMLElement
  const prevMarks = root.querySelectorAll('mark.wordy-find-hit')
  prevMarks.forEach((m) => {
   const parent = m.parentNode
   while (m.firstChild) parent?.insertBefore(m.firstChild, m)
   parent?.removeChild(m)
  })
  root.normalize()
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []
  let n: Node | null = walker.nextNode()
  while (n) { textNodes.push(n as Text); n = walker.nextNode() }
  let count = 0
  for (const t of textNodes) {
   const txt = t.nodeValue ?? ''
   if (!re.test(txt)) { re.lastIndex = 0; continue }
   re.lastIndex = 0
   const frag = document.createDocumentFragment()
   let last = 0
   let m: RegExpExecArray | null
   while ((m = re.exec(txt))) {
    if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)))
    const mark = document.createElement('mark')
    mark.className = 'wordy-find-hit'
    mark.style.backgroundColor = '#FEF08A'
    mark.style.color = 'inherit'
    mark.textContent = m[0]
    frag.appendChild(mark)
    last = m.index + m[0].length
    count++
   }
   if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)))
   t.parentNode?.replaceChild(frag, t)
  }
  setFindMatchCount(count)
  return count
 }
 const runReplace = (query: string, withText: string, mode: 'one' | 'all') => {
  const editor = resolveRibbonExecEditor()
  if (!editor || !query) return 0
  const text = (editor as HTMLElement).innerHTML
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), mode === 'all' ? 'gi' : 'i')
  const next = text.replace(re, withText.replace(/\$/g, '$$$$'))
  if (next === text) return 0
  ;(editor as HTMLElement).innerHTML = next
  const activeId = editor.getAttribute('data-section-id')
  if (activeId) syncSectionEditorToState(activeId)
  return mode === 'all' ? (text.match(new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'))?.length ?? 0) : 1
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

 // Cierre del popover "Diseño" del header al click fuera o Escape.
 useEffect(() => {
  if (!documentDesignOpen) return
  const onDoc = (e: MouseEvent) => {
   const target = e.target as HTMLElement | null
   if (target?.closest('[data-document-design-root]')) return
   setDocumentDesignOpen(false)
  }
  const onKey = (e: KeyboardEvent) => {
   if (e.key === 'Escape') setDocumentDesignOpen(false)
  }
  document.addEventListener('mousedown', onDoc)
  document.addEventListener('keydown', onKey)
  return () => {
   document.removeEventListener('mousedown', onDoc)
   document.removeEventListener('keydown', onKey)
  }
 }, [documentDesignOpen])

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
  setSelectionToolbar((prev) => {
   const nextSection = sectionId
   const nextBlock = Number.isFinite(blockIndex) ? blockIndex : 0
   if (prev && (prev.sectionId !== nextSection || prev.blockIndex !== nextBlock)) {
    // Cambio de bloque: limpiamos error inline para que no se vea texto desactualizado.
    setInlineError(null)
   }
   return {
    text: selectedText,
    x: rect.left + rect.width / 2,
    y: Math.max(96, rect.top - 12),
    sectionId: nextSection,
    blockIndex: nextBlock,
   }
  })
 }

 const onPointerDown = (event: MouseEvent) => {
  // Si el clic ocurre dentro de la toolbar flotante o del composer inline NO debemos
  // cerrarla: si lo hacemos, el botón se desmonta antes de que dispare `click` y la
  // acción (Mejorar/Acortar/...) jamás se ejecuta.
  const target = event.target as Element | null
  if (
   target?.closest('[data-selection-toolbar="true"]') ||
   target?.closest('[data-inline-composer="true"]')
  ) {
   return
  }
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

  // Cmd+F / Ctrl+F → abrir panel buscar.
  if (mod && !event.shiftKey && k.toLowerCase() === 'f') {
   event.preventDefault()
   event.stopPropagation()
   setFindReplaceOpen(true)
   return
  }
  // Cmd+H / Ctrl+H → abrir buscar+reemplazar.
  if (mod && !event.shiftKey && k.toLowerCase() === 'h') {
   event.preventDefault()
   event.stopPropagation()
   setFindReplaceOpen(true)
   return
  }

  // Cmd+Z / Ctrl+Z → undo de cambios "lógicos" (AI accept, reorder, etc.) si los hay.
  // Si NO hay snapshots, dejamos pasar el evento para que contenteditable haga su propio undo de tipeo.
  // Cmd+Shift+Z (o Cmd+Y en Windows) → redo.
  if (mod && k.toLowerCase() === 'z' && !event.altKey) {
   const wantsRedo = event.shiftKey
   const stack = wantsRedo ? redoStackRef.current : undoStackRef.current
   if (stack.length > 0) {
    event.preventDefault()
    event.stopPropagation()
    if (wantsRedo) popRedo()
    else popUndo()
    return
   }
   // Si no hay snapshot propio, NO prevenimos default: el navegador ejecuta `undo` nativo
   // en el contenteditable activo (caracteres tipeados).
   return
  }
  if (mod && !event.shiftKey && k.toLowerCase() === 'y') {
   if (redoStackRef.current.length > 0) {
    event.preventDefault()
    event.stopPropagation()
    popRedo()
    return
   }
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
 popUndo,
 popRedo,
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
   setInlineError('Tienes demasiados diffs pendientes. Acepta o rechaza algunos antes de continuar.')
   return
  }
  const section = sections.find((item) => item.id === sectionId)
  if (!section) return
  const blocks = sectionBlockDrafts[sectionId] ?? splitSectionMarkdownIntoBlocks(section.body)
  const blockText = blocks[blockIndex] ?? ''
  const effectiveSelection = (selectedText?.trim() || blockText).trim()
  if (!effectiveSelection) {
   setInlineError('No hay texto para enviar a la IA.')
   return
  }
  setInlineError(null)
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
  setInlineProcessingAction(assistAction)
  resetInlineStreamUi()
  setInlinePhase('dispatching')
  try {
   let output = ''
   const sharedContext = {
    sectionTitle: section.title,
    before,
    after,
    documentName: name,
    paperSize,
   } as const
   try {
    // Ruteo IA por UX:
    // - `mode: 'inline'` (Ctrl+K en cursor, sin selección real) → FIM. Es completion
    //   contextual: prefix + suffix; ~30–50% más rápido al primer token.
    // - `mode: 'selection'` (toolbar Mejorar/Acortar/... con selección) → chat completion
    //   con instrucción explícita. FIM no sirve aquí porque no sigue "mejora esto".
    const engineMode: 'insert' | 'replace' = mode === 'inline' ? 'insert' : 'replace'
    const streamed = await streamInlineEdit(
     {
      projectId,
      sectionId,
      blockIndex,
      selectedText: effectiveSelection,
      action: assistAction,
      mode: engineMode,
      ...(assistAction === 'custom' && customInstruction ? { customInstruction } : {}),
      context: sharedContext,
      timeoutMs: 90_000,
     },
     {
      onStarted: () => {
       setInlinePhase('connecting')
      },
      onConnecting: () => {
       setInlinePhase('connecting')
      },
      onDelta: (text) => {
       setInlinePhase('streaming')
       // No usamos `setInlinePreviewText(text)` porque DeepSeek emite chunks grandes
       // (~30–80 chars) y eso produce saltos visibles. El typewriter desacopla
       // chunk-arrival de paint y avanza char-by-char a alta velocidad.
       updateInlinePreviewTarget(text)
      },
     }
    )
    output = extractAiRewriteText(extractMarkdownFromAiResponse(streamed.text))
   } catch (streamError) {
    const streamFailed404 =
     streamError instanceof ApiError && (streamError.status === 404 || streamError.status === 405)
    if (!streamFailed404) {
     // Si NO es 404 (endpoint ausente), propagamos el error real: no degradamos a un path lento
     // sin avisar al usuario; eso fue el origen del bug previo de "se siente bloqueado".
     throw streamError
    }
    // 2) Fallback al endpoint document-selection (síncrono, mismo dominio de prompt).
    try {
     const assist = await requestDocumentSelectionAssist({
      projectId,
      sectionId,
      blockIndex,
      selectedText: effectiveSelection,
      action: assistAction,
      ...(assistAction === 'custom' ? { customInstruction } : {}),
      context: sharedContext,
      timeoutMs: 120_000,
     })
     output = extractAiRewriteText(extractMarkdownFromAiResponse(assist.replacementText))
    } catch (assistError) {
     if (!isDocumentSelectionAssistEndpointMissing(assistError)) {
      throw assistError
     }
     // 3) Último recurso: el chat genérico `ai/messages`.
     const result = await sendAiEditMessage({
      projectId,
      prompt: contextPrompt,
      selectedText: effectiveSelection,
      timeoutMs: 120_000,
     })
     output = extractAiRewriteText(extractMarkdownFromAiResponse(result.response || ''))
    }
   }
   if (!output.trim()) throw new Error('La IA no devolvió texto utilizable.')
   applyInlineDiffPreview({
    sectionId,
    blockIndex,
    proposedText: output,
    kind: mode === 'selection' ? 'replace' : 'insert',
    // Solo enviamos la subcadena cuando el usuario realmente seleccionó algo. En modo `inline`
    // (Ctrl+K sin selección) `selectedText` viene undefined y queremos reemplazo de bloque.
    ...(mode === 'selection' && selectedText && selectedText.trim()
     ? { selectedSubstring: selectedText.trim() }
     : {}),
   })
   setInlineComposer(null)
   setSelectionToolbar(null)
   setInlinePrompt('')
   setInlineError(null)
  } catch (error) {
   const msg = error instanceof Error ? error.message : 'No se pudo generar el diff inline.'
   setInlineError(msg)
  } finally {
   setInlineProcessing(false)
   setInlineProcessingAction(null)
   resetInlineStreamUi()
   setInlinePhase('idle')
  }
 },
 [projectId, inlineDiffs.length, sections, sectionBlockDrafts, name, paperSize, applyInlineDiffPreview, resetInlineStreamUi, updateInlinePreviewTarget]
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

 /**
  * Barra de menús estilo Word con acciones REALES.
  *
  * Cada item lleva `action` (handler invocable) y opcionalmente `shortcut` (atajo de
  * teclado mostrado a la derecha). Los items que no tienen implementación nativa en
  * este editor web no aparecen en el menú — antes había placeholders ("Marcas de agua",
  * "Macros", "Forma", etc.) que daban sensación de inacabado. Mejor mantener el menú
  * limpio con lo que SÍ funciona.
  */
 type MenuItem = { label: string; action: () => void; shortcut?: string; divider?: boolean }
 const menuBar: { id: string; label: string; items: MenuItem[] }[] = [
  {
   id: 'archivo', label: 'Archivo', items: [
    { label: 'Nuevo proyecto', action: () => { router.push('/proyectos/nuevo') } },
    { label: 'Abrir proyectos', action: () => { router.push('/proyectos') } },
    { label: 'Guardar', shortcut: '⌘S', action: () => { openManualSaveConfirmation() } },
    { label: 'Exportar PDF', action: () => { showMenuToast('Abriendo diálogo de exportación…', 'info'); setTimeout(() => window.print(), 80) } },
    { label: 'Imprimir', shortcut: '⌘P', action: () => { window.print() } },
    { label: 'Cerrar', action: () => { router.push('/proyectos') } },
   ],
  },
  {
   id: 'editar', label: 'Editar', items: [
    { label: 'Deshacer', shortcut: '⌘Z', action: () => { if (!popUndo()) exec('undo') } },
    { label: 'Rehacer', shortcut: '⇧⌘Z', action: () => { if (!popRedo()) exec('redo') } },
    { label: 'Cortar', shortcut: '⌘X', action: () => exec('cut') },
    { label: 'Copiar', shortcut: '⌘C', action: () => exec('copy') },
    { label: 'Pegar', shortcut: '⌘V', action: () => { void handlePaste() } },
    { label: 'Seleccionar todo', shortcut: '⌘A', action: () => exec('selectAll') },
    { label: 'Buscar', shortcut: '⌘F', action: () => setFindReplaceOpen(true) },
    { label: 'Reemplazar', shortcut: '⌘H', action: () => setFindReplaceOpen(true) },
   ],
  },
  {
   id: 'ver', label: 'Ver', items: [
    { label: 'Modo borrador', action: () => setViewMode('borrador') },
    { label: 'Modo diseño de impresión', action: () => setViewMode('diseño') },
    { label: 'Modo lectura', action: () => setViewMode('lectura') },
    { label: 'Panel de apartados', action: () => setSidebarTab('sections') },
    { label: 'Análisis de documento', action: () => setSidebarTab('analysis') },
    { label: 'Pantalla completa', shortcut: 'F11', action: () => toggleFullscreen() },
    { label: showFormatMarks ? 'Ocultar marcas de formato' : 'Marcas de formato', action: () => setShowFormatMarks((v) => !v) },
   ],
  },
  {
   id: 'insertar', label: 'Insertar', items: [
    { label: 'Enlace…', shortcut: '⌘K', action: () => insertHyperlink() },
    { label: 'Imagen desde archivo…', action: () => insertImageFromFile() },
    { label: 'Imagen desde URL…', action: () => insertImageFromUrl() },
    { label: 'Tabla 3 × 3', action: () => insertBasicTable(3, 3) },
    { label: 'Salto de página', action: () => insertPageBreak() },
    { label: 'Línea horizontal', action: () => exec('insertHorizontalRule', undefined, 'content') },
    { label: 'Nuevo apartado', action: () => addSection() },
   ],
  },
  {
   id: 'formato', label: 'Formato', items: [
    { label: 'Negrita', shortcut: '⌘B', action: () => insertFormat('bold') },
    { label: 'Cursiva', shortcut: '⌘I', action: () => insertFormat('italic') },
    { label: 'Subrayado', shortcut: '⌘U', action: () => insertFormat('underline') },
    { label: 'Tachado', action: () => insertFormat('strikeThrough') },
    { label: 'Lista con viñetas', action: () => insertList(false) },
    { label: 'Lista numerada', action: () => insertList(true) },
    { label: 'Aumentar sangría', action: () => exec('indent', undefined, 'content') },
    { label: 'Reducir sangría', action: () => exec('outdent', undefined, 'content') },
    { label: 'Borrar formato', action: () => exec('removeFormat') },
    { label: 'Aplicar plantilla APA', action: () => applyApaBase() },
   ],
  },
  {
   id: 'herramientas', label: 'Herramientas', items: [
    {
     label: 'Contar palabras',
     action: () => {
      const stats = countDocumentWords()
      showMenuToast(`${stats.words.toLocaleString('es-CO')} palabras · ${stats.chars.toLocaleString('es-CO')} caracteres · ${stats.sections} secciones`, 'success')
     },
    },
    { label: 'Chat con IA', shortcut: '⌘K', action: () => setSidebarTab('ai') },
    { label: 'Análisis de documento', shortcut: '⇧⌘A', action: () => setSidebarTab('analysis') },
    { label: 'Modo enfoque', action: () => setSidebarTab('templates') },
   ],
  },
  {
   id: 'tabla', label: 'Tabla', items: [
    { label: 'Insertar 2 × 2', action: () => insertBasicTable(2, 2) },
    { label: 'Insertar 3 × 3', action: () => insertBasicTable(3, 3) },
    { label: 'Insertar 4 × 4', action: () => insertBasicTable(4, 4) },
   ],
  },
  {
   id: 'ayuda', label: 'Ayuda', items: [
    {
     label: 'Atajos de teclado',
     action: () => {
      showMenuToast('⌘S Guardar · ⌘F Buscar · ⌘K Chat IA · ⇧⌘A Análisis · ⌘Z Deshacer · ⌘B/I/U Formato', 'info')
     },
    },
    { label: 'Acerca de Wordy', action: () => showMenuToast('Wordy — Editor PBM con IA. Versión web.', 'info') },
   ],
  },
 ]

return (
<div
 className={cn(
  'grid-paper-bg flex h-screen flex-col overflow-hidden font-poppins text-[#323130]',
  showFormatMarks && 'wordy-format-marks'
 )}
>
   {/* Barra título.
    *
    * Diseño compacto: la mayoría de selects de formato del documento (tamaño de página,
    * interlineado, espacio párrafo, modo de vista) se consolidan en un único popover
    * "Diseño" para reducir ruido visual. Lo que queda en la barra: navegación, nombre
    * del proyecto, menú clásico (xl+), badge de plantilla (sutil), status, popover
    * de diseño, estado de guardado.
    */}
  <header className="sticky top-0 z-40 flex h-11 shrink-0 items-center gap-1.5 border-b border-[#E5E7EB] bg-gradient-to-r from-[#FAFBFC] via-[#F5F7FA] to-[#EFF3F8] px-2 shadow-[0_1px_0_rgba(15,23,42,0.04),0_6px_20px_-18px_rgba(24,90,189,0.45)] backdrop-blur sm:h-12 sm:px-3 sm:gap-2">
    {/* Volver al listado de proyectos */}
    <Link
     href="/proyectos"
     onClick={(e) => {
      void saveAndGoHome(e)
     }}
     className="rounded-md p-1.5 text-[#475569] transition hover:bg-white hover:text-[#0F172A]"
     title="Volver a proyectos"
    >
     <ChevronLeft className="h-4 w-4" />
    </Link>

    {/* Nombre del proyecto — ocupa todo el espacio remanente */}
    <input
     value={name}
     onChange={(e) => {
      setName(e.target.value)
      markDirty()
     }}
     placeholder="Nombre del proyecto"
     className="min-w-0 flex-1 truncate border-0 bg-transparent text-sm font-semibold text-[#0F172A] outline-none placeholder:text-[#94A3B8] focus:placeholder:text-[#CBD5E1] sm:text-[15px]"
    />

    {/* Divider sutil entre identidad del proyecto y barra de menús */}
    <span aria-hidden className="hidden h-5 w-px shrink-0 bg-[#CBD5E1]/50 xl:block" />

    {/* Barra de menús estilo Word (solo xl+).
     *
     * Cada item es un wrapper `relative` con su propio dropdown anclado a `left-0 top-full`,
     * así el menú aparece SIEMPRE debajo del botón que lo abrió. Antes había un único dropdown
     * con `absolute right-0` en el contenedor raíz, lo que lo dejaba clavado al extremo derecho
     * de la barra de menús (visible en el bug: abrir "Archivo" desplegaba el menú bajo
     * "Formato/Herramientas" en vez de bajo "Archivo").
     */}
   <div data-menubar-root className="hidden items-center gap-0 xl:flex">
    {menuBar.map((m, index) => {
     // Los últimos 3 menús (Herramientas, Tabla, Ayuda) anclan su dropdown a la derecha
     // del botón para que no se salga del viewport al extenderse 220px a la derecha.
     const alignRight = index >= menuBar.length - 3
     return (
      <div key={m.id} className="relative">
       <button
        type="button"
        onClick={() => setOpenMenu((cur) => (cur === m.id ? null : m.id))}
        className={cn(
         'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
         openMenu === m.id
          ? 'bg-white text-[#185ABD] shadow-sm ring-1 ring-[#185ABD]/15'
          : 'text-[#64748B] hover:bg-white/80 hover:text-[#0F172A]'
        )}
       >
        {m.label}
       </button>
       <AnimatePresence>
        {openMenu === m.id && (
         <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ duration: 0.14 }}
          className={cn(
           'absolute top-[calc(100%+4px)] z-50 max-h-[260px] w-[220px] overflow-y-auto rounded-lg border border-[#E5E7EB] bg-white p-1 shadow-xl',
           alignRight ? 'right-0' : 'left-0'
          )}
         >
          {m.items.map((item) => (
           <button
            key={item.label}
            type="button"
            onClick={() => {
             setOpenMenu(null)
             // Pequeño delay para que el click sobre el dropdown no afecte la selección/focus
             // del editor antes de que la acción corra (ej. cut/copy/exec).
             setTimeout(() => {
              try { item.action() } catch (err) { console.error('Menu action failed:', err) }
             }, 0)
            }}
            className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-xs text-[#334155] transition-colors hover:bg-[#F1F5F9]"
           >
            <span className="truncate">{item.label}</span>
            {item.shortcut && (
             <span className="shrink-0 font-mono text-[10px] text-[#94A3B8]">{item.shortcut}</span>
            )}
           </button>
          ))}
         </motion.div>
        )}
       </AnimatePresence>
      </div>
     )
    })}
   </div>

    {/* Divider sutil entre menús y estado */}
    <span aria-hidden className="hidden h-5 w-px shrink-0 bg-[#CBD5E1]/50 lg:block" />

    {/* Plantilla activa — chip discreto, solo en pantallas amplias */}
    <div className="hidden items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-0.5 text-[10.5px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0] lg:flex">
     <CircleDot className="h-3 w-3 text-[#185ABD]" />
     <span className="max-w-[120px] truncate">
      {WORD_TEMPLATE_CARDS.find((c) => c.id === template)?.name ?? 'Plantilla'}
     </span>
    </div>

    {/* Status del proyecto — pill con color contextual */}
    <div className="relative shrink-0">
     <select
      value={status}
      onChange={(e) => {
       setStatus(e.target.value as ProjectStatus)
       markDirty()
      }}
      className={cn(
       'appearance-none rounded-full border-0 px-2.5 py-0.5 pr-6 text-[10.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-offset-1',
       status === 'draft' && 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 focus:ring-amber-400',
       status === 'review' && 'bg-sky-50 text-sky-800 ring-1 ring-sky-200 focus:ring-sky-400',
       status === 'ready' && 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 focus:ring-emerald-400'
      )}
     >
      {PROJECT_STATUSES.map((s) => (
       <option key={s} value={s}>
        {STATUS_LABEL[s]}
       </option>
      ))}
     </select>
     <ChevronDown
      className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-current opacity-60"
      aria-hidden
     />
    </div>

    {/* Botón "Diseño" — popover único que reemplaza los 4 selects de formato del documento */}
    <div data-document-design-root className="relative">
     <button
      type="button"
      onClick={() => setDocumentDesignOpen((v) => !v)}
      className={cn(
       'flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[10.5px] font-semibold transition-colors',
       documentDesignOpen
        ? 'border-[#185ABD]/40 bg-[#EFF6FF] text-[#185ABD]'
        : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
      )}
      title="Ajustes de diseño del documento"
     >
      <Columns2 className="h-3 w-3" />
      <span className="hidden sm:inline">Diseño</span>
      <ChevronDown className="h-3 w-3" />
     </button>
     <AnimatePresence>
      {documentDesignOpen && (
       <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 4 }}
        transition={{ duration: 0.14 }}
        className="absolute right-0 top-[calc(100%+4px)] z-50 w-[280px] rounded-lg border border-[#E5E7EB] bg-white p-3 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
       >
        {/* Sección: Tamaño de página */}
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
         Tamaño de página
        </p>
        <div className="mb-3 grid grid-cols-3 gap-1">
         {Object.entries(PAPER_SIZES).map(([id, cfg]) => (
          <button
           key={id}
           type="button"
           onClick={() => {
            setPaperSize(id as PaperSizeId)
            scheduleRepagination('paperSize')
           }}
           className={cn(
            'rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors',
            paperSize === id
             ? 'border-[#185ABD] bg-[#EFF6FF] text-[#185ABD]'
             : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
           )}
          >
           {cfg.label}
          </button>
         ))}
        </div>

        {/* Sección: Interlineado */}
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
         Interlineado
        </p>
        <div className="mb-3 grid grid-cols-4 gap-1">
         {(['1', '1.5', '1.75', '2'] as const).map((lh) => (
          <button
           key={lh}
           type="button"
           onClick={() => {
            setLineHeight(lh)
            scheduleRepagination('style')
           }}
           className={cn(
            'rounded-md border px-2 py-1.5 text-[11px] font-medium tabular-nums transition-colors',
            lineHeight === lh
             ? 'border-[#185ABD] bg-[#EFF6FF] text-[#185ABD]'
             : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
           )}
          >
           {lh}
          </button>
         ))}
        </div>

        {/* Sección: Espacio entre párrafos */}
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
         Espacio entre párrafos
        </p>
        <div className="mb-3 grid grid-cols-4 gap-1">
         {(['S', 'M', 'L', 'XL'] as const).map((g) => (
          <button
           key={g}
           type="button"
           onClick={() => {
            setParagraphGap(g)
            scheduleRepagination('style')
           }}
           className={cn(
            'rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors',
            paragraphGap === g
             ? 'border-[#185ABD] bg-[#EFF6FF] text-[#185ABD]'
             : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
           )}
          >
           {g}
          </button>
         ))}
        </div>

        {/* Sección: Modo de vista */}
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
         Modo de vista
        </p>
        <div className="grid grid-cols-3 gap-1">
         {(
          [
           { id: 'borrador', label: 'Borrador' },
           { id: 'diseño', label: 'Diseño' },
           { id: 'lectura', label: 'Lectura' },
          ] as const
         ).map((vm) => (
          <button
           key={vm.id}
           type="button"
           onClick={() => setViewMode(vm.id as ViewMode)}
           className={cn(
            'rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors',
            viewMode === vm.id
             ? 'border-[#185ABD] bg-[#EFF6FF] text-[#185ABD]'
             : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
           )}
          >
           {vm.label}
          </button>
         ))}
        </div>
       </motion.div>
      )}
     </AnimatePresence>
    </div>

    {/* Estado de guardado — pill compacto con color contextual */}
    <div
     className={cn(
      'flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ring-1',
      saveState === 'saving' && 'bg-sky-50 text-sky-800 ring-sky-200',
      saveState === 'saved' && 'bg-emerald-50 text-emerald-800 ring-emerald-200',
      saveState === 'error' && 'bg-red-50 text-red-800 ring-red-200',
      saveState === 'idle' && (dirty ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200')
     )}
     title="Guardado local"
    >
    <AnimatePresence mode="wait" initial={false}>
     <motion.span
      key={`${saveState}-${dirty}`}
      initial={{ opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -3 }}
      transition={{ duration: 0.16 }}
      className="flex items-center gap-1"
     >
      {saveState === 'saving' && (
       <>
        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
        <span className="hidden sm:inline">Guardando</span>
       </>
      )}
      {saveState === 'saved' && (
       <>
        <Save className="h-3 w-3 shrink-0" />
        <span className="hidden sm:inline">Guardado</span>
       </>
      )}
      {saveState === 'error' && (
       <>
        <AlertCircle className="h-3 w-3 shrink-0" />
        <span>Error</span>
       </>
      )}
      {saveState === 'idle' && (
       <>
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        <span className="hidden sm:inline">{dirty ? 'Pendiente' : 'Listo'}</span>
       </>
      )}
     </motion.span>
    </AnimatePresence>
    </div>

    {/* AI banner — chip de notificación más sutil */}
    {ribbonAiBanner && (
     <div
      className="ml-1 hidden max-w-[200px] truncate rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-medium text-emerald-800 ring-1 ring-emerald-200 sm:inline-block sm:max-w-[min(320px,calc(100vw-680px))]"
      role="status"
      title={ribbonAiBanner}
     >
      {ribbonAiBanner}
     </div>
    )}
   </header>

  {/* Toast transitorio para acciones del menú (Archivo/Ver/Herramientas…). Se ancla a la barra
   *  de menús y se autodescarta a los 3s. Visualmente discreto, no bloquea la edición. */}
  <AnimatePresence>
   {menuToast && (
    <motion.div
     key="menu-toast"
     initial={{ opacity: 0, y: -10, scale: 0.96 }}
     animate={{ opacity: 1, y: 0, scale: 1 }}
     exit={{ opacity: 0, y: -10, scale: 0.96 }}
     transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
     className="pointer-events-none fixed left-1/2 top-14 z-50 -translate-x-1/2"
    >
     <div
      className={cn(
       'pointer-events-auto flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-lg backdrop-blur',
       menuToast.kind === 'success' && 'border-emerald-200 bg-emerald-50/95 text-emerald-700',
       menuToast.kind === 'warn' && 'border-amber-200 bg-amber-50/95 text-amber-700',
       menuToast.kind === 'info' && 'border-slate-200 bg-white/95 text-slate-700'
      )}
     >
      <span>{menuToast.text}</span>
      <button
       type="button"
       onClick={() => setMenuToast(null)}
       className="rounded-full text-[10px] text-current/60 transition-opacity hover:opacity-100"
       aria-label="Cerrar aviso"
      >
       ✕
      </button>
     </div>
    </motion.div>
   )}
  </AnimatePresence>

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
      <button
       type="button"
       className={ribbonBtn}
       title="Deshacer (⌘Z / Ctrl+Z)"
       onClick={() => {
        // Prioriza snapshots propios (cambios lógicos como AI accept); si no hay, intenta el undo
        // del contenteditable activo.
        if (!popUndo()) exec('undo')
       }}
      >
       <Undo2 className="h-4 w-4" />
      </button>
      <button
       type="button"
       className={ribbonBtn}
       title="Rehacer (⇧⌘Z / Ctrl+Y)"
       onClick={() => {
        if (!popRedo()) exec('redo')
       }}
      >
       <Redo2 className="h-4 w-4" />
      </button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Pegar (⌘V / Ctrl+V)" onClick={handlePaste}><ClipboardPaste className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Cortar" onClick={() => exec('cut')}><Scissors className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Copiar" onClick={() => exec('copy')}><Copy className="h-4 w-4" /></button>
      <button
       type="button"
       className={cn(ribbonBtn, formatPainterArmed && 'border-[#93C5FD] bg-[#EFF6FF] ring-1 ring-[#93C5FD]/60')}
       title={formatPainterArmed ? 'Selecciona el texto destino para aplicar el formato copiado' : 'Copiar formato'}
       onClick={() => {
        if (formatPainterArmed) {
         applyCapturedFormatting()
        } else {
         captureFormatting()
        }
       }}
      >
       <PaintBucket className="h-4 w-4" />
      </button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-2 text-xs" onChange={(e) => applyFontName(e.target.value)} value={fontFamily}>
       <option>Arial</option><option>Times New Roman</option><option>Calibri</option><option>Georgia</option><option>Verdana</option>
      </select>
      <select
       className="h-9 rounded border border-[#D1D1D1] bg-white px-1 text-xs"
       onChange={(e) => applyFontSize(e.target.value)}
       value={fontSizePtToBucket(fontSizePt)}
      >
       <option value="1">8</option>
       <option value="2">10</option>
       <option value="3">12</option>
       <option value="4">14</option>
       <option value="5">18</option>
       <option value="6">24</option>
       <option value="7">32</option>
      </select>
      <button type="button" className={ribbonBtn} title="Aumentar tamaño" onClick={() => stepFontSize(1)}><Type className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Reducir tamaño" onClick={() => stepFontSize(-1)}><TextCursorInput className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Borrar formato" onClick={() => exec('removeFormat')}><Eraser className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.bold && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Negrita" onClick={() => insertFormat('bold')}><Bold className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.italic && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Cursiva" onClick={() => insertFormat('italic')}><Italic className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.underline && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Subrayado" onClick={() => insertFormat('underline')}><Underline className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.strikeThrough && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Tachado" onClick={() => insertFormat('strikeThrough')}><Strikethrough className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.subscript && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Subíndice" onClick={() => insertFormat('subscript')}><Subscript className="h-4 w-4" /></button>
      <button type="button" className={cn(ribbonBtn, formatState.superscript && 'border-[#93C5FD] bg-[#EFF6FF]')} title="Superíndice" onClick={() => insertFormat('superscript')}><Superscript className="h-4 w-4" /></button>
      {/* Color de texto */}
      <div className="relative">
       <div className="flex items-stretch">
        <button
         type="button"
         className={cn(ribbonBtn, 'pr-1')}
         title="Aplicar color"
         onClick={() => applyTextColor(textColor)}
        >
         <div className="flex flex-col items-center justify-center gap-0.5">
          <Palette className="h-4 w-4" />
          <span className="block h-1 w-4 rounded-sm" style={{ background: textColor }} />
         </div>
        </button>
        <button
         type="button"
         className={cn(ribbonBtn, 'min-w-[1.25rem] px-1')}
         title="Elegir color de texto"
         onClick={() => setRibbonPopover((cur) => (cur === 'textColor' ? null : 'textColor'))}
        >
         <ChevronDown className="h-3 w-3" />
        </button>
       </div>
       {ribbonPopover === 'textColor' && (
        <ColorPickerPopover
         label="Color de texto"
         current={textColor}
         onPick={(c) => { applyTextColor(c); setRibbonPopover(null) }}
         onClose={() => setRibbonPopover(null)}
         onClear={() => { applyTextColor('#000000'); setRibbonPopover(null) }}
        />
       )}
      </div>
      {/* Resaltado */}
      <div className="relative">
       <div className="flex items-stretch">
        <button
         type="button"
         className={cn(ribbonBtn, 'pr-1')}
         title="Aplicar resaltado"
         onClick={() => applyHighlight(highlightColor)}
        >
         <div className="flex flex-col items-center justify-center gap-0.5">
          <Highlighter className="h-4 w-4" />
          <span className="block h-1 w-4 rounded-sm" style={{ background: highlightColor }} />
         </div>
        </button>
        <button
         type="button"
         className={cn(ribbonBtn, 'min-w-[1.25rem] px-1')}
         title="Elegir color de resaltado"
         onClick={() => setRibbonPopover((cur) => (cur === 'highlight' ? null : 'highlight'))}
        >
         <ChevronDown className="h-3 w-3" />
        </button>
       </div>
       {ribbonPopover === 'highlight' && (
        <ColorPickerPopover
         label="Resaltado"
         current={highlightColor}
         onPick={(c) => { applyHighlight(c); setRibbonPopover(null) }}
         onClose={() => setRibbonPopover(null)}
         onClear={() => { applyHighlight('transparent'); setRibbonPopover(null) }}
        />
       )}
      </div>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Viñetas" onClick={() => insertList(false)}><List className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Numeración" onClick={() => insertList(true)}><ListOrdered className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Multinivel" onClick={insertMultilevelList}><ListChecks className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Disminuir sangría" onClick={() => exec('outdent')}><IndentDecrease className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Aumentar sangría" onClick={() => exec('indent')}><IndentIncrease className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Ordenar selección alfabéticamente" onClick={sortSelection}><ArrowDownWideNarrow className="h-4 w-4" /></button>
      <button
       type="button"
       className={cn(ribbonBtn, showFormatMarks && 'border-[#93C5FD] bg-[#EFF6FF]')}
       title="Marcas de formato"
       onClick={() => setShowFormatMarks((v) => !v)}
      >
       <Pilcrow className="h-4 w-4" />
      </button>
      <button type="button" className={ribbonBtn} title="Alinear izquierda" onClick={() => exec('justifyLeft')}><AlignLeft className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Centrar" onClick={() => exec('justifyCenter')}><AlignCenter className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Alinear derecha" onClick={() => exec('justifyRight')}><AlignRight className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Justificar" onClick={() => exec('justifyFull', undefined, 'style')}><AlignJustify className="h-4 w-4" /></button>
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-1 text-xs" value={lineHeight} onChange={(e) => { setLineHeight(e.target.value as '1' | '1.5' | '1.75' | '2'); scheduleRepagination('style') }}><option value="1">1.0</option><option value="1.5">1.5</option><option value="1.75">1.75</option><option value="2">2.0</option></select>
      {/* Sombreado */}
      <div className="relative">
       <button
        type="button"
        className={ribbonBtn}
        title="Sombreado"
        onClick={() => setRibbonPopover((cur) => (cur === 'shading' ? null : 'shading'))}
       >
        <PaintBucket className="h-4 w-4" />
       </button>
       {ribbonPopover === 'shading' && (
        <ColorPickerPopover
         label="Sombreado de párrafo"
         current="#F1F5F9"
         onPick={(c) => { applyParagraphShading(c); setRibbonPopover(null) }}
         onClose={() => setRibbonPopover(null)}
         onClear={() => { applyParagraphShading(null); setRibbonPopover(null) }}
        />
       )}
      </div>
      {/* Bordes */}
      <div className="relative">
       <button
        type="button"
        className={ribbonBtn}
        title="Bordes"
        onClick={() => setRibbonPopover((cur) => (cur === 'borders' ? null : 'borders'))}
       >
        <Table className="h-4 w-4" />
       </button>
       {ribbonPopover === 'borders' && (
        <div
         className="absolute left-0 top-full z-50 mt-1 w-44 rounded-md border border-[#D1D1D1] bg-white p-1 shadow-lg"
         onMouseDown={(e) => e.preventDefault()}
        >
         {[
          { id: 'bottom' as const, label: 'Borde inferior' },
          { id: 'top' as const, label: 'Borde superior' },
          { id: 'all' as const, label: 'Marco completo' },
          { id: 'none' as const, label: 'Sin borde' },
         ].map((opt) => (
          <button
           key={opt.id}
           type="button"
           className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-[#F3F2F1]"
           onClick={() => { applyParagraphBorder(opt.id); setRibbonPopover(null) }}
          >
           <span>{opt.label}</span>
          </button>
         ))}
        </div>
       )}
      </div>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      {/* Dropdown de estilo de párrafo: "Normal", "Título 1-3", "Cita", "Código" */}
      <div className="relative">
       <button
        type="button"
        className={cn(
         'flex h-9 items-center gap-1.5 rounded border border-[#D1D1D1] bg-white px-3 text-xs text-[#323130] hover:bg-[#F3F2F1]'
        )}
        title="Estilo de párrafo"
        onClick={() => setRibbonPopover((cur) => (cur === 'paragraphStyle' ? null : 'paragraphStyle'))}
       >
        <span className="min-w-[5.5rem] text-left">
         {PARAGRAPH_STYLE_LABELS[activeParagraphStyle] ?? 'Normal'}
        </span>
        <ChevronDown className="h-3 w-3" />
       </button>
       {ribbonPopover === 'paragraphStyle' && (
        <div
         className="absolute left-0 top-full z-50 mt-1 w-56 rounded-md border border-[#D1D1D1] bg-white p-1 shadow-lg"
         onMouseDown={(e) => e.preventDefault()}
        >
         {(['normal', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre'] as const).map((style) => (
          <button
           key={style}
           type="button"
           className={cn(
            'flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-[#F3F2F1]',
            activeParagraphStyle === style && 'bg-[#EFF6FF] text-[#185ABD]'
           )}
           onClick={() => { applyParagraphStyle(style); setRibbonPopover(null) }}
          >
           <span
            className={cn(
             style === 'h1' && 'text-base font-semibold',
             style === 'h2' && 'text-sm font-semibold',
             style === 'h3' && 'font-semibold',
             style === 'h4' && 'font-medium',
             style === 'blockquote' && 'italic text-[#525252]',
             style === 'pre' && 'font-mono'
            )}
           >
            {PARAGRAPH_STYLE_LABELS[style]}
           </span>
           {activeParagraphStyle === style && <Check className="h-3 w-3" />}
          </button>
         ))}
        </div>
       )}
      </div>
      <button type="button" className={ribbonBtn} title="Título 2 rápido" onClick={insertHeading}><Heading2 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Título 3 rápido" onClick={() => exec('formatBlock', 'h3')}><Heading3 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Aplicar base APA" onClick={applyApaBase}><Columns2 className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1">
      <button
       type="button"
       className={cn(ribbonBtn, findReplaceOpen && 'border-[#93C5FD] bg-[#EFF6FF]')}
       title="Buscar (⌘F / Ctrl+F)"
       onClick={() => setFindReplaceOpen((v) => !v)}
      >
       <Search className="h-4 w-4" />
      </button>
      <button
       type="button"
       className={cn(ribbonBtn, findReplaceOpen && 'border-[#93C5FD] bg-[#EFF6FF]')}
       title="Reemplazar (⌘H / Ctrl+H)"
       onClick={() => setFindReplaceOpen(true)}
      >
       <Replace className="h-4 w-4" />
      </button>
      <button type="button" className={ribbonBtn} title="Seleccionar todo" onClick={() => exec('selectAll')}><FileSearch className="h-4 w-4" /></button>
     </div>
     </div>
    </div>
   </div>
  </div>
  )}

  {/* Panel flotante Buscar/Reemplazar, anclado debajo de la ribbon. */}
  {findReplaceOpen && (
   <div className="pointer-events-none fixed right-4 top-[6.5rem] z-50 flex justify-end sm:top-[7rem]">
    <div
     className="pointer-events-auto w-[320px] rounded-md border border-[#D1D1D1] bg-white p-3 shadow-xl wordy-toolbar-pop"
     onMouseDown={(e) => e.stopPropagation()}
    >
     <div className="mb-2 flex items-center justify-between">
      <span className="text-xs font-semibold text-[#323130]">Buscar y reemplazar</span>
      <button
       type="button"
       className="rounded p-1 text-[#605E5C] hover:bg-[#F3F2F1]"
       onClick={() => {
        setFindReplaceOpen(false)
        setFindMatchCount(null)
        // Limpiar resaltados al cerrar.
        const editor = resolveRibbonExecEditor()
        if (editor) {
         const prevMarks = (editor as HTMLElement).querySelectorAll('mark.wordy-find-hit')
         prevMarks.forEach((m) => {
          const parent = m.parentNode
          while (m.firstChild) parent?.insertBefore(m.firstChild, m)
          parent?.removeChild(m)
         })
         ;(editor as HTMLElement).normalize()
        }
       }}
       title="Cerrar"
      >
       <X className="h-3.5 w-3.5" />
      </button>
     </div>
     <div className="space-y-2">
      <div>
       <label className="mb-1 block text-[10px] uppercase tracking-wide text-[#605E5C]">Buscar</label>
       <input
        type="text"
        value={findQuery}
        onChange={(e) => setFindQuery(e.target.value)}
        onKeyDown={(e) => {
         if (e.key === 'Enter') {
          e.preventDefault()
          runFind(findQuery)
         } else if (e.key === 'Escape') {
          e.preventDefault()
          setFindReplaceOpen(false)
         }
        }}
        className="h-8 w-full rounded border border-[#D1D1D1] bg-white px-2 text-xs focus:border-[#185ABD] focus:outline-none focus:ring-1 focus:ring-[#185ABD]/40"
        placeholder="Texto a buscar"
        autoFocus
       />
      </div>
      <div>
       <label className="mb-1 block text-[10px] uppercase tracking-wide text-[#605E5C]">Reemplazar con</label>
       <input
        type="text"
        value={replaceWith}
        onChange={(e) => setReplaceWith(e.target.value)}
        className="h-8 w-full rounded border border-[#D1D1D1] bg-white px-2 text-xs focus:border-[#185ABD] focus:outline-none focus:ring-1 focus:ring-[#185ABD]/40"
        placeholder="Texto nuevo"
       />
      </div>
      <div className="flex items-center justify-between gap-1.5 pt-1">
       <div className="text-[11px] text-[#605E5C]">
        {findMatchCount === null ? '\u00A0' : findMatchCount === 0 ? 'Sin coincidencias' : `${findMatchCount} coincidencia${findMatchCount === 1 ? '' : 's'}`}
       </div>
       <div className="flex items-center gap-1">
        <button
         type="button"
         className="h-7 rounded border border-[#D1D1D1] bg-white px-2 text-[11px] hover:bg-[#F3F2F1]"
         onClick={() => runFind(findQuery)}
        >
         Buscar
        </button>
        <button
         type="button"
         className="h-7 rounded border border-[#D1D1D1] bg-white px-2 text-[11px] hover:bg-[#F3F2F1]"
         onClick={() => runReplace(findQuery, replaceWith, 'one')}
        >
         Reemplazar
        </button>
        <button
         type="button"
         className="h-7 rounded bg-[#185ABD] px-2 text-[11px] text-white hover:bg-[#0F4FB0]"
         onClick={() => runReplace(findQuery, replaceWith, 'all')}
        >
         Todo
        </button>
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

    {/* Panel lateral (todas las pestañas salvo IA en escritorio ancho IA).
     *
     * Animación: en `editorViewportWide` (≥1100px) el ancho transiciona 0 → 340px con la
     * misma curva del chat dock (380ms, cubic-bezier(0.4, 0, 0.2, 1)). Esto reemplaza el
     * antiguo `hidden` instantáneo cuando `sidebarTab === 'home'` y hace que el lienzo
     * (que ahora está `items-center` siempre) se deslice suavemente a la derecha al
     * tomar espacio desde la izquierda. En narrow viewport (<1100px), seguimos usando
     * overlay fijo con translateX para no comer espacio de lectura.
     */}
    <aside
     className={cn(
      'z-40 flex shrink-0 flex-col bg-white',
      // El borde derecho solo cuando el panel está visiblemente abierto en desktop wide:
      // así, durante transiciones a/desde el chat dock no queda un 1px line residual
      // entre side-nav y chat dock cuando el panel lateral está a width:0.
      editorViewportWide && sidePanelAnimation.isAnimatingIn && 'md:border-r md:border-[#D1D1D1]',
      // En narrow, mantenemos el borde siempre como antes (overlay con borde derecho).
      !editorViewportWide && 'border-r border-[#D1D1D1]',
      // Mobile/narrow: overlay fijo deslizable.
      'max-md:fixed max-md:inset-y-0 max-md:left-[92px] max-md:z-40 max-md:w-[min(100%,360px)] max-md:shadow-xl max-md:transition-transform',
      mobileSidebar ? 'max-md:translate-x-0' : 'max-md:-translate-x-full',
      // Mobile/narrow: oculto cuando estamos en home (no hay panel que mostrar).
      hideAsideFully && 'max-md:hidden',
      // Desktop wide: layout relativo + overflow-hidden para clip durante la animación de width.
      'md:relative md:translate-x-0 md:overflow-hidden'
     )}
     // Bug previo: cuando `sidebarTab` pasaba de 'analysis' a 'ai', el side aside se ocultaba
     // con `md:hidden` (display:none) INSTANTÁNEAMENTE, lo que hacía que el lienzo se
     // recolocara, y un instante después el chat dock arrancaba su animación de width 0→460,
     // recolocándolo otra vez. Sensación: "se cierra y se abre".
     //
     // Fix: el side aside ya NO se oculta con display:none en desktop wide. Cuando
     // `sidebarTab === 'ai'`, `sidePanelLogicallyOpen` es false → su width anima 340→0 en
     // PARALELO con el chat dock animando 0→460, con la misma curva y duración. La suma de
     // ambos anchos cambia de forma continua, así que el lienzo (`items-center`) se desliza
     // suavemente sin saltos ni "cerrar y volver a abrir".
     style={
      editorViewportWide
       ? {
          width: sidePanelAnimation.isAnimatingIn ? sidePanelWidthPx : 0,
          transition: `width ${CHAT_PANEL_ANIMATION_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`,
         }
       : undefined
     }
    >
     <div
      className={cn(
       'flex h-full min-h-0 flex-1 flex-col',
       // En desktop wide forzamos un ancho fijo del contenido para que NO se aplaste mientras
       // el aside anima de 0→340 (lo que produciría reflow molesto). El overflow-hidden del
       // aside se encarga de clipear lo que sobre.
       editorViewportWide && 'md:w-[340px] md:shrink-0',
       // El panel `sections` ahora trae su propio chrome (header + lista scrollable interna),
       // así que no le aplicamos padding ni scroll desde el contenedor.
       sidebarTab === 'ai' || sidebarTab === 'analysis' || sidebarTab === 'sections'
        ? 'overflow-hidden p-0'
        : 'overflow-y-auto p-3 sm:p-4'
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
         initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
         animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
         exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }}
         transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
         className="flex h-full flex-col"
        >
         {/* Header: estilo chat-dock — título + contador + acciones discretas. */}
         <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-white/95 px-4 py-3 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2">
           <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#185ABD] to-[#0EA5E9] text-white shadow-sm">
            <List className="h-3.5 w-3.5" />
           </div>
           <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#0F172A]">Apartados</p>
            <p className="truncate text-[10px] text-[#64748B]">
             {sections.length} {sections.length === 1 ? 'sección' : 'secciones'}
            </p>
           </div>
          </div>
          <button
           type="button"
           onClick={() => syncTableOfContentsSection(sections, { persistChange: true })}
           className="rounded-md p-1.5 text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0F172A]"
           title="Actualizar tabla de contenido"
           aria-label="Actualizar tabla de contenido"
          >
           <ListChecks className="h-4 w-4" />
          </button>
         </div>

         {/* Acciones primarias: bloque sticky de "Nuevo apartado" como un quick action. */}
         <div className="px-3 pt-3">
          <button
           type="button"
           onClick={addSection}
           className="group flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-gradient-to-b from-white to-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#475569] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/60 hover:bg-primary/5 hover:text-primary"
          >
           <Plus className="h-3.5 w-3.5 transition-transform group-hover:rotate-90" />
           Nuevo apartado
          </button>
         </div>

         {/* Lista de secciones — cards estilo conversación, con preview y acciones en hover. */}
         <ul className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3 [scrollbar-width:thin]">
          {sections.length === 0 && (
           <li className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4 text-center">
            <p className="text-[11px] text-[#94A3B8]">Aún no hay apartados.</p>
            <p className="mt-1 text-[10px] text-[#CBD5E1]">Crea uno arriba para empezar.</p>
           </li>
          )}
          {sections.map((s, idx) => {
           const isActive = selectedId === s.id
           const preview = htmlPreview(s.body) || ''
           const wordCount = preview ? preview.trim().split(/\s+/).filter(Boolean).length : 0
           return (
            <li
             key={s.id}
             className={cn(
              'group relative overflow-hidden rounded-xl border bg-white transition-all duration-200',
              isActive
               ? 'border-primary/50 shadow-[0_2px_8px_-2px_rgba(24,90,189,0.18)] ring-1 ring-primary/30'
               : 'border-[#E5E7EB] hover:-translate-y-0.5 hover:border-[#CBD5E1] hover:shadow-sm'
             )}
            >
             {/* Indicador lateral cuando está activo (estilo chat dock con la respuesta activa). */}
             {isActive && (
              <span className="absolute inset-y-2 left-0 w-0.5 rounded-r bg-gradient-to-b from-[#185ABD] to-[#0EA5E9]" />
             )}
             <button
              type="button"
              className="block w-full px-3 py-2.5 text-left"
              onClick={() => {
               setSelectedId(s.id)
               activeSectionIdRef.current = s.id
               sectionContainerRefs.current[s.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
             >
              <div className="flex items-start justify-between gap-2">
               <div className="min-w-0 flex-1">
                <span className={cn('block break-words text-[11px] font-bold leading-snug', isActive ? 'text-primary' : 'text-[#0F172A]')}>
                 {s.title || 'Sin título'}
                </span>
                <span className="mt-1 block line-clamp-2 text-[10px] leading-relaxed text-[#64748B]">
                 {preview || <em className="text-[#CBD5E1]">Vacío</em>}
                </span>
               </div>
               <span className={cn(
                'shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold tabular-nums',
                isActive ? 'bg-primary/10 text-primary' : 'bg-[#F1F5F9] text-[#64748B]'
               )}>
                {wordCount}
               </span>
              </div>
             </button>
             {/* Acciones — visibles siempre pero discretas; se realzan en hover. */}
             <div className="flex items-center justify-between gap-1 border-t border-[#F1F5F9] bg-[#FAFBFC] px-2 py-1">
              <div className="flex gap-0.5">
               <button
                type="button"
                className="rounded-md p-1 text-[#94A3B8] transition hover:bg-white hover:text-[#0F172A] disabled:opacity-30"
                disabled={idx === 0}
                onClick={() => moveSection(s.id, -1)}
                aria-label="Subir"
                title="Mover arriba"
               >
                <ChevronUp className="h-3 w-3" />
               </button>
               <button
                type="button"
                className="rounded-md p-1 text-[#94A3B8] transition hover:bg-white hover:text-[#0F172A] disabled:opacity-30"
                disabled={idx === sections.length - 1}
                onClick={() => moveSection(s.id, 1)}
                aria-label="Bajar"
                title="Mover abajo"
               >
                <ChevronDown className="h-3 w-3" />
               </button>
              </div>
              <span className="text-[9px] font-medium uppercase tracking-wider text-[#94A3B8]">#{idx + 1}</span>
              <button
               type="button"
               className="rounded-md p-1 text-[#94A3B8] transition hover:bg-red-50 hover:text-red-600"
               onClick={() => removeSection(s.id)}
               aria-label="Eliminar apartado"
               title="Eliminar"
              >
               <Trash2 className="h-3 w-3" />
              </button>
             </div>
            </li>
           )
          })}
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
         // Animación unificada con el resto del panel lateral y el chat dock: misma curva
         // (cubic-bezier(0.22, 1, 0.36, 1)) y duración (~260ms), encadenada con la
         // transición de width del `<aside>` para que el contenido aparezca dentro del
         // panel mientras éste se abre, sin "popping" abrupto.
         initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
         animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
         exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }}
         transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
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
       /** Columna: items-center alinea el lienzo en el eje horizontal (como Word).
        *
        * Importante: mantenemos `items-center` también con el chat dock abierto.
        * Antes la columna cambiaba a `items-start` + `pl-8 pr-6` + `mr-auto` en el lienzo
        * en cuanto `docAiDockExpanded` se volvía true (que ocurre con `mounted = true`,
        * 2 rAFs antes de que el dock empezara su transición de width). Eso causaba que el
        * lienzo "saltara a la izquierda" instantáneamente y luego se viera empujado a la
        * derecha por el dock creciendo. Manteniendo `items-center` siempre, el lienzo
        * permanece centrado en el espacio restante del flex y se desliza suavemente a la
        * derecha a medida que el dock toma espacio desde la izquierda (porque el centro
        * del flex-space se desplaza con la misma curva de easing del dock).
        */
       'flex min-h-0 flex-1 flex-col overflow-x-auto overflow-y-auto bg-transparent',
       editorViewportWide && 'items-center px-6 py-8 pb-20',
       !editorViewportWide && 'items-start px-3 py-4 sm:px-6 sm:py-6'
      )}
      data-editor-scroll-root="true"
     >
      <div
       className="flex min-h-0 shrink-0 flex-col items-start"
       style={{
        width: `${pageWidthPx}px`,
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
               // Sin ring permanente al seleccionar: el usuario pidió texto limpio. La selección
               // se sigue indicando vía sidebar/breadcrumb. Mantenemos el highlight temporal de
               // navegación (TOC → click) porque es un destello breve, no un borde permanente.
               sectionHighlightId === section.id && 'rounded-md shadow-[0_0_0_4px_rgba(234,179,8,0.35)] ring-amber-400/90'
              )}
              >
               {block.isFirstBlock && (
                <>
                 <label className="sr-only" htmlFor={`section-title-${section.id}`}>
                  Título del apartado
                 </label>
                 <textarea
                  id={`section-title-${section.id}`}
                  value={section.title}
                  rows={1}
                  // Auto-resize en montaje y en cambios externos: el ref callback se vuelve a
                  // ejecutar en cada render (por ser inline). Sin esto, un título largo cargado
                  // del backend renderiza con altura de 1 línea y se ve cortado verticalmente.
                  ref={(el) => {
                   if (!el) return
                   el.style.height = 'auto'
                   el.style.height = `${el.scrollHeight}px`
                  }}
                  onFocus={() => {
                   setSelectedId(section.id)
                   activeSectionIdRef.current = section.id
                  }}
                  onChange={(e) => {
                   updateSection(section.id, { title: e.target.value })
                   // Auto-grow mientras se escribe: reset → recompute → set.
                   e.currentTarget.style.height = 'auto'
                   e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`
                  }}
                  onKeyDown={(e) => {
                   // Enter en un título nunca debería insertar salto de línea: lo
                   // tratamos como "confirmar" → blur (dispara onBlur que sincroniza TOC).
                   if (e.key === 'Enter') {
                    e.preventDefault()
                    e.currentTarget.blur()
                   }
                  }}
                  onBlur={() => {
                   syncTableOfContentsSection(sections, { persistChange: true })
                  }}
                  className="mb-3 block w-full resize-none overflow-hidden border-0 border-b-2 border-[#E1DFDD] bg-transparent pb-2 font-serif text-xl font-bold leading-tight text-[#201F1E] outline-none focus:border-primary sm:text-2xl"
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
                onPaste={(event) => {
                 // Si el clipboard contiene una imagen (p. ej. captura de pantalla
                 // o copy desde otra web), interceptamos: subimos al backend y
                 // dejamos pegar el `<img>` con URL definitiva. Para texto seguimos
                 // el flujo nativo del navegador.
                 const items = Array.from(event.clipboardData?.items ?? [])
                 const imageItem = items.find((it) => it.kind === 'file' && it.type.startsWith('image/'))
                 if (!imageItem) return
                 const file = imageItem.getAsFile()
                 if (!file) return
                 event.preventDefault()
                 void uploadAndInsertImage(file, { editor: event.currentTarget })
                }}
                onDragOver={(event) => {
                 // Habilita el drop indicando al navegador que aceptamos archivos
                 // en este target (sin esto, drop nunca dispara).
                 if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) {
                  event.preventDefault()
                 }
                }}
                onDrop={(event) => {
                 const files = Array.from(event.dataTransfer?.files ?? [])
                 const image = files.find((f) => f.type.startsWith('image/'))
                 if (!image) return
                 event.preventDefault()
                 // Mover el caret al punto de drop para que insertHTML lo respete.
                 // Algunos browsers no exponen API estándar; usamos
                 // `caretRangeFromPoint` (Chromium/Safari) o el fallback.
                 const target = event.currentTarget
                 type DocWithCaretRange = Document & {
                  caretRangeFromPoint?: (x: number, y: number) => Range | null
                 }
                 const docWithCaret = document as DocWithCaretRange
                 const range = docWithCaret.caretRangeFromPoint?.(event.clientX, event.clientY) ?? null
                 if (range) {
                  const sel = window.getSelection()
                  sel?.removeAllRanges()
                  sel?.addRange(range)
                 }
                 void uploadAndInsertImage(image, { editor: target })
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

 {selectionToolbar && (() => {
  const wordCount = selectionToolbar.text.split(/\s+/).length
  const renderQuickButton = (
   action: 'improve' | 'shorten' | 'expand' | 'proofread' | 'translate',
   Icon: ComponentType<{ className?: string }>,
   label: string
  ) => {
   const isThisAction = inlineProcessing && inlineProcessingAction === action
   return (
    <button
     type="button"
     disabled={inlineProcessing}
     className={cn(
      'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors duration-150',
      inlineProcessing && !isThisAction
       ? 'opacity-40'
       : 'hover:bg-white/10',
      isThisAction && 'wordy-toolbar-button-active bg-white/15'
     )}
     onClick={() =>
      void runInlineCommand(
       { kind: 'quick', action },
       'selection',
       selectionToolbar.sectionId,
       selectionToolbar.blockIndex,
       selectionToolbar.text
      )
     }
    >
     {isThisAction ? (
      <Loader2 className="h-3 w-3 animate-spin" />
     ) : (
      <Icon className="h-3 w-3" />
     )}{' '}
     {label}
    </button>
   )
  }
  // Key incluye sección+bloque: si el usuario salta a otro bloque, React remonta el wrapper y
  // la animación de entrada se replay. Dentro del mismo bloque (drag de selección), no remonta:
  // la posición se actualiza vía style, sin animación de pop que distraiga.
  const toolbarKey = `${selectionToolbar.sectionId}__${selectionToolbar.blockIndex}`
  return (
   <div
    key={toolbarKey}
    data-selection-toolbar="true"
    className="pointer-events-none fixed z-[120] -translate-x-1/2 -translate-y-full"
    style={{ left: selectionToolbar.x, top: selectionToolbar.y }}
    onMouseDown={(e) => {
     // preventDefault: no perder la selección al hacer mousedown sobre la toolbar.
     // stopPropagation: defensa extra para que el listener global `mousedown` no
     // cierre la toolbar antes de que dispare el `click` del botón.
     e.preventDefault()
     e.stopPropagation()
    }}
   >
    <div
     className={cn(
      'wordy-toolbar-pop pointer-events-auto flex flex-col items-stretch gap-1 rounded-2xl border border-[#1E293B]/40 bg-[#0F172A]/80 p-1.5 text-white shadow-[0_12px_30px_rgba(2,6,23,0.35)] backdrop-blur'
     )}
    >
     <div className="flex items-center gap-1">
     {renderQuickButton('improve', Sparkles, 'Mejorar')}
     {wordCount >= 5 && (
      <>
       {renderQuickButton('shorten', Shrink, 'Acortar')}
       {renderQuickButton('expand', Expand, 'Expandir')}
      </>
     )}
     {renderQuickButton('proofread', Check, 'Corregir')}
     {renderQuickButton('translate', Languages, 'Traducir')}
     <button
      type="button"
      disabled={inlineProcessing}
      className={cn(
       'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition',
       inlineProcessing ? 'opacity-40' : 'hover:bg-white/10'
      )}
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
    {inlineProcessing && (
     <div className="wordy-status-fade-in flex flex-col gap-1 rounded-lg bg-white/5 px-2 py-1.5">
      <div className="flex items-center gap-1.5">
       <Loader2 className="h-3 w-3 animate-spin text-[#93C5FD]" />
       <p className="text-[10px] font-medium text-white/80">
        {inlinePhase === 'dispatching'
         ? 'Enviando solicitud…'
         : inlinePhase === 'connecting'
         ? 'Conectando con IA…'
         : 'IA escribiendo…'}
       </p>
      </div>
      {inlinePreviewText && (
       <div
        ref={inlinePreviewScrollRef}
        className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-snug text-white/90 [scrollbar-width:thin]"
       >
        {inlinePreviewText}
        <span className="ml-0.5 inline-block h-2 w-1 animate-pulse bg-white/70 align-middle" aria-hidden />
       </div>
      )}
     </div>
    )}
    {inlineError && !inlineProcessing && (
     <div className="wordy-status-fade-in flex items-start gap-1.5 rounded-lg bg-red-500/15 px-2 py-1 text-[10px] leading-tight text-red-100">
      <span className="flex-1">{inlineError}</span>
      <button
       type="button"
       onClick={() => setInlineError(null)}
       className="text-[10px] font-semibold text-red-200 hover:text-white"
       aria-label="Cerrar error"
      >
       ✕
      </button>
     </div>
    )}
    </div>
   </div>
  )
 })()}
 {inlineComposer && (
  <div
   key={`${inlineComposer.sectionId}__${inlineComposer.blockIndex}__${inlineComposer.mode}`}
   data-inline-composer="true"
   className="pointer-events-none fixed z-[130] w-[min(480px,92vw)] -translate-x-1/2"
   style={{ left: inlineComposer.x, top: inlineComposer.y }}
   onMouseDown={(e) => e.stopPropagation()}
  >
   <form
    className="wordy-composer-pop pointer-events-auto rounded-2xl border border-[#1E293B]/50 bg-[#0F172A]/80 p-3 text-white shadow-[0_16px_35px_rgba(2,6,23,0.45)] backdrop-blur"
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
      onKeyDown={(e) => {
       if (e.key === 'Escape') {
        e.preventDefault()
        setInlineComposer(null)
        setInlinePrompt('')
       }
      }}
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
    {inlineProcessing && (
     <div className="wordy-status-fade-in mt-2 rounded-lg bg-white/5 px-2 py-1.5">
      <div className="flex items-center gap-1.5">
       <Loader2 className="h-3 w-3 animate-spin text-[#93C5FD]" />
       <p className="text-[10px] font-medium text-white/80">
        {inlinePhase === 'dispatching'
         ? 'Enviando solicitud…'
         : inlinePhase === 'connecting'
         ? 'Conectando con IA…'
         : 'IA escribiendo…'}
       </p>
      </div>
      {inlinePreviewText && (
       <div
        ref={inlineComposerPreviewScrollRef}
        className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-[11px] leading-snug text-white/90 [scrollbar-width:thin]"
       >
        {inlinePreviewText}
        <span className="ml-0.5 inline-block h-2 w-1 animate-pulse bg-white/70 align-middle" aria-hidden />
       </div>
      )}
     </div>
    )}
    {inlineError && !inlineProcessing && (
     <div className="wordy-status-fade-in mt-2 flex items-start gap-1.5 rounded-lg bg-red-500/15 px-2 py-1 text-[11px] leading-tight text-red-100">
      <span className="flex-1">{inlineError}</span>
      <button
       type="button"
       onClick={() => setInlineError(null)}
       className="text-[11px] font-semibold text-red-200 hover:text-white"
       aria-label="Cerrar error"
      >
       ✕
      </button>
     </div>
    )}
   </form>
  </div>
 )}
  </div>
 )
}
