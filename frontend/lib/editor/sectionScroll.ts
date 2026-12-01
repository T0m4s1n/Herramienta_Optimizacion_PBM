import type { ProjectSection } from '@/lib/projectTypes'
import { scrollEditorToLine } from '@/lib/editor/editorScroll'

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Editor h2 label with section id (order = section order). */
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
  const host = document.querySelector('.editor-superdoc-editor-host') ?? document.body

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
  // Paged SuperDoc view: headings are `.superdoc-line` divs on virtualized pages (no <h2>).
  void scrollEditorToLine((text) => normalizeTitle(text) === targetNorm)
  return true
}
