/**
 * Estadísticas de apartados desde el documento abierto en SuperDoc (no solo `section.body`).
 */
import type { SuperDoc } from 'superdoc'

import {
  classifySectionWords,
  countWordsApprox,
  type SectionContentStat,
} from '@/lib/editor/documentSectionReadiness'
import { splitCombinedMarkdownToSectionBodies } from '@/lib/editor-v2/sectionMarkdown'
import type { ProjectSection } from '@/lib/projectTypes'

type ExtractBlock = {
  type?: string
  text?: string
  headingLevel?: number
}

function normalizeSectionTitle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

function textAfterH2UntilNext(
  h2: HTMLElement,
  nextH2: Element | null,
  host: HTMLElement
): string {
  try {
    const range = document.createRange()
    range.setStartAfter(h2)
    if (nextH2) {
      range.setEndBefore(nextH2)
    } else {
      const end = host.lastChild
      if (end) range.setEndAfter(end)
      else return ''
    }
    return range.toString()
  } catch {
    return ''
  }
}

function statsFromDom(
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title' | 'body'>>
): SectionContentStat[] | null {
  const host = document.querySelector('.editor-superdoc-editor-host')
  if (!(host instanceof HTMLElement)) return null

  const h2s = [...host.querySelectorAll('h2')]
  if (h2s.length === 0) return null

  return sections.map((section, idx) => {
    const h2 = h2s[idx]
    const domText =
      h2 instanceof HTMLElement
        ? textAfterH2UntilNext(h2, h2s[idx + 1] ?? null, host)
        : ''
    const domWords = countWordsApprox(domText)
    const bodyWords = countWordsApprox(section.body ?? '')
    const wordCount = Math.max(domWords, bodyWords)
    const bodyForChars = domWords >= bodyWords ? domText : (section.body ?? '')
    return {
      sectionId: section.id,
      title: (section.title ?? '').trim() || 'Sin título',
      wordCount,
      chars: bodyForChars.trim().length,
      state: classifySectionWords(wordCount),
    }
  })
}

function statsFromExtract(
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title' | 'body'>>,
  inst: InstanceType<typeof SuperDoc> | null
): SectionContentStat[] | null {
  const editor = inst?.activeEditor as {
    doc?: { extract?: () => { blocks?: ExtractBlock[] } }
  } | null
  const extract = editor?.doc?.extract
  if (!extract) return null

  let blocks: ExtractBlock[]
  try {
    blocks = extract().blocks ?? []
  } catch {
    return null
  }
  if (!blocks.length) return null

  const titleToId = new Map<string, string>()
  for (const s of sections) {
    titleToId.set(normalizeSectionTitle(s.title ?? ''), s.id)
  }

  const wordsById = new Map<string, number>()
  for (const s of sections) wordsById.set(s.id, 0)

  let currentId = sections[0]?.id ?? null
  let orderIndex = 0

  const textTypes = new Set(['paragraph', 'listItem', 'heading', 'tableOfContents'])

  for (const block of blocks) {
    const type = block.type ?? 'paragraph'
    const text = (block.text ?? '').trim()
    if (!text) continue

    if (type === 'heading' && (block.headingLevel == null || block.headingLevel >= 2)) {
      const byTitle = titleToId.get(normalizeSectionTitle(text))
      if (byTitle) {
        currentId = byTitle
      } else if (orderIndex < sections.length) {
        currentId = sections[orderIndex]!.id
        orderIndex += 1
      }
      continue
    }

    if (!currentId || !textTypes.has(type)) continue
    wordsById.set(currentId, (wordsById.get(currentId) ?? 0) + countWordsApprox(text))
  }

  return sections.map((section) => {
    const fromDoc = wordsById.get(section.id) ?? 0
    const fromBody = countWordsApprox(section.body ?? '')
    const wordCount = Math.max(fromDoc, fromBody)
    return {
      sectionId: section.id,
      title: (section.title ?? '').trim() || 'Sin título',
      wordCount,
      chars: (section.body ?? '').trim().length,
      state: classifySectionWords(wordCount),
    }
  })
}

async function statsFromMarkdown(
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title' | 'body'>>,
  inst: InstanceType<typeof SuperDoc> | null
): Promise<SectionContentStat[] | null> {
  const editor = inst?.activeEditor as {
    getMarkdown?: () => Promise<string>
  } | null
  if (!editor?.getMarkdown) return null

  let md = ''
  try {
    md = (await editor.getMarkdown())?.trim() ?? ''
  } catch {
    return null
  }
  if (!md) return null

  const bodies = splitCombinedMarkdownToSectionBodies(
    md,
    sections.map((s) => ({ id: s.id, title: s.title }))
  )

  return sections.map((section, idx) => {
    const slice = bodies[idx] ?? ''
    const mdWords = countWordsApprox(slice)
    const bodyWords = countWordsApprox(section.body ?? '')
    const wordCount = Math.max(mdWords, bodyWords)
    return {
      sectionId: section.id,
      title: (section.title ?? '').trim() || 'Sin título',
      wordCount,
      chars: (slice || section.body || '').trim().length,
      state: classifySectionWords(wordCount),
    }
  })
}

function mergeSectionStats(
  sections: ReadonlyArray<Pick<ProjectSection, 'id' | 'title' | 'body'>>,
  sources: Array<SectionContentStat[] | null>
): SectionContentStat[] {
  return sections.map((section) => {
    let wordCount = countWordsApprox(section.body ?? '')
    let chars = (section.body ?? '').trim().length
    for (const src of sources) {
      if (!src) continue
      const hit = src.find((s) => s.sectionId === section.id)
      if (!hit) continue
      if (hit.wordCount > wordCount) {
        wordCount = hit.wordCount
        chars = hit.chars
      }
    }
    return {
      sectionId: section.id,
      title: (section.title ?? '').trim() || 'Sin título',
      wordCount,
      chars,
      state: classifySectionWords(wordCount),
    }
  })
}

/** Combina DOM, extract, markdown y `section.body` (máximo por apartado). */
export async function computeSectionContentStatsLive(
  sections: ProjectSection[],
  inst: InstanceType<typeof SuperDoc> | null
): Promise<SectionContentStat[]> {
  if (!sections.length) return []

  const fromMd = await statsFromMarkdown(sections, inst)

  return mergeSectionStats(sections, [
    statsFromDom(sections),
    statsFromExtract(sections, inst),
    fromMd,
    sections.map((s) => {
      const wc = countWordsApprox(s.body ?? '')
      return {
        sectionId: s.id,
        title: (s.title ?? '').trim() || 'Sin título',
        wordCount: wc,
        chars: (s.body ?? '').trim().length,
        state: classifySectionWords(wc),
      }
    }),
  ])
}
