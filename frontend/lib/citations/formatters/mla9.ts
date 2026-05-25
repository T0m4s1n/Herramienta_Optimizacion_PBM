import type { ProjectSavedCitation } from '@/lib/projectTypes'
import type { CitationFormatter, InTextOptions } from './types'

function lastName(authors?: string): string {
  if (!authors) return 'Autor'
  const first = authors.split(/[,;&]/)[0].trim()
  const parts = first.split(/\s+/)
  return parts[parts.length - 1] || first
}

export const mla9Formatter: CitationFormatter = {
  formatReference(citation: ProjectSavedCitation): string {
    if (citation.apa && citation.apa.trim().length > 3) return citation.apa
    const author = citation.authors || 'Autor, Nombre'
    const title = citation.title ? `"${citation.title}."` : '"Sin título."'
    const year = citation.year || 's.f.'
    const url = citation.url ? ` Web. ${citation.url}` : ''
    return `${author}. ${title} ${year}.${url}`
  },

  formatInText(citation: ProjectSavedCitation, opts?: InTextOptions): string {
    const last = lastName(citation.authors)
    const page = opts?.page ? ` ${opts.page}` : ''
    return `(${last}${page})`
  },
}
