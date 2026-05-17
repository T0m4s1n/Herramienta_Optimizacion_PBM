'use client'

import { useEffect, useState } from 'react'

/** Coincide con el breakpoint del editor legacy (dock IA + rail compacto). */
export const EDITOR_WIDE_MIN_PX = 1100

export function useEditorViewportWide(): boolean {
  const [wide, setWide] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${EDITOR_WIDE_MIN_PX}px)`)
    const sync = () => setWide(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  return wide
}
