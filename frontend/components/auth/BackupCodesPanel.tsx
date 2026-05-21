'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { Copy, Download, Check, CheckCircle2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface BackupCodesPanelProps {
  codes: string[]
  onConfirmed: () => void
}

export default function BackupCodesPanel({ codes, onConfirmed }: BackupCodesPanelProps) {
  const [copied, setCopied] = useState(false)

  const codesText = codes.join('\n')

  const handleCopy = async () => {
    await navigator.clipboard.writeText(codesText)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownload = () => {
    const blob = new Blob([codesText], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'wordy-backup-codes.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.35, ease: [0.25, 0.1, 0.25, 1] }}
        className="flex flex-col items-center gap-3 text-center sm:items-start sm:text-left"
      >
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
          <CheckCircle2 className="h-6 w-6" strokeWidth={2} />
        </span>
        <div className="space-y-2">
          <h3 className="text-lg font-semibold leading-snug text-[#323130]">
            Autenticación de dos pasos activada.
          </h3>
          <p className="text-sm leading-relaxed text-[#605E5C]">
            Guarda estos códigos de respaldo en un lugar seguro. Cada uno se puede usar{' '}
            <span className="font-semibold text-[#323130]">una sola vez</span> si pierdes el acceso a tu
            app.
          </p>
        </div>
      </motion.div>

      <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
        {codes.map((code, index) => (
          <motion.code
            key={code}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{
              delay: 0.06 + index * 0.03,
              duration: 0.28,
              ease: [0.25, 0.1, 0.25, 1],
            }}
            className="flex items-center justify-center rounded-lg border border-[#E8E8E8] bg-[#F8FAFF] px-2 py-2.5 font-mono text-[13px] font-medium tracking-[0.12em] text-[#323130] sm:text-sm"
          >
            {code}
          </motion.code>
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.28, duration: 0.32, ease: [0.25, 0.1, 0.25, 1] }}
        className="flex flex-col gap-2 sm:flex-row sm:gap-3"
      >
        <button
          type="button"
          onClick={handleCopy}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#D1D1D1] bg-white px-4 py-2.5 text-sm font-semibold text-[#323130] shadow-sm transition',
            'hover:border-primary/35 hover:bg-[#FAFAFA]',
            copied && 'border-emerald-200 bg-emerald-50 text-emerald-800',
          )}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copiados' : 'Copiar todos'}
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#D1D1D1] bg-white px-4 py-2.5 text-sm font-semibold text-[#323130] shadow-sm transition hover:border-primary/35 hover:bg-[#FAFAFA]"
        >
          <Download className="h-4 w-4" />
          Descargar .txt
        </button>
      </motion.div>

      <motion.button
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.34, duration: 0.32, ease: [0.25, 0.1, 0.25, 1] }}
        type="button"
        onClick={onConfirmed}
        className="w-full rounded-xl bg-[#185ABD] py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
      >
        Terminar
      </motion.button>
    </div>
  )
}
