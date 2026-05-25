'use client'

import { motion } from 'framer-motion'
import type { ReactNode } from 'react'

const ease = [0.4, 0, 0.2, 1] as const

type EditorSidePanelAnimateProps = {
  panelKey: string
  children: ReactNode
}

/** Entrada/salida al cambiar pestaña del panel lateral (análisis, búsqueda, recursos, historial). */
export function EditorSidePanelAnimate({ panelKey, children }: EditorSidePanelAnimateProps) {
  return (
    <motion.div
      key={panelKey}
      data-editor-side-panel-animate
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      initial={{ opacity: 0, x: -14 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -8 }}
      transition={{ duration: 0.32, ease }}
    >
      {children}
    </motion.div>
  )
}
