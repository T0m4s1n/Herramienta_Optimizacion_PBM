import type { Project, ProjectTemplateId } from '@/lib/projectTypes'
import { isProjectTemplateId, isProjectStatus, isValidSectionsList } from '@/lib/projectTypes'
import { pbmFetch } from '@/lib/pbmApi'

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

export async function listProjects(): Promise<Project[]> {
  const data = await pbmFetch<{ items: Project[] }>('/api/projects')
  return (data.items ?? []).filter(isValidProject)
}

export async function getProject(id: string): Promise<Project | null> {
  try {
    const data = await pbmFetch<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}`)
    return isValidProject(data.project) ? data.project : null
  } catch {
    return null
  }
}

export async function createProject(input: { name: string; template: string }): Promise<Project | null> {
  if (!isProjectTemplateId(input.template)) return null
  try {
    const data = await pbmFetch<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        template: input.template as ProjectTemplateId,
      }),
    })
    emitProjectsChanged()
    return isValidProject(data.project) ? data.project : null
  } catch {
    return null
  }
}

export async function updateProject(
  id: string,
  patch: Partial<Pick<Project, 'name' | 'template' | 'content' | 'status' | 'sections'>>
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
    if (!isValidSectionsList(patch.sections)) return null
    payload.sections = patch.sections
  }

  try {
    const data = await pbmFetch<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
    emitProjectsChanged()
    return isValidProject(data.project) ? data.project : null
  } catch {
    return null
  }
}

export async function deleteProject(id: string): Promise<boolean> {
  try {
    await pbmFetch(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' })
    emitProjectsChanged()
    return true
  } catch {
    return false
  }
}

export async function clearAllProjects() {
  const projects = await listProjects()
  await Promise.all(projects.map((p) => deleteProject(p.id)))
}
