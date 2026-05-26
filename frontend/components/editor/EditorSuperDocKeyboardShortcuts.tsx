'use client'

import { useEffect, useRef } from 'react'

import { useEditorSearchCommands } from '@/lib/editor/EditorSearchContext'
import type { PublicToolbarItemId } from 'superdoc/headless-toolbar'
import { useSuperDocDocument, useSuperDocToolbar, useSuperDocUI } from 'superdoc/ui/react'

function isAccelDown(e: KeyboardEvent): boolean {
  return !!(e.ctrlKey || e.metaKey)
}

const KEY_CODE_LETTER: Record<string, string> = {
  KeyZ: 'z',
  KeyY: 'y',
  KeyB: 'b',
  KeyI: 'i',
  KeyU: 'u',
  KeyF: 'f',
  KeyH: 'h',
  KeyS: 's',
  KeyE: 'e',
}

function resolveLetter(e: KeyboardEvent): string | null {
  const code = typeof e.code === 'string' ? e.code : ''
  if (KEY_CODE_LETTER[code]) return KEY_CODE_LETTER[code]
  if (typeof e.key === 'string' && e.key.length === 1) {
    const ch = e.key.toLowerCase()
    if (/^[a-z]$/.test(ch)) return ch
  }
  return null
}

function isSuperDocDocumentFocus(active: Element | null): boolean {
  return !!active?.closest('.superdoc-editor-container')
}

function isSearchPanelInput(active: Element | null): boolean {
  return !!active?.closest('[data-editor-search-panel="true"]')
}

export function EditorSuperDocKeyboardShortcuts({
  onSave,
  onExportWord,
}: {
  onSave?: () => void
  onExportWord?: () => void
}) {
  const ui = useSuperDocUI()
  const doc = useSuperDocDocument()
  const toolbar = useSuperDocToolbar()
  const toolbarRef = useRef(toolbar)
  const searchCommands = useEditorSearchCommands()
  const onSaveRef = useRef(onSave)
  const onExportWordRef = useRef(onExportWord)
  useEffect(() => { onSaveRef.current = onSave }, [onSave])
  useEffect(() => { onExportWordRef.current = onExportWord }, [onExportWord])

  useEffect(() => {
    toolbarRef.current = toolbar
  }, [toolbar])

  useEffect(() => {
    if (!doc.ready || !ui) return

    const onKeyDown = (e: KeyboardEvent): void => {
      const active = document.activeElement
      const inEditor = isSuperDocDocumentFocus(active)
      const inSearchPanel = isSearchPanelInput(active)

      if (e.key === 'Escape' && !inSearchPanel && searchCommands) {
        searchCommands.closeSearch()
      }

      if (isAccelDown(e) && !e.altKey && !e.repeat) {
        const letter = resolveLetter(e)
        if (letter === 'f' && inEditor) {
          e.preventDefault()
          e.stopPropagation()
          searchCommands?.openSearch({ focusInput: true })
          return
        }
        if (letter === 'h' && inEditor) {
          e.preventDefault()
          e.stopPropagation()
          searchCommands?.openSearch({ showReplace: true, focusInput: true })
          return
        }
        if (letter === 's') {
          e.preventDefault()
          e.stopPropagation()
          onSaveRef.current?.()
          return
        }
        if (letter === 'e' && e.shiftKey) {
          e.preventDefault()
          e.stopPropagation()
          onExportWordRef.current?.()
          return
        }
      }

      if (!inEditor) return
      if (!isAccelDown(e) || e.altKey || e.repeat) return

      const cmds = toolbarRef.current.commands ?? {}
      const snapshotCmds = cmds as Partial<
        Record<PublicToolbarItemId, { disabled?: boolean; active?: boolean; value?: unknown }>
      >

      const tryExec = (id: PublicToolbarItemId): boolean => {
        if (snapshotCmds[id]?.disabled) return false
        return ui.toolbar.execute(id as never)
      }

      const letter = resolveLetter(e)
      if (!letter) return

      if (letter === 'z' && !e.shiftKey && tryExec('undo')) {
        e.preventDefault()
        e.stopPropagation()
        return
      }

      const redoChord = letter === 'y' || (letter === 'z' && e.shiftKey)
      if (redoChord && tryExec('redo')) {
        e.preventDefault()
        e.stopPropagation()
        return
      }

      if (letter === 'b' && tryExec('bold')) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (letter === 'i' && tryExec('italic')) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (letter === 'u' && tryExec('underline')) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [doc.ready, ui, searchCommands])

  return null
}
