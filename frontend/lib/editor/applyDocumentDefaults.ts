/**
 * Word-like formatting.
 *
 * 1. Document DEFAULTS (`w:docDefaults` in styles.xml, like Word's «Normal»): font, size, line
 *    spacing and paragraph spacing. Every paragraph — existing or created later with Enter —
 *    inherits them, and the exported .docx carries them.
 * 2. First-line indent only on BODY paragraphs (and a hanging indent in the bibliography), in a single
 *    ProseMirror transaction kept out of the undo history. Headings, cover, table of contents,
 *    captions, «Tu aporte» blocks, lists and tables stay unindented, as their own styles do in Word.
 *    Enter keeps the paragraph's properties, so a new body paragraph continues indented.
 *
 * This replaces the old per-paragraph direct formatting (font/size on every text range), which only
 * touched text that existed when it ran and had been disabled because it broke canvas rendering.
 *
 * Units follow OOXML: font size in half-points, spacing and indents in twentieths of a point.
 */
import type { SuperDoc } from 'superdoc'

import { resolveDocumentBodyStyle } from '@/lib/editor/documentFormatSpec'

type StylesApi = {
  apply: (input: {
    target: { scope: 'docDefaults'; channel: 'run' | 'paragraph' }
    patch: Record<string, unknown>
  }) => unknown
}

type PmNode = {
  type: { name: string }
  attrs: Record<string, unknown>
  textContent: string
}

type PmEditor = {
  state: {
    doc: { descendants: (fn: (node: PmNode, pos: number) => boolean | void) => void }
    tr: {
      setNodeMarkup: (pos: number, type: undefined, attrs: Record<string, unknown>) => unknown
      setMeta: (key: string, value: unknown) => unknown
      docChanged: boolean
    }
  }
  dispatch: (tr: unknown) => void
  doc?: { styles?: StylesApi }
}

const ALIGN_TO_JC: Record<string, string> = { left: 'left', center: 'center', right: 'right', justify: 'both' }

/** Per format: space after paragraphs and first-line indent (APA/MLA: 0.5", no extra spacing). */
const PARAGRAPH_RULES: Record<string, { afterPt: number; firstLineIn: number }> = {
  apa7: { afterPt: 0, firstLineIn: 0.5 },
  mla9: { afterPt: 0, firstLineIn: 0.5 },
  ieee: { afterPt: 0, firstLineIn: 0.17 },
  default: { afterPt: 8, firstLineIn: 0 },
}

const UNINDENTED_SECTION = /^(\d+\.\s*)?(PORTADA|TABLA DE CONTENIDO|INDICE|ÍNDICE|RESUMEN)\b/i
const COVER_SECTION = /^(\d+\.\s*)?PORTADA\b/i
/** Front matter with a page of its own: the chapter after it starts on a new page. */
const TOC_SECTION = /^(\d+\.\s*)?(TABLA DE CONTENIDO|CONTENIDO|INDICE|ÍNDICE)\s*$/i
const REFERENCES_SECTION =/^(\d+\.\s*)?(BIBLIOGRAF|REFERENCIAS|REFERENCES)/i
const SPECIAL_STYLE = /heading|title|subtitle|quote|caption|toc|list/i
const CAPTION_LABEL = /^(Figura|Tabla)\s+\d+\.?$/i

function editorOf(inst: InstanceType<typeof SuperDoc> | null): PmEditor | null {
  return (inst?.activeEditor as PmEditor | null | undefined) ?? null
}

function applyDefaults(ed: PmEditor, formatId: string, overrides?: Record<string, unknown>) {
  const styles = ed.doc?.styles
  if (!styles?.apply) return false
  const body = resolveDocumentBodyStyle(formatId, overrides)
  const rules = PARAGRAPH_RULES[formatId] ?? PARAGRAPH_RULES.default
  const font = body.fontFamily || 'Times New Roman'
  styles.apply({
    target: { scope: 'docDefaults', channel: 'run' },
    patch: {
      fontFamily: { ascii: font, hAnsi: font, eastAsia: font, cs: font },
      fontSize: Math.round((body.fontSizePt ?? 12) * 2),
    },
  })
  styles.apply({
    target: { scope: 'docDefaults', channel: 'paragraph' },
    patch: {
      spacing: {
        before: 0,
        after: Math.round(rules.afterPt * 20),
        line: Math.round((body.lineHeight ?? 2) * 240),
        lineRule: 'auto',
      },
      indent: { firstLine: 0 },
      justification: ALIGN_TO_JC[body.alignment ?? 'left'] ?? 'left',
    },
  })
  return true
}

function indentParagraphs(ed: PmEditor, firstLineTwips: number) {
  const { state } = ed
  const tr = state.tr
  let section: 'body' | 'plain' | 'references' = 'body'
  let afterCaptionLabel = false
  let inCover = false
  let inToc = false
  state.doc.descendants((node, pos) => {
    const name = node.type.name
    if (name === 'table' || name === 'bulletList' || name === 'orderedList') return false
    if (name !== 'paragraph') return true
    const pPr = (node.attrs.paragraphProperties ?? {}) as Record<string, unknown>
    const styleId = String(pPr.styleId ?? '')
    const text = node.textContent.trim()

    let wanted: { firstLine?: number; hanging?: number; left?: number } | null = null
    if (/^heading/i.test(styleId)) {
      afterCaptionLabel = false
      const leavingCover = inCover
      const leavingToc = inToc
      inCover = COVER_SECTION.test(text)
      inToc = TOC_SECTION.test(text)
      section = UNINDENTED_SECTION.test(text) ? 'plain' : REFERENCES_SECTION.test(text) ? 'references' : 'body'
      // The cover and the table of contents get a page of their own: the next section starts on
      // a new page, as in Word (the TOC used to share its last page with the introduction).
      if (((leavingCover && !inCover) || (leavingToc && !inToc)) && pPr.pageBreakBefore !== true) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, paragraphProperties: { ...pPr, pageBreakBefore: true } })
      } else if (inCover && pPr.justification !== 'center') {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, paragraphProperties: { ...pPr, justification: 'center' } })
      }
      return false
    } else if (inCover) {
      // Cover lines are centered (title, authors, university, city, year).
      afterCaptionLabel = false
      if (pPr.justification !== 'center') {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, paragraphProperties: { ...pPr, justification: 'center' } })
      }
      return false
    } else if (
      text &&
      section !== 'plain' &&
      !SPECIAL_STYLE.test(styleId) &&
      !pPr.numberingProperties &&
      !CAPTION_LABEL.test(text) &&
      !afterCaptionLabel &&
      !text.startsWith('✍️')
    ) {
      // A format without first-line indent removes the one a previous format added (APA → IEEE…).
      wanted =
        section === 'references'
          ? { left: 720, hanging: 720 }
          : firstLineTwips > 0
            ? { firstLine: firstLineTwips }
            : {}
    }
    afterCaptionLabel = CAPTION_LABEL.test(text)

    if (wanted) {
      const indent = (pPr.indent ?? {}) as Record<string, unknown>
      // firstLine and hanging are mutually exclusive in OOXML: keep only the one we want.
      const { firstLine: _f, hanging: _h, ...rest } = indent
      void _f
      void _h
      const next = { ...rest, ...wanted }
      if (JSON.stringify(indent) !== JSON.stringify(next)) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, paragraphProperties: { ...pPr, indent: next } })
      }
    }
    return false
  })
  if (tr.docChanged) {
    tr.setMeta('addToHistory', false)
    ed.dispatch(tr)
  }
}

export function applyDocumentDefaults(
  inst: InstanceType<typeof SuperDoc> | null,
  documentFormat: string,
  overrides?: Record<string, unknown>
): boolean {
  const ed = editorOf(inst)
  if (!ed) return false
  const formatId = documentFormat || 'apa7'
  const rules = PARAGRAPH_RULES[formatId] ?? PARAGRAPH_RULES.default
  // Caret as tall as the text, not the whole (double-spaced) line box: see globals.css.
  const lineHeight = resolveDocumentBodyStyle(formatId, overrides).lineHeight ?? 1
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--wordy-caret-scale', String(Math.min(1, 1.15 / Math.max(1, lineHeight))))
  }
  try {
    const ok = applyDefaults(ed, formatId, overrides)
    // Always run: with 0 it strips a first-line indent left by a previous format (no-op otherwise).
    indentParagraphs(ed, Math.round(rules.firstLineIn * 1440))
    return ok
  } catch (err) {
    if (process.env.NODE_ENV !== 'production') console.warn('[Wordy] applyDocumentDefaults failed', err)
    return false
  }
}
