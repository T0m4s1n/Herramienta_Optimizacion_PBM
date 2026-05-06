export const PARAGRAPH_GAP_REM = {
  S: 0.25,
  M: 0.5,
  L: 1,
  XL: 1.5,
} as const
export type ParagraphGapSize = keyof typeof PARAGRAPH_GAP_REM

export const PAPER_SIZES = {
  carta: {
    label: 'Carta',
    pageWidthPx: 816,
    pageHeightPx: 1056,
    marginTop: 96,
    marginBottom: 96,
    marginLeft: 96,
    marginRight: 96,
  },
  oficio: {
    label: 'Oficio',
    pageWidthPx: 816,
    pageHeightPx: 1344,
    marginTop: 96,
    marginBottom: 96,
    marginLeft: 96,
    marginRight: 96,
  },
} as const
export type PaperSizeId = keyof typeof PAPER_SIZES
