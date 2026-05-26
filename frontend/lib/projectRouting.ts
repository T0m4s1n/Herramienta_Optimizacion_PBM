import type { Project } from '@/lib/projectTypes'
import { getProjectRequirementsStatus } from '@/lib/projectApi'
import { projectHasGeneratedContent, projectHasRequiredBrief } from '@/lib/projectBrief'
import { getProjectCreationState } from '@/lib/projectCreationState'
import { templateHasStyledSections } from '@/lib/editor/documentTemplateStyles'
import { getGenerationPreferences } from '@/lib/generationPreferences'
import { preparingRoute, requirementsRoute, stylesRoute } from '@/lib/projectStylesFlow'
import { routes } from '@/lib/routes'

function editorRoute(projectId: string) {
  return routes.projects.edit(projectId)
}

export async function resolveProjectFlowRoute(
  project: Pick<Project, 'id' | 'status' | 'sections' | 'template'>
): Promise<string> {
  const creationState = getProjectCreationState(project.id)
  if (creationState && ['creating', 'retry_wait'].includes(creationState.phase)) {
    return preparingRoute(project.id)
  }

  if (projectHasGeneratedContent(project)) {
    return editorRoute(project.id)
  }

  const hasBrief = projectHasRequiredBrief(project)
  if (!hasBrief) {
    try {
      const requirements = await getProjectRequirementsStatus(project.id)
      if (!requirements.hasRequirements) return requirementsRoute(project.id)
    } catch {
      return (project.status ?? 'draft') === 'review'
        ? preparingRoute(project.id)
        : editorRoute(project.id)
    }
  }

  const needsStyles =
    templateHasStyledSections(project.template) &&
    !getGenerationPreferences(project.id).stylesConfigured
  if (needsStyles) {
    return stylesRoute(project.id)
  }

  if ((project.status ?? 'draft') === 'review') {
    return preparingRoute(project.id)
  }

  return editorRoute(project.id)
}
