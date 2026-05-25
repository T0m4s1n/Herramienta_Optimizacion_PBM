import type { ProjectSavedCitation } from '@/lib/projectTypes'

export type InTextOptions = {
  page?: string | number
  index?: number
}

export interface CitationFormatter {
  formatReference(citation: ProjectSavedCitation): string
  formatInText(citation: ProjectSavedCitation, opts?: InTextOptions): string
}
