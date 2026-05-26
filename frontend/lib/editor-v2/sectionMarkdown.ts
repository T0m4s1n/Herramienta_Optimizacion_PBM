/**
 * Une secciones en un solo markdown con encabezados `##` (estilo editor v2 / SuperDoc).
 */
const BRIEF_SENTINEL = '[WORDY_BRIEF_OK]'

function isBriefEntry(s: { title?: string; body?: string }): boolean {
  if ((s.title || '').trim().toLowerCase() === 'brief inicial') return true
  if ((s.body || '').includes(BRIEF_SENTINEL)) return true
  return false
}

export function combineSectionsToMarkdown(
  sections: ReadonlyArray<{ title: string; body: string }>
): string {
  return sections
    .filter((s) => !isBriefEntry(s))
    .map((s) => {
      const t = (s.title || '').trim()
      const b = (s.body || '').trim()
      return `## ${t || 'Sección'}\n\n${b}`
    })
    .join('\n\n')
}

/**
 * Parte markdown combinado en cuerpos por orden de aparición de `## título`.
 * Asigna el cuerpo i-ésimo a `sections[i]` (mismo orden que la plantilla).
 */
export function splitCombinedMarkdownToSectionBodies(
  markdown: string,
  sections: ReadonlyArray<{ id: string; title: string }>
): string[] {
  const trimmed = (markdown || '').trim()
  if (!trimmed) return sections.map(() => '')

  const re = /^##\s+(.+)$/gm
  const matches = [...trimmed.matchAll(re)]
  if (matches.length === 0) {
    const out = sections.map(() => '')
    if (sections.length) out[0] = trimmed
    return out
  }

  const normalize = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ')
  const bodies: string[] = []
  const byTitle = new Map<string, string>()

  for (let i = 0; i < matches.length; i++) {
    const start = (matches[i].index ?? 0) + matches[i][0].length
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? trimmed.length) : trimmed.length
    const body = trimmed.slice(start, end).trim()
    bodies.push(body)
    const title = (matches[i][1] ?? '').trim()
    if (title) byTitle.set(normalize(title), body)
  }

  return sections.map((section, idx) => {
    const byName = byTitle.get(normalize(section.title ?? ''))
    if (byName !== undefined) return byName
    return bodies[idx] ?? ''
  })
}
