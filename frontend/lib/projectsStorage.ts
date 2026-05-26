import { normalizeChangeHistoryList } from '@/lib/editor/changeHistory'
import type { Project, ProjectSavedCitation, ProjectTemplateRef } from '@/lib/projectTypes'
import {
 isProjectSection,
 isProjectStatus,
 isProjectTemplateId,
 isProjectTemplateRef,
 isValidSavedCitationsList,
 isValidSectionsList,
} from '@/lib/projectTypes'
import { ApiError, pbmFetch } from '@/lib/pbmApi'
import {
 buildSectionsFromTemplate,
 buildSectionsFromTitles,
 sectionsToMarkdown,
} from '@/lib/documentStructure'

const LOCAL_PROJECTS_KEY = 'wordy_projects_v1'

type ProjectSectionPatch = {
  id?: string
  title: string
  body: string
  bodyPm?: Record<string, unknown>
}

type UpdateProjectPatch = Partial<
 Pick<
 Project,
 | 'name'
 | 'template'
 | 'content'
 | 'status'
 | 'editorDocumentPm'
 | 'editorSchemaVersion'
 | 'savedCitations'
 | 'thesisCover'
 | 'documentFormat'
 | 'documentFormatOverrides'
 | 'editorChangeHistory'
 | 'editorDocumentSnapshots'
>
> & {
  sections?: ProjectSectionPatch[]
}

function isValidProject(p: unknown): p is Project {
  if (!p || typeof p !== 'object') return false
  const o = p as Record<string, unknown>
  if (
    typeof o.id !== 'string' ||
    typeof o.name !== 'string' ||
    typeof o.content !== 'string' ||
    typeof o.template !== 'string' ||
    !isProjectTemplateRef(o.template) ||
    typeof o.createdAt !== 'string' ||
    typeof o.updatedAt !== 'string'
  ) {
    return false
  }
  if (o.ownerEmail !== undefined && typeof o.ownerEmail !== 'string') {
    return false
  }
  if (o.status !== undefined && (typeof o.status !== 'string' || !isProjectStatus(o.status))) {
    return false
  }
  if (o.editorDocumentPm !== undefined && o.editorDocumentPm !== null) {
    if (typeof o.editorDocumentPm !== 'object' || Array.isArray(o.editorDocumentPm)) {
      return false
    }
  }
  if (o.editorSchemaVersion !== undefined && typeof o.editorSchemaVersion !== 'number') {
    return false
  }
  if (o.sections !== undefined && !isValidSectionsList(o.sections)) {
    return false
  }
  if (o.savedCitations !== undefined && !isValidSavedCitationsList(o.savedCitations)) {
    return false
  }
  return true
}

function emitProjectsChanged() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('wordy-projects-changed'))
}

function readLocalProjects(): Project[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(LOCAL_PROJECTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidProject)
  } catch {
    return []
  }
}

/** Caché local sin PM ni contenido enorme (evita QuotaExceededError). */
function slimProjectForLocalCache(p: Project): Project {
  return {
    ...p,
    content: p.content.length > 12_000 ? `${p.content.slice(0, 12_000)}…` : p.content,
    editorDocumentPm: undefined,
    editorDocumentSnapshots: p.editorDocumentSnapshots?.map((snap) => ({
      ...snap,
      data: {
        ...snap.data,
        editorDocumentPm: {},
      },
    })),
  }
}

function safeWriteLocalProjects(projects: Project[]) {
  if (typeof window === 'undefined') return
  const slim = projects.map(slimProjectForLocalCache)
  try {
    localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(slim))
    return
  } catch {
    /* quota u otro error de almacenamiento */
  }
  try {
    localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(slim.slice(0, 24)))
  } catch {
    try {
      localStorage.removeItem(LOCAL_PROJECTS_KEY)
    } catch {
      /* ignore */
    }
  }
}

function normalizeSavedCitationsForPatch(raw: ProjectSavedCitation[]): ProjectSavedCitation[] {
  const out: ProjectSavedCitation[] = []
  for (const c of raw) {
    const apa = (c.apa ?? '').trim()
    if (apa.length < 3) continue
    const id =
      (c.id ?? '').trim() ||
      (typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `cite_${Date.now()}_${out.length}`)
    out.push({
      ...c,
      id,
      apa,
      source: c.source === 'ai' ? 'ai' : 'user',
      savedAt: c.savedAt || new Date().toISOString(),
    })
  }
  return out
}

function patchTimeoutMs(payload: Record<string, unknown>): number {
  try {
    const bytes = JSON.stringify(payload).length
    if (bytes > 800_000) return 180_000
    if (bytes > 200_000) return 120_000
    if (bytes > 50_000) return 60_000
  } catch {
    /* payload no serializable */
  }
  return 45_000
}

/** Acepta respuestas del API aunque fallen validaciones menores (p. ej. citas incompletas). */
function mergeProjectFromApi(raw: unknown, fallback: Project | null): Project | null {
  if (isValidProject(raw)) return raw
  if (!raw || typeof raw !== 'object') return fallback
  const o = raw as Record<string, unknown>
  if (typeof o.id !== 'string') return fallback

  const now = new Date().toISOString()
  const base: Project =
    fallback ??
    ({
      id: o.id,
      name: typeof o.name === 'string' ? o.name : 'Proyecto',
      template: isProjectTemplateRef(String(o.template ?? ''))
        ? (o.template as ProjectTemplateRef)
        : 'blank',
      content: typeof o.content === 'string' ? o.content : '',
      status: 'draft',
      sections: [],
      savedCitations: [],
      createdAt: now,
      updatedAt: now,
    } satisfies Project)

  const merged: Project = {
    ...base,
    name: typeof o.name === 'string' ? o.name : base.name,
    content: typeof o.content === 'string' ? o.content : base.content,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : now,
    createdAt: typeof o.createdAt === 'string' ? o.createdAt : base.createdAt,
  }

  if (typeof o.template === 'string' && isProjectTemplateRef(o.template)) {
    merged.template = o.template
  }
  if (typeof o.status === 'string' && isProjectStatus(o.status)) {
    merged.status = o.status
  }
  if (typeof o.ownerEmail === 'string') {
    merged.ownerEmail = o.ownerEmail
  }
  if (o.editorDocumentPm !== undefined && o.editorDocumentPm !== null) {
    if (typeof o.editorDocumentPm === 'object' && !Array.isArray(o.editorDocumentPm)) {
      merged.editorDocumentPm = o.editorDocumentPm as Record<string, unknown>
    }
  }
  if (typeof o.editorSchemaVersion === 'number') {
    merged.editorSchemaVersion = o.editorSchemaVersion
  }
  if (isValidSectionsList(o.sections)) {
    merged.sections = o.sections
  } else if (Array.isArray(o.sections)) {
    merged.sections = o.sections.filter(isProjectSection)
  }
  if (Array.isArray(o.savedCitations)) {
    merged.savedCitations = normalizeSavedCitationsForPatch(o.savedCitations as ProjectSavedCitation[])
  }
  if (typeof o.thesisCover === 'object' && o.thesisCover !== null && !Array.isArray(o.thesisCover)) {
    merged.thesisCover = o.thesisCover as Project['thesisCover']
  }
  if (typeof o.documentFormat === 'string') {
    merged.documentFormat = o.documentFormat
  }
  if (typeof o.documentFormatOverrides === 'object' && o.documentFormatOverrides !== null) {
    merged.documentFormatOverrides = o.documentFormatOverrides as Record<string, unknown>
  }
  if (Array.isArray(o.editorChangeHistory)) {
    merged.editorChangeHistory = normalizeChangeHistoryList(o.editorChangeHistory)
  }
  if (Array.isArray(o.editorDocumentSnapshots)) {
    merged.editorDocumentSnapshots = o.editorDocumentSnapshots as Project['editorDocumentSnapshots']
  }

  return merged
}

function isValidSectionsPatchList(v: unknown): v is ProjectSectionPatch[] {
  if (!Array.isArray(v) || v.length === 0) return false
  return v.every((s) => {
    if (!s || typeof s !== 'object') return false
    const o = s as Record<string, unknown>
    const validId = o.id === undefined || typeof o.id === 'string'
    const bodyPmOk =
      o.bodyPm === undefined ||
      o.bodyPm === null ||
      (typeof o.bodyPm === 'object' && !Array.isArray(o.bodyPm))
    return validId && typeof o.title === 'string' && typeof o.body === 'string' && bodyPmOk
  })
}

export async function listProjects(): Promise<Project[]> {
  try {
    const data = await pbmFetch<{ items: Project[] }>('/api/projects')
    const remote = (data.items ?? []).filter(isValidProject)
    safeWriteLocalProjects(remote)
    return remote
  } catch {
    return readLocalProjects()
  }
}

export async function getProject(id: string): Promise<Project | null> {
  try {
    const data = await pbmFetch<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}`)
    const fallback = readLocalProjects().find((p) => p.id === id) ?? null
    const project = mergeProjectFromApi(data.project, fallback)
    if (!project) return fallback
    const local = readLocalProjects()
    safeWriteLocalProjects([project, ...local.filter((p) => p.id !== project.id)])
    return project
  } catch {
    return readLocalProjects().find((p) => p.id === id) ?? null
  }
}

export async function createProject(input: {
  name: string
  template: string
  /** Para plantillas `user:` cuando no hay backend (títulos del documento). */
  fallbackSectionTitles?: string[]
}): Promise<Project | null> {
  if (!isProjectTemplateRef(input.template)) return null
  const localCreate = () => {
    let sections
    if (isProjectTemplateId(input.template)) {
      sections = buildSectionsFromTemplate(input.template, input.name)
    } else {
      const titles =
        input.fallbackSectionTitles?.filter((t) => t.trim().length > 0) ?? []
      sections = titles.length > 0 ? buildSectionsFromTitles(titles) : buildSectionsFromTemplate('blank', input.name)
    }
    const now = new Date().toISOString()
    const created: Project = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `local_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      name: input.name.trim(),
      template: input.template as ProjectTemplateRef,
      status: 'draft',
      sections,
      content: sectionsToMarkdown(sections, input.name),
      savedCitations: [],
      createdAt: now,
      updatedAt: now,
    }
    const local = readLocalProjects()
    safeWriteLocalProjects([created, ...local.filter((p) => p.id !== created.id)])
    emitProjectsChanged()
    return created
  }
  try {
    const data = await pbmFetch<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        template: input.template as ProjectTemplateRef,
      }),
    })
    if (!isValidProject(data.project)) return localCreate()
    const local = readLocalProjects()
    safeWriteLocalProjects([data.project, ...local.filter((p) => p.id !== data.project.id)])
    emitProjectsChanged()
    return data.project
  } catch {
    return localCreate()
  }
}

export async function updateProject(
  id: string,
  patch: UpdateProjectPatch
): Promise<Project | null> {
  const payload: Record<string, unknown> = {}
  if (patch.name !== undefined) payload.name = patch.name.trim()
  if (patch.template !== undefined) {
    if (!isProjectTemplateRef(patch.template)) return null
    payload.template = patch.template
  }
  if (patch.content !== undefined) payload.content = patch.content
  if (patch.status !== undefined) {
    if (!isProjectStatus(patch.status)) return null
    payload.status = patch.status
  }
  if (patch.editorDocumentPm !== undefined) payload.editorDocumentPm = patch.editorDocumentPm
  if (patch.editorSchemaVersion !== undefined) payload.editorSchemaVersion = patch.editorSchemaVersion
  if (patch.sections !== undefined) {
    if (!isValidSectionsPatchList(patch.sections)) return null
    payload.sections = patch.sections
  }
  if (patch.savedCitations !== undefined) {
    const normedCitations = normalizeSavedCitationsForPatch(patch.savedCitations)
    if (!isValidSavedCitationsList(normedCitations)) return null
    payload.savedCitations = normedCitations
  }
  if (patch.thesisCover !== undefined) {
    payload.thesisCover = patch.thesisCover
  }
  if (patch.documentFormat !== undefined) {
    payload.documentFormat = patch.documentFormat
  }
  if (patch.documentFormatOverrides !== undefined) {
    payload.documentFormatOverrides = patch.documentFormatOverrides
  }
  if (patch.editorChangeHistory !== undefined) {
    payload.editorChangeHistory = patch.editorChangeHistory
  }
  if (patch.editorDocumentSnapshots !== undefined) {
    payload.editorDocumentSnapshots = patch.editorDocumentSnapshots
  }

  const localUpdate = (apiProject?: Project | null) => {
    if (apiProject) {
      const local = readLocalProjects()
      safeWriteLocalProjects([apiProject, ...local.filter((p) => p.id !== apiProject.id)])
      emitProjectsChanged()
      return apiProject
    }
    const local = readLocalProjects()
    const idx = local.findIndex((p) => p.id === id)
    if (idx < 0) return null
    const prev = local[idx]
    const updated: Project = {
      ...prev,
      ...(patch.template !== undefined ? { template: patch.template } : {}),
      ...(patch.content !== undefined ? { content: patch.content } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.editorDocumentPm !== undefined ? { editorDocumentPm: patch.editorDocumentPm } : {}),
      ...(patch.editorSchemaVersion !== undefined ? { editorSchemaVersion: patch.editorSchemaVersion } : {}),
      ...(patch.sections !== undefined && isValidSectionsList(patch.sections)
        ? { sections: patch.sections }
        : {}),
      ...(patch.savedCitations !== undefined
        ? { savedCitations: normalizeSavedCitationsForPatch(patch.savedCitations) }
        : {}),
      ...(patch.thesisCover !== undefined && typeof patch.thesisCover === 'object'
        ? { thesisCover: patch.thesisCover as Project['thesisCover'] }
        : {}),
      ...(patch.documentFormat !== undefined ? { documentFormat: patch.documentFormat } : {}),
      ...(patch.documentFormatOverrides !== undefined &&
      typeof patch.documentFormatOverrides === 'object'
        ? { documentFormatOverrides: patch.documentFormatOverrides }
        : {}),
      ...(patch.editorChangeHistory !== undefined
        ? { editorChangeHistory: normalizeChangeHistoryList(patch.editorChangeHistory) }
        : {}),
      ...(patch.editorDocumentSnapshots !== undefined
        ? { editorDocumentSnapshots: patch.editorDocumentSnapshots }
        : {}),
      name: patch.name !== undefined ? patch.name.trim() : prev.name,
      updatedAt: new Date().toISOString(),
    }
    const next = [...local]
    next[idx] = updated
    safeWriteLocalProjects(next)
    emitProjectsChanged()
    return updated
  }

  if (Object.keys(payload).length === 0) {
    return readLocalProjects().find((p) => p.id === id) ?? null
  }

  try {
    const data = await pbmFetch<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
      timeoutMs: patchTimeoutMs(payload),
    })
    const fallback = readLocalProjects().find((p) => p.id === id) ?? null
    const merged = mergeProjectFromApi(data.project, fallback)
    if (merged) {
      const local = readLocalProjects()
      safeWriteLocalProjects([merged, ...local.filter((p) => p.id !== merged.id)])
      emitProjectsChanged()
      return merged
    }
    return localUpdate(mergeProjectFromApi(data.project, fallback))
  } catch (err) {
    if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
      throw err
    }
    return localUpdate()
  }
}

export async function deleteProject(id: string): Promise<boolean> {
  let deletedRemotely = false
  try {
    await pbmFetch(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' })
    deletedRemotely = true
  } catch {
    // Ignore backend errors and continue deleting locally.
  }
  const local = readLocalProjects()
  const before = local.length
  const next = local.filter((p) => p.id !== id)
  safeWriteLocalProjects(next)
  emitProjectsChanged()
  return deletedRemotely || before !== next.length
}

export async function clearAllProjects() {
  const projects = await listProjects()
  await Promise.all(projects.map((p) => deleteProject(p.id)))
}

export async function uploadProjectDocxExport(
  projectId: string,
  blob: Blob,
  filename: string
): Promise<{ url: string; exportId: string; filename: string }> {
  const fd = new FormData()
  fd.append('file', blob, filename)
  return pbmFetch(`/api/projects/${encodeURIComponent(projectId)}/exports/docx`, {
    method: 'POST',
    body: fd,
    timeoutMs: 120_000,
  })
}
