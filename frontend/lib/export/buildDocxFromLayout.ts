import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  LevelFormat,
  LevelSuffix,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
} from 'docx'

/** Page content width between 1" margins on Letter (8.5" − 2") in DXA */
const CONTENT_WIDTH_DXA = 9360

const REF_BULLET = 'wordy-export-bullets'
const REF_DECIMAL = 'wordy-export-decimal'

export type DocLayoutTriple = { left: string; center: string; right: string }

export type DocLayoutParagraphItem = {
  type: 'paragraph' | 'bullet' | 'numbered' | 'table'
  text?: string
  bold?: boolean
  italic?: boolean
  rows?: string[][]
}

export type DocLayoutSection = {
  title: string
  level: 1 | 2 | 3
  paragraphs: DocLayoutParagraphItem[]
}

export type DocLayoutJson = {
  header: DocLayoutTriple
  footer: DocLayoutTriple
  sections: DocLayoutSection[]
}

function normalizeTriple(v: unknown, fallbackLeft: string): DocLayoutTriple {
  if (!v || typeof v !== 'object') {
    return { left: fallbackLeft, center: '', right: '' }
  }
  const o = v as Record<string, unknown>
  return {
    left: typeof o.left === 'string' ? o.left : '',
    center: typeof o.center === 'string' ? o.center : '',
    right: typeof o.right === 'string' ? o.right : '',
  }
}

/** Coerce Claude output into our layout contract; throws on unusable payloads. */
export function parseDocLayoutJson(raw: unknown, projectName: string): DocLayoutJson {
  if (!raw || typeof raw !== 'object') throw new Error('Layout root must be an object')
  const o = raw as Record<string, unknown>
  const header = normalizeTriple(o.header, projectName)
  const footer = normalizeTriple(o.footer, '')
  const sectionsIn = Array.isArray(o.sections) ? o.sections : []
  const sections: DocLayoutSection[] = []
  for (const s of sectionsIn) {
    if (!s || typeof s !== 'object') continue
    const so = s as Record<string, unknown>
    const title = typeof so.title === 'string' ? so.title : 'Untitled'
    let level = so.level
    if (level !== 1 && level !== 2 && level !== 3) level = 1
    const parasIn = Array.isArray(so.paragraphs) ? so.paragraphs : []
    const paragraphs: DocLayoutParagraphItem[] = []
    for (const p of parasIn) {
      if (!p || typeof p !== 'object') continue
      const po = p as Record<string, unknown>
      const type = po.type
      if (type !== 'paragraph' && type !== 'bullet' && type !== 'numbered' && type !== 'table') continue
      const item: DocLayoutParagraphItem = { type }
      if (typeof po.text === 'string') item.text = po.text
      if (po.bold === true) item.bold = true
      if (po.italic === true) item.italic = true
      if (Array.isArray(po.rows) && type === 'table') {
        const rows = po.rows
          .filter((r): r is unknown[] => Array.isArray(r))
          .map((r) => r.map((c) => (c == null ? '' : String(c))))
        const nCols = rows.reduce((m, r) => Math.max(m, r.length), 0)
        if (rows.length > 0 && nCols > 0) {
          item.rows = rows.map((r) => {
            if (r.length === nCols) return r
            return [...r, ...Array.from({ length: nCols - r.length }, () => '')]
          })
        }
      }
      paragraphs.push(item)
    }
    sections.push({ title, level: level as 1 | 2 | 3, paragraphs })
  }
  if (sections.length === 0) {
    sections.push({
      title: projectName || 'Document',
      level: 1,
      paragraphs: [{ type: 'paragraph', text: '' }],
    })
  }
  return { header, footer, sections }
}

function headingForLevel(level: 1 | 2 | 3): (typeof HeadingLevel)[keyof typeof HeadingLevel] {
  if (level === 2) return HeadingLevel.HEADING_2
  if (level === 3) return HeadingLevel.HEADING_3
  return HeadingLevel.HEADING_1
}

function splitTextToLines(s: string): string[] {
  return s.replace(/\r\n/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean)
}

/** Text runs honoring {{page}} inside a segment; no raw newlines in runs. */
function runsForSegment(segment: string, opts: { font: string; size: number }): TextRun[] {
  const token = /\{\{\s*page\s*\}\}/gi
  const parts = segment.split(token)
  const out: TextRun[] = []
  for (let i = 0; i < parts.length; i++) {
    const chunk = parts[i]
    if (chunk) out.push(new TextRun({ text: chunk, font: opts.font, size: opts.size }))
    if (i < parts.length - 1) {
      out.push(
        new TextRun({
          font: opts.font,
          size: opts.size,
          children: [PageNumber.CURRENT],
        })
      )
    }
  }
  return out
}

function tripleColumnParagraph(triple: DocLayoutTriple): Paragraph {
  const font = 'Arial'
  const size = 20
  const leftRuns = runsForSegment(triple.left, { font, size })
  const centerRuns = runsForSegment(triple.center, { font, size })
  const rightRuns = runsForSegment(triple.right, { font, size })
  return new Paragraph({
    tabStops: [
      { type: TabStopType.CENTER, position: Math.round(CONTENT_WIDTH_DXA / 2) },
      { type: TabStopType.RIGHT, position: CONTENT_WIDTH_DXA },
    ],
    children: [...leftRuns, new Tab(), ...centerRuns, new Tab(), ...rightRuns],
  })
}

function bodyParagraphFromText(
  text: string,
  opts: { bold?: boolean; italic?: boolean; numbering?: { reference: string; level: number } }
): Paragraph[] {
  const lines = splitTextToLines(text || '')
  if (lines.length === 0)
    return [
      new Paragraph({
        children: [
          new TextRun({
            text: '\u200B',
            font: 'Arial',
            size: 22,
            bold: opts.bold,
            italics: opts.italic,
          }),
        ],
        numbering: opts.numbering,
        spacing: { after: 120 },
      }),
    ]

  return lines.map(
    (line) =>
      new Paragraph({
        numbering: opts.numbering,
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: line,
            font: 'Arial',
            size: 22,
            bold: opts.bold,
            italics: opts.italic,
          }),
        ],
      })
  )
}

function layoutTable(rows: string[][]): Table {
  const nCols = rows[0]?.length ?? 1
  const colW = Math.floor(CONTENT_WIDTH_DXA / Math.max(1, nCols))
  const columnWidths = Array.from({ length: nCols }, () => colW)

  const border = { style: BorderStyle.SINGLE, size: 1, color: 'AAAAAA' }

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths,
    borders: {
      top: border,
      bottom: border,
      left: border,
      right: border,
      insideHorizontal: border,
      insideVertical: border,
    },
    rows: rows.map(
      (r) =>
        new TableRow({
          children: r.map(
            (cell) =>
              new TableCell({
                width: { size: colW, type: WidthType.DXA },
                shading: { fill: 'FFFFFF', type: ShadingType.CLEAR },
                borders: {
                  top: border,
                  bottom: border,
                  left: border,
                  right: border,
                },
                children: bodyParagraphFromText(cell, {}),
              })
          ),
        })
    ),
  })
}

/** Build OOXML (.docx) buffer from formatter JSON emitted by the model. */
export async function buildDocxFromLayout(layout: DocLayoutJson): Promise<Buffer> {
  const header = new Header({
    children: [tripleColumnParagraph(layout.header)],
  })
  const footer = new Footer({
    children: [tripleColumnParagraph(layout.footer)],
  })

  const children: (Paragraph | Table)[] = []

  const numberingConfig = [
    {
      reference: REF_BULLET,
      levels: [
        {
          level: 0,
          format: LevelFormat.BULLET,
          text: '\u2022',
          alignment: AlignmentType.LEFT,
          style: {
            paragraph: {
              indent: { left: 720, hanging: 360 },
            },
            run: { font: 'Arial', size: 22 },
          },
        },
      ],
    },
    {
      reference: REF_DECIMAL,
      levels: [
        {
          level: 0,
          format: LevelFormat.DECIMAL,
          text: '%1.',
          suffix: LevelSuffix.TAB,
          alignment: AlignmentType.LEFT,
          style: {
            paragraph: {
              indent: { left: 720, hanging: 360 },
            },
            run: { font: 'Arial', size: 22 },
          },
        },
      ],
    },
  ]

  for (const sec of layout.sections) {
    children.push(
      new Paragraph({
        heading: headingForLevel(sec.level),
        spacing: { before: 240, after: 160 },
        children: [
          new TextRun({
            text: sec.title,
            bold: true,
            font: 'Arial',
            size:
              sec.level === 1 ? 32 : sec.level === 2 ? 28 : 24,
          }),
        ],
      })
    )

    for (const p of sec.paragraphs) {
      if (p.type === 'table') {
        if (!p.rows || p.rows.length === 0) continue
        children.push(layoutTable(p.rows))
        continue
      }
      const num =
        p.type === 'bullet'
          ? ({ reference: REF_BULLET, level: 0 } as const)
          : p.type === 'numbered'
            ? ({ reference: REF_DECIMAL, level: 0 } as const)
            : undefined
      children.push(
        ...bodyParagraphFromText(p.text ?? '', {
          bold: p.bold,
          italic: p.italic,
          ...(num ? { numbering: num } : {}),
        })
      )
    }
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: 'Arial',
            size: 22,
          },
        },
        heading1: {
          run: { font: 'Arial', size: 32, bold: true },
          paragraph: { outlineLevel: 0 },
        },
        heading2: {
          run: { font: 'Arial', size: 28, bold: true },
          paragraph: { outlineLevel: 1 },
        },
        heading3: {
          run: { font: 'Arial', size: 24, bold: true },
          paragraph: { outlineLevel: 2 },
        },
      },
    },
    numbering: { config: numberingConfig },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 12240,
              height: 15840,
            },
            margin: {
              top: 1440,
              right: 1440,
              bottom: 1440,
              left: 1440,
              header: 720,
              footer: 720,
              gutter: 0,
            },
          },
        },
        headers: {
          default: header,
        },
        footers: {
          default: footer,
        },
        children,
      },
    ],
  })

  const buf = await Packer.toBuffer(doc)
  return buf
}
