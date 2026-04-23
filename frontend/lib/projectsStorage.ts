import type { Project, ProjectTemplateId } from '@/lib/projectTypes'
import { isProjectTemplateId, isProjectStatus, isValidSectionsList } from '@/lib/projectTypes'
import { buildSectionsFromTemplate, sectionsToMarkdown } from '@/lib/documentStructure'

const STORAGE_KEY = 'wordy_projects_v1'

function nowIso() {
  return new Date().toISOString()
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function readAll(): Project[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidProject)
  } catch {
    return []
  }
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
  if (o.status !== undefined && (typeof o.status !== 'string' || !isProjectStatus(o.status))) {
    return false
  }
  if (o.sections !== undefined && !isValidSectionsList(o.sections)) {
    return false
  }
  return true
}

function writeAll(projects: Project[]) {
  if (typeof window === 'undefined') return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects))
  window.dispatchEvent(new CustomEvent('wordy-projects-changed'))
}

export function listProjects(): Project[] {
  return readAll().sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  )
}

export function getProject(id: string): Project | null {
  return readAll().find((p) => p.id === id) ?? null
}

export function createProject(input: { name: string; template: string }): Project | null {
  if (!isProjectTemplateId(input.template)) return null
  const projects = readAll()
  const t = nowIso()
  const template = input.template as ProjectTemplateId
  const sections = buildSectionsFromTemplate(template, input.name)
  const content = sectionsToMarkdown(sections, input.name.trim() || 'Proyecto')
  const project: Project = {
    id: newId(),
    name: input.name.trim(),
    template,
    content,
    sections,
    createdAt: t,
    updatedAt: t,
    status: 'draft',
  }
  writeAll([project, ...projects])
  return project
}

export function updateProject(
  id: string,
  patch: Partial<Pick<Project, 'name' | 'template' | 'content' | 'status' | 'sections'>>
): Project | null {
  const projects = readAll()
  const idx = projects.findIndex((p) => p.id === id)
  if (idx === -1) return null

  const current = projects[idx]
  const next: Project = {
    ...current,
    name: current.name,
    template: current.template,
    content: current.content,
    updatedAt: nowIso(),
  }
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim()
    if (trimmed.length < 3) return null
    next.name = trimmed
  }
  if (patch.template !== undefined) {
    if (!isProjectTemplateId(patch.template)) return null
    next.template = patch.template
  }
  if (patch.content !== undefined) {
    next.content = patch.content
  }
  if (patch.status !== undefined) {
    if (!isProjectStatus(patch.status)) return null
    next.status = patch.status
  }
  if (patch.sections !== undefined) {
    if (!isValidSectionsList(patch.sections)) return null
    next.sections = patch.sections
    next.content = sectionsToMarkdown(patch.sections, next.name)
  } else if (patch.name !== undefined && next.sections && next.sections.length > 0) {
    next.content = sectionsToMarkdown(next.sections, next.name)
  }

  const copy = [...projects]
  copy[idx] = next
  writeAll(copy)
  return next
}

export function projectExists(id: string): boolean {
  return readAll().some((p) => p.id === id)
}

export function deleteProject(id: string): boolean {
  const projects = readAll()
  const next = projects.filter((p) => p.id !== id)
  if (next.length === projects.length) return false
  writeAll(next)
  return true
}
