'use client'

import { useEffect, useState } from 'react'

export const CHAT_PANEL_ANIMATION_MS = 380

/** Transiciones entrada/salida estilo drawer (mounted + clase open). Desktop dock únicamente. */
export function useChatPanelAnimation(isWideViewport: boolean, isOpenLogical: boolean) {
  const [mounted, setMounted] = useState(Boolean(isWideViewport && isOpenLogical))
  const [isAnimatingIn, setIsAnimatingIn] = useState(Boolean(isWideViewport && isOpenLogical))

  useEffect(() => {
   if (!isWideViewport) {
    /** En viewport estrecha no animamos dock: sin DOM dedicado desde este hook */
    setMounted(false)
    setIsAnimatingIn(false)
    return
   }

   if (isOpenLogical) {
    setMounted(true)
    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
     raf2 = window.requestAnimationFrame(() => setIsAnimatingIn(true))
    })
    return () => {
     window.cancelAnimationFrame(raf1)
     if (raf2) window.cancelAnimationFrame(raf2)
    }
   }

   setIsAnimatingIn(false)
   const t = window.setTimeout(() => setMounted(false), CHAT_PANEL_ANIMATION_MS)
   return () => window.clearTimeout(t)
  }, [isWideViewport, isOpenLogical])

  return { mounted, isAnimatingIn }
 }
