'use client'

import { useEffect, useRef } from 'react'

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

export function EditorSuperDocKeyboardShortcuts() {
  const ui = useSuperDocUI()
  const doc = useSuperDocDocument()
  const toolbar = useSuperDocToolbar()
  const toolbarRef = useRef(toolbar)

  /** Toolbar snapshot puede cambiar con la selección; el listener lee siempre la última versión. */
  useEffect(() => {
    toolbarRef.current = toolbar
  }, [toolbar])

  useEffect(() => {
    if (!doc.ready || !ui) return

    const onKeyDown = (e: KeyboardEvent): void => {
      if (!isSuperDocDocumentFocus(document.activeElement)) return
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
  }, [doc.ready, ui])

  return null
}
