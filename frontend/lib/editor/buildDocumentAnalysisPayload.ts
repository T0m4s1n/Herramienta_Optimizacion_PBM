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
  const list =
    scope === 'active-section' && activeSectionId != null && activeSectionId !== ''
      ? sections.filter((s) => s.id === activeSectionId)
      : sections

  return {
    sliceMode: scope,
    sections: list.map((s) => ({
      sectionId: s.id,
      sectionTitle: (s.title ?? '').trim() || 'Sin título',
      bodyMarkdown: s.body ?? '',
    })),
  }
}

/** JSON estable para prompts de IA — sin formato bonito para ahorrar tokens. */
export function serializeDocumentSliceForPrompt(slice: DocumentSliceForAnalysis): string {
  return JSON.stringify(slice)
}
