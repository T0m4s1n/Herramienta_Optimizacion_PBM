/**
 * Aplica perfiles de plantilla estilizada usando la Document API de SuperDoc
 * (format.paragraph.*, format.fontFamily, format.fontSize).
 */
import type { SuperDoc } from 'superdoc'

import {
  getStyledSectionProfile,
  listStyledSectionTitles,
  paragraphStyleForIndex,
  type ParagraphStyleSpec,
} from '@/lib/editor/documentTemplateStyles'

type ExtractBlock = {
  nodeId?: string
  type?: string
  text?: string
  headingLevel?: number
}

type DocExtract = {
  blocks?: ExtractBlock[]
}

type BlockTarget = {
  kind: 'block'
  nodeId: string
  nodeType: 'paragraph' | 'heading'
}

type DocFormatApi = {
  extract?: () => DocExtract
  format?: {
    paragraph?: {
      setAlignment?: (args: { target: BlockTarget; alignment: string }) => { success?: boolean }
      setSpacing?: (args: { target: BlockTarget; before?: number }) => { success?: boolean }
    }
    fontFamily?: (args: {
      target: {
        kind: 'selection'
        start: { kind: 'text'; blockId: string; offset: number }
        end: { kind: 'text'; blockId: string; offset: number }
      }
      value: string
    }) => { success?: boolean }
    fontSize?: (args: {
      target: {
        kind: 'selection'
        start: { kind: 'text'; blockId: string; offset: number }
        end: { kind: 'text'; blockId: string; offset: number }
      }
      sizePt: number
    }) => { success?: boolean }
  }
}

function getDocApi(inst: InstanceType<typeof SuperDoc> | null): DocFormatApi | null {
  const ed = inst?.activeEditor as { doc?: DocFormatApi } | null | undefined
  return ed?.doc ?? null
}

function blockTarget(nodeId: string, nodeType: 'paragraph' | 'heading' = 'paragraph'): BlockTarget {
  return { kind: 'block', nodeId, nodeType }
}

function textSelection(blockId: string, length: number) {
  const end = Math.max(0, length)
  return {
    kind: 'selection' as const,
    start: { kind: 'text' as const, blockId, offset: 0 },
    end: { kind: 'text' as const, blockId, offset: end },
  }
}

function normalizeHeadingTitle(text: string): string {
  return text.replace(/^#+\s*/, '').trim()
}

function applyParagraphStyle(
  doc: DocFormatApi,
  nodeId: string,
  nodeType: 'paragraph' | 'heading',
  spec: ParagraphStyleSpec,
  textLength: number
) {
  const target = blockTarget(nodeId, nodeType)
  const fmt = doc.format
  if (!fmt?.paragraph) return

  if (spec.alignment) {
    try {
      fmt.paragraph.setAlignment?.({ target, alignment: spec.alignment })
    } catch {
      /* capability may be unavailable */
    }
  }

  const beforeTwips = spec.spacingBeforeTwips
  if (beforeTwips != null && beforeTwips > 0) {
    try {
      fmt.paragraph.setSpacing?.({ target, before: beforeTwips })
    } catch {
      /* noop */
    }
  }

  const blockId = nodeId
  if (textLength > 0 && blockId) {
    const sel = textSelection(blockId, textLength)
    if (spec.fontFamily) {
      try {
        fmt.fontFamily?.({ target: sel, value: spec.fontFamily })
      } catch {
        /* noop */
      }
    }
    if (spec.fontSizePt != null) {
      try {
        fmt.fontSize?.({ target: sel, sizePt: spec.fontSizePt })
      } catch {
        /* noop */
      }
    }
  }
}

/**
 * Recorre bloques del documento, detecta secciones por encabezados `heading` (## en markdown)
 * y aplica estilos de párrafo según la plantilla.
 */
export function applyTemplateStylesToSuperdoc(
  inst: InstanceType<typeof SuperDoc> | null,
  templateId: string
): boolean {
  const doc = getDocApi(inst)
  if (!doc?.extract) return false

  const styledTitles = new Set(
    listStyledSectionTitles(templateId).map((t) =>
      t
        .trim()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toUpperCase()
    )
  )
  if (styledTitles.size === 0) return false

  let extracted: DocExtract
  try {
    extracted = doc.extract()
  } catch {
    return false
  }

  const blocks = extracted.blocks ?? []
  let currentSection: string | null = null
  let paragraphIndex = 0
  let applied = false

  for (const block of blocks) {
    const type = block.type ?? 'paragraph'
    const text = (block.text ?? '').trim()
    const nodeId = block.nodeId
    if (!nodeId) continue

    if (type === 'heading') {
      const titleKey = normalizeHeadingTitle(text)
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toUpperCase()
      if (styledTitles.has(titleKey)) {
        currentSection = titleKey
        paragraphIndex = 0
      } else {
        currentSection = null
      }
      continue
    }

    if (!currentSection || type !== 'paragraph') continue

    const profile = getStyledSectionProfile(templateId, currentSection)
    if (!profile) continue

    const spec = paragraphStyleForIndex(templateId, currentSection, paragraphIndex)
    if (spec) {
      applyParagraphStyle(doc, nodeId, 'paragraph', spec, text.length)
      applied = true
    }
    paragraphIndex += 1
  }

  return applied
}
