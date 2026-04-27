import type { Project, ProjectTemplateId } from '@/lib/projectTypes'
import { isProjectTemplateId, isProjectStatus, isValidSectionsList } from '@/lib/projectTypes'
import { pbmFetch } from '@/lib/pbmApi'
import { buildSectionsFromTemplate, sectionsToMarkdown } from '@/lib/documentStructure'

const LOCAL_PROJECTS_KEY = 'wordy_projects_v1'

type ProjectSectionPatch = {
  id?: string
  title: string
  body: string
}

type UpdateProjectPatch = Partial<Pick<Project, 'name' | 'template' | 'content' | 'status'>> & {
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
    !isProjectTemplateId(o.template) ||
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
  if (o.sections !== undefined && !isValidSectionsList(o.sections)) {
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

function writeLocalProjects(projects: Project[]) {
  if (typeof window === 'undefined') return
  localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects))
}

function isValidSectionsPatchList(v: unknown): v is ProjectSectionPatch[] {
  if (!Array.isArray(v) || v.length === 0) return false
  return v.every((s) => {
    if (!s || typeof s !== 'object') return false
    const o = s as Record<string, unknown>
    const validId = o.id === undefined || typeof o.id === 'string'
    return validId && typeof o.title === 'string' && typeof o.body === 'string'
  })
}

export async function listProjects(): Promise<Project[]> {
  try {
    const data = await pbmFetch<{ items: Project[] }>('/api/projects')
    const remote = (data.items ?? []).filter(isValidProject)
    writeLocalProjects(remote)
    return remote
  } catch {
    return readLocalProjects()
  }
}

export async function getProject(id: string): Promise<Project | null> {
  try {
    const data = await pbmFetch<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}`)
    if (!isValidProject(data.project)) return null
    const local = readLocalProjects()
    const next = [data.project, ...local.filter((p) => p.id !== data.project.id)]
    writeLocalProjects(next)
    return data.project
  } catch {
    return readLocalProjects().find((p) => p.id === id) ?? null
  }
}

export async function createProject(input: { name: string; template: string }): Promise<Project | null> {
  if (!isProjectTemplateId(input.template)) return null
  const localCreate = () => {
    const sections = buildSectionsFromTemplate(input.template as ProjectTemplateId, input.name)
    const now = new Date().toISOString()
    const created: Project = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `local_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      name: input.name.trim(),
      template: input.template as ProjectTemplateId,
      status: 'draft',
      sections,
      content: sectionsToMarkdown(sections, input.name),
      createdAt: now,
      updatedAt: now,
    }
    const local = readLocalProjects()
    writeLocalProjects([created, ...local.filter((p) => p.id !== created.id)])
    emitProjectsChanged()
    return created
  }
  try {
    const data = await pbmFetch<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        template: input.template as ProjectTemplateId,
      }),
    })
    if (!isValidProject(data.project)) return localCreate()
    const local = readLocalProjects()
    writeLocalProjects([data.project, ...local.filter((p) => p.id !== data.project.id)])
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
    if (!isProjectTemplateId(patch.template)) return null
    payload.template = patch.template
  }
  if (patch.content !== undefined) payload.content = patch.content
  if (patch.status !== undefined) {
    if (!isProjectStatus(patch.status)) return null
    payload.status = patch.status
  }
  if (patch.sections !== undefined) {
    if (!isValidSectionsPatchList(patch.sections)) return null
    payload.sections = patch.sections
  }

  const localUpdate = () => {
    const local = readLocalProjects()
    const idx = local.findIndex((p) => p.id === id)
    if (idx < 0) return null
    const prev = local[idx]
    const updated: Project = {
      ...prev,
      ...(patch.template !== undefined ? { template: patch.template } : {}),
      ...(patch.content !== undefined ? { content: patch.content } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.sections !== undefined && isValidSectionsList(patch.sections)
        ? { sections: patch.sections }
        : {}),
      name: patch.name !== undefined ? patch.name.trim() : prev.name,
      updatedAt: new Date().toISOString(),
    }
    const next = [...local]
    next[idx] = updated
    writeLocalProjects(next)
    emitProjectsChanged()
    return updated
  }

  try {
    const data = await pbmFetch<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
    if (!isValidProject(data.project)) return localUpdate()
    const local = readLocalProjects()
    writeLocalProjects([data.project, ...local.filter((p) => p.id !== data.project.id)])
    emitProjectsChanged()
    return data.project
  } catch {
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
  writeLocalProjects(next)
  emitProjectsChanged()
  return deletedRemotely || before !== next.length
}

export async function clearAllProjects() {
  const projects = await listProjects()
  await Promise.all(projects.map((p) => deleteProject(p.id)))
}
