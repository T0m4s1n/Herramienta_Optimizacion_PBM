'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useSuperDocUI } from 'superdoc/ui/react'

import type { SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'
import { applySearchHighlights, clearSearchHighlights } from '@/lib/editor/editorSearchHighlight'
import type {
  EditorSearchMatch,
  EditorSearchOptions,
  MatchesBySection,
} from '@/lib/editor/editorSearchTypes'
import {
  discoverDocumentMatches,
  persistSearchOptions,
  readPersistedSearchOptions,
  replaceMatch,
} from '@/lib/editor/superdocSearch'
import type { ProjectSection } from '@/lib/projectTypes'

const DEBOUNCE_MS = 200

function groupMatchesBySection(
  matches: EditorSearchMatch[],
  sections: ProjectSection[]
): MatchesBySection[] {
  const titleById = new Map(sections.map((s) => [s.id, s.title?.trim() || 'Sin título']))
  const buckets = new Map<string, MatchesBySection>()

  for (const m of matches) {
    if (!m.sectionId) continue
    const existing = buckets.get(m.sectionId)
    if (existing) {
      existing.count += 1
      continue
    }
    buckets.set(m.sectionId, {
      sectionId: m.sectionId,
      title: titleById.get(m.sectionId) ?? 'Apartado',
      count: 1,
      firstMatchIndex: m.index,
    })
  }

  return [...buckets.values()].sort((a, b) => a.firstMatchIndex - b.firstMatchIndex)
}

export function useEditorSearch(
  superRef: RefObject<SuperDocWorkspaceHandle | null>,
  sections: ProjectSection[]
) {
  const ui = useSuperDocUI()
  const [term, setTerm] = useState('')
  const [replaceTerm, setReplaceTerm] = useState('')
  const [options, setOptionsState] = useState<EditorSearchOptions>(() => readPersistedSearchOptions())
  const [matches, setMatches] = useState<EditorSearchMatch[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [regexError, setRegexError] = useState<string | null>(null)
  const [isSearching, setIsSearching] = useState(false)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sectionsRef = useRef(sections)

  useEffect(() => {
    sectionsRef.current = sections
  }, [sections])

  const setOptions = useCallback((patch: Partial<EditorSearchOptions>) => {
    setOptionsState((prev) => {
      const next = { ...prev, ...patch }
      persistSearchOptions(next)
      return next
    })
  }, [])

  const scrollToMatch = useCallback(
    (match: EditorSearchMatch | undefined) => {
      if (!match) return
      const viewport = ui?.viewport as
        | { scrollIntoView?: (input: {
            target: EditorSearchMatch['scrollTarget']
            behavior?: 'auto' | 'smooth'
            block?: 'start' | 'center' | 'end' | 'nearest'
          }) => { success?: boolean } }
        | undefined
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (viewport?.scrollIntoView) {
        viewport.scrollIntoView({
          target: match.scrollTarget,
          behavior: reduced ? 'auto' : 'smooth',
          block: 'center',
        })
      }
    },
    [ui]
  )

  const runSearch = useCallback(() => {
    const inst = superRef.current?.getInstance() ?? null
    const trimmed = term.trim()
    if (!trimmed) {
      setMatches([])
      setCurrentIndex(0)
      setRegexError(null)
      clearSearchHighlights()
      return
    }

    setIsSearching(true)
    const { matches: found, regexError: err } = discoverDocumentMatches(
      inst,
      trimmed,
      options,
      sectionsRef.current
    )
    setRegexError(err)
    setMatches(found)
    setCurrentIndex(found.length ? 0 : 0)
    setIsSearching(false)

    if (found.length) {
      applySearchHighlights(found, 0)
      scrollToMatch(found[0])
    } else {
      clearSearchHighlights()
    }
  }, [superRef, term, options, scrollToMatch])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null
      runSearch()
    }, DEBOUNCE_MS)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [term, options, runSearch, sections.length])

  const totalMatches = matches.length

  const matchesBySection = useMemo(
    () => groupMatchesBySection(matches, sections),
    [matches, sections]
  )

  const goToIndex = useCallback(
    (index: number) => {
      if (!totalMatches) return
      const wrapped = ((index % totalMatches) + totalMatches) % totalMatches
      setCurrentIndex(wrapped)
      applySearchHighlights(matches, wrapped)
      scrollToMatch(matches[wrapped])
    },
    [matches, totalMatches, scrollToMatch]
  )

  const next = useCallback(() => goToIndex(currentIndex + 1), [goToIndex, currentIndex])
  const prev = useCallback(() => goToIndex(currentIndex - 1), [goToIndex, currentIndex])

  const clear = useCallback(() => {
    setTerm('')
    setReplaceTerm('')
    setMatches([])
    setCurrentIndex(0)
    setRegexError(null)
    clearSearchHighlights()
  }, [])

  const replace = useCallback(() => {
    const inst = superRef.current?.getInstance() ?? null
    const match = matches[currentIndex]
    if (!match) return false
    const ok = replaceMatch(inst, match.ref, replaceTerm)
    if (ok) runSearch()
    return ok
  }, [superRef, matches, currentIndex, replaceTerm, runSearch])

  const replaceAll = useCallback(() => {
    const inst = superRef.current?.getInstance() ?? null
    if (!inst || !matches.length) return 0
    if (matches.length > 20) {
      const ok = window.confirm(
        `Vas a reemplazar ${matches.length} coincidencias. ¿Confirmar?`
      )
      if (!ok) return 0
    }
    let done = 0
    for (let i = matches.length - 1; i >= 0; i--) {
      const m = matches[i]!
      if (replaceMatch(inst, m.ref, replaceTerm)) done += 1
    }
    runSearch()
    return done
  }, [superRef, matches, replaceTerm, runSearch])

  const jumpToSection = useCallback(
    (sectionId: string) => {
      const row = matchesBySection.find((s) => s.sectionId === sectionId)
      if (row) goToIndex(row.firstMatchIndex)
    },
    [matchesBySection, goToIndex]
  )

  useEffect(() => () => clearSearchHighlights(), [])

  return {
    term,
    setTerm,
    options,
    setOptions,
    replaceTerm,
    setReplaceTerm,
    currentIndex,
    totalMatches,
    matchesBySection,
    regexError,
    isSearching,
    next,
    prev,
    replace,
    replaceAll,
    clear,
    jumpToSection,
    refresh: runSearch,
  }
}
