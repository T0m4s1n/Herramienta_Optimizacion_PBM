import type { Project } from '@/lib/projectTypes'
import { getProjectRequirementsStatus } from '@/lib/projectApi'
import { projectHasGeneratedContent, projectHasRequiredBrief } from '@/lib/projectBrief'
import { getProjectCreationState } from '@/lib/projectCreationState'

function preparingRoute(projectId: string) {
  return `/proyectos/${projectId}/preparando`
}

function requirementsRoute(projectId: string) {
  return `/proyectos/${projectId}/requisitos`
}

function editorRoute(projectId: string) {
  return `/proyectos/${projectId}/editar`
}

export async function resolveProjectFlowRoute(
  project: Pick<Project, 'id' | 'status' | 'sections'>
): Promise<string> {
  const creationState = getProjectCreationState(project.id)
  if (creationState && ['creating', 'retry_wait'].includes(creationState.phase)) {
    return preparingRoute(project.id)
  }

  // Si ya hay contenido generado por IA, priorizamos editor aunque el estado
  // de requisitos del backend falle o llegue desfasado.
  if (projectHasGeneratedContent(project)) {
    return editorRoute(project.id)
  }

  const hasBrief = projectHasRequiredBrief(project)
  if (!hasBrief) {
    try {
      const requirements = await getProjectRequirementsStatus(project.id)
      if (!requirements.hasRequirements) return requirementsRoute(project.id)
    } catch {
      // Si el backend falla temporalmente al consultar requisitos, no forzamos
      // volver al formulario y preservamos el flujo actual del proyecto.
      return (project.status ?? 'draft') === 'review'
        ? preparingRoute(project.id)
        : editorRoute(project.id)
    }
  }

  if ((project.status ?? 'draft') === 'review') {
    return preparingRoute(project.id)
  }

  return editorRoute(project.id)
}

