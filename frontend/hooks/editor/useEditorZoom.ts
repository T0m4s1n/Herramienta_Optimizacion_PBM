'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { PAPER_SIZES, type PaperSizeId } from '@/lib/editor/paperSizes'

const STORAGE_KEY = 'wordy_editor_zoom_v1'

function readStoredZoom(): number {
  if (typeof window === 'undefined') return 100
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const n = raw ? Number.parseInt(raw, 10) : 100
    if (Number.isFinite(n) && n >= 50 && n <= 200) return n
  } catch {
    /* ignore */
  }
  return 100
}

type UseEditorZoomOptions = {
  paperSize: PaperSizeId
  wideViewport: boolean
}

export function useEditorZoom({ paperSize, wideViewport }: UseEditorZoomOptions) {
  const [zoomPercent, setZoomPercent] = useState(readStoredZoom)
  const [fitToWidth, setFitToWidth] = useState(false)
  const zoomRef = useRef(zoomPercent)
  useEffect(() => {
    zoomRef.current = zoomPercent
  }, [zoomPercent])

  const persistZoom = useCallback((value: number) => {
    try {
      localStorage.setItem(STORAGE_KEY, String(value))
    } catch {
      /* ignore */
    }
  }, [])

  const setZoom = useCallback(
    (value: number) => {
      const clamped = Math.min(200, Math.max(50, Math.round(value / 10) * 10))
      setZoomPercent(clamped)
      setFitToWidth(false)
      persistZoom(clamped)
    },
    [persistZoom]
  )

  /**
   * Zoom changed inside SuperDoc (ribbon / View menu): adopt it as is — no rounding, so 75 % or
   * 125 % from the ribbon are kept — and leave fit-to-width mode.
   */
  const syncZoomFromEditor = useCallback(
    (value: number) => {
      if (!Number.isFinite(value)) return
      const clamped = Math.min(200, Math.max(50, Math.round(value)))
      // Our own setZoom on the instance echoes back here: ignore it so fit mode survives.
      if (clamped === zoomRef.current) return
      setZoomPercent(clamped)
      setFitToWidth(false)
      persistZoom(clamped)
    },
    [persistZoom]
  )

  const computeFitZoom = useCallback(() => {
    const scrollRoot = document.querySelector('[data-editor-scroll-root="true"]')
    if (!scrollRoot || !(scrollRoot instanceof HTMLElement)) return 100
    const pageWidth = PAPER_SIZES[paperSize].pageWidthPx
    const available = scrollRoot.clientWidth - (wideViewport ? 48 : 24)
    if (available <= 0 || pageWidth <= 0) return 100
    const raw = (available / pageWidth) * 100
    // Round DOWN so the zoomed page always fits (rounding up overflowed the canvas by a few px).
    return Math.min(200, Math.max(50, Math.floor(raw / 10) * 10))
  }, [paperSize, wideViewport])

  const toggleFit = useCallback(() => {
    setFitToWidth((prev) => {
      if (prev) {
        const stored = readStoredZoom()
        setZoomPercent(stored)
        return false
      }
      const fit = computeFitZoom()
      setZoomPercent(fit)
      return true
    })
  }, [computeFitZoom])

  useEffect(() => {
    if (!fitToWidth) return
    const onResize = () => setZoomPercent(computeFitZoom())
    window.addEventListener('resize', onResize)
    onResize()
    return () => window.removeEventListener('resize', onResize)
  }, [fitToWidth, computeFitZoom])

  return {
    zoomPercent,
    fitToWidth,
    setZoom,
    syncZoomFromEditor,
    stepZoom: (delta: number) => setZoom(zoomPercent + delta),
    toggleFit,
  }
}
