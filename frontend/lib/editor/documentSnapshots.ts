import { isSubstantivePmJson } from '@/lib/editor-v2/documentContent'
import type { EditorStyleProfile, Project, ProjectSavedCitation, ProjectSection } from '@/lib/projectTypes'
import { defaultThesisCoverFields, type ThesisCoverWithConfidence } from '@/lib/thesisCoverContent'
import { updateProject } from '@/lib/projectsStorage'

export const MAX_DOCUMENT_SNAPSHOTS = 12

export type DocumentSnapshotReason =
  | 'manual'
  | 'chat_pending'
  | 'restore_backup'
  | 'autosave'

export type DocumentSnapshotData = {
  name: string
  sections: Array<{
    id: string
    title: string
    body: string
    bodyPm?: Record<string, unknown>
  }>
  editorDocumentPm: Record<string, unknown>
  documentFormat: string
  documentFormatOverrides: Record<string, unknown>
  savedCitations: ProjectSavedCitation[]
  thesisCover: ThesisCoverWithConfidence
  editorStyleProfile: EditorStyleProfile
}

export type DocumentSnapshot = {
  id: string
  label: string
  createdAt: string
  reason: DocumentSnapshotReason
  data: DocumentSnapshotData
}

function newId(): string {
  return `snap_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

export function normalizeDocumentSnapshots(raw: unknown): DocumentSnapshot[] {
  if (!Array.isArray(raw)) return []
  const out: DocumentSnapshot[] = []
  for (const item of raw.slice(0, MAX_DOCUMENT_SNAPSHOTS)) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const label = typeof o.label === 'string' ? o.label.trim() : ''
    if (!label) continue
    const data = o.data
    if (!data || typeof data !== 'object') continue
    const d = data as Record<string, unknown>
    const sections = d.sections
    if (!Array.isArray(sections) || sections.length === 0) continue
    const normSections: DocumentSnapshotData['sections'] = []
    for (const s of sections) {
      if (!s || typeof s !== 'object') continue
      const sec = s as Record<string, unknown>
      const id = typeof sec.id === 'string' ? sec.id.trim() : ''
      if (!id) continue
      const bodyPm =
        sec.bodyPm && typeof sec.bodyPm === 'object' && !Array.isArray(sec.bodyPm)
          ? (sec.bodyPm as Record<string, unknown>)
          : {}
      normSections.push({
        id,
        title: typeof sec.title === 'string' ? sec.title : '',
        body: typeof sec.body === 'string' ? sec.body : '',
        bodyPm,
      })
    }
    if (!normSections.length) continue
    const reasonRaw = typeof o.reason === 'string' ? o.reason : 'manual'
    const reason: DocumentSnapshotReason =
      reasonRaw === 'chat_pending' ||
      reasonRaw === 'restore_backup' ||
      reasonRaw === 'autosave'
        ? reasonRaw
        : 'manual'
    out.push({
      id: typeof o.id === 'string' && o.id.trim() ? o.id.trim() : newId(),
      label: label.slice(0, 200),
      createdAt:
        typeof o.createdAt === 'string' && o.createdAt.trim()
          ? o.createdAt
          : new Date().toISOString(),
      reason,
      data: {
        name: typeof d.name === 'string' ? d.name : '',
        sections: normSections,
        editorDocumentPm:
          d.editorDocumentPm &&
          typeof d.editorDocumentPm === 'object' &&
          !Array.isArray(d.editorDocumentPm)
            ? (d.editorDocumentPm as Record<string, unknown>)
            : {},
        documentFormat: typeof d.documentFormat === 'string' ? d.documentFormat : 'apa7',
        documentFormatOverrides:
          d.documentFormatOverrides &&
          typeof d.documentFormatOverrides === 'object' &&
          !Array.isArray(d.documentFormatOverrides)
            ? (d.documentFormatOverrides as Record<string, unknown>)
            : {},
        savedCitations: Array.isArray(d.savedCitations)
          ? (d.savedCitations as ProjectSavedCitation[])
          : [],
        thesisCover:
          d.thesisCover && typeof d.thesisCover === 'object'
            ? (d.thesisCover as ThesisCoverWithConfidence)
            : defaultThesisCoverFields(typeof d.name === 'string' ? d.name : ''),
        editorStyleProfile:
          d.editorStyleProfile && typeof d.editorStyleProfile === 'object'
            ? (d.editorStyleProfile as EditorStyleProfile)
            : {},
      },
    })
  }
  return out
}

export function prependDocumentSnapshot(
  list: DocumentSnapshot[],
  entry: Omit<DocumentSnapshot, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): DocumentSnapshot[] {
  const snap: DocumentSnapshot = {
    id: entry.id ?? newId(),
    label: entry.label.trim().slice(0, 200),
    createdAt: entry.createdAt ?? new Date().toISOString(),
    reason: entry.reason,
    data: entry.data,
  }
  return [snap, ...list].slice(0, MAX_DOCUMENT_SNAPSHOTS)
}

export function buildDocumentSnapshotData(input: {
  name: string
  sections: ProjectSection[]
  editorDocumentPm: Record<string, unknown>
  documentFormat: string
  documentFormatOverrides: Record<string, unknown>
  savedCitations: ProjectSavedCitation[]
  thesisCover: ThesisCoverWithConfidence
  editorStyleProfile: EditorStyleProfile
}): DocumentSnapshotData {
  return {
    name: input.name,
    sections: input.sections.map((s) => ({
      id: s.id,
      title: s.title,
      body: s.body ?? '',
      bodyPm:
        s.bodyPm && typeof s.bodyPm === 'object' && !Array.isArray(s.bodyPm)
          ? (s.bodyPm as Record<string, unknown>)
          : {},
    })),
    editorDocumentPm: { ...input.editorDocumentPm },
    documentFormat: input.documentFormat,
    documentFormatOverrides: { ...input.documentFormatOverrides },
    savedCitations: [...input.savedCitations],
    thesisCover: { ...input.thesisCover },
    editorStyleProfile: { ...input.editorStyleProfile },
  }
}

export type RestoreSnapshotResult = {
  sections: ProjectSection[]
  editorDocumentPm: Record<string, unknown>
  documentFormat: string
  documentFormatOverrides: Record<string, unknown>
  projectName: string
  savedCitations: ProjectSavedCitation[]
  thesisCover: ThesisCoverWithConfidence
  editorStyleProfile: EditorStyleProfile
  remountFromMarkdown: boolean
}

export async function applyDocumentSnapshotRestore(
  projectId: string,
  snapshot: DocumentSnapshot
): Promise<RestoreSnapshotResult | null> {
  const data = snapshot.data
  const usePm = isSubstantivePmJson(data.editorDocumentPm)
  const updated = await updateProject(projectId, {
    name: data.name.trim() || undefined,
    sections: data.sections.map((s) => ({
      id: s.id,
      title: s.title,
      body: s.body,
      bodyPm: s.bodyPm ?? {},
    })),
    editorDocumentPm: usePm ? data.editorDocumentPm : {},
    editorSchemaVersion: 1,
    savedCitations: data.savedCitations,
    thesisCover: data.thesisCover,
    documentFormat: data.documentFormat,
    documentFormatOverrides: data.documentFormatOverrides,
  })
  if (!updated?.sections?.length) return null
  return {
    sections: updated.sections,
    editorDocumentPm: usePm ? data.editorDocumentPm : {},
    documentFormat: updated.documentFormat ?? data.documentFormat,
    documentFormatOverrides: updated.documentFormatOverrides ?? data.documentFormatOverrides,
    projectName: updated.name ?? data.name,
    savedCitations: updated.savedCitations ?? data.savedCitations,
    thesisCover: (updated.thesisCover as ThesisCoverWithConfidence) ?? data.thesisCover,
    editorStyleProfile: (updated.editorStyleProfile as EditorStyleProfile) ?? data.editorStyleProfile,
    remountFromMarkdown: !usePm,
  }
}

export function snapshotLabelFromProject(p: Project | null): string {
  return p?.name?.trim() ? `Versión: ${p.name.trim().slice(0, 60)}` : 'Versión del documento'
}
