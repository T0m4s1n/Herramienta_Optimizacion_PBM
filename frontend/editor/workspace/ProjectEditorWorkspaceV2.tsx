'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { EditorAIChatPanel } from '@/components/ai/EditorAIChatPanel'
import { SuperDocWorkspaceEditor, type SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'
import { useEditorAIChat } from '@/hooks/ai/useEditorAIChat'
import { AUTO_SAVE_DEBOUNCE_MS } from '@/lib/editor/constants'
import { splitSectionMarkdownIntoBlocks } from '@/lib/editor/blockSplitter'
import {
  isStaleEmptyEditorPm,
  isSubstantivePmJson,
  pmPlainTextLength,
  resolveEditorBootstrap,
  sectionsHaveSubstantiveBody,
} from '@/lib/editor-v2/documentContent'
import { editorDebugLog } from '@/lib/editor-v2/editorDebug'
import { splitCombinedMarkdownToSectionBodies } from '@/lib/editor-v2/sectionMarkdown'
import type { InlineDiff } from '@/lib/editor/editorTypes'
import type { PaperSizeId } from '@/lib/editor/paperSizes'
import type { ProjectSection } from '@/lib/projectTypes'
import { getProject, updateProject, uploadProjectDocxExport } from '@/lib/projectsStorage'

const paperSize: PaperSizeId = 'carta'

export function ProjectEditorWorkspaceV2({ projectId }: { projectId: string }) {
  const router = useRouter()
  const [project, setProject] = useState<'loading' | 'missing' | 'ready'>('loading')
  const [name, setName] = useState('')
  const [sections, setSections] = useState<ProjectSection[]>([])
  const [editorDocumentPm, setEditorDocumentPm] = useState<Record<string, unknown>>({})
  const [editorSessionKey, setEditorSessionKey] = useState(0)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [exportState, setExportState] = useState<'idle' | 'working' | 'error'>('idle')
  const [inlineDiffs, setInlineDiffs] = useState<InlineDiff[]>([])
  const [chatDraft, setChatDraft] = useState('')
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null)

  const superRef = useRef<SuperDocWorkspaceHandle | null>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedIdRef = useRef<string | null>(null)
  const activeSectionIdRef = useRef<string | null>(null)
  const selectedRangeSectionIdRef = useRef<string | null>(null)
  const selectedRangeBlockIndexRef = useRef<number | null>(null)
  const allowAutosaveRef = useRef(false)
  const bootstrapFingerprintRef = useRef('')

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
      setSections(p.sections)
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
            patch.editorDocumentPm = json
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
    onOpenChatTab: () => {},
  })

  const handleExportWord = useCallback(async () => {
    const inst = superRef.current?.getInstance()
    if (!inst) return
    setExportState('working')
    try {
      const raw = await inst.export({ triggerDownload: false })
      const blob = raw instanceof Blob ? raw : null
      if (!blob) {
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
    }
  }, [projectId, name])

  const editorBootstrap = useMemo(
    () => resolveEditorBootstrap(sections, editorDocumentPm),
    [sections, editorDocumentPm]
  )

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

  if (project === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F3F3]">
        <Loader2 className="h-8 w-8 animate-spin text-[#185ABD]" />
      </div>
    )
  }

  if (project === 'missing') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F3F3F3] px-6">
        <p className="text-lg font-semibold text-[#323130]">No encontramos este proyecto</p>
        <Link href="/proyectos" className="mt-6 rounded-md bg-[#185ABD] px-6 py-3 text-sm font-semibold text-white">
          Volver
        </Link>
      </div>
    )
  }

  return (
    <div className="flex h-[100dvh] min-h-0 flex-col bg-[#F3F3F3]">
      <header className="flex shrink-0 items-center gap-3 border-b border-[#E1DFDD] bg-white px-4 py-2">
        <button type="button" onClick={() => router.push('/proyectos')} className="text-sm text-[#185ABD] underline">
          Proyectos
        </button>
        <input
          className="min-w-0 flex-1 rounded border border-[#E1DFDD] px-2 py-1 text-sm font-semibold"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void updateProject(projectId, { name })}
        />
        <span className="text-xs text-slate-500">
          {saveState === 'saving'
            ? 'Guardando…'
            : saveState === 'saved'
              ? 'Guardado'
              : saveState === 'error'
                ? 'Error al guardar'
                : ''}
        </span>
        <button
          type="button"
          disabled={exportState === 'working'}
          onClick={() => void handleExportWord()}
          className="rounded bg-[#185ABD] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {exportState === 'working' ? 'Exportando…' : exportState === 'error' ? 'Reintentar Word' : 'Exportar Word'}
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-52 shrink-0 overflow-y-auto border-r border-[#E1DFDD] bg-white p-2">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">Secciones</p>
          <ul className="space-y-1">
            {sections.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`w-full rounded px-2 py-1 text-left text-xs hover:bg-slate-50 ${
                    activeSectionId === s.id ? 'bg-[#E8F1FF] font-semibold' : ''
                  }`}
                  onClick={() => {
                    selectedIdRef.current = s.id
                    activeSectionIdRef.current = s.id
                    setActiveSectionId(s.id)
                  }}
                >
                  {s.title}
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <main className="min-h-0 min-w-0 flex-1 p-2">
          <div className="h-full min-h-[60vh] overflow-hidden rounded-lg border border-[#E1DFDD] bg-white shadow-sm">
            {canMountEditor ? (
              <SuperDocWorkspaceEditor
                ref={superRef}
                editorKey={editorSessionKey}
                {...(editorBootstrap.kind === 'json'
                  ? { jsonOverride: editorBootstrap.json }
                  : { markdown: editorBootstrap.markdown })}
                contained
                hideToolbar={false}
                onReady={() => {
                  window.setTimeout(() => {
                    allowAutosaveRef.current = true
                  }, 1500)
                }}
                onEditorUpdate={() => {
                  scheduleSave()
                }}
              />
            ) : (
              <div className="flex h-full min-h-[40vh] items-center justify-center p-6 text-sm text-slate-500">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#185ABD]" aria-hidden />
                Cargando contenido del documento…
              </div>
            )}
          </div>
        </main>
        <aside className="flex w-[min(420px,40vw)] shrink-0 flex-col border-l border-[#E1DFDD] bg-[#F9FAFB]">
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
        </aside>
      </div>
    </div>
  )
}
