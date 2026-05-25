/**
 * Resuelve tipografía de cuerpo según formato académico + overrides del chat/backend.
 * Espejo simplificado de backend/projects/document_formats.py (get_format_spec).
 */

import type { ParagraphStyleSpec } from '@/lib/editor/documentTemplateStyles'

type HeadingRule = {
  level: number
  font_size_pt?: number
  bold?: boolean
  italic?: boolean
  alignment?: 'left' | 'center' | 'right' | 'justify'
}

type FormatBodyDefaults = {
  fontFamily: string
  fontSizePt: number
  lineHeight: number
  alignment: ParagraphStyleSpec['alignment']
  headings: HeadingRule[]
}

const FORMAT_DEFAULTS: Record<string, FormatBodyDefaults> = {
  apa7: {
    fontFamily: 'Times New Roman',
    fontSizePt: 12,
    lineHeight: 2,
    alignment: 'left',
    headings: [
      { level: 1, bold: true, alignment: 'center' },
      { level: 2, bold: true, alignment: 'left' },
      { level: 3, bold: true, italic: true, alignment: 'left' },
    ],
  },
  ieee: {
    fontFamily: 'Times New Roman',
    fontSizePt: 10,
    lineHeight: 1,
    alignment: 'justify',
    headings: [{ level: 1, bold: true, alignment: 'center' }],
  },
  mla9: {
    fontFamily: 'Times New Roman',
    fontSizePt: 12,
    lineHeight: 2,
    alignment: 'left',
    headings: [{ level: 1, alignment: 'left' }],
  },
}

function bodyOverrides(overrides: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!overrides?.body || typeof overrides.body !== 'object') return {}
  return overrides.body as Record<string, unknown>
}

export function resolveDocumentBodyStyle(
  formatId: string,
  overrides?: Record<string, unknown>
): ParagraphStyleSpec & { lineHeight?: number; bold?: boolean; italic?: boolean } {
  const base = FORMAT_DEFAULTS[formatId] ?? FORMAT_DEFAULTS.apa7
  const body = bodyOverrides(overrides)

  const fontFamily =
    typeof body.fontFamily === 'string' && body.fontFamily.trim()
      ? body.fontFamily.trim()
      : base.fontFamily

  let fontSizePt = base.fontSizePt
  if (typeof body.fontSizePt === 'number') fontSizePt = body.fontSizePt
  else if (typeof body.fontSize === 'number') fontSizePt = body.fontSize

  let lineHeight = base.lineHeight
  if (typeof body.lineHeight === 'number') lineHeight = body.lineHeight
  else if (typeof body.lineSpacing === 'number') lineHeight = body.lineSpacing

  const alignment =
    typeof body.alignment === 'string' &&
    ['left', 'center', 'right', 'justify'].includes(body.alignment)
      ? (body.alignment as ParagraphStyleSpec['alignment'])
      : base.alignment

  return { fontFamily, fontSizePt, lineHeight, alignment }
}

export function resolveHeadingStyle(
  formatId: string,
  headingLevel: number | undefined,
  overrides?: Record<string, unknown>
): (ParagraphStyleSpec & { bold?: boolean; italic?: boolean; lineHeight?: number }) | null {
  const base = FORMAT_DEFAULTS[formatId] ?? FORMAT_DEFAULTS.apa7
  const lvl = headingLevel ?? 1
  const rule = base.headings.find((h) => h.level === lvl) ?? base.headings[0]
  if (!rule) return null
  const body = resolveDocumentBodyStyle(formatId, overrides)
  return {
    ...body,
    fontSizePt: rule.font_size_pt ?? body.fontSizePt,
    alignment: rule.alignment ?? body.alignment,
    bold: rule.bold,
    italic: rule.italic,
  }
}

export function resolvePageMarginCm(overrides?: Record<string, unknown>): number | null {
  const page = overrides?.page
  if (!page || typeof page !== 'object') return null
  const m = (page as Record<string, unknown>).marginCm
  return typeof m === 'number' && m > 0 ? m : null
}
