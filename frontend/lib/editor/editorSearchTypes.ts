/** Opciones y resultados del panel Buscar del editor. */

export type EditorSearchOptions = {
  matchCase: boolean
  wholeWord: boolean
  regex: boolean
}

export const EDITOR_SEARCH_OPTS_KEY = 'wordy_editor_search_opts_v1'

export const DEFAULT_EDITOR_SEARCH_OPTIONS: EditorSearchOptions = {
  matchCase: false,
  wholeWord: false,
  regex: false,
}

export type EditorSearchMatch = {
  index: number
  /** Texto coincidente (subcadena resaltada). */
  text: string
  ref: string
  blockId: string
  sectionId: string | null
  scrollTarget: {
    kind: 'text'
    blockId: string
    range: { start: number; end: number }
  }
}

export type MatchesBySection = {
  sectionId: string
  title: string
  count: number
  firstMatchIndex: number
}
