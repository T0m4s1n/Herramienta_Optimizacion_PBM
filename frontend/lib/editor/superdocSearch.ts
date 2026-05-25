/**
 * Búsqueda en documento vía Document API de SuperDoc (`editor.doc.query.match` + `replace`).
 * @see https://docs.superdoc.dev/document-api/reference/query/match
 * @see https://docs.superdoc.dev/document-api/reference/replace
 */
import type { SuperDoc } from 'superdoc'

import type { EditorSearchMatch, EditorSearchOptions } from '@/lib/editor/editorSearchTypes'
import type { ProjectSection } from '@/lib/projectTypes'

const PAGE_SIZE = 200

type QueryMatchItem = {
  id: string
  handle?: { ref?: string }
  matchKind?: string
  snippet?: string
  highlightRange?: { start: number; end: number }
  blocks?: Array<{
    blockId: string
    range: { start: number; end: number }
    text?: string
  }>
}

type QueryMatchOutput = {
  total: number
  items: QueryMatchItem[]
}

type DocumentQueryApi = {
  match?: (input: {
    select: {
      type: 'text'
      pattern: string
      mode?: 'contains' | 'regex'
      caseSensitive?: boolean
    }
    limit?: number
    offset?: number
  }) => QueryMatchOutput
}

type DocumentReplaceApi = {
  replace?: (input: { ref: string; text: string }) => { success?: boolean; failure?: { message?: string } }
}

type PmNode = {
  type: { name: string }
  attrs?: Record<string, unknown>
}

type ActiveEditor = {
  doc?: {
    query?: DocumentQueryApi
    replace?: DocumentReplaceApi['replace']
  }
  state?: {
    doc: { descendants: (fn: (node: PmNode, pos: number) => boolean | void) => void }
  }
}

export function readPersistedSearchOptions(): EditorSearchOptions {
  if (typeof window === 'undefined') {
    return { matchCase: false, wholeWord: false, regex: false }
  }
  try {
    const raw = localStorage.getItem('wordy_editor_search_opts_v1')
    if (!raw) return { matchCase: false, wholeWord: false, regex: false }
    const parsed = JSON.parse(raw) as Partial<EditorSearchOptions>
    return {
      matchCase: !!parsed.matchCase,
      wholeWord: !!parsed.wholeWord,
      regex: !!parsed.regex,
    }
  } catch {
    return { matchCase: false, wholeWord: false, regex: false }
  }
}

export function persistSearchOptions(opts: EditorSearchOptions): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(
      'wordy_editor_search_opts_v1',
      JSON.stringify({
        matchCase: opts.matchCase,
        wholeWord: opts.wholeWord,
        regex: opts.regex,
      })
    )
  } catch {
    /* ignore */
  }
}

export function validateSearchRegex(pattern: string): string | null {
  if (!pattern.trim()) return null
  try {
    new RegExp(pattern)
    return null
  } catch {
    return 'Expresión regular inválida'
  }
}

function escapeRegexLiteral(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function buildSearchPattern(term: string, opts: EditorSearchOptions): {
  pattern: string
  mode: 'contains' | 'regex'
  caseSensitive: boolean
  regexError: string | null
} {
  const trimmed = term.trim()
  if (opts.regex) {
    return {
      pattern: trimmed,
      mode: 'regex',
      caseSensitive: opts.matchCase,
      regexError: validateSearchRegex(trimmed),
    }
  }
  let pattern = escapeRegexLiteral(trimmed)
  if (opts.wholeWord && trimmed) {
    pattern = `\\b${pattern}\\b`
    return { pattern, mode: 'regex', caseSensitive: opts.matchCase, regexError: validateSearchRegex(pattern) }
  }
  return {
    pattern: trimmed,
    mode: 'contains',
    caseSensitive: opts.matchCase,
    regexError: null,
  }
}

function getActiveEditor(inst: InstanceType<typeof SuperDoc> | null): ActiveEditor | null {
  return (inst?.activeEditor as ActiveEditor | null | undefined) ?? null
}

/** Mapea blockId → sectionId siguiendo h2 en orden del PM (alineado con tagSectionHeadingsInEditor). */
export function buildBlockToSectionMap(
  inst: InstanceType<typeof SuperDoc> | null,
  sections: ProjectSection[]
): Map<string, string> {
  const map = new Map<string, string>()
  const sectionIds = sections.map((s) => s.id)
  if (!sectionIds.length) return map

  const editor = getActiveEditor(inst)
  const doc = editor?.state?.doc
  if (!doc) return map

  let sectionIndex = 0
  doc.descendants((node) => {
    const name = node.type?.name ?? ''
    const level = Number(node.attrs?.level ?? 0)
    if (name === 'heading' && level === 2 && sectionIndex < sectionIds.length - 1) {
      sectionIndex += 1
    }
    const blockId = String(node.attrs?.id ?? node.attrs?.blockId ?? '').trim()
    if (blockId) {
      map.set(blockId, sectionIds[sectionIndex] ?? sectionIds[0]!)
    }
  })
  return map
}

function matchTextFromItem(item: QueryMatchItem): string {
  const hr = item.highlightRange
  const snippet = item.snippet ?? ''
  if (hr && typeof hr.start === 'number' && typeof hr.end === 'number') {
    return snippet.slice(hr.start, hr.end)
  }
  const block = item.blocks?.[0]
  return block?.text ?? snippet
}

export function discoverDocumentMatches(
  inst: InstanceType<typeof SuperDoc> | null,
  term: string,
  opts: EditorSearchOptions,
  sections: ProjectSection[]
): { matches: EditorSearchMatch[]; regexError: string | null } {
  const editor = getActiveEditor(inst)
  const query = editor?.doc?.query
  if (!query?.match || !term.trim()) {
    return { matches: [], regexError: null }
  }

  const built = buildSearchPattern(term, opts)
  if (built.regexError) {
    return { matches: [], regexError: built.regexError }
  }

  const blockSection = buildBlockToSectionMap(inst, sections)
  const collected: EditorSearchMatch[] = []
  let offset = 0
  let total = Infinity

  while (offset < total) {
    let page: QueryMatchOutput
    try {
      page = query.match({
        select: {
          type: 'text',
          pattern: built.pattern,
          mode: built.mode,
          caseSensitive: built.caseSensitive,
        },
        limit: PAGE_SIZE,
        offset,
      })
    } catch {
      break
    }

    total = page.total ?? page.items.length
    for (const item of page.items) {
      if (item.matchKind && item.matchKind !== 'text') continue
      const block = item.blocks?.[0]
      const ref = item.handle?.ref
      if (!block?.blockId || !ref) continue
      const text = matchTextFromItem(item)
      if (!text) continue
      collected.push({
        index: collected.length,
        text,
        ref,
        blockId: block.blockId,
        sectionId: blockSection.get(block.blockId) ?? null,
        scrollTarget: {
          kind: 'text',
          blockId: block.blockId,
          range: { start: block.range.start, end: block.range.end },
        },
      })
    }

    if (!page.items.length || page.items.length < PAGE_SIZE) break
    offset += PAGE_SIZE
  }

  return { matches: collected.map((m, i) => ({ ...m, index: i })), regexError: null }
}

export function replaceMatch(
  inst: InstanceType<typeof SuperDoc> | null,
  ref: string,
  text: string
): boolean {
  const editor = getActiveEditor(inst)
  const replace = editor?.doc?.replace
  if (!replace) return false
  try {
    const result = replace({ ref, text })
    return result?.success !== false
  } catch {
    return false
  }
}
