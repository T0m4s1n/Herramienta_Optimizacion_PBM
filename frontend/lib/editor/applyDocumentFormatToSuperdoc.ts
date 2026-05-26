/**
 * Applies global typography (academic format + overrides) to all document blocks.
 */
import type { SuperDoc } from 'superdoc'

import {
  resolveDocumentBodyStyle,
  resolveHeadingStyle,
} from '@/lib/editor/documentFormatSpec'
import type { ParagraphStyleSpec } from '@/lib/editor/documentTemplateStyles'
import {
  applyLineSpacingToBlock,
  paragraphBlockTarget,
} from '@/lib/editor/superdocLineSpacing'

type ExtractBlock = {
  nodeId?: string
  type?: string
  text?: string
  headingLevel?: number
}

type DocExtract = {
  blocks?: ExtractBlock[]
}

type TextSelectionTarget = {
  kind: 'selection'
  start: { kind: 'text'; blockId: string; offset: number }
  end: { kind: 'text'; blockId: string; offset: number }
}

type DocFormatApi = {
  extract?: () => DocExtract
  format?: {
    paragraph?: {
      setAlignment?: (args: {
        target: ReturnType<typeof paragraphBlockTarget>
        alignment: string
      }) => { success?: boolean }
      setSpacing?: (args: {
        target: ReturnType<typeof paragraphBlockTarget>
        line: number
        lineRule: 'auto' | 'exact' | 'atLeast'
      }) => { success?: boolean }
      clearSpacing?: (args: { target: ReturnType<typeof paragraphBlockTarget> }) => { success?: boolean }
    }
    fontFamily?: (args: { target: TextSelectionTarget; value: string }) => { success?: boolean }
    fontSize?: (args: { target: TextSelectionTarget; sizePt: number }) => { success?: boolean }
    bold?: (args: { target: TextSelectionTarget }) => { success?: boolean }
    italic?: (args: { target: TextSelectionTarget }) => { success?: boolean }
  }
}

type StyleSpec = ParagraphStyleSpec & {
  lineHeight?: number
  bold?: boolean
  italic?: boolean
}

function getDocApi(inst: InstanceType<typeof SuperDoc> | null): DocFormatApi | null {
  const ed = inst?.activeEditor as { doc?: DocFormatApi } | null | undefined
  return ed?.doc ?? null
}

function textSelection(blockId: string, length: number): TextSelectionTarget {
  const end = Math.max(0, length)
  return {
    kind: 'selection' as const,
    start: { kind: 'text' as const, blockId, offset: 0 },
    end: { kind: 'text' as const, blockId, offset: end },
  }
}

function applyBlockStyle(
  doc: DocFormatApi,
  nodeId: string,
  blockType: string | undefined,
  spec: StyleSpec,
  textLength: number
) {
  const target = paragraphBlockTarget(nodeId, blockType)
  const fmt = doc.format
  if (!fmt?.paragraph) return

  if (spec.alignment) {
    try {
      fmt.paragraph.setAlignment?.({ target, alignment: spec.alignment })
    } catch {
      /* noop */
    }
  }

  if (textLength > 0) {
    const sel = textSelection(nodeId, textLength)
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
    if (spec.bold) {
      try {
        fmt.bold?.({ target: sel })
      } catch {
        /* noop */
      }
    }
    if (spec.italic) {
      try {
        fmt.italic?.({ target: sel })
      } catch {
        /* noop */
      }
    }
  }
}

function applyLineHeightToAllBlocks(
  doc: DocFormatApi,
  blocks: ExtractBlock[],
  multiplier: number
): boolean {
  const paragraphApi = doc.format?.paragraph
  if (!paragraphApi) return false

  let applied = false
  for (const block of blocks) {
    const nodeId = block.nodeId
    if (!nodeId) continue
    const type = block.type ?? 'paragraph'
    if (type !== 'paragraph' && type !== 'heading' && type !== 'listItem') continue
    const textLen = (block.text ?? '').length
    if (textLen === 0 && type === 'paragraph') continue

    const target = paragraphBlockTarget(nodeId, type)
    if (applyLineSpacingToBlock(paragraphApi, target, multiplier)) {
      applied = true
    }
  }
  return applied
}

/**
 * Applies font, size, line spacing, and paragraph/heading alignment per active format.
 */
export function applyDocumentFormatToSuperdoc(
  inst: InstanceType<typeof SuperDoc> | null,
  documentFormat: string,
  documentFormatOverrides?: Record<string, unknown>
): boolean {
  const doc = getDocApi(inst)
  if (!doc?.extract) return false

  const formatId = documentFormat || 'apa7'
  const overrides = documentFormatOverrides ?? {}
  const bodyStyle = resolveDocumentBodyStyle(formatId, overrides)
  const lineMultiplier = bodyStyle.lineHeight ?? 2

  let extracted: DocExtract
  try {
    extracted = doc.extract()
  } catch {
    return false
  }

  const blocks = extracted.blocks ?? []
  let applied = false

  for (const block of blocks) {
    const nodeId = block.nodeId
    if (!nodeId) continue
    const textLen = (block.text ?? '').length
    const type = block.type ?? 'paragraph'

    if (type === 'heading') {
      const hSpec =
        resolveHeadingStyle(formatId, block.headingLevel, overrides) ?? bodyStyle
      applyBlockStyle(doc, nodeId, type, hSpec, textLen)
      applied = true
      continue
    }

    if (type === 'paragraph' || type === 'listItem') {
      applyBlockStyle(doc, nodeId, type, bodyStyle, textLen)
      applied = true
    }
  }

  // Interlineado: Document API setSpacing (line = multiplier×240, lineRule auto).
  if (applyLineHeightToAllBlocks(doc, blocks, lineMultiplier)) {
    applied = true
  }

  return applied
}
