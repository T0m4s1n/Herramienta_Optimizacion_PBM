import type { ProjectSection } from '@/lib/projectTypes'

/**
 * «✍️ Tu aporte» blocks are written by the backend document pipeline (document_structure.py) where
 * only the human author can provide the content: field data, their real sample, measured results,
 * a personal reflection, references to double-check… The editor lists them as pending work.
 */
export const AUTHOR_INPUT_SEARCH_TERM = 'Tu aporte'

export type AuthorInput = {
  sectionId: string
  sectionTitle: string
  label: string
  instruction: string
}

// Tolerant to how SuperDoc re-serializes the blockquote (bold may be lost, dash variants).
// The label is greedy up to «:» or «*» (a lazy match captured just its first letter).
const AUTHOR_INPUT_RE = /✍️\s*\**\s*Tu aporte(?:\s*[—–-]\s*([^:*\n]+))?\s*:?\s*\**\s*:?\s*([^\n]*)/g

export function extractAuthorInputs(sections: ReadonlyArray<ProjectSection>): AuthorInput[] {
  const out: AuthorInput[] = []
  for (const s of sections) {
    const body = s.body ?? ''
    if (!body.includes('Tu aporte')) continue
    for (const m of body.matchAll(AUTHOR_INPUT_RE)) {
      out.push({
        sectionId: s.id,
        sectionTitle: s.title,
        label: (m[1] ?? 'Tu aporte').trim(),
        instruction: (m[2] ?? '').replace(/\*+/g, '').trim(),
      })
    }
  }
  return out
}
