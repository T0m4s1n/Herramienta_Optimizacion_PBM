/**
 * Line spacing per SuperDoc:
 * - Line Height extension: editor.commands.setLineHeight(multiplier)
 * - Document API: format.paragraph.setSpacing({ line, lineRule: 'auto' })
 *   donde line = linesToTwips(multiplier) = multiplier × 240 (OOXML w:spacing)
 *
 * @see https://docs.superdoc.dev/extensions/line-height
 * @see https://docs.superdoc.dev/document-api/reference/format/paragraph/set-spacing
 */

export type ParagraphBlockNodeType = 'paragraph' | 'heading' | 'listItem'

export type ParagraphBlockTarget = {
  kind: 'block'
  nodeId: string
  nodeType: ParagraphBlockNodeType
}

type ParagraphSpacingApi = {
  setSpacing?: (args: {
    target: ParagraphBlockTarget
    line: number
    lineRule: 'auto' | 'exact' | 'atLeast'
  }) => { success?: boolean }
  clearSpacing?: (args: { target: ParagraphBlockTarget }) => { success?: boolean }
}

type EditorCommands = {
  selectAll?: () => boolean
  setLineHeight?: (multiplier: number) => boolean
}

/** Same conversion as SuperDoc `linesToTwips` (constants / setLineHeight). */
export function lineHeightMultiplierToLineTwips(multiplier: number): number {
  if (!Number.isFinite(multiplier) || multiplier <= 0) return 240
  return Math.round(multiplier * 240)
}

export function resolveParagraphNodeType(blockType: string | undefined): ParagraphBlockNodeType {
  if (blockType === 'heading') return 'heading'
  if (blockType === 'listItem') return 'listItem'
  return 'paragraph'
}

export function paragraphBlockTarget(
  nodeId: string,
  blockType: string | undefined
): ParagraphBlockTarget {
  return {
    kind: 'block',
    nodeId,
    nodeType: resolveParagraphNodeType(blockType),
  }
}

/**
 * Applies line spacing to a block via Document API (deterministic by nodeId).
 */
export function applyLineSpacingToBlock(
  paragraphApi: ParagraphSpacingApi | undefined,
  target: ParagraphBlockTarget,
  multiplier: number
): boolean {
  if (!paragraphApi?.setSpacing || multiplier <= 0) return false

  const line = lineHeightMultiplierToLineTwips(multiplier)
  try {
    paragraphApi.clearSpacing?.({ target })
  } catch {
    /* noop */
  }

  try {
    const result = paragraphApi.setSpacing({
      target,
      line,
      lineRule: 'auto',
    })
    return result?.success !== false
  } catch {
    return false
  }
}

/**
 * Documented shortcut in Line Height extension: direct multiplier (1.0, 1.5, 2.0).
 * Only affects current selection; useful reinforcement after selectAll.
 */
export function applyLineHeightViaCommands(
  commands: EditorCommands | undefined,
  multiplier: number,
  selectAll = true
): boolean {
  if (!commands?.setLineHeight || multiplier <= 0) return false
  try {
    if (selectAll) commands.selectAll?.()
    return commands.setLineHeight(multiplier) === true
  } catch {
    return false
  }
}
