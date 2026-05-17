'use client'

import { motion } from 'framer-motion'

import type { ProjectSection } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'

type EditorSectionsPanelProps = {
  sections: ProjectSection[]
  activeSectionId: string | null
  onSelectSection: (id: string) => void
}

export function EditorSectionsPanel({ sections, activeSectionId, onSelectSection }: EditorSectionsPanelProps) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="border-b border-[#E8EDEF] bg-white px-4 py-3"
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">Apartados</p>
        <p className="mt-0.5 text-xs text-[#64748B]">Navega por la estructura del documento.</p>
      </motion.div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {sections.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onSelectSection(s.id)}
              className={cn(
                'w-full rounded-lg px-3 py-2 text-left text-xs transition-colors',
                activeSectionId === s.id
                  ? 'bg-[#E8F1FF] font-semibold text-[#185ABD] ring-1 ring-[#185ABD]/15'
                  : 'text-[#334155] hover:bg-[#F8FAFC]'
              )}
            >
              {s.title || 'Sin título'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
