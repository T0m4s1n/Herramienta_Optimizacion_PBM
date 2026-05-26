import type { Project } from '@/lib/projectTypes'
import { routes } from '@/lib/routes'
import {
  sectionsForParallelGeneration,
  shouldSkipAiSectionGeneration,
} from '@/lib/prepareComposeSections'

export const PROJECT_BRIEF_SENTINEL = '[WORDY_BRIEF_OK]'

export function projectHasRequiredBrief(project: Pick<Project, 'sections'> | null | undefined): boolean {
  if (!project?.sections?.length) return false
  return project.sections.some(
    (s) => s.id === 'brief-inicial' || s.body.includes(PROJECT_BRIEF_SENTINEL)
  )
}

export function countSectionWords(body: string): number {
  return (body || '')
    .replace(/[#>*`_-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length
}

export function isBriefSection(section: { id?: string; title?: string; body?: string }): boolean {
  const title = (section.title || '').trim().toLowerCase()
  const body = (section.body || '').trim()
  return title === 'brief inicial' || section.id === 'brief-inicial' || body.includes(PROJECT_BRIEF_SENTINEL)
}

/** Body sections that still need drafting (parallel compose on /preparing). */
export function sectionsNeedingGeneration(
  project: Pick<Project, 'sections' | 'template'> | null | undefined,
  minWords = 18
): Array<NonNullable<Project['sections']>[number]> {
  if (!project?.sections?.length) return []
  const template = project.template ?? 'blank'
  return project.sections.filter((s) => {
    if (shouldSkipAiSectionGeneration(s, template)) return false
    return countSectionWords(s.body || '') < minWords
  })
}

export function projectPrepareCoverage(
  project: Pick<Project, 'sections'> | null | undefined,
  minWords = 18
): { filled: number; total: number; ratio: number } {
  if (!project?.sections?.length) return { filled: 0, total: 0, ratio: 0 }
  const bodySections = project.sections.filter((s) => !isBriefSection(s))
  const total = bodySections.length
  if (total === 0) return { filled: 1, total: 1, ratio: 1 }
  const filled = bodySections.filter((s) => countSectionWords(s.body || '') >= minWords).length
  return { filled, total, ratio: filled / total }
}

/** True only when body sections (not cover/TOC/biblio) have substantive text. */
export function projectHasGeneratedContent(
  project: Pick<Project, 'sections' | 'template'> | null | undefined
): boolean {
  if (!project?.sections?.length) return false
  const pending = sectionsNeedingGeneration(project, 40)
  const targets = sectionsForParallelGeneration(project)
  if (targets.length === 0) return false
  return pending.length === 0
}

export function projectPrimaryRoute(
  project: Pick<Project, 'id' | 'sections'>
): string {
  // Actual state is resolved on /projects/[id] to avoid opening the wrong screen during generation.
  return routes.projects.detail(project.id)
}

export type ProjectDashboardState = 'requirements_pending' | 'draft' | 'review' | 'ready'

export function getProjectDashboardState(
  project: Pick<Project, 'sections' | 'status'>
): ProjectDashboardState {
  const status = project.status ?? 'draft'
  if (status === 'review' || status === 'ready') return status
  return 'draft'
}
