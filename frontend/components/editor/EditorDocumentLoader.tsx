'use client'

import { Loader2 } from 'lucide-react'
import { motion } from 'framer-motion'

type EditorDocumentLoaderProps = {
  /** Shown under the spinner (Spanish UI). */
  message?: string
  /** Secondary line under the title. */
  detail?: string
  className?: string
}

/**
 * Full-viewport overlay while the editor workspace bootstraps (header, ribbon, canvas, status bar).
 * Hides layout flash and broken image placeholders during first paint.
 */
export function EditorDocumentLoader({
  message = 'Preparando documento…',
  detail = 'Aplicando formato e imágenes del proyecto',
  className,
}: EditorDocumentLoaderProps) {
  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-busy="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className={
        className ??
        'fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-[#f8fafc]/97 backdrop-blur-sm'
      }
    >
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-8 py-7 shadow-[0_20px_50px_-24px_rgba(24,90,189,0.35)]">
        <Loader2 className="h-9 w-9 animate-spin text-[#185ABD]" aria-hidden />
        <p className="text-sm font-semibold text-[#323130]">{message}</p>
        {detail ? (
          <p className="max-w-[260px] text-center text-xs text-[#605E5C]">{detail}</p>
        ) : null}
      </div>
    </motion.div>
  )
}
