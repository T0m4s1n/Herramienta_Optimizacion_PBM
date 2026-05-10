'use client'

import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { motion } from 'framer-motion'
import { Check, FileText, BookOpenText, Plus } from 'lucide-react'
import type { ProjectTemplateId } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'

export type WordTemplateCard = {
  id: string
  name: string
  desc: string
  /** guía de formato para generar con IA. */
  structure: string
  icon: LucideIcon
  accent: string
}

export const WORD_TEMPLATE_CARDS: {
  id: ProjectTemplateId
  name: string
  desc: string
  structure: string
  icon: typeof FileText
  accent: string
}[] = [
  {
   id: 'blank',
   name: 'Documento en blanco',
   desc: 'Un lienzo limpio',
   structure:
    'Título principal (H1), párrafos libres y listas. Sin secciones obligatorias: tú defines el flujo del texto.',
   icon: FileText,
   accent: 'from-slate-100 to-white',
  },
  {
   id: 'thesis',
   name: 'Tesis / Académico',
   desc: 'Guía IA · investigación',
   structure:
    'Portada, introducción, tabla de contenido, planteamiento de problema, justificación, objetivos, metodología, conclusiones y bibliografía.',
   icon: BookOpenText,
   accent: 'from-cyan-50/90 to-white',
  },
]

type PickerMode = 'link' | 'select'

type WordTemplatePickerProps = {
 mode: PickerMode
 /** Solo modo `select` */
 selectedId?: string | null
 onSelect?: (id: string) => void
 /** Subconjunto (p. ej. tras buscar). `undefined` = todas las plantillas. */
 items?: WordTemplateCard[]
 /** Muestra el texto de estructura  bajo cada miniatura en modo `select`. */
 showFullStructure?: boolean
 /** Columna única para sidebar del editor. */
 variant?: 'default' | 'sidebar'
 className?: string
 /** Tarjeta «+»: navegación a la pantalla de nueva plantilla (modos `select` y `link`). */
 hrefCreateCustomTemplate?: string
}

function TemplateThumbnail({
 tpl,
 selected,
 mode,
}: {
 tpl: WordTemplateCard
 selected: boolean
 mode: PickerMode
}) {
 const Icon = tpl.icon
 return (
  <div className="relative">
   <div
    className={cn(
     'mb-2 flex aspect-[4/5] flex-col overflow-hidden rounded-md border bg-gradient-to-b shadow-sm',
     'transition-[border-color,box-shadow]',
     'border-black/55',
     mode === 'select' &&
      (selected
       ? 'border-primary ring-2 ring-primary/35'
       : 'group-hover:border-primary/45'),
     mode === 'link' && 'group-hover:border-primary/40',
     tpl.accent
    )}
   >
    <div className="flex flex-1 items-center justify-center p-3">
     <div className="flex h-full w-[78%] flex-col rounded border border-slate-200/80 bg-white shadow-sm">
      <div className="h-2 border-b border-slate-100 bg-slate-50/80" />
      <div className="flex flex-1 flex-col justify-center gap-1 p-2">
       <div className="h-1 w-3/4 rounded bg-slate-100" />
       <div className="h-1 w-full rounded bg-slate-50" />
       <div className="h-1 w-5/6 rounded bg-slate-50" />
      </div>
     </div>
    </div>
    <div className="flex items-center gap-1.5 border-t border-black/30 bg-white/90 px-2 py-1.5">
     <Icon className="h-3.5 w-3.5 shrink-0 text-[#605E5C]" strokeWidth={1.75} />
     <span className="truncate text-[11px] font-semibold text-[#323130]">{tpl.name}</span>
    </div>
   </div>
   {mode === 'select' && selected && (
    <div className="absolute -right-1 -top-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-primary shadow-md">
     <Check className="h-4 w-4 text-white" strokeWidth={2.5} />
    </div>
   )}
  </div>
 )
}

function CreateTemplateTile({
 href,
 variant,
 linkRowCardWidth,
}: {
 href: string
 variant: 'default' | 'sidebar'
 /** Misma anchura que las cards en fila horizontal (modo `link`). */
 linkRowCardWidth?: boolean
}) {
 const className = cn(
  'group block w-full rounded-lg text-left outline-none',
  'focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
  variant === 'sidebar' && 'origin-top scale-[0.98]'
 )

 const body = (
  <>
   <div className={cn(variant === 'sidebar' && 'mx-auto max-w-[200px]')}>
    <div className="relative">
     <div
      className={cn(
       'mb-2 flex aspect-[4/5] flex-col items-center justify-center overflow-hidden rounded-md border-2 border-dashed border-slate-300 bg-gradient-to-b from-slate-50 to-white shadow-sm',
       'transition-[border-color,background-color] duration-150',
       'group-hover:border-primary/45 group-hover:bg-slate-50/80'
      )}
     >
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-slate-200 bg-white text-[#605E5C] shadow-sm [transform:none] group-hover:border-slate-300">
       <Plus className="h-7 w-7 [transform:none]" strokeWidth={2} />
      </div>
     </div>
    </div>
   </div>
   <p className="mt-1.5 min-h-[2.5rem] px-0.5 text-center text-[11px] font-semibold leading-snug text-[#323130] [transform:none]">
    Crear plantilla…
   </p>
  </>
 )

 return (
  <div
   className={cn(
    'min-w-0',
    variant === 'sidebar' && 'w-full shrink-0',
    linkRowCardWidth && 'w-[140px] shrink-0 sm:w-[160px] md:w-[148px]'
   )}
  >
   <Link href={href} className={className} title="Definir una plantilla propia y guardarla">
    {body}
   </Link>
  </div>
 )
}

export function WordTemplatePicker({
 mode,
 selectedId,
 onSelect,
 items,
 showFullStructure = false,
 variant = 'default',
 className,
 hrefCreateCustomTemplate,
}: WordTemplatePickerProps) {
 const list = items === undefined ? (WORD_TEMPLATE_CARDS as WordTemplateCard[]) : items
 const selectLayout =
  variant === 'sidebar'
   ? 'flex max-h-[min(520px,calc(100vh-16rem))] flex-col gap-3 overflow-y-auto pr-1'
   : 'grid grid-cols-2 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4'
 const leadOffset = mode === 'select' && hrefCreateCustomTemplate ? 1 : 0
 return (
  <div
   className={cn(
   mode === 'link'
    ? 'flex gap-3 overflow-x-auto pb-2 [scrollbar-gutter:stable] sm:gap-4 md:flex-wrap md:overflow-visible'
    : selectLayout,
   className
  )}
  >
   {mode === 'select' && hrefCreateCustomTemplate && (
    <CreateTemplateTile href={hrefCreateCustomTemplate} variant={variant} />
   )}
   {list.map((tpl, i) => {
    const selected = mode === 'select' && selectedId === tpl.id
    const anim = {
     initial: { opacity: 0 },
     animate: { opacity: 1 },
     transition: { delay: (i + leadOffset) * 0.05 },
    }

    if (mode === 'link') {
     return (
      <div key={tpl.id} className="w-[140px] shrink-0 sm:w-[160px] md:w-[148px]">
       <Link
        href={`/proyectos/nuevo#${tpl.id}`}
        title={tpl.structure}
        className="group block outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
       >
        <TemplateThumbnail tpl={tpl} selected={false} mode="link" />
        <p className="min-h-[2.5rem] px-0.5 text-center text-[11px] font-semibold leading-snug text-[#605E5C]">
         {tpl.desc}
        </p>
       </Link>
      </div>
     )
    }

    return (
     <motion.div
      key={tpl.id}
      {...anim}
      className={cn('min-w-0', variant === 'sidebar' && 'w-full shrink-0')}
     >
      <button
       type="button"
       onClick={() => onSelect?.(tpl.id)}
       className={cn(
        'group w-full rounded-lg text-left outline-none transition-colors',
        'focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
        variant === 'sidebar' && 'scale-[0.98] origin-top'
       )}
      >
       <div className={cn(variant === 'sidebar' && 'mx-auto max-w-[200px]')}>
        <TemplateThumbnail tpl={tpl} selected={selected} mode="select" />
       </div>
       <p
        className={cn(
         'mt-1.5 min-h-[2.5rem] px-0.5 text-center text-[11px] font-semibold leading-snug transition-colors',
         selected ? 'text-primary' : 'text-[#605E5C] group-hover:text-[#323130]'
        )}
       >
        {tpl.desc}
       </p>
       {showFullStructure && (
        <p className="mt-1 line-clamp-3 px-0.5 text-left text-[10px] leading-snug text-[#605E5C]">
         {tpl.structure}
        </p>
       )}
      </button>
     </motion.div>
    )
   })}
   {mode === 'link' && hrefCreateCustomTemplate && (
    <CreateTemplateTile href={hrefCreateCustomTemplate} variant={variant} linkRowCardWidth />
   )}
  </div>
 )
}
