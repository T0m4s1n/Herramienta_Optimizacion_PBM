'use client'

import { motion } from 'framer-motion'
import type { ReactNode } from 'react'

import { PAPER_SIZES, type PaperSizeId } from '@/lib/editor/paperSizes'
import { cn } from '@/lib/utils'

type EditorDocumentCanvasProps = {
  wideViewport: boolean
  children: ReactNode
  paperSize?: PaperSizeId
}

export function EditorDocumentCanvas({
  wideViewport,
  children,
  paperSize = 'carta',
}: EditorDocumentCanvasProps) {
  const page = PAPER_SIZES[paperSize]

  return (
    <motion.div
      className={cn(
        'editor-document-canvas-scroll flex min-h-0 flex-1 flex-col overflow-x-auto overscroll-y-contain bg-transparent [-webkit-overflow-scrolling:touch]',
        wideViewport ? 'overflow-y-auto px-6 py-8 pb-6' : 'overflow-y-auto px-3 py-4 sm:px-6 sm:py-6',
        wideViewport && 'items-center',
        !wideViewport && 'items-start'
      )}
      data-editor-scroll-root="true"
    >
      <div
        className="flex min-h-0 shrink-0 flex-col items-start"
        style={{ width: `${page.pageWidthPx}px`, maxWidth: '100%' }}
      >
        <motion.div
          className="editor-superdoc-page relative flex shrink-0 flex-col overflow-visible rounded-none border-0 bg-transparent shadow-none"
          style={{
            width: `${page.pageWidthPx}px`,
            minHeight: `${page.pageHeightPx}px`,
            maxWidth: '100%',
          }}
        >
          <div className="editor-superdoc-editor-host relative min-w-0 bg-transparent">
            {children}
          </div>
        </motion.div>
      </div>
    </motion.div>
  )
}
