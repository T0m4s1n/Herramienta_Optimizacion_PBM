'use client'

import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'

type Props = {
  backHref: string
  title: string
  backLabel?: string
}

export function FloatingWorkspacePageHeading({
  backHref,
  title,
  backLabel = 'Volver',
}: Props) {
  return (
    <div className="mb-6 flex items-start gap-3 sm:mb-8 sm:gap-4">
      <Link
        href={backHref}
        aria-label={backLabel}
        className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/90 text-slate-500 shadow-[0_1px_3px_rgba(15,23,42,0.06)] ring-1 ring-slate-200/60 backdrop-blur-sm transition-colors hover:bg-white hover:text-slate-800"
      >
        <ChevronLeft className="h-4 w-4" strokeWidth={2.25} />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="text-[clamp(1.25rem,2.8vw,1.75rem)] font-semibold leading-snug tracking-tight text-[#323130] [text-shadow:0_1px_0_rgba(255,255,255,0.9)]">
          {title}
        </h1>
      </div>
    </div>
  )
}
