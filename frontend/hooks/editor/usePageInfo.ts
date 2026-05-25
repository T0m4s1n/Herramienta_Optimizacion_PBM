'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  measureCurrentPageFromScroll,
  readCurrentPageFromLayout,
  readDocumentTotals,
} from '@/lib/editor/superdocDocumentStats'
import type { PaperSizeId } from '@/lib/editor/paperSizes'
import type { ProjectSection } from '@/lib/projectTypes'
import type { SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'

const WORDS_DEBOUNCE_MS = 2200
const PAGE_LAYOUT_THROTTLE_MS = 400

type UsePageInfoOptions = {
  superRef: React.RefObject<SuperDocWorkspaceHandle | null>
  paperSize: PaperSizeId
  editorSessionKey: number
  sections: ProjectSection[]
}

function totalsEqual(a: { wordCount: number; totalPages: number }, b: typeof a): boolean {
  return a.wordCount === b.wordCount && a.totalPages === b.totalPages
}

export function usePageInfo({ superRef, paperSize, editorSessionKey, sections }: UsePageInfoOptions) {
  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [wordCount, setWordCount] = useState(0)

  const sectionsRef = useRef(sections)
  const paperSizeRef = useRef(paperSize)
  const totalsRef = useRef({ wordCount: 0, totalPages: 1 })
  const wordsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const layoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  sectionsRef.current = sections
  paperSizeRef.current = paperSize

  const applyTotals = useCallback((next: { wordCount: number; totalPages: number }) => {
    totalsRef.current = next
    setWordCount((w) => (w === next.wordCount ? w : next.wordCount))
    setTotalPages((t) => (t === next.totalPages ? t : next.totalPages))
  }, [])

  const refreshTotals = useCallback(() => {
    const inst = superRef.current?.getInstance()
    const next = readDocumentTotals(inst, sectionsRef.current)
    if (!totalsEqual(next, totalsRef.current)) applyTotals(next)
    return next
  }, [superRef, applyTotals])

  const updateCurrentPage = useCallback((total: number) => {
    const inst = superRef.current?.getInstance()
    const fromLayout = readCurrentPageFromLayout(inst, total)
    const page =
      fromLayout != null
        ? fromLayout
        : measureCurrentPageFromScroll(paperSizeRef.current, total)
    setCurrentPage((p) => (p === page ? p : page))
  }, [superRef])

  const scheduleTotalsRefresh = useCallback(() => {
    if (wordsTimerRef.current) clearTimeout(wordsTimerRef.current)
    wordsTimerRef.current = setTimeout(() => {
      wordsTimerRef.current = null
      const next = refreshTotals()
      updateCurrentPage(next.totalPages)
    }, WORDS_DEBOUNCE_MS)
  }, [refreshTotals, updateCurrentPage])

  const refreshPageInfo = useCallback(() => {
    const next = refreshTotals()
    updateCurrentPage(next.totalPages)
  }, [refreshTotals, updateCurrentPage])

  useEffect(() => {
    refreshPageInfo()
    return () => {
      if (wordsTimerRef.current) clearTimeout(wordsTimerRef.current)
      if (layoutTimerRef.current) clearTimeout(layoutTimerRef.current)
    }
  }, [editorSessionKey, refreshPageInfo])

  useEffect(() => {
    const inst = superRef.current?.getInstance()
    const editor = inst?.activeEditor as {
      on?: (event: string, handler: () => void) => void
      off?: (event: string, handler: () => void) => void
    } | null

    const onPagination = () => {
      const next = refreshTotals()
      updateCurrentPage(next.totalPages)
    }
    editor?.on?.('paginationUpdate', onPagination)

    return () => {
      editor?.off?.('paginationUpdate', onPagination)
    }
  }, [editorSessionKey, refreshTotals, updateCurrentPage, superRef])

  useEffect(() => {
    const scrollRoot = document.querySelector('[data-editor-scroll-root="true"]')
    if (!scrollRoot) return

    let raf = 0
    const onScroll = () => {
      if (raf) cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        raf = 0
        updateCurrentPage(totalsRef.current.totalPages)
      })
    }
    scrollRoot.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scrollRoot.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [editorSessionKey, updateCurrentPage])

  useEffect(() => {
    const id = window.setInterval(() => {
      if (wordsTimerRef.current) return
      refreshTotals()
    }, 12_000)
    return () => window.clearInterval(id)
  }, [refreshTotals, editorSessionKey])

  useEffect(() => {
    const inst = superRef.current?.getInstance()
    const editor = inst?.activeEditor as {
      on?: (event: string, handler: () => void) => void
      off?: (event: string, handler: () => void) => void
    } | null

    const onLayout = () => {
      if (layoutTimerRef.current) return
      layoutTimerRef.current = setTimeout(() => {
        layoutTimerRef.current = null
        updateCurrentPage(totalsRef.current.totalPages)
      }, PAGE_LAYOUT_THROTTLE_MS)
    }
    editor?.on?.('paginationUpdate', onLayout)

    return () => {
      editor?.off?.('paginationUpdate', onLayout)
      if (layoutTimerRef.current) clearTimeout(layoutTimerRef.current)
    }
  }, [editorSessionKey, updateCurrentPage, superRef])

  return {
    currentPage,
    totalPages,
    wordCount,
    refreshPageInfo,
    scheduleTotalsRefresh,
  }
}
