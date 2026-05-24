import { templateHasStyledSections } from '@/lib/editor/documentTemplateStyles'
import { getGenerationPreferences } from '@/lib/generationPreferences'

export function projectNeedsStylesStep(projectId: string, templateId: string): boolean {
  if (!templateHasStyledSections(templateId)) return false
  const prefs = getGenerationPreferences(projectId)
  return !prefs.stylesConfigured
}

export function stylesRoute(projectId: string) {
  return `/proyectos/${projectId}/estilos`
}

export function requirementsRoute(projectId: string) {
  return `/proyectos/${projectId}/requisitos`
}

export function preparingRoute(projectId: string) {
  return `/proyectos/${projectId}/preparando`
}
