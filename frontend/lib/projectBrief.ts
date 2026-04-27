import type { Project } from '@/lib/projectTypes'

export const PROJECT_BRIEF_SENTINEL = '[WORDY_BRIEF_OK]'

export function projectHasRequiredBrief(project: Pick<Project, 'sections'> | null | undefined): boolean {
  if (!project?.sections?.length) return false
  return project.sections.some(
    (s) => s.id === 'brief-inicial' || s.body.includes(PROJECT_BRIEF_SENTINEL)
  )
}

export function projectPrimaryRoute(
  project: Pick<Project, 'id' | 'sections'>
): string {
  // Siempre abrimos editor; si aún faltan requisitos, la página de editor
  // redirige de forma segura usando estado real del backend.
  return `/proyectos/${project.id}/editar`
}

export type ProjectDashboardState = 'requirements_pending' | 'draft' | 'review' | 'ready'

export function getProjectDashboardState(
  project: Pick<Project, 'sections' | 'status'>
): ProjectDashboardState {
  const status = project.status ?? 'draft'
  if (status === 'review' || status === 'ready') return status
  return 'draft'
}
