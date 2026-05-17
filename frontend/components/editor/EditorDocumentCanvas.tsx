'use client'

import { motion } from 'framer-motion'
import type { ReactNode } from 'react'

import { WORD_TEMPLATE_CARDS } from '@/components/WordTemplatePicker'
import { PAPER_SIZES, type PaperSizeId } from '@/lib/editor/paperSizes'
import { cn } from '@/lib/utils'

type EditorDocumentCanvasProps = {
  templateId: string
  wideViewport: boolean
  children: ReactNode
  paperSize?: PaperSizeId
}

export function EditorDocumentCanvas({
  templateId,
  wideViewport,
  children,
  paperSize = 'carta',
}: EditorDocumentCanvasProps) {
  const tpl = WORD_TEMPLATE_CARDS.find((c) => c.id === templateId)
  const structurePreview = tpl?.structure ?? 'Estructura del documento'
  const page = PAPER_SIZES[paperSize]

  return (
    <motion.div
      className={cn(
        'editor-document-canvas-scroll flex min-h-0 flex-1 flex-col overflow-x-auto overscroll-y-contain bg-transparent [-webkit-overflow-scrolling:touch]',
        /** Un solo scroll: el contenido crece aquí y no dentro de SuperDoc (`contained={false}`). */
        wideViewport ? 'overflow-y-auto px-6 py-8 pb-20' : 'overflow-y-auto px-3 py-4 sm:px-6 sm:py-6',
        wideViewport && 'items-center',
        !wideViewport && 'items-start'
      )}
      data-editor-scroll-root="true"
    >
      <div
        className="flex min-h-0 shrink-0 flex-col items-start"
        style={{ width: `${page.pageWidthPx}px`, maxWidth: '100%' }}
      >
        <p className="mb-4 text-xs text-[#605E5C]">
          Plantilla del proyecto: <strong>{templateId}</strong> · {structurePreview.slice(0, 120)}
          {structurePreview.length > 120 ? '…' : ''}
        </p>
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
