'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'

import type { SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'
import type {
  EditorSearchMatch,
  EditorSearchOptions,
  MatchesBySection,
} from '@/lib/editor/editorSearchTypes'
import {
  discoverDocumentMatches,
  persistSearchOptions,
  readPersistedSearchOptions,
  superdocClearSearch,
  superdocGoToMatchIndex,
  superdocNextMatch,
  superdocPrevMatch,
  superdocReplaceAll,
  superdocReplaceMatch,
} from '@/lib/editor/superdocSearch'
import type { ProjectSection } from '@/lib/projectTypes'

const DEBOUNCE_MS = 300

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
  const [term, setTerm] = useState('')
  const [replaceTerm, setReplaceTerm] = useState('')
  const [options, setOptionsState] = useState<EditorSearchOptions>(() => readPersistedSearchOptions())
  const [matches, setMatches] = useState<EditorSearchMatch[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [regexError, setRegexError] = useState<string | null>(null)
  const [isSearching, setIsSearching] = useState(false)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const genRef = useRef(0)
  const sectionsRef = useRef(sections)
  useEffect(() => { sectionsRef.current = sections }, [sections])

  const setOptions = useCallback((patch: Partial<EditorSearchOptions>) => {
    setOptionsState((prev) => {
      const next = { ...prev, ...patch }
      persistSearchOptions(next)
      return next
    })
  }, [])

  const runSearch = useCallback(() => {
    const trimmed = term.trim()
    if (!trimmed) {
      const inst = superRef.current?.getInstance() ?? null
      superdocClearSearch(inst)
      setMatches([])
      setCurrentIndex(0)
      setRegexError(null)
      setIsSearching(false)
      return
    }

    const gen = ++genRef.current
    setIsSearching(true)

    requestAnimationFrame(() => {
      if (gen !== genRef.current) return

      const inst = superRef.current?.getInstance() ?? null
      const { matches: found, regexError: err } = discoverDocumentMatches(
        inst,
        trimmed,
        options,
        sectionsRef.current
      )

      if (gen !== genRef.current) return

      setRegexError(err)
      setMatches(found)
      setCurrentIndex(0)
      setIsSearching(false)
    })
  }, [superRef, term, options])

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

  const next = useCallback(() => {
    if (!totalMatches) return
    const inst = superRef.current?.getInstance() ?? null
    const newIdx = superdocNextMatch(inst)
    if (newIdx >= 0) setCurrentIndex(newIdx)
    else setCurrentIndex((prev) => ((prev + 1) % totalMatches))
  }, [superRef, totalMatches])

  const prev = useCallback(() => {
    if (!totalMatches) return
    const inst = superRef.current?.getInstance() ?? null
    const newIdx = superdocPrevMatch(inst)
    if (newIdx >= 0) setCurrentIndex(newIdx)
    else setCurrentIndex((prev) => ((prev - 1 + totalMatches) % totalMatches))
  }, [superRef, totalMatches])

  const jumpToSection = useCallback(
    (sectionId: string) => {
      const row = matchesBySection.find((s) => s.sectionId === sectionId)
      if (!row) return
      const inst = superRef.current?.getInstance() ?? null
      const newIdx = superdocGoToMatchIndex(inst, row.firstMatchIndex)
      setCurrentIndex(newIdx >= 0 ? newIdx : row.firstMatchIndex)
    },
    [superRef, matchesBySection]
  )

  const clear = useCallback(() => {
    genRef.current++
    const inst = superRef.current?.getInstance() ?? null
    superdocClearSearch(inst)
    setTerm('')
    setReplaceTerm('')
    setMatches([])
    setCurrentIndex(0)
    setRegexError(null)
    setIsSearching(false)
  }, [superRef])

  const replace = useCallback(() => {
    const inst = superRef.current?.getInstance() ?? null
    const result = superdocReplaceMatch(inst, replaceTerm)
    if (!result) return false
    setMatches(result.matches)
    setCurrentIndex(Math.max(0, result.activeMatchIndex))
    return true
  }, [superRef, replaceTerm])

  const replaceAll = useCallback(() => {
    const inst = superRef.current?.getInstance() ?? null
    if (!matches.length) return 0
    if (matches.length > 20) {
      const ok = window.confirm(`Vas a reemplazar ${matches.length} coincidencias. ¿Confirmar?`)
      if (!ok) return 0
    }
    const count = superdocReplaceAll(inst, replaceTerm)
    // After replacing all, re-run search to sync state
    requestAnimationFrame(() => runSearch())
    return count
  }, [superRef, matches.length, replaceTerm, runSearch])

  useEffect(() => () => {
    genRef.current++
    const inst = superRef.current?.getInstance() ?? null
    superdocClearSearch(inst)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
