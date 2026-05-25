import type { ProjectSection } from '@/lib/projectTypes'

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Etiqueta h2 del editor con el id de apartado (orden = orden de secciones). */
export function tagSectionHeadingsInEditor(sections: ReadonlyArray<{ id: string; title: string }>): void {
  const host = document.querySelector('.editor-superdoc-editor-host')
  if (!host) return
  const headings = host.querySelectorAll('h2')
  sections.forEach((section, index) => {
    const el = headings[index]
    if (!el) return
    el.setAttribute('data-section-id', section.id)
    el.setAttribute('data-wordy-section-title', section.title.trim())
  })
}

export function scrollToSection(
  sectionId: string,
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title'>>
): boolean {
  const host = document.querySelector('.editor-superdoc-editor-host')
  if (!host) return false

  const byId = host.querySelector(`[data-section-id="${sectionId}"]`)
  if (byId instanceof HTMLElement) {
    byId.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return true
  }

  const section = sections.find((s) => s.id === sectionId)
  if (!section) return false
  const targetNorm = normalizeTitle(section.title)
  const headings = host.querySelectorAll('h2')
  for (const h of headings) {
    if (normalizeTitle(h.textContent ?? '') === targetNorm) {
      h.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return true
    }
  }
  return false
}
