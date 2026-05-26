import { templateHasStyledSections } from '@/lib/editor/documentTemplateStyles'
import { getGenerationPreferences } from '@/lib/generationPreferences'
import { routes } from '@/lib/routes'

export function projectNeedsStylesStep(projectId: string, templateId: string): boolean {
  if (!templateHasStyledSections(templateId)) return false
  const prefs = getGenerationPreferences(projectId)
  return !prefs.stylesConfigured
}

export function stylesRoute(projectId: string) {
  return routes.projects.styles(projectId)
}

export function requirementsRoute(projectId: string) {
  return routes.projects.requirements(projectId)
}

export function preparingRoute(projectId: string) {
  return routes.projects.preparing(projectId)
}
