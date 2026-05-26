/**
 * Normalizes model markdown so remark-gfm parses it correctly.
 */

const PROPOSAL_FOOTER_RE =
  /\n+(?:---|─{3,})\s*\n+📋\s*(?:\*\*)?Propuesta lista(?:\*\*)?[^\n]*$/i

export type AssistantDisplayParts = {
  markdown: string
  proposalFooter: string | null
}

/** Splits markdown body from the "Proposal ready …" notice (separate UI). */
export function splitAssistantDisplayParts(content: string): AssistantDisplayParts {
  const trimmed = content.trim()
  if (!trimmed) return { markdown: '', proposalFooter: null }

  const match = trimmed.match(PROPOSAL_FOOTER_RE)
  if (!match || match.index === undefined) {
    return { markdown: normalizeAssistantMarkdown(trimmed), proposalFooter: null }
  }

  const body = trimmed.slice(0, match.index).trim()
  const footer = trimmed.slice(match.index).trim()
  return {
    markdown: normalizeAssistantMarkdown(body),
    proposalFooter: footer,
  }
}

export function normalizeAssistantMarkdown(content: string): string {
  let s = content.replace(/\r\n/g, '\n').trim()
  if (!s) return ''

  // Model visual separators → markdown horizontal rule
  s = s.replace(/^[\s─\-_]{8,}\s*$/gm, '---')

  // Long-dash bullets (– / —) → markdown list
  s = s.replace(/^[\u2013\u2014]\s+/gm, '- ')

  // Tables missing separator row: insert |---|---| after the header
  s = insertGfmTableSeparators(s)

  // Avoid huge paragraphs from triple line breaks
  s = s.replace(/\n{3,}/g, '\n\n')

  return s
}

function insertGfmTableSeparators(text: string): string {
  const lines = text.split('\n')
  const out: string[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const prev = lines[i - 1]
    const next = lines[i + 1]
    out.push(line)

    if (
      isTableRow(line) &&
      next &&
      isTableRow(next) &&
      !isSeparatorRow(line) &&
      !isSeparatorRow(next) &&
      (!prev || !isTableRow(prev) || isSeparatorRow(prev))
    ) {
      const cols = countTableColumns(line)
      if (cols >= 2) out.push(buildSeparatorRow(cols))
    }
  }

  return out.join('\n')
}

function isTableRow(line: string): boolean {
  const t = line.trim()
  return t.startsWith('|') && t.endsWith('|') && t.includes('|')
}

function isSeparatorRow(line: string): boolean {
  return /^\|[\s:|\-]+\|$/.test(line.trim())
}

function countTableColumns(line: string): number {
  const inner = line.trim().slice(1, -1)
  return inner.split('|').length
}

function buildSeparatorRow(cols: number): string {
  const cells = Array.from({ length: cols }, () => '---')
  return `| ${cells.join(' | ')} |`
}
