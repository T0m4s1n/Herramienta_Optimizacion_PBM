/**
 * Applies on the client changes the chat agent persists via tools (projectPatch).
 */
import type { SuperDoc } from 'superdoc'

import { isProjectAssetProxyUrl, normalizeAssetProxyUrl } from '@/lib/editor/assetProxyUrl'
import { exportLiveEditorSnapshot } from '@/lib/editor/exportLiveEditorSnapshot'
import { mergeLiveSectionsForRemount } from '@/lib/editor/mergeLiveSectionsForRemount'
import { getCoverSectionTitle } from '@/lib/editor/documentTemplateStyles'
import { applyDocumentDefaults } from '@/lib/editor/applyDocumentDefaults'
import { buildCoverMarkdownFromRecord, type ThesisCoverWithConfidence } from '@/lib/thesisCoverContent'
import {
  isSubstantivePmJson,
  mergeSectionsPreservingBodies,
  pmPlainTextLength,
  sectionBodiesCharTotal,
  shouldPersistMarkdownAsSectionBodies,
} from '@/lib/editor-v2/documentContent'
import type { EditorStyleProfile, ProjectSavedCitation, ProjectSection } from '@/lib/projectTypes'
import { updateProject } from '@/lib/projectsStorage'

export type ChatProjectPatch = Record<string, unknown>

export type ChatImageInsertPatch = {
  sectionId: string
  url: string
  alt: string
  caption?: string
  assetId?: string
}

export type ApplyChatProjectPatchInput = {
  projectId: string
  templateId: string
  projectName: string
  sections: ProjectSection[]
  documentFormat: string
  documentFormatOverrides: Record<string, unknown>
  editorStyleProfile: EditorStyleProfile
  getSuperDocInstance: () => InstanceType<typeof SuperDoc> | null
}

export type ApplyChatProjectPatchResult = {
  sections: ProjectSection[]
  documentFormat: string
  documentFormatOverrides: Record<string, unknown>
  projectName: string
  savedCitations?: ProjectSavedCitation[]
  thesisCover?: ThesisCoverWithConfidence
  remountEditor: boolean
  /** Typography/format changed without remounting the editor. */
  styleChangeOnly: boolean
  /** Insert figures in the editor (live or after remount). */
  imageInserts: ChatImageInsertPatch[]
  /** When true, remount from section markdown (do not reuse stale PM). */
  remountFromMarkdown: boolean
  /** Insert image nodes in PM (false if figure is already in remount markdown). */
  applyPmImageInserts: boolean
  editorDocumentPm?: Record<string, unknown>
}

function normalizeImageInsert(raw: unknown): ChatImageInsertPatch | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const sectionId = typeof o.sectionId === 'string' ? o.sectionId.trim() : ''
  const urlRaw = typeof o.url === 'string' ? o.url.trim() : ''
  const url = normalizeAssetProxyUrl(urlRaw) ?? (isProjectAssetProxyUrl(urlRaw) ? urlRaw : null)
  const alt = typeof o.alt === 'string' ? o.alt.trim() : 'imagen'
  if (!sectionId || !url) return null
  return {
    sectionId,
    url,
    alt,
    caption: typeof o.caption === 'string' ? o.caption.trim() : undefined,
    assetId: typeof o.assetId === 'string' ? o.assetId.trim() : undefined,
  }
}

function collectImageInserts(patch: ChatProjectPatch): ChatImageInsertPatch[] {
  const out: ChatImageInsertPatch[] = []
  const single = normalizeImageInsert(patch.imageInsert)
  if (single) out.push(single)
  if (Array.isArray(patch.imageInserts)) {
    for (const raw of patch.imageInserts) {
      const ii = normalizeImageInsert(raw)
      if (ii) out.push(ii)
    }
  }
  return out
}

function findCoverSection(
  sections: ProjectSection[],
  templateId: string
): ProjectSection | undefined {
  const title = getCoverSectionTitle(templateId)
  if (!title) return undefined
  const key = title.trim().toUpperCase()
  return sections.find((s) => s.title.trim().toUpperCase() === key)
}

export async function applyChatProjectPatch(
  patch: ChatProjectPatch,
  input: ApplyChatProjectPatchInput
): Promise<ApplyChatProjectPatchResult | null> {
  const apiPatch: Parameters<typeof updateProject>[1] = {}
  let nextSections = input.sections
  let remountEditor = false
  let remountFromMarkdown = !!patch.remountFromMarkdown
  let nextName = input.projectName
  let nextFormat = input.documentFormat
  let nextOverrides = { ...input.documentFormatOverrides }
  let nextSaved: ProjectSavedCitation[] | undefined
  let nextThesisCover: ThesisCoverWithConfidence | undefined
  const imageInserts = collectImageInserts(patch)
  let rewrittenSectionId: string | null = null
  const styleOnlyIntent =
    !patch.rewrittenSection &&
    !patch.thesisCover &&
    imageInserts.length === 0 &&
    (typeof patch.documentFormat === 'string' || !!patch.documentFormatOverrides)

  if (typeof patch.documentFormat === 'string' && patch.documentFormat.trim()) {
    apiPatch.documentFormat = patch.documentFormat.trim()
    nextFormat = apiPatch.documentFormat
  }

  if (patch.documentFormatOverrides && typeof patch.documentFormatOverrides === 'object') {
    const incoming = patch.documentFormatOverrides as Record<string, unknown>
    const merged: Record<string, unknown> = { ...nextOverrides }
    for (const key of Object.keys(incoming)) {
      const val = incoming[key]
      if (val && typeof val === 'object' && !Array.isArray(val) && typeof merged[key] === 'object' && merged[key]) {
        merged[key] = { ...(merged[key] as Record<string, unknown>), ...(val as Record<string, unknown>) }
      } else {
        merged[key] = val
      }
    }
    nextOverrides = merged
    apiPatch.documentFormatOverrides = merged
  }

  if (typeof patch.name === 'string' && patch.name.trim()) {
    apiPatch.name = patch.name.trim()
    nextName = apiPatch.name
  }

  if (Array.isArray(patch.savedCitations)) {
    apiPatch.savedCitations = patch.savedCitations as ProjectSavedCitation[]
    nextSaved = apiPatch.savedCitations
  }

  if (!styleOnlyIntent && Array.isArray(patch.sections) && patch.sections.length > 0) {
    const fromPatch = patch.sections as Array<{ id?: string; title?: string; body?: string }>
    let contentChanged = false
    const beforeTotal = nextSections.reduce((n, s) => n + ((s.body ?? '').trim().length), 0)

    nextSections = nextSections.map((s) => {
      const hit = fromPatch.find(
        (p) => (p.id && p.id === s.id) || (p.title && p.title.trim().toUpperCase() === s.title.trim().toUpperCase())
      )
      if (!hit || typeof hit.body !== 'string') return s

      const incoming = hit.body
      const currentBody = (s.body ?? '').toString()

      // If the incoming patch provides an empty body, and we already have
      // content, treat it as "no-op". This prevents wiping content when
      // markdown extraction breaks (e.g., after images).
      if (incoming.trim().length === 0 && currentBody.trim().length > 0) {
        return s
      }

      if (incoming.trim() !== currentBody.trim()) contentChanged = true
      return { ...s, body: incoming }
    })

    const afterTotal = nextSections.reduce((n, s) => n + ((s.body ?? '').trim().length), 0)
    const hasStyleChange =
      apiPatch.documentFormat !== undefined || apiPatch.documentFormatOverrides !== undefined

    // Only remount + persist sections when we truly changed content.
    // For style-only patches (common case), this avoids rebuilding the editor
    // from markdown that may be incomplete after images.
    if (contentChanged) {
      // Safety: if the incoming patch would shrink the document drastically, it's
      // likely an extraction failure (common after images). In that case, keep
      // the existing section bodies and apply only the style changes.
      //
      // We only activate this guard when style changes are part of the patch.
      const shrinkRatio = beforeTotal > 0 ? afterTotal / beforeTotal : 1
      const suspiciousWipe = beforeTotal > 400 && afterTotal < 200
      const suspiciousShrink = beforeTotal > 800 && shrinkRatio < 0.35

      if (hasStyleChange && (suspiciousWipe || suspiciousShrink)) {
        // Revert the section bodies to the original input (do not persist sections).
        nextSections = input.sections
      } else {
        apiPatch.sections = nextSections.map((s) => ({ id: s.id, title: s.title, body: s.body }))
        remountEditor = true
      }
    }
  }

  const rewritten = patch.rewrittenSection
  if (rewritten && typeof rewritten === 'object') {
    const rs = rewritten as { id?: string; body?: string; bodyPreview?: string }
    const body = typeof rs.body === 'string' ? rs.body : typeof rs.bodyPreview === 'string' ? rs.bodyPreview : ''
    if (rs.id && body) {
      rewrittenSectionId = rs.id
      nextSections = nextSections.map((s) => (s.id === rs.id ? { ...s, body } : s))
      apiPatch.sections = nextSections.map((s) => ({ id: s.id, title: s.title, body: s.body }))
      remountEditor = true
      remountFromMarkdown = true
    }
  }

  if (patch.thesisCover && typeof patch.thesisCover === 'object') {
    const cover = patch.thesisCover as ThesisCoverWithConfidence
    apiPatch.thesisCover = cover
    nextThesisCover = cover
    const coverSection = findCoverSection(nextSections, input.templateId)
    if (coverSection) {
      const body = buildCoverMarkdownFromRecord(cover as ThesisCoverWithConfidence)
      nextSections = nextSections.map((s) => (s.id === coverSection.id ? { ...s, body } : s))
      apiPatch.sections = nextSections.map((s) => ({ id: s.id, title: s.title, body: s.body }))
      remountEditor = true
      remountFromMarkdown = true
    }
  }

  const hasStyleChange =
    apiPatch.documentFormat !== undefined || apiPatch.documentFormatOverrides !== undefined

  const onlyImages = imageInserts.length > 0 && Object.keys(apiPatch).length === 0
  if (Object.keys(apiPatch).length === 0 && imageInserts.length === 0) return null

  if (onlyImages) {
    return {
      sections: nextSections,
      documentFormat: nextFormat,
      documentFormatOverrides: nextOverrides,
      projectName: nextName,
      savedCitations: nextSaved,
      thesisCover: nextThesisCover,
      remountEditor: false,
      styleChangeOnly: false,
      remountFromMarkdown: false,
      imageInserts,
      applyPmImageInserts: true,
      editorDocumentPm: undefined,
    }
  }

  if (remountEditor && remountFromMarkdown) {
    const snap = await exportLiveEditorSnapshot(input.getSuperDocInstance(), input.sections)
    if (!snap) {
      remountEditor = false
      remountFromMarkdown = false
    } else {
      nextSections = mergeLiveSectionsForRemount(snap.sections, nextSections, rewrittenSectionId)
      apiPatch.sections = nextSections.map((s) => ({
        id: s.id,
        title: s.title,
        body: s.body,
        bodyPm: s.bodyPm ?? {},
      }))
      apiPatch.editorDocumentPm = {}
      apiPatch.editorSchemaVersion = 1
    }
  } else if (remountEditor) {
    const snap = await exportLiveEditorSnapshot(input.getSuperDocInstance(), input.sections)
    if (snap && isSubstantivePmJson(snap.editorDocumentPm)) {
      const pendingById = new Map(nextSections.map((s) => [s.id, s]))
      nextSections = snap.sections.map((s) => {
        const hit = pendingById.get(s.id)
        return hit && apiPatch.sections ? { ...s, body: hit.body } : s
      })
      if (apiPatch.sections) {
        apiPatch.sections = nextSections.map((s) => ({ id: s.id, title: s.title, body: s.body }))
      }
      apiPatch.editorDocumentPm = snap.editorDocumentPm
      apiPatch.editorSchemaVersion = 1
    }
  }

  if (remountEditor) {
    const snap = await exportLiveEditorSnapshot(input.getSuperDocInstance(), input.sections)
    const livePmText = snap ? pmPlainTextLength(snap.editorDocumentPm) : 0
    const sectionBodyTotal = sectionBodiesCharTotal(nextSections)
    if (snap && livePmText > 200 && sectionBodyTotal < livePmText * 0.3) {
      remountEditor = false
      remountFromMarkdown = false
      delete apiPatch.sections
      if (isSubstantivePmJson(snap.editorDocumentPm)) {
        apiPatch.editorDocumentPm = snap.editorDocumentPm
        apiPatch.editorSchemaVersion = 1
      }
      nextSections = input.sections
    }
  }

  const styleChangeOnly = hasStyleChange && !remountEditor && styleOnlyIntent
  if (styleChangeOnly && !apiPatch.editorDocumentPm) {
    const snap = await exportLiveEditorSnapshot(input.getSuperDocInstance(), input.sections)
    if (snap && isSubstantivePmJson(snap.editorDocumentPm)) {
      apiPatch.editorDocumentPm = snap.editorDocumentPm
      apiPatch.editorSchemaVersion = 1
    }
  }

  const updated = await updateProject(input.projectId, apiPatch)
  if (updated) {
    if (updated.sections?.length) {
      nextSections = mergeSectionsPreservingBodies(nextSections, updated.sections)
    }
    if (updated.documentFormat) nextFormat = updated.documentFormat
    if (updated.documentFormatOverrides) nextOverrides = updated.documentFormatOverrides
    if (updated.name) nextName = updated.name
    if (updated.savedCitations) nextSaved = updated.savedCitations
    // Only when THIS patch changed the cover. The server always returns thesisCover, and its
    // bodyMarkdown never matches the pipeline's PORTADA text byte for byte: without this guard every
    // chat change (even a citation) rebuilt the cover and remounted the editor from markdown.
    if (apiPatch.thesisCover && updated.thesisCover) {
      nextThesisCover = updated.thesisCover
      const coverSection = findCoverSection(nextSections, input.templateId)
      if (coverSection && updated.thesisCover) {
        const body = buildCoverMarkdownFromRecord(updated.thesisCover as ThesisCoverWithConfidence)
        if (coverSection.body !== body) {
          nextSections = nextSections.map((s) => (s.id === coverSection.id ? { ...s, body } : s))
          remountEditor = true
          remountFromMarkdown = true
        }
      }
    }
  }

  if (!remountEditor && hasStyleChange) {
    const inst = input.getSuperDocInstance()
    if (inst) {
      // Same Word-like path as on load: document defaults (one styles update) + one indent
      // transaction. The old per-block formatting (reapplyEditorDocumentStyles) issued thousands of
      // Document API calls, one relayout each: pages looked blank until it caught up.
      window.setTimeout(() => {
        applyDocumentDefaults(inst, nextFormat, nextOverrides)
      }, 0)
    }
  }

  const bodyHasMarkdownImages = nextSections.some((s) =>
    /!\[[^\]]*\]\([^)]+\/assets\/[^)]+\/raw\)/i.test(s.body ?? '')
  )
  const applyPmImageInserts =
    imageInserts.length > 0 && !remountFromMarkdown && !bodyHasMarkdownImages

  return {
    sections: nextSections,
    documentFormat: nextFormat,
    documentFormatOverrides: nextOverrides,
    projectName: nextName,
    savedCitations: nextSaved,
    thesisCover: nextThesisCover,
    remountEditor,
    styleChangeOnly,
    remountFromMarkdown,
    imageInserts: applyPmImageInserts ? imageInserts : [],
    applyPmImageInserts,
    editorDocumentPm: remountFromMarkdown
      ? {}
      : (apiPatch.editorDocumentPm as Record<string, unknown> | undefined),
  }
}
