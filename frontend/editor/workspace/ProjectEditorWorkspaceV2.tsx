'use client'

import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { DocumentAnalysisPanel } from '@/components/ai/DocumentAnalysisPanel'
import { EditorAIChatPanel } from '@/components/ai/EditorAIChatPanel'
import { EditorConfirmDialog } from '@/components/editor/EditorConfirmDialog'
import { EditorDocumentCanvas } from '@/components/editor/EditorDocumentCanvas'
import { EditorDocumentLoader } from '@/components/editor/EditorDocumentLoader'
import { EditorReferencesPanel, normalizeCitationsLoaded } from '@/components/editor/EditorReferencesPanel'
import { EditorChangeHistoryPanel } from '@/components/editor/EditorChangeHistoryPanel'
import { EditorSidePanelAnimate } from '@/components/editor/EditorSidePanelAnimate'
import { EditorSearchPanel } from '@/components/editor/EditorSearchPanel'
import { EditorStatusBar } from '@/components/editor/EditorStatusBar'
import { EditorSelectionAIToolbar } from '@/components/editor/EditorSelectionAIToolbar'
import { EditorSuperDocKeyboardShortcuts } from '@/components/editor/EditorSuperDocKeyboardShortcuts'
import { EditorSuperDocRibbon } from '@/components/editor/EditorSuperDocRibbon'
import { SuperDocUIRegisterBridge } from '@/components/editor/SuperDocUIRegisterBridge'
import { EditorWorkspaceHeader } from '@/components/editor/EditorWorkspaceHeader'
import { EditorWorkspaceNavRail } from '@/components/editor/EditorWorkspaceNavRail'
import { EditorChatPanelResizeHandle } from '@/components/editor/EditorChatPanelResizeHandle'
import { SuperDocWorkspaceEditor, type SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'
import { useActiveSection } from '@/hooks/editor/useActiveSection'
import { useEditorChangeHistory } from '@/hooks/editor/useEditorChangeHistory'
import { useDocumentSnapshots } from '@/hooks/editor/useDocumentSnapshots'
import { useSectionContentStats } from '@/hooks/editor/useSectionContentStats'
import { useEditorZoom } from '@/hooks/editor/useEditorZoom'
import { usePageInfo } from '@/hooks/editor/usePageInfo'
import { useEditorAIChat } from '@/hooks/ai/useEditorAIChat'
import { useProjectDocumentAnalysis } from '@/hooks/ai/useProjectDocumentAnalysis'
import { CHAT_PANEL_ANIMATION_MS, useChatPanelAnimation } from '@/hooks/useChatPanelAnimation'
import { useEditorViewportWide } from '@/hooks/useEditorViewportWide'
import { AUTO_SAVE_DEBOUNCE_MS } from '@/lib/editor/constants'
import type { ChangeHistoryEntry, SidebarTab } from '@/lib/editor/editorTypes'
import { splitSectionMarkdownIntoBlocks } from '@/lib/editor/blockSplitter'
import { isBriefSection } from '@/lib/projectBrief'
import { buildDocumentSliceForAnalysis } from '@/lib/editor/buildDocumentAnalysisPayload'
import {
  computeSectionContentStats,
  estimateDocumentReadinessFromStats,
} from '@/lib/editor/documentSectionReadiness'
import {
  buildMediaUrlLookup,
  enrichMediaMapForEditor,
  reconstructAssetUrlFromKey,
  resolveMarkdownImageToMediaKey,
  withInlineAssetRaw,
} from '@/lib/editor/assetProxyUrl'
import {
  extractWordyMedia,
  mediaKeyFromSrc,
  normalizeMediaMap,
  patchDomImageSources,
  prepareEditorMediaForDisplay,
  preparePmJsonForSuperDoc,
  readSuperdocMedia,
  sanitizePersistedMediaUrl,
  scheduleMediaHydration,
  seedMediaOnEditor,
  WORDY_MEDIA_KEY,
} from '@/lib/editor/superdocImageMedia'
import { mediaKeyForAssetUrl } from '@/lib/editor/mediaFromMarkdown'
import { inlineMediaForDocxExport } from '@/lib/editor/superdocExportMedia'
import { createSuperdocImageUploadHandler } from '@/lib/editor/superdocImageUpload'
import {
  isStaleEmptyEditorPm,
  isSubstantivePmJson,
  mergeSectionsPreservingBodies,
  pmPlainTextLength,
  pmJsonHasImages,
  resolveEditorBootstrap,
  sectionsHaveSubstantiveBody,
  shouldPersistMarkdownAsSectionBodies,
} from '@/lib/editor-v2/documentContent'
import { editorDebugLog } from '@/lib/editor-v2/editorDebug'
import { applyChatProjectPatch } from '@/lib/editor/applyChatProjectPatch'
import {
  insertAllAssetImagesInSuperDoc,
  insertAssetImageInSuperDoc,
} from '@/lib/editor/insertAssetImageInSuperDoc'
import type { ChatImageInsertPatch } from '@/lib/editor/applyChatProjectPatch'
import { persistLiveEditorSnapshot } from '@/lib/editor/persistEditorSnapshot'
import { applyPageNumbersToExportedBlob } from '@/lib/editor/pageNumbers'
import {
  extractAuthorLastName,
  resolvePageNumbersConfig,
} from '@/lib/editor/resolvePageNumbersConfig'
import { normalizeChangeHistoryList } from '@/lib/editor/changeHistory'
import {
  applyDocumentSnapshotRestore,
  normalizeDocumentSnapshots,
} from '@/lib/editor/documentSnapshots'
import { exportLiveEditorSnapshot } from '@/lib/editor/exportLiveEditorSnapshot'
import { insertCitationInSuperDoc } from '@/lib/editor/insertCitationInSuperDoc'
import { buildMediaMapFromSectionBodies } from '@/lib/editor/mediaFromMarkdown'
import { EditorSearchCommandsProvider } from '@/lib/editor/EditorSearchContext'
import { enableSuperdocNativeSelection } from '@/lib/editor/enableSuperdocNativeSelection'
import { scrollToSection, tagSectionHeadingsInEditor } from '@/lib/editor/sectionScroll'
import { splitCombinedMarkdownToSectionBodies } from '@/lib/editor-v2/sectionMarkdown'
import type { InlineDiff } from '@/lib/editor/editorTypes'
import type { PaperSizeId } from '@/lib/editor/paperSizes'
import type { EditorStyleProfile, ProjectSection, ProjectSavedCitation, ProjectStatus } from '@/lib/projectTypes'
import type { ThesisCoverWithConfidence } from '@/lib/thesisCoverContent'
import { isProjectStatus } from '@/lib/projectTypes'
import { ApiError } from '@/lib/pbmApi'
import { getProject, updateProject, uploadProjectDocxExport } from '@/lib/projectsStorage'
import { AUTHOR_INPUT_SEARCH_TERM, extractAuthorInputs } from '@/lib/editor/authorInputs'
import { scrollEditorToLine } from '@/lib/editor/editorScroll'
import { applyDocumentDefaults } from '@/lib/editor/applyDocumentDefaults'
import { ensureImageSizes } from '@/lib/editor/ensureImageSizes'
import {
  applyUnsavedEditorBackup,
  clearUnsavedEditorBackup,
  flushUnsavedEditorBackup,
  readUnsavedEditorBackup,
  saveUnsavedEditorBackup,
} from '@/lib/editor/unsavedEditorBackup'
import { cn } from '@/lib/utils'
import type { SuperDoc } from 'superdoc'
import { SuperDocUIProvider } from 'superdoc/ui/react'

const paperSize: PaperSizeId = 'carta'
const SIDE_PANEL_WIDTH_PX = 340

/** Fallback when the editor has no getHTML: headings, emphasis, images and paragraphs. */
function markdownToBasicHtml(md: string): string {
  return md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1">')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n\n+/g, '</p>\n<p>')
    .replace(/^(?!<[hH])/, '<p>')
    .replace(/(?<!>)$/, '</p>')
}

/** sdBlockId → heading level (1-6) for paragraphs styled Heading N / Título N / Title. */
function headingLevelsByBlockId(doc: Record<string, unknown> | undefined): Map<string, number> {
  const out = new Map<string, number>()
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    const n = node as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }
    if (n.type === 'paragraph' && n.attrs) {
      const id = typeof n.attrs.sdBlockId === 'string' ? n.attrs.sdBlockId : ''
      const props = n.attrs.paragraphProperties as { styleId?: unknown } | undefined
      const style = String(props?.styleId ?? n.attrs.styleId ?? '')
      const m = /^(?:heading|t[ií]?tulo)\s*([1-6])$/i.exec(style)
      const lvl = m ? Number(m[1]) : /^title$/i.test(style) ? 1 : 0
      if (id && lvl) out.set(id, lvl)
    }
    if (Array.isArray(n.content)) n.content.forEach(walk)
  }
  walk(doc)
  return out
}

/** Headings of the document in order: level (1-6) and plain text. */
function headingsInOrder(doc: Record<string, unknown> | undefined): Array<{ level: number; text: string }> {
  const out: Array<{ level: number; text: string }> = []
  const textOf = (node: unknown): string => {
    if (!node || typeof node !== 'object') return ''
    const n = node as { type?: string; text?: string; content?: unknown[] }
    if (n.type === 'text') return n.text ?? ''
    return Array.isArray(n.content) ? n.content.map(textOf).join('') : ''
  }
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    const n = node as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }
    if (n.type === 'paragraph' && n.attrs) {
      const props = n.attrs.paragraphProperties as { styleId?: unknown } | undefined
      const style = String(props?.styleId ?? n.attrs.styleId ?? '')
      const m = /^(?:heading|t[ií]?tulo)\s*([1-6])$/i.exec(style)
      const level = m ? Number(m[1]) : /^title$/i.test(style) ? 1 : 0
      const text = textOf(n).replace(/\s+/g, ' ').trim()
      if (level && text) out.push({ level, text })
      return
    }
    if (Array.isArray(n.content)) n.content.forEach(walk)
  }
  walk(doc)
  return out
}

/**
 * Prefixes `#` markers on the Markdown lines that are headings. A heading's text also appears in
 * the table of contents, which comes before it: so the LAST occurrences of each text are the headings.
 */
function addHeadingMarkersToMarkdown(md: string, headings: Array<{ level: number; text: string }>): string {
  if (!headings.length) return md
  const norm = (s: string) =>
    s
      .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1')
      .replace(/\*\*|__/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  const levelsByText = new Map<string, number[]>()
  for (const h of headings) {
    const key = norm(h.text)
    levelsByText.set(key, [...(levelsByText.get(key) ?? []), h.level])
  }
  const lines = md.split('\n')
  const linesByText = new Map<string, number[]>()
  lines.forEach((line, i) => {
    if (/^\s*#/.test(line)) return
    const key = norm(line)
    if (levelsByText.has(key)) linesByText.set(key, [...(linesByText.get(key) ?? []), i])
  })
  for (const [key, levels] of levelsByText) {
    const idx = linesByText.get(key) ?? []
    const take = idx.slice(Math.max(0, idx.length - levels.length))
    const lvls = levels.slice(levels.length - take.length)
    take.forEach((lineIdx, k) => {
      lines[lineIdx] = `${'#'.repeat(lvls[k])} ${lines[lineIdx].trim()}`
    })
  }
  return lines.join('\n')
}

/** Saves a Blob as a file. The object URL is revoked later: revoking right after click() can cancel the download. */
function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
const CHAT_PANEL_WIDTH_PX_DEFAULT = 460

export function ProjectEditorWorkspaceV2({ projectId }: { projectId: string }) {
  const [project, setProject] = useState<'loading' | 'missing' | 'ready'>('loading')
  const [name, setName] = useState('')
  const [template, setTemplate] = useState('thesis')
  const [status, setStatus] = useState<ProjectStatus>('draft')
  const [sections, setSections] = useState<ProjectSection[]>([])
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('home')
  const [mobileSidebar, setMobileSidebar] = useState(false)
  const [chatPanelWidthPx, setChatPanelWidthPx] = useState(CHAT_PANEL_WIDTH_PX_DEFAULT)
  const editorViewportWide = useEditorViewportWide()
  const chatDockAnimation = useChatPanelAnimation(editorViewportWide, sidebarTab === 'ai')
  /** Dock ancho sigue montado durante la animación de cierre (`mounted`). */
  const wideAiDockInLayout = editorViewportWide && chatDockAnimation.mounted
  const [searchReplaceOpen, setSearchReplaceOpen] = useState(false)
  const sidePanelOpen =
    editorViewportWide &&
    (sidebarTab === 'analysis' ||
      sidebarTab === 'references' ||
      sidebarTab === 'search' ||
      sidebarTab === 'history')
  const [historySeed, setHistorySeed] = useState<ChangeHistoryEntry[]>([])
  const [snapshotsSeed, setSnapshotsSeed] = useState<ReturnType<typeof normalizeDocumentSnapshots>>([])
  const [restoringSnapshotId, setRestoringSnapshotId] = useState<string | null>(null)
  /** Evita timeouts solapados al navegar rápido en mobile. */
  const mobileDrawerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearMobileDrawerTimer = useCallback(() => {
    if (mobileDrawerTimerRef.current !== null) {
      clearTimeout(mobileDrawerTimerRef.current)
      mobileDrawerTimerRef.current = null
    }
  }, [])

  useEffect(() => () => clearMobileDrawerTimer(), [clearMobileDrawerTimer])
  const [editorDocumentPm, setEditorDocumentPm] = useState<Record<string, unknown>>({})
  const [editorSessionKey, setEditorSessionKey] = useState(0)
  /** Oculta el canvas hasta aplicar estilos guardados (evita flash sin formato). */
  const [editorVisualReady, setEditorVisualReady] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null)
  const [exportState, setExportState] = useState<'idle' | 'working' | 'error'>('idle')
  const [imageUploadError, setImageUploadError] = useState<string | null>(null)
  const [inlineDiffs, setInlineDiffs] = useState<InlineDiff[]>([])
  const [chatDraft, setChatDraft] = useState('')
  const [savedCitations, setSavedCitations] = useState<ProjectSavedCitation[]>([])
  const [thesisCover, setThesisCover] = useState<Record<string, unknown>>({})
  const [editorStyleProfile, setEditorStyleProfile] = useState<EditorStyleProfile>({})
  const [documentFormat, setDocumentFormat] = useState('apa7')
  const [documentFormatOverrides, setDocumentFormatOverrides] = useState<Record<string, unknown>>({})

  const superRef = useRef<SuperDocWorkspaceHandle | null>(null)
  const superDocUiBridgeRef = useRef<((instance: InstanceType<typeof SuperDoc>) => void) | null>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const patchImagesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingImageInsertsRef = useRef<ChatImageInsertPatch[]>([])
  const selectedIdRef = useRef<string | null>(null)
  const activeSectionIdRef = useRef<string | null>(null)
  const selectedRangeSectionIdRef = useRef<string | null>(null)
  const selectedRangeBlockIndexRef = useRef<number | null>(null)
  const allowAutosaveRef = useRef(false)
  const bootstrapFingerprintRef = useRef('')
  const templateStylesAppliedRef = useRef(false)
  const documentFormatRef = useRef('apa7')
  const documentFormatOverridesRef = useRef<Record<string, unknown>>({})
  const {
    activeSectionId,
    setActiveSectionId: setActiveSectionIdFromDom,
    scheduleRetag,
    scheduleSyncFromDom,
  } = useActiveSection({
    superRef,
    sections,
    editorSessionKey,
  })

  const { currentPage, totalPages, wordCount, refreshPageInfo, scheduleTotalsRefresh } = usePageInfo({
    superRef,
    paperSize,
    editorSessionKey,
    sections,
  })

  const { scheduleSectionStatsRefresh, refreshSectionStats } =
    useSectionContentStats({
    superRef,
    sections,
    editorSessionKey,
  })

  const { zoomPercent, fitToWidth, setZoom, syncZoomFromEditor, stepZoom, toggleFit } = useEditorZoom({
    paperSize,
    wideViewport: editorViewportWide,
  })

  // Zoom goes through SuperDoc's own zoom, never a CSS transform on a wrapper: SuperDoc places the
  // caret and the selection from getBoundingClientRect() divided by ITS zoom, so an external
  // scale() was applied twice and the caret drifted away from where the text was inserted.
  useEffect(() => {
    if (!editorVisualReady) return
    const inst = superRef.current?.getInstance()
    if (inst && inst.getZoom() !== zoomPercent) inst.setZoom(zoomPercent)
  }, [editorVisualReady, editorSessionKey, zoomPercent])

  // The ribbon and the View menu change the zoom inside SuperDoc: mirror it in the status bar.
  useEffect(() => {
    if (!editorVisualReady) return
    const inst = superRef.current?.getInstance()
    if (!inst) return
    const onZoomChange = ({ zoom }: { zoom: number }) => syncZoomFromEditor(zoom)
    inst.on('zoomChange', onZoomChange)
    return () => {
      inst.off('zoomChange', onZoomChange)
    }
  }, [editorVisualReady, editorSessionKey, syncZoomFromEditor])

  const pageNumbersConfig = useMemo(
    () =>
      resolvePageNumbersConfig(documentFormat, documentFormatOverrides, {
        authorLastName: extractAuthorLastName(thesisCover),
      }),
    [documentFormat, documentFormatOverrides, thesisCover]
  )

  const sectionBlockDrafts = useMemo(() => {
    const o: Record<string, string[]> = {}
    for (const s of sections) {
      if (isBriefSection(s)) continue
      o[s.id] = splitSectionMarkdownIntoBlocks(s.body)
    }
    return o
  }, [sections])

  const { entries: changeHistory, pushHistory, pushAutosaveHistory, clearHistory } =
    useEditorChangeHistory(projectId, historySeed)
  const { snapshots, createSnapshot } = useDocumentSnapshots(projectId, snapshotsSeed)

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
            status: 'pending' as const,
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
      const nextBody = blocks.map((chunk) => chunk.trim()).filter(Boolean).join('\n\n')
      setSections((prev) => prev.map((s) => (s.id === diff.sectionId ? { ...s, body: nextBody } : s)))
      setInlineDiffs((prev) => prev.filter((item) => item.id !== diffId))
      pushHistory('Aceptaste un cambio inline de IA.')
      /** Sin esto, SuperDoc sigue montando `jsonOverride` antiguo y ignora los bodies actualizados. */
      setEditorDocumentPm({})
      setEditorVisualReady(false)
      setEditorSessionKey((k) => k + 1)
    },
    [inlineDiffs, sections, sectionBlockDrafts, pushHistory]
  )

  const rejectInlineDiff = useCallback((diffId: string) => {
    setInlineDiffs((prev) => prev.filter((item) => item.id !== diffId))
  }, [])

  const persistSavedCitations = useCallback(
    async (next: ProjectSavedCitation[]) => {
      setSavedCitations(next)
      const updated = await updateProject(projectId, { savedCitations: next })
      if (updated?.savedCitations) setSavedCitations(normalizeCitationsLoaded(updated.savedCitations))
    },
    [projectId]
  )

  const appendCitationMarkdownToSection = useCallback(
    async (sectionId: string, md: string) => {
      // Live insert: one transaction, no remount, so Ctrl+Z / «Deshacer» removes the citation
      // and onEditorUpdate's autosave persists it like any other edit.
      if (insertCitationInSuperDoc(superRef.current?.getInstance(), sections, sectionId, md)) {
        pushHistory('Insertaste una cita en el documento')
        return
      }
      const snippet = `\n\n${md.trim()}\n\n`
      // Start from the live editor: with images, autosave only stores the PM document and the
      // section bodies in state go stale, so rebuilding from them dropped recent edits and
      // brought back old text (e.g. intro paragraphs reappearing inside PORTADA).
      const live = await exportLiveEditorSnapshot(superRef.current?.getInstance(), sections)
      const base = live?.sections.length === sections.length ? live.sections : sections
      const nextSections = base.map((s) => {
        if (s.id !== sectionId) return s
        const body = s.body ?? ''
        // References go above a figure/table index that lives in the same section.
        const idx = body.search(/^#{0,6}\s*[ií]ndice\s+de\s+(?:figuras|tablas|ilustraciones)\b/im)
        return {
          ...s,
          body: idx >= 0 ? `${body.slice(0, idx).trimEnd()}${snippet}${body.slice(idx)}` : `${body}${snippet}`,
        }
      })
      setSections(nextSections)
      const patchBodies = nextSections.map((s) => ({ id: s.id, title: s.title, body: s.body }))
      const updated = await updateProject(projectId, { sections: patchBodies })
      if (updated?.sections?.length) setSections(updated.sections)
      setEditorDocumentPm({})
      setEditorSessionKey((k) => k + 1)
    },
    [projectId, sections, pushHistory]
  )

  useEffect(() => {
    let cancelled = false
    setHistorySeed([])
    ;(async () => {
      // Changes that never reached the server (offline, closed tab mid-save) go first.
      const flushed = await flushUnsavedEditorBackup(projectId)
      const loaded = flushed ?? (await getProject(projectId))
      const pendingBackup = flushed ? null : readUnsavedEditorBackup(projectId)
      const p = loaded && pendingBackup ? applyUnsavedEditorBackup(loaded, pendingBackup) : loaded
      if (cancelled) return
      if (pendingBackup) {
        setSaveErrorMessage('Tienes cambios guardados en este dispositivo que aún no se sincronizaron. Se enviarán al volver la conexión.')
      }
      if (!p?.sections?.length) {
        setProject('missing')
        return
      }
      setName(p.name)
      setTemplate(typeof p.template === 'string' ? p.template : 'thesis')
      setStatus(p.status && isProjectStatus(p.status) ? p.status : 'draft')
      setSections(p.sections)
      setSavedCitations(normalizeCitationsLoaded(p.savedCitations))
      setEditorStyleProfile((p.editorStyleProfile as EditorStyleProfile) ?? {})
      setDocumentFormat(p.documentFormat ?? 'apa7')
      setDocumentFormatOverrides(p.documentFormatOverrides ?? {})
      setThesisCover((p.thesisCover as Record<string, unknown>) ?? {})
      setHistorySeed(normalizeChangeHistoryList(p.editorChangeHistory))
      setSnapshotsSeed(normalizeDocumentSnapshots(p.editorDocumentSnapshots))
      documentFormatRef.current = p.documentFormat ?? 'apa7'
      documentFormatOverridesRef.current = p.documentFormatOverrides ?? {}
      const pmFromApi = (p.editorDocumentPm as Record<string, unknown>) ?? {}
      const stalePm = isStaleEmptyEditorPm(pmFromApi, p.sections)
      const effectivePm = stalePm ? {} : pmFromApi

      editorDebugLog('loadProject', {
        projectId,
        sectionBodies: p.sections.map((s) => ({
          title: s.title,
          bodyChars: (s.body ?? '').length,
        })),
        pmJsonBytes: Object.keys(pmFromApi).length ? JSON.stringify(pmFromApi).length : 0,
        pmTextChars: pmPlainTextLength(pmFromApi),
        stalePm,
        bootstrap: resolveEditorBootstrap(p.sections, effectivePm).kind,
      })

      setEditorDocumentPm(effectivePm)
      // The brief is hidden context, never the section the user is working on.
      const firstDocSectionId = (p.sections.find((s) => !isBriefSection(s)) ?? p.sections[0])?.id ?? null
      selectedIdRef.current = firstDocSectionId
      activeSectionIdRef.current = firstDocSectionId
      setActiveSectionIdFromDom(firstDocSectionId ?? '')
      allowAutosaveRef.current = false
      bootstrapFingerprintRef.current = p.sections.map((s) => `${s.id}:${(s.body ?? '').length}`).join('|')

      if (stalePm) {
        void updateProject(projectId, { editorDocumentPm: {} }).catch(() => {})
      }

      setEditorSessionKey((k) => k + 1)
      setEditorVisualReady(false)
      templateStylesAppliedRef.current = false
      setProject('ready')
    })()
    return () => {
      cancelled = true
    }
  }, [projectId])

  const scheduleSave = useCallback(() => {
    if (!allowAutosaveRef.current) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      void (async () => {
        const inst = superRef.current?.getInstance()
        const ed = inst?.activeEditor as
          | {
              getJSON?: () => Record<string, unknown>
              getMarkdown?: () => Promise<string>
            }
          | undefined
        if (!ed) return
        setSaveState('saving')
        setSaveErrorMessage(null)
        try {
          const json = typeof ed.getJSON === 'function' ? ed.getJSON() : {}
          let md = ''
          try {
            md =
              typeof ed.getMarkdown === 'function' && ed.getMarkdown
                ? await ed.getMarkdown()
                : ''
          } catch {
            md = ''
          }
          const bodies = md
            ? splitCombinedMarkdownToSectionBodies(
                md,
                sections.map((s) => ({ id: s.id, title: s.title }))
              )
            : null
          const mdSubstantive = (md?.trim().length ?? 0) > 40
          const pmTextLen = pmPlainTextLength(json)
          const savePm = isSubstantivePmJson(json)
          const pmHasImages = pmJsonHasImages(json)
          if (!savePm && !mdSubstantive && sectionsHaveSubstantiveBody(sections)) {
            return
          }
          const safeMarkdownBodies =
            !pmHasImages &&
            bodies &&
            shouldPersistMarkdownAsSectionBodies(sections, bodies, md)
          const nextSections =
            safeMarkdownBodies && bodies
              ? sections.map((s, i) => ({ ...s, body: bodies[i] ?? s.body }))
              : sections
          const patchSections = nextSections.map((s) => ({
            id: s.id,
            title: s.title,
            body: s.body,
            bodyPm: s.bodyPm ?? {},
          }))
          editorDebugLog('autosave', {
            mdChars: md.length,
            pmTextLen,
            savePm,
            safeMarkdownBodies: !!safeMarkdownBodies,
            sectionBodyTotal: nextSections.reduce((n, s) => n + (s.body?.length ?? 0), 0),
          })
          const patch: Parameters<typeof updateProject>[1] = {
            name,
            editorSchemaVersion: 1,
          }
          if (safeMarkdownBodies || !sectionsHaveSubstantiveBody(sections)) {
            patch.sections = patchSections
          }
          if (savePm) {
            const media = normalizeMediaMap(readSuperdocMedia(inst), projectId)
            // SuperDoc keys media by `word/media/<fileName>`; ensure every image
            // node src has an HTTP proxy URL in _wordyMedia (never another media key).
            const augmented: Record<string, string> = { ...media }
            const scanForAssets = (node: unknown): void => {
              if (!node || typeof node !== 'object') return
              if (Array.isArray(node)) { node.forEach(scanForAssets); return }
              const n = node as Record<string, unknown>
              if (n.type === 'image' && n.attrs && typeof n.attrs === 'object') {
                const src = (n.attrs as Record<string, unknown>).src
                if (typeof src === 'string' && src.startsWith('word/media/')) {
                  const key = mediaKeyFromSrc(src)
                  const existing = augmented[key]
                  if (!existing || !existing.startsWith('http')) {
                    const reconstructed = reconstructAssetUrlFromKey(key, projectId)
                    if (reconstructed) augmented[key] = withInlineAssetRaw(reconstructed)
                  }
                }
              }
              if (Array.isArray(n.content)) n.content.forEach(scanForAssets)
            }
            scanForAssets(json)
            const finalMedia = normalizeMediaMap(augmented, projectId)
            const hasMedia = Object.keys(finalMedia).length > 0
            patch.editorDocumentPm = hasMedia ? { ...json, [WORDY_MEDIA_KEY]: finalMedia } : json
          }
          if (!patch.sections && !patch.editorDocumentPm) return

          // Write-ahead: keep the change on this device until the server confirms it.
          saveUnsavedEditorBackup(projectId, patch)
          const updated = await updateProject(projectId, patch)
          if (updated) {
            clearUnsavedEditorBackup(projectId)
            if (updated.sections?.length) {
              setSections(mergeSectionsPreservingBodies(nextSections, updated.sections))
            }
            // Do NOT call setEditorDocumentPm here: the editor is the live source
            // of truth while mounted; updating editorDocumentPm cascades into
            // superdocJsonOverride which causes SuperDoc to reload the document.
            setSaveState('saved')
            pushAutosaveHistory()
            window.setTimeout(() => setSaveState('idle'), 1200)
          } else {
            setSaveState('error')
            setSaveErrorMessage('No se pudieron guardar los últimos cambios. Revisa tu conexión.')
          }
        } catch (err) {
          setSaveState('error')
          setSaveErrorMessage(
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Error inesperado al guardar.'
          )
        }
      })()
    }, AUTO_SAVE_DEBOUNCE_MS)
  }, [projectId, name, sections, pushAutosaveHistory])

  // Retry pending local changes as soon as the connection comes back.
  useEffect(() => {
    const onOnline = () => {
      void flushUnsavedEditorBackup(projectId).then((updated) => {
        if (updated) setSaveErrorMessage(null)
      })
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [projectId])

  useEffect(() => {
    activeSectionIdRef.current = activeSectionId
    if (activeSectionId) selectedIdRef.current = activeSectionId
  }, [activeSectionId])

  const persistSectionsOrder = useCallback(
    async (nextSections: ProjectSection[]) => {
      setSections(nextSections)
      const patch = nextSections.map((s) => ({
        id: s.id,
        title: s.title,
        body: s.body,
        bodyPm: s.bodyPm ?? {},
      }))
      const updated = await updateProject(projectId, { sections: patch })
      if (updated?.sections?.length) setSections(updated.sections)
      allowAutosaveRef.current = false
      setEditorDocumentPm({})
      setEditorSessionKey((k) => k + 1)
      window.setTimeout(() => {
        allowAutosaveRef.current = true
      }, 1500)
    },
    [projectId]
  )


  // TEMP: style re-application disabled while investigating canvas rendering issue.
  // Re-enable by restoring reapplyEditorDocumentStyles call below.
  const applyPageNumberOverlay = useCallback(() => {
    void template; void sections; void editorStyleProfile; void pageNumbersConfig; void paperSize
  }, [template, sections, editorStyleProfile, pageNumbersConfig, paperSize])

  const docAnalysis = useProjectDocumentAnalysis({ projectId, sections, activeSectionId })

  const analysisSectionStats = useMemo(() => {
    const slice = buildDocumentSliceForAnalysis(sections, docAnalysis.analysisScope, activeSectionId)
    const ids = new Set(slice.sections.map((s) => s.sectionId))
    return computeSectionContentStats(sections.filter((s) => ids.has(s.id)))
  }, [sections, docAnalysis.analysisScope, activeSectionId])

  const analysisLocalReadiness = useMemo(
    () => estimateDocumentReadinessFromStats(analysisSectionStats),
    [analysisSectionStats]
  )

  const applyPendingImageInserts = useCallback(
    async (inserts: ChatImageInsertPatch[], sectionList: ProjectSection[]) => {
      if (!inserts.length) return 0
      const inst = superRef.current?.getInstance()
      const inserted = insertAllAssetImagesInSuperDoc(
        inst,
        sectionList,
        inserts.map((ii) => ({
          sections: sectionList,
          sectionId: ii.sectionId,
          url: ii.url,
          alt: ii.alt,
          caption: ii.caption,
        }))
      )
      if (inserted > 0) {
        const persisted = await persistLiveEditorSnapshot(projectId, inst, sectionList, { name })
        if (persisted) setSections(persisted)
        window.setTimeout(() => {
          const editor = inst ?? null
          // Word-like defaults (one styles update), not per-block formatting: see applyDocumentDefaults.
          applyDocumentDefaults(editor, documentFormatRef.current, documentFormatOverridesRef.current)
          if (editor) {
            scheduleMediaHydration(editor, readSuperdocMedia(editor), [0, 80, 250, 800])
            void ensureImageSizes(editor, readSuperdocMedia(editor))
          }
        }, 250)
      }
      return inserted
    },
    [projectId, name]
  )

  const handleChatProjectPatch = useCallback(
    async (patch: Record<string, unknown>) => {
      const result = await applyChatProjectPatch(patch, {
        projectId,
        templateId: template,
        projectName: name,
        sections,
        documentFormat: documentFormatRef.current,
        documentFormatOverrides: documentFormatOverridesRef.current,
        editorStyleProfile,
        getSuperDocInstance: () => superRef.current?.getInstance() ?? null,
      })
      if (!result) return
      if (result.styleChangeOnly) {
        allowAutosaveRef.current = false
        window.setTimeout(() => {
          allowAutosaveRef.current = true
        }, 3000)
      }
      documentFormatRef.current = result.documentFormat
      documentFormatOverridesRef.current = result.documentFormatOverrides
      setSections(mergeSectionsPreservingBodies(sections, result.sections))
      setDocumentFormat(result.documentFormat)
      setDocumentFormatOverrides(result.documentFormatOverrides)
      if (result.projectName !== name) setName(result.projectName)
      if (result.savedCitations) setSavedCitations(normalizeCitationsLoaded(result.savedCitations))

      const inserts = result.imageInserts ?? []

      if (result.remountEditor) {
        allowAutosaveRef.current = false
        templateStylesAppliedRef.current = false
        setEditorVisualReady(false)
        pendingImageInsertsRef.current = result.applyPmImageInserts ? inserts : []
        // If backend doesn't return a new `editorDocumentPm`, keep the current one.
        // Otherwise we fall back to markdown bootstrap and can lose content when
        // `sections.body` is empty/insubstantive (common after image inserts).
        setEditorDocumentPm(result.remountFromMarkdown ? {} : (result.editorDocumentPm ?? editorDocumentPm))
        setSections(result.sections)
        setEditorSessionKey((k) => k + 1)
        pushHistory('Aplicaste cambios sugeridos por IA en el proyecto')
        return
      }

      if (result.applyPmImageInserts && inserts.length > 0) {
        const n = await applyPendingImageInserts(inserts, result.sections)
        if (n > 0) {
          pushHistory(`Imagen${n > 1 ? 'es' : ''} insertada${n > 1 ? 's' : ''} en el documento`)
          return
        }
      }

      pushHistory('Aplicaste cambios sugeridos por IA en el proyecto')
    },
    [
      projectId,
      template,
      name,
      sections,
      editorDocumentPm,
      editorStyleProfile,
      pushHistory,
      applyPendingImageInserts,
    ]
  )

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
    savedCitations,
    inlineDiffs,
    applyInlineDiffPreview,
    acceptInlineDiff,
    rejectInlineDiff,
    pushHistory,
    onOpenChatTab: () => {
      setSidebarTab('ai')
      setMobileSidebar(true)
    },
  })

  const captureSnapshotInput = useCallback(async () => {
    const inst = superRef.current?.getInstance() ?? null
    const live = await exportLiveEditorSnapshot(inst, sections)
    return {
      name,
      sections: live?.sections ?? sections,
      editorDocumentPm: live?.editorDocumentPm ?? editorDocumentPm,
      documentFormat: documentFormatRef.current,
      documentFormatOverrides: documentFormatOverridesRef.current,
      savedCitations,
      thesisCover: thesisCover as ThesisCoverWithConfidence,
      editorStyleProfile,
    }
  }, [name, sections, editorDocumentPm, savedCitations, thesisCover, editorStyleProfile])

  const handleAcceptChatProjectPatch = useCallback(
    async (messageId: string) => {
      const msg = aiEditorChat.messages.find((m) => m.id === messageId)
      const patch = msg?.pendingProjectPatch
      if (!patch || Object.keys(patch).length === 0) return
      const snapInput = await captureSnapshotInput()
      createSnapshot({
        label: 'Antes de aplicar cambios del chat',
        reason: 'chat_pending',
        ...snapInput,
      })
      await handleChatProjectPatch(patch)
      aiEditorChat.updateMessageProjectPatchStatus(messageId, 'applied')
    },
    [
      aiEditorChat,
      captureSnapshotInput,
      createSnapshot,
      handleChatProjectPatch,
    ]
  )

  const handleRejectChatProjectPatch = useCallback(
    (messageId: string) => {
      aiEditorChat.updateMessageProjectPatchStatus(messageId, 'rejected')
      pushHistory('Rechazaste cambios propuestos por IA en el chat')
    },
    [aiEditorChat, pushHistory]
  )

  const handleRestoreSnapshot = useCallback(
    async (snapshotId: string) => {
      const snap = snapshots.find((s) => s.id === snapshotId)
      if (!snap) return
      setRestoringSnapshotId(snapshotId)
      try {
        const snapInput = await captureSnapshotInput()
        createSnapshot({
          label: `Antes de restaurar: ${snap.label}`,
          reason: 'restore_backup',
          ...snapInput,
        })
        const result = await applyDocumentSnapshotRestore(projectId, snap)
        if (!result) return
        documentFormatRef.current = result.documentFormat
        documentFormatOverridesRef.current = result.documentFormatOverrides
        setSections(result.sections)
        setDocumentFormat(result.documentFormat)
        setDocumentFormatOverrides(result.documentFormatOverrides)
        if (result.projectName !== name) setName(result.projectName)
        setSavedCitations(normalizeCitationsLoaded(result.savedCitations))
        setEditorStyleProfile(result.editorStyleProfile)
        setThesisCover(result.thesisCover as Record<string, unknown>)
        allowAutosaveRef.current = false
        templateStylesAppliedRef.current = false
        setEditorVisualReady(false)
        pendingImageInsertsRef.current = []
        setEditorDocumentPm(result.remountFromMarkdown ? {} : result.editorDocumentPm)
        setEditorSessionKey((k) => k + 1)
        pushHistory(`Restauraste versión: ${snap.label}`)
      } finally {
        setRestoringSnapshotId(null)
      }
    },
    [
      snapshots,
      captureSnapshotInput,
      createSnapshot,
      projectId,
      name,
      pushHistory,
    ]
  )

  const patchDomImagesFromStore = useCallback(() => {
    const inst = superRef.current?.getInstance()
    const base = normalizeMediaMap(readSuperdocMedia(inst), projectId)

    const shell = document.querySelector('.editor-superdoc-shell')
    const augmented = { ...base }
    const root = shell instanceof HTMLElement ? shell : document.body
    root.querySelectorAll<HTMLImageElement>('img[src]').forEach((img) => {
      const src = img.getAttribute('src') ?? ''
      if (!src.startsWith('word/media/')) return
      const key = mediaKeyFromSrc(src)
      if (augmented[key]?.startsWith('http')) return
      const url = reconstructAssetUrlFromKey(key, projectId)
      if (url) augmented[key] = withInlineAssetRaw(url)
    })

    if (Object.keys(augmented).length === 0) return
    const el = (inst as { element?: HTMLElement | null } | null)?.element ?? null
    patchDomImageSources(el, augmented)
    if (shell instanceof HTMLElement) patchDomImageSources(shell, augmented)
  }, [projectId])

  const handleImageUpload = useMemo(() => {
    const base = createSuperdocImageUploadHandler(projectId, (err) => {
      setImageUploadError(err.message)
      window.setTimeout(
        () => setImageUploadError((current) => (current === err.message ? null : current)),
        6000
      )
    })
    return async (file: File) => {
      const url = await base(file)
      const inlineUrl = withInlineAssetRaw(url)
      // SuperDoc always uses `word/media/<file.name>` as node src and map key.
      const superdocMediaPath = `word/media/${file.name}`
      const assetKey = mediaKeyForAssetUrl(url)
      const inst = superRef.current?.getInstance()
      const merged = enrichMediaMapForEditor(
        normalizeMediaMap(
          {
            ...readSuperdocMedia(inst),
            [superdocMediaPath]: inlineUrl,
            [assetKey]: inlineUrl,
          },
          projectId
        )
      )
      seedMediaOnEditor(inst?.activeEditor ?? null, merged)
      scheduleMediaHydration(inst, merged, [0, 80, 250, 600])
      // SuperDoc expects a URL (or data URL), not a word/media key — otherwise
      // storage.image.media gets a key as value → "Data URL decoding failed".
      return inlineUrl
    }
  }, [projectId])

  /** «✍️ Tu aporte» blocks left by the document pipeline for the human author. */
  const authorInputs = useMemo(() => extractAuthorInputs(sections), [sections])
  const jumpToAuthorInput = useCallback(
    (index: number) => {
      const item = authorInputs[index]
      if (!item) return
      // The line starts with «✍️ Tu aporte — {label}» (pages are virtualized: the helper steps through them).
      void scrollEditorToLine(
        (text) => text.includes(AUTHOR_INPUT_SEARCH_TERM) && text.includes(item.label.slice(0, 40)),
        { highlight: true }
      )
    },
    [authorInputs]
  )

  /**
   * Exporting with pending author blocks would ship placeholders: ask first, with an in-app
   * dialog. `window.confirm` is suppressed by embedded browsers (it returned false instantly and
   * the export was silently cancelled).
   */
  const [pendingExport, setPendingExport] = useState<(() => void) | null>(null)
  const guardExport = useCallback(
    (run: () => void) => {
      if (!authorInputs.length) run()
      else setPendingExport(() => run)
    },
    [authorInputs.length]
  )

  /** Builds the .docx in the browser (media inlined, page numbers applied). */
  const buildDocxBlob = useCallback(async (): Promise<{ blob: Blob; fileName: string } | null> => {
    const inst = superRef.current?.getInstance()
    if (!inst) return null
    let restoreMedia: (() => void) | null = null
    try {
      restoreMedia = await inlineMediaForDocxExport(inst)
      const raw = await inst.export({ triggerDownload: false })
      const blob = raw instanceof Blob ? raw : null
      if (!blob || blob.size === 0) return null
      return {
        blob: await applyPageNumbersToExportedBlob(blob, pageNumbersConfig),
        fileName: `${(name || 'documento').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80)}.docx`,
      }
    } finally {
      restoreMedia?.()
    }
  }, [name, pageNumbersConfig])

  const handleExportWord = useCallback(async () => {
    setExportState('working')
    try {
      const built = await buildDocxBlob()
      if (!built) {
        setExportState('error')
        window.setTimeout(() => setExportState('idle'), 2500)
        return
      }
      // Download the blob directly: a window.open() after these awaits has lost the click's user
      // activation and popup blockers swallow it.
      downloadBlob(built.blob, built.fileName)
      pushHistory('Exportaste el documento a Word (.docx)')
      setExportState('idle')
      // Server copy (export history) — the user already has the file, so a failure here is not fatal.
      try {
        await uploadProjectDocxExport(projectId, built.blob, built.fileName)
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') console.warn('[Wordy] DOCX export upload failed', err)
      }
    } catch {
      setExportState('error')
      window.setTimeout(() => setExportState('idle'), 2500)
    }
  }, [projectId, buildDocxBlob, pushHistory])

  const handleExportWordLocal = useCallback(async () => {
    const built = await buildDocxBlob()
    if (built) downloadBlob(built.blob, built.fileName)
  }, [buildDocxBlob])

  const handleExportMarkdown = useCallback(async () => {
    const inst = superRef.current?.getInstance()
    const ed = inst?.activeEditor as
      | { getMarkdown?: () => Promise<string>; getJSON?: () => Record<string, unknown> }
      | undefined
    if (!ed?.getMarkdown) return
    try {
      // getMarkdown writes Word headings as plain paragraphs: add the `#` markers back.
      const md = addHeadingMarkersToMarkdown(await ed.getMarkdown(), headingsInOrder(ed.getJSON?.()))
      const safe = `${(name || 'documento').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80)}.md`
      downloadBlob(new Blob([md], { type: 'text/markdown; charset=utf-8' }), safe)
      pushHistory('Exportaste el documento a Markdown (.md)')
    } catch {
      // silent — export is best-effort
    }
  }, [name, pushHistory])

  const handleExportHtml = useCallback(async () => {
    const inst = superRef.current?.getInstance()
    const ed = inst?.activeEditor as
      | {
          getMarkdown?: () => Promise<string>
          getHTML?: (opts?: { unflattenLists?: boolean }) => string
          getJSON?: () => Record<string, unknown>
        }
      | undefined
    if (!ed?.getHTML && !ed?.getMarkdown) return
    try {
      const title = name || 'Documento'
      const escaped = title.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c] ?? c)
      // The editor's own HTML keeps headings, tables and images; image nodes point to
      // `word/media/...` keys, so resolve them to the API proxy URLs or they break outside the app.
      const media = readSuperdocMedia(inst)
      const resolveSrc = (src: string) => {
        const key = mediaKeyFromSrc(src)
        const url = (key && media[key]) || src
        return sanitizePersistedMediaUrl(url) ?? url
      }
      let body = ''
      try {
        body = (ed.getHTML?.({ unflattenLists: true }) ?? '').replace(
          /(<img\b[^>]*?\ssrc=")([^"]*)(")/gi,
          (_m, pre: string, src: string, post: string) =>
            `${pre}${resolveSrc(src.replace(/&amp;/g, '&')).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}${post}`
        )
      } catch {
        body = ''
      }
      if (body.trim()) {
        // getHTML writes Word headings as plain <p>: the level lives in the paragraph style.
        const levels = headingLevelsByBlockId(ed.getJSON?.())
        if (levels.size) {
          body = body.replace(
            /<p\b([^>]*?)\sdata-sd-block-id="([^"]+)"([^>]*)>([\s\S]*?)<\/p>/g,
            (m, pre: string, id: string, post: string, inner: string) => {
              const lvl = levels.get(id)
              return lvl ? `<h${lvl}${pre} data-sd-block-id="${id}"${post}>${inner}</h${lvl}>` : m
            }
          )
        }
      }
      if (!body.trim() && ed.getMarkdown) body = markdownToBasicHtml(await ed.getMarkdown())
      const html = `<!DOCTYPE html>\n<html lang="es">\n<head>\n  <meta charset="utf-8">\n  <title>${escaped}</title>\n  <style>body{font-family:Georgia,serif;max-width:800px;margin:2rem auto;padding:0 1rem;line-height:1.7}h1,h2,h3{font-family:system-ui,sans-serif}img{max-width:100%;height:auto}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px}</style>\n</head>\n<body>\n${body}\n</body>\n</html>`
      const safe = `${(name || 'documento').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80)}.html`
      downloadBlob(new Blob([html], { type: 'text/html; charset=utf-8' }), safe)
      pushHistory('Exportaste el documento a HTML (.html)')
    } catch {
      // silent
    }
  }, [name, pushHistory])

  const handleSave = useCallback(() => {
    if (!allowAutosaveRef.current) allowAutosaveRef.current = true
    scheduleSave()
  }, [scheduleSave])

  const handleRetrySave = useCallback(() => {
    setSaveState('idle')
    setSaveErrorMessage(null)
    allowAutosaveRef.current = true
    scheduleSave()
  }, [scheduleSave])

  const persistedMedia = useMemo(() => {
    const fromPm = extractWordyMedia(editorDocumentPm)
    const fromMarkdown = buildMediaMapFromSectionBodies(sections)
    return normalizeMediaMap({ ...fromMarkdown, ...fromPm }, projectId)
  }, [editorDocumentPm, sections, projectId])

  /** CORS-safe `?inline=1` URLs for SuperDoc display (not persisted to API). */
  const editorMedia = useMemo(
    () => enrichMediaMapForEditor(persistedMedia),
    [persistedMedia]
  )

  const editorBootstrap = useMemo(() => {
    const raw = resolveEditorBootstrap(sections, editorDocumentPm)
    // Markdown may contain proxy URLs or `word/media/...` keys; normalize to keys + media store.
    if (raw.kind !== 'markdown') return raw
    const lookup = buildMediaUrlLookup(persistedMedia)
    if (lookup.size === 0 && !raw.markdown.includes('word/media/')) return raw
    const normalizedMarkdown = raw.markdown.replace(
      /!\[([^\]]*)\]\(([^)]+)\)/g,
      (match, alt: string, url: string) => {
        const key = resolveMarkdownImageToMediaKey(url, persistedMedia, lookup)
        return key ? `![${alt}](${key})` : match
      }
    )
    return { kind: 'markdown' as const, markdown: normalizedMarkdown }
  }, [sections, editorDocumentPm, persistedMedia])

  const superdocJsonOverride = useMemo(() => {
    if (editorBootstrap.kind !== 'json') return null
    return preparePmJsonForSuperDoc(editorBootstrap.json, editorMedia)
    // Only recompute on a new editor session (editorSessionKey bump).
    // Reacting to editorBootstrap/editorMedia changes mid-session cascades
    // into SuperDoc receiving a new jsonOverride prop, which reloads the
    // entire document and crashes the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorSessionKey])

  useEffect(() => {
    if (project !== 'ready') return
    editorDebugLog('bootstrap', {
      kind: editorBootstrap.kind,
      markdownChars:
        editorBootstrap.kind === 'markdown' ? editorBootstrap.markdown.length : 0,
      pmTextChars: pmPlainTextLength(editorDocumentPm),
      editorSessionKey,
    })
  }, [project, editorBootstrap, editorDocumentPm, editorSessionKey])

  // The bootstrap markdown leaves out the brief, so the wait must ignore it too:
  // a project with only "Brief inicial" would otherwise never mount the editor.
  const canMountEditor =
    editorBootstrap.kind === 'json' ||
    editorBootstrap.markdown.trim().length > 0 ||
    !sectionsHaveSubstantiveBody(sections.filter((s) => !isBriefSection(s)))

  const showEditorLoadingOverlay = !editorVisualReady
  const editorLoaderMessage = canMountEditor
    ? 'Preparando documento…'
    : 'Cargando contenido del documento…'
  const editorLoaderDetail = canMountEditor
    ? 'Aplicando formato e imágenes del proyecto'
    : 'Obteniendo apartados y estilos guardados'

  const handleNavTab = useCallback(
    (tab: SidebarTab) => {
      clearMobileDrawerTimer()

      if (tab === 'ai' && sidebarTab === 'ai') {
        if (editorViewportWide) {
          setSidebarTab('home')
        } else {
          setMobileSidebar(false)
          mobileDrawerTimerRef.current = setTimeout(() => {
            mobileDrawerTimerRef.current = null
            setSidebarTab('home')
          }, CHAT_PANEL_ANIMATION_MS)
        }
        if (editorViewportWide) setMobileSidebar(false)
        return
      }

      if (tab === 'analysis' && sidebarTab === 'analysis') {
        if (editorViewportWide) {
          setSidebarTab('home')
        } else {
          setMobileSidebar(false)
          mobileDrawerTimerRef.current = setTimeout(() => {
            mobileDrawerTimerRef.current = null
            setSidebarTab('home')
          }, CHAT_PANEL_ANIMATION_MS)
        }
        if (editorViewportWide) setMobileSidebar(false)
        return
      }

      if (tab === 'references' && sidebarTab === 'references') {
        if (editorViewportWide) {
          setSidebarTab('home')
        } else {
          setMobileSidebar(false)
          mobileDrawerTimerRef.current = setTimeout(() => {
            mobileDrawerTimerRef.current = null
            setSidebarTab('home')
          }, CHAT_PANEL_ANIMATION_MS)
        }
        if (editorViewportWide) setMobileSidebar(false)
        return
      }

      if (tab === 'search' && sidebarTab === 'search') {
        if (editorViewportWide) {
          setSidebarTab('home')
        } else {
          setMobileSidebar(false)
          mobileDrawerTimerRef.current = setTimeout(() => {
            mobileDrawerTimerRef.current = null
            setSidebarTab('home')
          }, CHAT_PANEL_ANIMATION_MS)
        }
        if (editorViewportWide) setMobileSidebar(false)
        return
      }

      if (tab === 'history' && sidebarTab === 'history') {
        if (editorViewportWide) {
          setSidebarTab('home')
        } else {
          setMobileSidebar(false)
          mobileDrawerTimerRef.current = setTimeout(() => {
            mobileDrawerTimerRef.current = null
            setSidebarTab('home')
          }, CHAT_PANEL_ANIMATION_MS)
        }
        if (editorViewportWide) setMobileSidebar(false)
        return
      }

      if (!editorViewportWide && tab === 'home' && mobileSidebar && sidebarTab !== 'home') {
        setMobileSidebar(false)
        mobileDrawerTimerRef.current = setTimeout(() => {
          mobileDrawerTimerRef.current = null
          setSidebarTab('home')
        }, CHAT_PANEL_ANIMATION_MS)
        return
      }

      if (!editorViewportWide && sidebarTab === 'ai' && tab !== 'ai' && tab !== 'home') {
        setMobileSidebar(false)
        mobileDrawerTimerRef.current = setTimeout(() => {
          mobileDrawerTimerRef.current = null
          setSidebarTab(tab)
          setMobileSidebar(true)
        }, CHAT_PANEL_ANIMATION_MS)
        return
      }

      if (!editorViewportWide && sidebarTab === 'analysis' && tab !== 'analysis' && tab !== 'home') {
        setMobileSidebar(false)
        mobileDrawerTimerRef.current = setTimeout(() => {
          mobileDrawerTimerRef.current = null
          setSidebarTab(tab)
          setMobileSidebar(true)
        }, CHAT_PANEL_ANIMATION_MS)
        return
      }

      if (!editorViewportWide && sidebarTab === 'references' && tab !== 'references' && tab !== 'home') {
        setMobileSidebar(false)
        mobileDrawerTimerRef.current = setTimeout(() => {
          mobileDrawerTimerRef.current = null
          setSidebarTab(tab)
          setMobileSidebar(true)
        }, CHAT_PANEL_ANIMATION_MS)
        return
      }

      if (!editorViewportWide && sidebarTab === 'search' && tab !== 'search' && tab !== 'home') {
        setMobileSidebar(false)
        mobileDrawerTimerRef.current = setTimeout(() => {
          mobileDrawerTimerRef.current = null
          setSidebarTab(tab)
          setMobileSidebar(true)
        }, CHAT_PANEL_ANIMATION_MS)
        return
      }

      if (!editorViewportWide && sidebarTab === 'history' && tab !== 'history' && tab !== 'home') {
        setMobileSidebar(false)
        mobileDrawerTimerRef.current = setTimeout(() => {
          mobileDrawerTimerRef.current = null
          setSidebarTab(tab)
          setMobileSidebar(true)
        }, CHAT_PANEL_ANIMATION_MS)
        return
      }

      setSidebarTab(tab)
      setMobileSidebar(tab !== 'home')
    },
    [
      sidebarTab,
      editorViewportWide,
      mobileSidebar,
      clearMobileDrawerTimer,
    ]
  )

  const selectSection = useCallback(
    (id: string) => {
      selectedIdRef.current = id
      activeSectionIdRef.current = id
      setActiveSectionIdFromDom(id)
      scrollToSection(id, sections)
    },
    [sections, setActiveSectionIdFromDom]
  )

  const viewAnalysisTargetInWorkspace = useCallback((sectionId: string) => {
    selectSection(sectionId)
  }, [selectSection])

  const openSearchTab = useCallback(
    (opts?: { showReplace?: boolean }) => {
      setSearchReplaceOpen(!!opts?.showReplace)
      if (sidebarTab !== 'search') {
        handleNavTab('search')
      } else if (!editorViewportWide) {
        setMobileSidebar(true)
      }
    },
    [handleNavTab, sidebarTab, editorViewportWide]
  )

  const closeSearchTab = useCallback(() => {
    if (sidebarTab === 'search') handleNavTab('home')
  }, [sidebarTab, handleNavTab])

  if (project === 'loading') {
    return (
      <motion.div className="grid-paper-bg flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#185ABD]" />
      </motion.div>
    )
  }

  if (project === 'missing') {
    return (
      <motion.div className="grid-paper-bg flex min-h-screen flex-col items-center justify-center px-6">
        <p className="text-lg font-semibold text-[#323130]">No encontramos este proyecto</p>
        <Link href="/projects" className="mt-6 rounded-md bg-[#185ABD] px-6 py-3 text-sm font-semibold text-white">
          Volver
        </Link>
      </motion.div>
    )
  }

  return (
    <SuperDocUIProvider key={editorSessionKey}>
      <EditorSearchCommandsProvider onOpenSearch={openSearchTab} onCloseSearch={closeSearchTab}>
      <EditorSuperDocKeyboardShortcuts
        onSave={handleSave}
        onExportWord={() => guardExport(() => void handleExportWord())}
      />
      <EditorConfirmDialog
        open={pendingExport !== null}
        title="Hay aportes pendientes"
        message={
          `Quedan ${authorInputs.length} ${authorInputs.length === 1 ? 'aporte pendiente' : 'aportes pendientes'} («✍️ Tu aporte»). ` +
          'Si exportas ahora, esos bloques aparecerán en el documento.'
        }
        confirmLabel="Exportar de todos modos"
        onCancel={() => setPendingExport(null)}
        onConfirm={() => {
          const run = pendingExport
          setPendingExport(null)
          run?.()
        }}
      />
      <SuperDocUIRegisterBridge bridgeRef={superDocUiBridgeRef} />
      <EditorSelectionAIToolbar
        projectId={projectId}
        documentName={name}
        paperSize={paperSize}
        sections={sections}
        activeSectionId={activeSectionId}
        getSuperDocInstance={() => superRef.current?.getInstance() ?? null}
        pushHistory={pushHistory}
        scheduleSyncFromDom={scheduleSyncFromDom}
        onOpenChatWithSelection={(text) => {
          const snippet = text.length > 280 ? `${text.slice(0, 280)}…` : text
          setChatDraft(`Edita este fragmento del documento:\n\n"${snippet}"`)
          setSidebarTab('ai')
          setMobileSidebar(true)
        }}
      />
      <motion.div className="grid-paper-bg flex h-[100dvh] min-h-0 flex-col overflow-hidden overscroll-none font-poppins text-[#323130]">
      <AnimatePresence>
        {showEditorLoadingOverlay && (
          <EditorDocumentLoader
            key="editor-workspace-loader"
            message={editorLoaderMessage}
            detail={editorLoaderDetail}
          />
        )}
      </AnimatePresence>
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden',
          showEditorLoadingOverlay && 'pointer-events-none select-none'
        )}
        aria-hidden={showEditorLoadingOverlay}
      >
      <div className="editor-workspace-chrome sticky top-0 z-[45] shrink-0 overflow-visible border-b border-[#E5E7EB] bg-white shadow-[0_1px_0_rgba(15,23,42,0.06)]">
        <EditorWorkspaceHeader
          embeddedInChrome
          name={name}
          onNameChange={setName}
          onNameBlur={() => {
            const trimmed = name.trim()
            if (trimmed) pushHistory(`Renombraste el proyecto a «${trimmed}»`)
            void updateProject(projectId, { name: trimmed || name })
          }}
          templateId={template}
          status={status}
          onStatusChange={(next) => {
            setStatus(next)
            const labels: Record<ProjectStatus, string> = {
              draft: 'Borrador',
              review: 'En revisión',
              ready: 'Listo',
            }
            pushHistory(`Estado del proyecto: ${labels[next] ?? next}`)
            void updateProject(projectId, { status: next })
          }}
          paperSize={paperSize}
          saveState={saveState}
          saveErrorMessage={saveErrorMessage}
          exportState={exportState}
          onSave={handleSave}
          onRetrySave={handleRetrySave}
          onExportWord={() => guardExport(() => void handleExportWord())}
          onExportWordLocal={() => guardExport(() => void handleExportWordLocal())}
          onExportMarkdown={() => guardExport(() => void handleExportMarkdown())}
          onExportHtml={() => guardExport(() => void handleExportHtml())}
        />

        <div className="border-t border-[#E8ECF0] bg-white">
          <EditorSuperDocRibbon />
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <button
          type="button"
          className={cn(
            'fixed inset-0 z-30 bg-black/40 md:hidden',
            mobileSidebar && sidebarTab !== 'home' ? 'opacity-100' : 'pointer-events-none opacity-0'
          )}
          style={{
            transition: `opacity ${CHAT_PANEL_ANIMATION_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`,
          }}
          aria-hidden={!mobileSidebar || sidebarTab === 'home'}
          onClick={() => handleNavTab('home')}
        />

        <EditorWorkspaceNavRail sidebarTab={sidebarTab} onTabChange={handleNavTab} compact={editorViewportWide} />

        {wideAiDockInLayout && (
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
                draft={chatDraft}
                setDraft={setChatDraft}
                onSendMessage={(text) => void aiEditorChat.sendMessage(text)}
                onAbortStream={aiEditorChat.abortStream}
                onClearHistory={aiEditorChat.clearHistory}
                onClosePanel={() => {
                  setSidebarTab('home')
                  setMobileSidebar(false)
                }}
                chatActions={{
                  acceptProposal: aiEditorChat.chatActions.acceptProposal,
                  rejectProposal: aiEditorChat.chatActions.rejectProposal,
                  viewDiff: aiEditorChat.chatActions.viewDiff,
                  acceptProjectPatch: handleAcceptChatProjectPatch,
                  rejectProjectPatch: handleRejectChatProjectPatch,
                }}
                sentInputHistory={aiEditorChat.sentInputHistory}
                pendingDiffSectionIds={new Set(inlineDiffs.map((d) => d.sectionId))}
              />
            </div>
          </aside>
        )}

        {wideAiDockInLayout && (
          <EditorChatPanelResizeHandle currentWidth={chatPanelWidthPx} onWidthChange={setChatPanelWidthPx} />
        )}

        <aside
          className={cn(
            'z-40 flex shrink-0 flex-col bg-white',
            editorViewportWide && sidePanelOpen && 'md:border-r md:border-[#D1D1D1]',
            !editorViewportWide && 'border-r border-[#D1D1D1]',
            'max-md:fixed max-md:inset-y-0 max-md:z-40 max-md:w-[min(100%,360px)] max-md:shadow-xl max-md:transition-[transform]',
            editorViewportWide ? 'max-md:left-[52px]' : 'max-md:left-[92px]',
            mobileSidebar ? 'max-md:translate-x-0' : 'max-md:-translate-x-full',
            'md:relative md:translate-x-0 md:overflow-hidden'
          )}
          style={
            editorViewportWide
              ? {
                  width: sidePanelOpen ? SIDE_PANEL_WIDTH_PX : 0,
                  transition: `width ${CHAT_PANEL_ANIMATION_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`,
                }
              : {
                  transitionProperty: 'transform',
                  transitionDuration: `${CHAT_PANEL_ANIMATION_MS}ms`,
                  transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
                }
          }
        >
          <div
            className={cn(
              'flex h-full min-h-0 flex-1 flex-col overflow-hidden',
              editorViewportWide && 'md:w-[340px] md:shrink-0',
              // Medium windows (768–1099px): the panel sat in the flow at its content width (the
              // chat took most of the screen and hid the page). Cap it so the document stays visible.
              !editorViewportWide && sidebarTab !== 'home' && 'md:w-[min(360px,40vw)] md:shrink-0'
            )}
          >
            {sidebarTab === 'ai' && !editorViewportWide && (
              <EditorAIChatPanel
                sections={sections}
                messages={aiEditorChat.messages}
                isHydrated={aiEditorChat.isHydrated}
                contextSummary={aiEditorChat.contextSummary}
                isStreaming={aiEditorChat.isStreaming}
                includedSectionIds={aiEditorChat.includedSectionIds}
                toggleSectionContext={aiEditorChat.toggleSectionContext}
                draft={chatDraft}
                setDraft={setChatDraft}
                onSendMessage={(text) => void aiEditorChat.sendMessage(text)}
                onAbortStream={aiEditorChat.abortStream}
                onClearHistory={aiEditorChat.clearHistory}
                chatActions={{
                  acceptProposal: aiEditorChat.chatActions.acceptProposal,
                  rejectProposal: aiEditorChat.chatActions.rejectProposal,
                  viewDiff: aiEditorChat.chatActions.viewDiff,
                  acceptProjectPatch: handleAcceptChatProjectPatch,
                  rejectProjectPatch: handleRejectChatProjectPatch,
                }}
                sentInputHistory={aiEditorChat.sentInputHistory}
                pendingDiffSectionIds={new Set(inlineDiffs.map((d) => d.sectionId))}
              />
            )}
            <AnimatePresence mode="wait">
              {sidebarTab === 'search' && (
                <EditorSidePanelAnimate panelKey="search">
                  <EditorSearchPanel
                    key={searchReplaceOpen ? 'search-replace' : 'search-find'}
                    superRef={superRef}
                    sections={sections}
                    initialReplaceOpen={searchReplaceOpen}
                    onClose={closeSearchTab}
                  />
                </EditorSidePanelAnimate>
              )}
              {sidebarTab === 'analysis' && (
                <EditorSidePanelAnimate panelKey="analysis">
                  <DocumentAnalysisPanel
                  layout="sidebar"
                  open
                  mode={docAnalysis.mode}
                  silentSaveAck
                  showAutosaveBadge={false}
                  canRunAnalysis={saveState !== 'saving' && saveState !== 'error'}
                  selectedAnalysisType={docAnalysis.selectedAnalysisType}
                  onAnalysisTypeChange={docAnalysis.setSelectedAnalysisType}
                  analysisScope={docAnalysis.analysisScope}
                  onAnalysisScopeChange={docAnalysis.setAnalysisScope}
                  sectionLabels={sections.map((s) => ({ id: s.id, title: s.title ?? '' }))}
                  selectedSectionId={activeSectionId}
                  processingMessage={docAnalysis.processingMessage}
                  analysisProgress={docAnalysis.analysisProgress}
                  analysisError={docAnalysis.analysisError}
                  result={docAnalysis.result}
                  resultTab={docAnalysis.resultTab}
                  onResultTabChange={docAnalysis.setResultTab}
                  sectionContentStats={analysisSectionStats}
                  localReadiness={{
                    level: analysisLocalReadiness.level,
                    summary: analysisLocalReadiness.summary,
                  }}
                  onClose={() => {
                    docAnalysis.resetAwaitingClearAll()
                    handleNavTab('home')
                  }}
                  onCancel={() => docAnalysis.resetAwaitingClearAll()}
                  onRun={() => void docAnalysis.runAnalysis()}
                  onViewInDocument={(id) => viewAnalysisTargetInWorkspace(id)}
                  onNavigateSections={() => handleNavTab('sections')}
                  />
                </EditorSidePanelAnimate>
              )}
              {sidebarTab === 'references' && (
                <EditorSidePanelAnimate panelKey="references">
                  <EditorReferencesPanel
                    projectId={projectId}
                    citations={savedCitations}
                    onPersistCitations={persistSavedCitations}
                    sections={sections}
                    activeSectionId={activeSectionId}
                    onAppendCitationMarkdown={(sid, md) =>
                      void appendCitationMarkdownToSection(sid, md)
                    }
                    onOpenAiTab={() => handleNavTab('ai')}
                  />
                </EditorSidePanelAnimate>
              )}
              {sidebarTab === 'history' && (
                <EditorSidePanelAnimate panelKey="history">
                  <EditorChangeHistoryPanel
                    entries={changeHistory}
                    snapshots={snapshots}
                    onClearLog={clearHistory}
                    onRestoreSnapshot={handleRestoreSnapshot}
                    restoringSnapshotId={restoringSnapshotId}
                  />
                </EditorSidePanelAnimate>
              )}
            </AnimatePresence>
            {sidebarTab !== 'sections' &&
              sidebarTab !== 'ai' &&
              sidebarTab !== 'analysis' &&
              sidebarTab !== 'references' &&
              sidebarTab !== 'search' &&
              sidebarTab !== 'history' &&
              sidebarTab !== 'home' && (
              <div className="p-4 text-sm text-[#64748B]">
                <p className="font-semibold text-[#323130]">Próximamente</p>
                <p className="mt-1 text-xs">Este panel se integrará en una siguiente iteración.</p>
              </div>
            )}
          </div>
        </aside>

        <motion.div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {saveState === 'error' && (
            <p className="mx-3 mt-2 text-xs font-semibold text-red-600 sm:mx-6">
              {saveErrorMessage ?? 'No se pudo guardar.'}
            </p>
          )}
          {imageUploadError && (
            <p className="mx-3 mt-2 text-xs font-semibold text-red-600 sm:mx-6">{imageUploadError}</p>
          )}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <EditorDocumentCanvas wideViewport={editorViewportWide} paperSize={paperSize} zoomPercent={zoomPercent}>
              <div className="relative min-h-0 w-full flex-1">
              <div className="min-h-0 w-full">
            {canMountEditor ? (
              <SuperDocWorkspaceEditor
                ref={superRef}
                editorKey={editorSessionKey}
                className={cn(
                  'editor-superdoc-shell min-h-0 w-full transition-none',
                  !editorVisualReady && 'invisible pointer-events-none absolute inset-0 h-0 overflow-hidden'
                )}
                handleImageUpload={handleImageUpload}
                initialMedia={editorMedia}
                {...(editorBootstrap.kind === 'json' && superdocJsonOverride
                  ? { jsonOverride: superdocJsonOverride }
                  : editorBootstrap.kind === 'markdown'
                    ? { markdown: editorBootstrap.markdown }
                    : {})}
                contained={false}
                hideToolbar
                onReady={(inst) => {
                  superDocUiBridgeRef.current?.(inst)
                  void (async () => {
                    await prepareEditorMediaForDisplay(inst, editorMedia)
                    // Pipeline figures come without a size (100×100 on screen, 0×0 in the .docx).
                    void ensureImageSizes(inst, editorMedia)
                    tagSectionHeadingsInEditor(sections)
                    enableSuperdocNativeSelection()
                    // TEMP: disabled — reapplyEditorDocumentStyles + applyPageNumberOverlay
                    // Word-like base format (font, size, spacing, indent) as document defaults:
                    // existing AND new paragraphs inherit it, without per-paragraph rewrites.
                    applyDocumentDefaults(inst, documentFormatRef.current, documentFormatOverridesRef.current)
                    templateStylesAppliedRef.current = true
                    patchDomImagesFromStore()
                    scheduleMediaHydration(inst, editorMedia, [120, 400, 900])
                    window.requestAnimationFrame(() => {
                      window.requestAnimationFrame(() => {
                        setEditorVisualReady(true)
                      })
                    })
                    window.setTimeout(() => {
                      const pending = pendingImageInsertsRef.current
                      if (pending.length > 0) {
                        pendingImageInsertsRef.current = []
                        void applyPendingImageInserts(pending, sections)
                      }
                      allowAutosaveRef.current = true
                      refreshPageInfo()
                      void refreshSectionStats()
                      patchDomImagesFromStore()
                    }, 300)
                    window.setTimeout(() => {
                      refreshPageInfo()
                      void refreshSectionStats()
                    }, 400)
                    window.setTimeout(() => applyPageNumberOverlay(), 600)
                    window.setTimeout(() => applyPageNumberOverlay(), 1500)
                    window.setTimeout(() => applyPageNumberOverlay(), 3000)
                  })()
                }}
                onEditorUpdate={() => {
                  scheduleSave()
                  scheduleSyncFromDom()
                  scheduleTotalsRefresh()
                  scheduleRetag()
                  scheduleSectionStatsRefresh()
                  if (patchImagesTimerRef.current) clearTimeout(patchImagesTimerRef.current)
                  patchImagesTimerRef.current = setTimeout(() => {
                    patchDomImagesFromStore()
                  }, 150)
                }}
              />
            ) : (
              <div className="min-h-[min(60vh,720px)] flex-1" aria-hidden />
            )}
              </div>
              </div>
            </EditorDocumentCanvas>
          </div>
        </motion.div>
      </div>

      <EditorStatusBar
        sections={sections}
        activeSectionId={activeSectionId}
        currentPage={currentPage}
        totalPages={totalPages}
        wordCount={wordCount}
        zoomPercent={zoomPercent}
        fitToWidth={fitToWidth}
        onJumpToSection={selectSection}
        onZoomChange={setZoom}
        onZoomStep={stepZoom}
        onToggleFit={toggleFit}
        compact={!editorViewportWide}
        authorInputs={authorInputs}
        onJumpToAuthorInput={jumpToAuthorInput}
      />
      </div>
    </motion.div>
      </EditorSearchCommandsProvider>
    </SuperDocUIProvider>
  )
}
