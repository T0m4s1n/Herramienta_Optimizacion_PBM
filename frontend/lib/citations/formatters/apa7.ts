import type { ProjectSavedCitation } from '@/lib/projectTypes'
import type { CitationFormatter, InTextOptions } from './types'

function lastName(authors?: string): string {
  if (!authors) return 'Autor'
  const first = authors.split(/[,;&]/)[0].trim()
  const parts = first.split(/\s+/)
  return parts[parts.length - 1] || first
}

function countAuthors(authors?: string): number {
  if (!authors) return 0
  return authors.split(/[;&]/).filter(Boolean).length
}

export const apa7Formatter: CitationFormatter = {
  formatReference(citation: ProjectSavedCitation): string {
    if (citation.apa && citation.apa.trim().length > 3) return citation.apa
    const author = citation.authors || 'Autor, N.'
    const year = citation.year || 's.f.'
    const title = citation.title || 'Sin título'
    const url = citation.url ? ` ${citation.url}` : ''
    const doi = citation.doi ? ` https://doi.org/${citation.doi}` : url
    return `${author} (${year}). *${title}*.${doi}`
  },

  formatInText(citation: ProjectSavedCitation, opts?: InTextOptions): string {
    const last = lastName(citation.authors)
    const year = citation.year || 's.f.'
    const n = countAuthors(citation.authors)
    const authorStr = n >= 3 ? `${last} et al.` : last
    const page = opts?.page ? `, p. ${opts.page}` : ''
    return `(${authorStr}, ${year}${page})`
  },
}
