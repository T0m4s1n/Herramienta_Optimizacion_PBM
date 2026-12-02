/**
 * SuperDoc search integration using the native Search extension commands:
 *   editor.commands.setSearchSession(query, options)
 *   editor.commands.nextSearchMatch / previousSearchMatch
 *   editor.commands.replaceSearchMatch / replaceAllSearchMatches
 *   editor.commands.clearSearchSession / goToSearchResult
 *
 * The Search extension stores results in editor.storage.Search.searchResults
 * and tracks the active index in editor.storage.Search.activeMatchIndex.
 */
import type { SuperDoc } from 'superdoc'

import type { EditorSearchMatch, EditorSearchOptions } from '@/lib/editor/editorSearchTypes'
import type { ProjectSection } from '@/lib/projectTypes'
import { isBriefSection } from '@/lib/projectBrief'

// ---------------------------------------------------------------------------
// Persistence helpers
// ---------------------------------------------------------------------------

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
      JSON.stringify({ matchCase: opts.matchCase, wholeWord: opts.wholeWord, regex: opts.regex })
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
    return 'Expresión regular no válida'
  }
}

// ---------------------------------------------------------------------------
// SuperDoc editor access
// ---------------------------------------------------------------------------

type TipTapEditor = {
  commands: Record<string, (...args: unknown[]) => unknown>
  storage?: Record<string, unknown>
  state?: {
    selection?: { from: number }
    doc: {
      descendants: (fn: (node: PmNode, pos: number) => boolean | void) => void
    }
  }
}

type PmNode = {
  type: { name: string }
  attrs?: Record<string, unknown>
  textContent?: string
}

type SuperDocSearchMatch = {
  from: number
  to: number
  text: string
  id: string
  ranges: Array<{ from: number; to: number }>
  trackerIds: string[]
}

function getEditor(inst: InstanceType<typeof SuperDoc> | null): TipTapEditor | null {
  if (!inst) return null
  return (inst.activeEditor as TipTapEditor | null | undefined) ?? null
}

// ---------------------------------------------------------------------------
// Query building
// ---------------------------------------------------------------------------

/**
 * Returns the query to pass to setSearchSession plus metadata.
 * For plain text: returns the string (ignoreDiacritics enabled for accent-insensitive).
 * For wholeWord: returns a RegExp so SuperDoc matches whole words.
 * For regex: returns a RegExp object built from the user pattern.
 */
function buildQuery(
  term: string,
  opts: EditorSearchOptions
): { query: string | RegExp; caseSensitive: boolean; ignoreDiacritics: boolean; regexError: string | null } {
  const trimmed = term.trim()

  if (opts.regex) {
    const err = validateSearchRegex(trimmed)
    if (err) return { query: trimmed, caseSensitive: !opts.matchCase, ignoreDiacritics: false, regexError: err }
    const flags = opts.matchCase ? 'g' : 'gi'
    return { query: new RegExp(trimmed, flags), caseSensitive: opts.matchCase, ignoreDiacritics: false, regexError: null }
  }

  if (opts.wholeWord && trimmed) {
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const pattern = `\\b${escaped}\\b`
    const err = validateSearchRegex(pattern)
    if (err) return { query: trimmed, caseSensitive: opts.matchCase, ignoreDiacritics: false, regexError: err }
    const flags = opts.matchCase ? 'g' : 'gi'
    return { query: new RegExp(pattern, flags), caseSensitive: opts.matchCase, ignoreDiacritics: false, regexError: null }
  }

  return {
    query: trimmed,
    caseSensitive: opts.matchCase,
    ignoreDiacritics: !opts.matchCase,
    regexError: null,
  }
}

// ---------------------------------------------------------------------------
// Section boundary mapping
// ---------------------------------------------------------------------------

/**
 * Traverses the ProseMirror document to find h2 heading positions.
 * Returns a sorted list of { boundary, sectionId } pairs used to map
 * a match's `from` position to the section it belongs to.
 */
function buildSectionBoundaries(
  editor: TipTapEditor | null,
  sections: ProjectSection[]
): Array<{ boundary: number; sectionId: string }> {
  const sectionIds = sections.map((s) => s.id)
  if (!sectionIds.length) return []

  const doc = editor?.state?.doc
  if (!doc) return []

  // SuperDoc renders section titles as `paragraph` nodes with a HeadingN style (not `heading` nodes),
  // so the old `heading`-only check never matched and every hit landed in the first section.
  // Match each top-level heading to its section by title instead of by position.
  const norm = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase()
  const byTitle = new Map(sections.map((s) => [norm(s.title), s.id]))

  // Text before the first title (cover) belongs to the first real section, never to the hidden brief.
  const boundaries: Array<{ boundary: number; sectionId: string }> = [
    { boundary: 0, sectionId: sections.find((s) => !isBriefSection(s))?.id ?? sectionIds[0]! },
  ]

  let sectionIndex = 0
  doc.descendants((node, pos) => {
    const name = node.type?.name ?? ''
    const level = Number(node.attrs?.level ?? 0)
    if (name === 'heading' && level === 2 && sectionIndex < sectionIds.length - 1) {
      sectionIndex += 1
      boundaries.push({ boundary: pos, sectionId: sectionIds[sectionIndex]! })
      return
    }
    if (name === 'paragraph') {
      const pPr = (node.attrs?.paragraphProperties ?? {}) as { styleId?: unknown }
      if (/^heading[12]$/i.test(String(pPr.styleId ?? ''))) {
        const id = byTitle.get(norm(node.textContent ?? ''))
        if (id) boundaries.push({ boundary: pos, sectionId: id })
      }
      return false
    }
  })

  return boundaries
}

function sectionIdForPosition(
  from: number,
  boundaries: Array<{ boundary: number; sectionId: string }>
): string | null {
  if (!boundaries.length) return null
  let result = boundaries[0]!.sectionId
  for (const b of boundaries) {
    if (b.boundary <= from) result = b.sectionId
    else break
  }
  return result
}

/** Section that contains the editor's cursor (null when the editor isn't ready). */
export function sectionIdAtCursor(
  inst: InstanceType<typeof SuperDoc> | null,
  sections: ProjectSection[]
): string | null {
  const editor = getEditor(inst)
  const from = editor?.state?.selection?.from
  if (typeof from !== 'number') return null
  return sectionIdForPosition(from, buildSectionBoundaries(editor, sections))
}

// ---------------------------------------------------------------------------
// Core search — run setSearchSession
// ---------------------------------------------------------------------------

export function discoverDocumentMatches(
  inst: InstanceType<typeof SuperDoc> | null,
  term: string,
  opts: EditorSearchOptions,
  sections: ProjectSection[]
): { matches: EditorSearchMatch[]; regexError: string | null } {
  const editor = getEditor(inst)
  if (!editor || !term.trim()) {
    return { matches: [], regexError: null }
  }

  const { query, caseSensitive, ignoreDiacritics, regexError } = buildQuery(term, opts)
  if (regexError) return { matches: [], regexError }

  let rawMatches: SuperDocSearchMatch[]
  try {
    const result = editor.commands.setSearchSession(query, {
      caseSensitive,
      ignoreDiacritics,
      highlight: true,
    }) as { matches: SuperDocSearchMatch[]; activeMatchIndex: number } | null
    rawMatches = result?.matches ?? []
  } catch {
    return { matches: [], regexError: null }
  }

  const boundaries = buildSectionBoundaries(editor, sections)

  const editorMatches: EditorSearchMatch[] = rawMatches.map((m, i) => ({
    index: i,
    text: m.text,
    ref: m.id,
    blockId: m.id,
    sectionId: sectionIdForPosition(m.from, boundaries),
    scrollTarget: {
      kind: 'text' as const,
      blockId: m.id,
      range: { start: m.from, end: m.to },
    },
  }))

  return { matches: editorMatches, regexError: null }
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

/** Advance to next match. Returns new activeMatchIndex or -1. */
export function superdocNextMatch(inst: InstanceType<typeof SuperDoc> | null): number {
  const editor = getEditor(inst)
  if (!editor) return -1
  try {
    const result = editor.commands.nextSearchMatch() as { activeMatchIndex: number } | null
    return result?.activeMatchIndex ?? -1
  } catch {
    return -1
  }
}

/** Go back to previous match. Returns new activeMatchIndex or -1. */
export function superdocPrevMatch(inst: InstanceType<typeof SuperDoc> | null): number {
  const editor = getEditor(inst)
  if (!editor) return -1
  try {
    const result = editor.commands.previousSearchMatch() as { activeMatchIndex: number } | null
    return result?.activeMatchIndex ?? -1
  } catch {
    return -1
  }
}

/** Scroll to a specific match by its storage index. */
export function superdocGoToMatchIndex(
  inst: InstanceType<typeof SuperDoc> | null,
  index: number
): number {
  const editor = getEditor(inst)
  if (!editor) return -1
  try {
    const storage = editor.storage as { Search?: { searchResults?: SuperDocSearchMatch[]; activeMatchIndex?: number } } | undefined
    const results = storage?.Search?.searchResults ?? []
    const match = results[index]
    if (!match) return -1
    if (storage?.Search) storage.Search.activeMatchIndex = index
    editor.commands.goToSearchResult(match)
    return index
  } catch {
    return -1
  }
}

// ---------------------------------------------------------------------------
// Replace
// ---------------------------------------------------------------------------

/** Replace the currently active match. Refreshes search and returns new match list. */
export function superdocReplaceMatch(
  inst: InstanceType<typeof SuperDoc> | null,
  replaceTerm: string
): { matches: EditorSearchMatch[]; activeMatchIndex: number } | null {
  const editor = getEditor(inst)
  if (!editor) return null
  try {
    const result = editor.commands.replaceSearchMatch(replaceTerm) as {
      matches: SuperDocSearchMatch[]
      activeMatchIndex: number
    } | null
    if (!result) return null
    return { matches: result.matches.map((m, i) => rawToEditorMatch(m, i)), activeMatchIndex: result.activeMatchIndex }
  } catch {
    return null
  }
}

/** Replace all matches. Returns replaced count. */
export function superdocReplaceAll(
  inst: InstanceType<typeof SuperDoc> | null,
  replaceTerm: string
): number {
  const editor = getEditor(inst)
  if (!editor) return 0
  try {
    const result = editor.commands.replaceAllSearchMatches(replaceTerm) as { replacedCount?: number } | null
    return result?.replacedCount ?? 0
  } catch {
    return 0
  }
}

// ---------------------------------------------------------------------------
// Clear
// ---------------------------------------------------------------------------

export function superdocClearSearch(inst: InstanceType<typeof SuperDoc> | null): void {
  const editor = getEditor(inst)
  if (!editor) return
  try {
    editor.commands.clearSearchSession()
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function rawToEditorMatch(m: SuperDocSearchMatch, i: number): EditorSearchMatch {
  return {
    index: i,
    text: m.text,
    ref: m.id,
    blockId: m.id,
    sectionId: null,
    scrollTarget: { kind: 'text' as const, blockId: m.id, range: { start: m.from, end: m.to } },
  }
}
