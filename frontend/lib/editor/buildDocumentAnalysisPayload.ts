import { isBriefSection } from '@/lib/projectBrief'
import type { ProjectSection } from '@/lib/projectTypes'

export type DocumentSliceForAnalysis = {
  sliceMode: 'full-document' | 'active-section'
  sections: Array<{
    sectionId: string
    sectionTitle: string
    bodyMarkdown: string
  }>
}

export function buildDocumentSliceForAnalysis(
  sections: ProjectSection[],
  scope: 'full-document' | 'active-section',
  activeSectionId: string | null
): DocumentSliceForAnalysis {
  // The brief is the user's notes, not part of the document: it inflated word counts and the
  // model reviewed it as if it were a chapter.
  const docSections = sections.filter((s) => !isBriefSection(s))
  const list =
    scope === 'active-section' && activeSectionId != null && activeSectionId !== ''
      ? docSections.filter((s) => s.id === activeSectionId)
      : docSections

  return {
    sliceMode: scope,
    sections: list.map((s) => ({
      sectionId: s.id,
      sectionTitle: (s.title ?? '').trim() || 'Untitled',
      bodyMarkdown: s.body ?? '',
    })),
  }
}

/** Stable JSON for AI prompts — no pretty formatting to save tokens. */
export function serializeDocumentSliceForPrompt(slice: DocumentSliceForAnalysis): string {
  return JSON.stringify(slice)
}
