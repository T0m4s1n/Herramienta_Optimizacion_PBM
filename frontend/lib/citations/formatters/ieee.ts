import type { ProjectSavedCitation } from '@/lib/projectTypes'
import type { CitationFormatter, InTextOptions } from './types'

export const ieeeFormatter: CitationFormatter = {
  formatReference(citation: ProjectSavedCitation): string {
    if (citation.apa && citation.apa.trim().length > 3) return citation.apa
    const author = citation.authors || 'N. Autor'
    const title = citation.title ? `"${citation.title},"` : '"Sin título,"'
    const year = citation.year || 's.f.'
    const doi = citation.doi ? ` doi: ${citation.doi}.` : citation.url ? ` [Online]. Disponible: ${citation.url}` : ''
    return `${author}, ${title} ${year}.${doi}`
  },

  formatInText(_citation: ProjectSavedCitation, opts?: InTextOptions): string {
    const idx = opts?.index !== undefined ? opts.index + 1 : '?'
    return `[${idx}]`
  },
}
