'use client'

import { motion } from 'framer-motion'
import {
  ArrowDownToLine,
  Brain,
  Paperclip,
  PenLine,
  Ruler,
} from 'lucide-react'

type PhaseId = 'receive' | 'docs' | 'sections' | 'thinking' | 'draft' | string

type PhaseConfig = {
  label: string
  icon: React.ComponentType<{ className?: string }>
  color: string
  bg: string
  border: string
}

const PHASE_MAP: Record<string, PhaseConfig> = {
  receive: {
    label: 'Recibiendo contexto',
    icon: ArrowDownToLine,
    color: 'text-[#185ABD]',
    bg: 'bg-[#185ABD]/8',
    border: 'border-[#185ABD]/20',
  },
  docs: {
    label: 'Leyendo documentos',
    icon: Paperclip,
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
  },
  sections: {
    label: 'Organizando estructura',
    icon: Ruler,
    color: 'text-violet-700',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
  },
  thinking: {
    label: 'IA razonando',
    icon: Brain,
    color: 'text-sky-700',
    bg: 'bg-sky-50',
    border: 'border-sky-200',
  },
  draft: {
    label: 'Redactando borrador',
    icon: PenLine,
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
  },
}

const DEFAULT_CONFIG: PhaseConfig = PHASE_MAP.receive

type Props = {
  phase: PhaseId
  className?: string
}

export function PreparePhaseChip({ phase, className }: Props) {
  const cfg = PHASE_MAP[phase] ?? DEFAULT_CONFIG
  const Icon = cfg.icon

  return (
    <motion.span
      key={phase}
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold
        ${cfg.bg} ${cfg.border} ${cfg.color} ${className ?? ''}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {cfg.label}
    </motion.span>
  )
}
