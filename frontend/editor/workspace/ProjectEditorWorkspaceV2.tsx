'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { DocumentAnalysisPanel } from '@/components/ai/DocumentAnalysisPanel'
import { EditorAIChatPanel } from '@/components/ai/EditorAIChatPanel'
import { EditorDocumentCanvas } from '@/components/editor/EditorDocumentCanvas'
import { EditorReferencesPanel, normalizeCitationsLoaded } from '@/components/editor/EditorReferencesPanel'
import { EditorSectionsPanel } from '@/components/editor/EditorSectionsPanel'
import { EditorSuperDocKeyboardShortcuts } from '@/components/editor/EditorSuperDocKeyboardShortcuts'
import { EditorSuperDocRibbon } from '@/components/editor/EditorSuperDocRibbon'
import { SuperDocUIRegisterBridge } from '@/components/editor/SuperDocUIRegisterBridge'
import { EditorWorkspaceHeader } from '@/components/editor/EditorWorkspaceHeader'
import { EditorWorkspaceNavRail } from '@/components/editor/EditorWorkspaceNavRail'
import { EditorChatPanelResizeHandle } from '@/components/editor/EditorChatPanelResizeHandle'
import { SuperDocWorkspaceEditor, type SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'
import { useEditorAIChat } from '@/hooks/ai/useEditorAIChat'
import { useProjectDocumentAnalysis } from '@/hooks/ai/useProjectDocumentAnalysis'
import { CHAT_PANEL_ANIMATION_MS, useChatPanelAnimation } from '@/hooks/useChatPanelAnimation'
import { useEditorViewportWide } from '@/hooks/useEditorViewportWide'
import { AUTO_SAVE_DEBOUNCE_MS } from '@/lib/editor/constants'
import type { SidebarTab } from '@/lib/editor/editorTypes'
import { splitSectionMarkdownIntoBlocks } from '@/lib/editor/blockSplitter'
import { buildDocumentSliceForAnalysis } from '@/lib/editor/buildDocumentAnalysisPayload'
import {
  computeSectionContentStats,
  estimateDocumentReadinessFromStats,
} from '@/lib/editor/documentSectionReadiness'
import {
  extractWordyMedia,
  patchDomImageSources,
  preparePmJsonForSuperDoc,
  readSuperdocMedia,
  sanitizeMediaMap,
  scheduleMediaHydration,
  WORDY_MEDIA_KEY,
} from '@/lib/editor/superdocImageMedia'
import { inlineMediaForDocxExport } from '@/lib/editor/superdocExportMedia'
import { createSuperdocImageUploadHandler } from '@/lib/editor/superdocImageUpload'
import {
  isStaleEmptyEditorPm,
  isSubstantivePmJson,
  pmPlainTextLength,
  resolveEditorBootstrap,
  sectionsHaveSubstantiveBody,
} from '@/lib/editor-v2/documentContent'
import { editorDebugLog } from '@/lib/editor-v2/editorDebug'
import { applyTemplateStylesToSuperdoc } from '@/lib/editor/applySuperdocTemplateStyles'
import { listStyledSectionTitles } from '@/lib/editor/documentTemplateStyles'
import { splitCombinedMarkdownToSectionBodies } from '@/lib/editor-v2/sectionMarkdown'
import type { InlineDiff } from '@/lib/editor/editorTypes'
import type { PaperSizeId } from '@/lib/editor/paperSizes'
import type { ProjectSection, ProjectSavedCitation, ProjectStatus } from '@/lib/projectTypes'
import { isProjectStatus } from '@/lib/projectTypes'
import { getProject, updateProject, uploadProjectDocxExport } from '@/lib/projectsStorage'
import { cn } from '@/lib/utils'
import type { SuperDoc } from 'superdoc'
import { SuperDocUIProvider } from 'superdoc/ui/react'

const paperSize: PaperSizeId = 'carta'
const SIDE_PANEL_WIDTH_PX = 340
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
  const sidePanelOpen =
    editorViewportWide &&
    (sidebarTab === 'sections' || sidebarTab === 'analysis' || sidebarTab === 'references')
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
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [exportState, setExportState] = useState<'idle' | 'working' | 'error'>('idle')
  const [imageUploadError, setImageUploadError] = useState<string | null>(null)
  const [inlineDiffs, setInlineDiffs] = useState<InlineDiff[]>([])
  const [chatDraft, setChatDraft] = useState('')
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null)
  const [savedCitations, setSavedCitations] = useState<ProjectSavedCitation[]>([])

  const superRef = useRef<SuperDocWorkspaceHandle | null>(null)
  const superDocUiBridgeRef = useRef<((instance: InstanceType<typeof SuperDoc>) => void) | null>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const patchImagesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedIdRef = useRef<string | null>(null)
  const activeSectionIdRef = useRef<string | null>(null)
  const selectedRangeSectionIdRef = useRef<string | null>(null)
  const selectedRangeBlockIndexRef = useRef<number | null>(null)
  const allowAutosaveRef = useRef(false)
  const bootstrapFingerprintRef = useRef('')
  const templateStylesAppliedRef = useRef(false)

  const sectionBlockDrafts = useMemo(() => {
    const o: Record<string, string[]> = {}
    for (const s of sections) {
      o[s.id] = splitSectionMarkdownIntoBlocks(s.body)
    }
    return o
  }, [sections])

  const pushHistory = useCallback((_msg: string) => {}, [])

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
      const snippet = `\n\n${md.trim()}\n\n`
      const nextSections = sections.map((s) =>
        s.id === sectionId ? { ...s, body: `${s.body ?? ''}${snippet}` } : s
      )
      setSections(nextSections)
      const patchBodies = nextSections.map((s) => ({ id: s.id, title: s.title, body: s.body }))
      const updated = await updateProject(projectId, { sections: patchBodies })
      if (updated?.sections?.length) setSections(updated.sections)
      setEditorDocumentPm({})
      setEditorSessionKey((k) => k + 1)
    },
    [projectId, sections]
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const p = await getProject(projectId)
      if (cancelled) return
      if (!p?.sections?.length) {
        setProject('missing')
        return
      }
      setName(p.name)
      setTemplate(typeof p.template === 'string' ? p.template : 'thesis')
      setStatus(p.status && isProjectStatus(p.status) ? p.status : 'draft')
      setSections(p.sections)
      setSavedCitations(normalizeCitationsLoaded(p.savedCitations))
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
      selectedIdRef.current = p.sections[0]?.id ?? null
      activeSectionIdRef.current = p.sections[0]?.id ?? null
      setActiveSectionId(p.sections[0]?.id ?? null)
      allowAutosaveRef.current = false
      bootstrapFingerprintRef.current = p.sections.map((s) => `${s.id}:${(s.body ?? '').length}`).join('|')

      if (stalePm) {
        void updateProject(projectId, { editorDocumentPm: {} }).catch(() => {})
      }

      setEditorSessionKey((k) => k + 1)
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
          if (!mdSubstantive && sectionsHaveSubstantiveBody(sections)) {
            return
          }
          const nextSections =
            bodies && bodies.length === sections.length
              ? sections.map((s, i) => ({ ...s, body: bodies[i] ?? s.body }))
              : sections
          const patchSections = nextSections.map((s) => ({
            id: s.id,
            title: s.title,
            body: s.body,
            bodyPm: s.bodyPm ?? {},
          }))
          const pmTextLen = pmPlainTextLength(json)
          const savePm = isSubstantivePmJson(json)
          editorDebugLog('autosave', {
            mdChars: md.length,
            pmTextLen,
            savePm,
            sectionBodyTotal: nextSections.reduce((n, s) => n + (s.body?.length ?? 0), 0),
          })
          const patch: Parameters<typeof updateProject>[1] = {
            name,
            sections: patchSections,
            editorSchemaVersion: 1,
          }
          if (savePm) {
            const media = readSuperdocMedia(inst)
            const hasMedia = Object.keys(media).length > 0
            patch.editorDocumentPm = hasMedia ? { ...json, [WORDY_MEDIA_KEY]: media } : json
          }
          const updated = await updateProject(projectId, patch)
          if (updated) {
            setSections(updated.sections ?? nextSections)
            setEditorDocumentPm((updated.editorDocumentPm as Record<string, unknown>) ?? json)
            setSaveState('saved')
            window.setTimeout(() => setSaveState('idle'), 1200)
          } else setSaveState('error')
        } catch {
          setSaveState('error')
        }
      })()
    }, AUTO_SAVE_DEBOUNCE_MS)
  }, [projectId, name, sections])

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

  const patchDomImagesFromStore = useCallback(() => {
    const inst = superRef.current?.getInstance()
    const media = readSuperdocMedia(inst)
    if (Object.keys(media).length === 0) return
    const el = (inst as { element?: HTMLElement | null } | null)?.element ?? null
    patchDomImageSources(el, media)
    const shell = document.querySelector('.editor-superdoc-shell')
    if (shell instanceof HTMLElement) {
      patchDomImageSources(shell, media)
    }
  }, [])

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
      const inst = superRef.current?.getInstance()
      const media = readSuperdocMedia(inst)
      scheduleMediaHydration(inst, media, [0, 80, 250])
      return url
    }
  }, [projectId])

  const handleExportWord = useCallback(async () => {
    const inst = superRef.current?.getInstance()
    if (!inst) return
    setExportState('working')
    let restoreMedia: (() => void) | null = null
    try {
      restoreMedia = await inlineMediaForDocxExport(inst)
      const raw = await inst.export({ triggerDownload: false })
      const blob = raw instanceof Blob ? raw : null
      if (!blob || blob.size === 0) {
        setExportState('error')
        return
      }
      const safe = `${(name || 'documento').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80)}.docx`
      const { url } = await uploadProjectDocxExport(projectId, blob, safe)
      window.open(url, '_blank', 'noopener,noreferrer')
      setExportState('idle')
    } catch {
      setExportState('error')
      window.setTimeout(() => setExportState('idle'), 2500)
    } finally {
      restoreMedia?.()
    }
  }, [projectId, name])

  const editorBootstrap = useMemo(
    () => resolveEditorBootstrap(sections, editorDocumentPm),
    [sections, editorDocumentPm]
  )

  const persistedMedia = useMemo(
    () => sanitizeMediaMap(extractWordyMedia(editorDocumentPm)),
    [editorDocumentPm]
  )

  const superdocJsonOverride = useMemo(() => {
    if (editorBootstrap.kind !== 'json') return null
    return preparePmJsonForSuperDoc(editorBootstrap.json, persistedMedia)
  }, [editorBootstrap, persistedMedia])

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

  const canMountEditor =
    editorBootstrap.kind === 'json' ||
    editorBootstrap.markdown.trim().length > 0 ||
    !sectionsHaveSubstantiveBody(sections)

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

  const selectSection = useCallback((id: string) => {
    selectedIdRef.current = id
    activeSectionIdRef.current = id
    setActiveSectionId(id)
  }, [])

  const viewAnalysisTargetInWorkspace = useCallback((sectionId: string) => {
    selectSection(sectionId)
  }, [selectSection])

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
        <Link href="/proyectos" className="mt-6 rounded-md bg-[#185ABD] px-6 py-3 text-sm font-semibold text-white">
          Volver
        </Link>
      </motion.div>
    )
  }

  return (
    <SuperDocUIProvider key={editorSessionKey}>
      <EditorSuperDocKeyboardShortcuts />
      <SuperDocUIRegisterBridge bridgeRef={superDocUiBridgeRef} />
      <motion.div className="grid-paper-bg flex h-[100dvh] min-h-0 flex-col overflow-hidden overscroll-none font-poppins text-[#323130]">
      <EditorWorkspaceHeader
        name={name}
        onNameChange={setName}
        onNameBlur={() => void updateProject(projectId, { name })}
        templateId={template}
        status={status}
        onStatusChange={(next) => {
          setStatus(next)
          void updateProject(projectId, { status: next })
        }}
        paperSize={paperSize}
        saveState={saveState}
        exportState={exportState}
        onExportWord={() => void handleExportWord()}
      />

      <div className="relative z-[45] shrink-0 overflow-visible border-b border-[#E5E7EB] bg-[#F8FAFC]/95 shadow-[0_2px_6px_-4px_rgba(15,23,42,0.12)] backdrop-blur">
        <EditorSuperDocRibbon />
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
              editorViewportWide && 'md:w-[340px] md:shrink-0'
            )}
          >
            {sidebarTab === 'sections' && (
              <EditorSectionsPanel
                sections={sections}
                activeSectionId={activeSectionId}
                onSelectSection={selectSection}
              />
            )}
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
                }}
                sentInputHistory={aiEditorChat.sentInputHistory}
                pendingDiffSectionIds={new Set(inlineDiffs.map((d) => d.sectionId))}
              />
            )}
            {sidebarTab === 'analysis' && (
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
            )}
            {sidebarTab === 'references' && (
              <EditorReferencesPanel
                projectId={projectId}
                citations={savedCitations}
                onPersistCitations={persistSavedCitations}
                sections={sections}
                activeSectionId={activeSectionId}
                onAppendCitationMarkdown={(sid, md) => void appendCitationMarkdownToSection(sid, md)}
                onOpenAiTab={() => handleNavTab('ai')}
              />
            )}
            {sidebarTab !== 'sections' &&
              sidebarTab !== 'ai' &&
              sidebarTab !== 'analysis' &&
              sidebarTab !== 'references' &&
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
            <p className="mx-3 mt-2 text-xs font-semibold text-red-600 sm:mx-6">No se pudo guardar.</p>
          )}
          {imageUploadError && (
            <p className="mx-3 mt-2 text-xs font-semibold text-red-600 sm:mx-6">{imageUploadError}</p>
          )}
          <EditorDocumentCanvas
            templateId={template}
            wideViewport={editorViewportWide}
            paperSize={paperSize}
          >
            {canMountEditor ? (
              <SuperDocWorkspaceEditor
                ref={superRef}
                editorKey={editorSessionKey}
                className="editor-superdoc-shell min-h-0 w-full"
                handleImageUpload={handleImageUpload}
                initialMedia={persistedMedia}
                {...(editorBootstrap.kind === 'json' && superdocJsonOverride
                  ? { jsonOverride: superdocJsonOverride }
                  : editorBootstrap.kind === 'markdown'
                    ? { markdown: editorBootstrap.markdown }
                    : {})}
                contained={false}
                hideToolbar
                onReady={(inst) => {
                  superDocUiBridgeRef.current?.(inst)
                  scheduleMediaHydration(inst, persistedMedia)
                  if (
                    listStyledSectionTitles(template).length > 0 &&
                    !templateStylesAppliedRef.current
                  ) {
                    window.setTimeout(() => {
                      const ok = applyTemplateStylesToSuperdoc(inst, template)
                      if (ok) templateStylesAppliedRef.current = true
                    }, 400)
                  }
                  window.setTimeout(() => {
                    allowAutosaveRef.current = true
                  }, 1500)
                }}
                onEditorUpdate={() => {
                  scheduleSave()
                  if (patchImagesTimerRef.current) clearTimeout(patchImagesTimerRef.current)
                  patchImagesTimerRef.current = setTimeout(() => {
                    patchDomImagesFromStore()
                  }, 150)
                }}
              />
            ) : (
              <div className="flex min-h-[min(60vh,720px)] flex-1 items-center justify-center p-6 text-sm text-slate-500">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#185ABD]" aria-hidden />
                Cargando contenido del documento…
              </div>
            )}
          </EditorDocumentCanvas>
        </motion.div>
      </div>
    </motion.div>
    </SuperDocUIProvider>
  )
}
