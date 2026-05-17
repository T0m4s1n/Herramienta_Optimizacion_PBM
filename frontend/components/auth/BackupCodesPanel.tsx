'use client'

import { useState } from 'react'
import { Copy, Download, Check } from 'lucide-react'
import { cn } from '@/lib/utils'

interface BackupCodesPanelProps {
  codes: string[]
  onConfirmed: () => void
}

export default function BackupCodesPanel({ codes, onConfirmed }: BackupCodesPanelProps) {
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState(false)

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
    <div className="space-y-4">
      <p className="text-center text-sm text-[#605E5C]">
        Guarda estos códigos en un lugar seguro. Cada uno funciona una sola vez.
      </p>

      <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#D1D1D1] bg-[#F8FAFF] p-4 font-mono text-sm">
        {codes.map((code) => (
          <span key={code} className="text-center tracking-widest text-[#323130]">
            {code}
          </span>
        ))}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleCopy}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#D1D1D1] bg-white py-2 text-sm text-[#323130] transition hover:border-primary/35 hover:bg-[#FAFAFA]"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#D1D1D1] bg-white py-2 text-sm text-[#323130] transition hover:border-primary/35 hover:bg-[#FAFAFA]"
        >
          <Download className="h-4 w-4" />
          Descargar
        </button>
      </div>

      <label className="flex cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
          className="h-4 w-4 accent-[#185ABD]"
        />
        <span className="text-sm text-[#605E5C]">Los guardé en un lugar seguro</span>
      </label>

      <button
        type="button"
        onClick={onConfirmed}
        disabled={!saved}
        className={cn(
          'w-full rounded-xl py-2.5 text-sm font-semibold transition',
          saved
            ? 'bg-[#185ABD] text-white shadow-sm hover:bg-[#124a9c]'
            : 'cursor-not-allowed bg-slate-200 text-slate-400',
        )}
      >
        Listo, activar autenticación de dos pasos
      </button>
    </div>
  )
}
