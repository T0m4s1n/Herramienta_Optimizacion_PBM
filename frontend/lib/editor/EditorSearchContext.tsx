'use client'

import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from 'react'

export type EditorSearchOpenOptions = {
  showReplace?: boolean
  focusInput?: boolean
}

type EditorSearchCommands = {
  openSearch: (opts?: EditorSearchOpenOptions) => void
  closeSearch: () => void
  registerFocusInput: (fn: (() => void) | null) => void
}

const EditorSearchContext = createContext<EditorSearchCommands | null>(null)

export function EditorSearchCommandsProvider({
  children,
  onOpenSearch,
  onCloseSearch,
}: {
  children: ReactNode
  onOpenSearch: (opts?: EditorSearchOpenOptions) => void
  onCloseSearch: () => void
}) {
  const focusRef = useRef<(() => void) | null>(null)

  const registerFocusInput = useCallback((fn: (() => void) | null) => {
    focusRef.current = fn
  }, [])

  const openSearch = useCallback(
    (opts?: EditorSearchOpenOptions) => {
      onOpenSearch(opts)
      if (opts?.focusInput !== false) {
        window.setTimeout(() => focusRef.current?.(), 80)
      }
    },
    [onOpenSearch]
  )

  const closeSearch = useCallback(() => {
    onCloseSearch()
  }, [onCloseSearch])

  const value = useMemo(
    () => ({ openSearch, closeSearch, registerFocusInput }),
    [openSearch, closeSearch, registerFocusInput]
  )

  return <EditorSearchContext.Provider value={value}>{children}</EditorSearchContext.Provider>
}

export function useEditorSearchCommands(): EditorSearchCommands | null {
  return useContext(EditorSearchContext)
}
