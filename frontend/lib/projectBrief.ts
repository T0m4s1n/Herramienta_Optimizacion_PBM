import type { Project } from '@/lib/projectTypes'

export const PROJECT_BRIEF_SENTINEL = '[WORDY_BRIEF_OK]'

export function projectHasRequiredBrief(project: Pick<Project, 'sections'> | null | undefined): boolean {
  if (!project?.sections?.length) return false
  return project.sections.some(
    (s) => s.id === 'brief-inicial' || s.body.includes(PROJECT_BRIEF_SENTINEL)
  )
}

export function projectHasGeneratedContent(
  project: Pick<Project, 'sections'> | null | undefined
): boolean {
  if (!project?.sections?.length) return false
  return project.sections.some((s) => {
    const body = (s.body || '').trim()
    if (!body) return false
    if (body.includes(PROJECT_BRIEF_SENTINEL)) return false
    const words = body
      .replace(/[#>*`_-]/g, ' ')
      .split(/\s+/)
      .filter(Boolean).length
    return words >= 20
  })
}

export function projectPrimaryRoute(
  project: Pick<Project, 'id' | 'sections'>
): string {
  // El estado real se resuelve en /proyectos/[id] para evitar abrir una
  // pantalla incorrecta cuando hay generación en curso.
  return `/proyectos/${project.id}`
}

export type ProjectDashboardState = 'requirements_pending' | 'draft' | 'review' | 'ready'

export function getProjectDashboardState(
  project: Pick<Project, 'sections' | 'status'>
): ProjectDashboardState {
  const status = project.status ?? 'draft'
  if (status === 'review' || status === 'ready') return status
  return 'draft'
}
