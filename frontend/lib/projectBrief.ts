import type { Project } from '@/lib/projectTypes'

export const PROJECT_BRIEF_SENTINEL = '[WORDY_BRIEF_OK]'

export function projectHasRequiredBrief(project: Pick<Project, 'sections'> | null | undefined): boolean {
  if (!project?.sections?.length) return false
  return project.sections.some(
    (s) => s.id === 'brief-inicial' || s.body.includes(PROJECT_BRIEF_SENTINEL)
  )
}

export function projectPrimaryRoute(
  project: Pick<Project, 'id' | 'sections'>,
  hasLocalRequirements = false
): string {
  return projectHasRequiredBrief(project) || hasLocalRequirements
    ? `/proyectos/${project.id}/editar`
    : `/proyectos/${project.id}/requisitos`
}

export type ProjectDashboardState = 'requirements_pending' | 'draft' | 'review' | 'ready'

export function getProjectDashboardState(
  project: Pick<Project, 'sections' | 'status'>,
  hasLocalRequirements = false
): ProjectDashboardState {
  if (!projectHasRequiredBrief(project) && !hasLocalRequirements) return 'requirements_pending'
  const status = project.status ?? 'draft'
  if (status === 'review' || status === 'ready') return status
  return 'draft'
}
