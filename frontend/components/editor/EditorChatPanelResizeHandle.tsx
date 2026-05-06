'use client'

import { useCallback } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

import { cn } from '@/lib/utils'

const STORAGE_KEY = 'wordy-editor-chat-panel-width'

export function clampChatPanelWidth(px: number): number {
  return Math.min(600, Math.max(320, Math.round(px)))
}

export function readStoredChatPanelWidth(fallback = 460): number {
  if (typeof window === 'undefined') return fallback
  const raw = parseInt(localStorage.getItem(STORAGE_KEY) ?? '', 10)
  if (Number.isNaN(raw)) return fallback
  return clampChatPanelWidth(raw)
}

export function persistChatPanelWidth(px: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(clampChatPanelWidth(px)))
  } catch {
    /* ignore */
  }
}

export function EditorChatPanelResizeHandle(props: {
  onWidthChange: (next: number) => void
  currentWidth: number
  className?: string
}) {
  const onPointerDown = useCallback(
   (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    const startX = event.clientX
    const startW = props.currentWidth
    let last = startW
    const onMove = (e: PointerEvent) => {
     const dx = e.clientX - startX
     last = clampChatPanelWidth(startW + dx)
     props.onWidthChange(last)
    }
    const onUp = (e: PointerEvent) => {
     handle.releasePointerCapture(e.pointerId)
     document.removeEventListener('pointermove', onMove)
     document.removeEventListener('pointerup', onUp)
     persistChatPanelWidth(last)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
   },
   [props]
  )

  return (
   <div
    role="separator"
    aria-orientation="vertical"
    aria-label="Redimensionar panel de chat"
    onPointerDown={onPointerDown}
    className={cn(
     'hidden w-[5px] shrink-0 cursor-col-resize bg-transparent hover:bg-[#185ABD]/25 active:bg-[#185ABD]/40 min-[1100px]:block',
     props.className
    )}
   />
  )

}
