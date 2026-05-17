/**
 * Une secciones en un solo markdown con encabezados `##` (estilo editor v2 / SuperDoc).
 */
export function combineSectionsToMarkdown(
  sections: ReadonlyArray<{ title: string; body: string }>
): string {
  return sections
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

  const bodies: string[] = []
  for (let i = 0; i < matches.length; i++) {
    const start = (matches[i].index ?? 0) + matches[i][0].length
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? trimmed.length) : trimmed.length
    bodies.push(trimmed.slice(start, end).trim())
  }

  return sections.map((_, idx) => bodies[idx] ?? '')
}
