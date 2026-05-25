/**
 * Interlineado según SuperDoc:
 * - Extensión Line Height: editor.commands.setLineHeight(multiplier)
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

/** Misma conversión que `linesToTwips` en SuperDoc (constants / setLineHeight). */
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
 * Aplica interlineado a un bloque vía Document API (determinístico por nodeId).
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
 * Atajo documentado en la extensión Line Height: multiplier directo (1.0, 1.5, 2.0).
 * Solo afecta la selección actual; útil como refuerzo tras selectAll.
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
