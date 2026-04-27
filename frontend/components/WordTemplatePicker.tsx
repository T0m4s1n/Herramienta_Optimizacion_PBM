'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { Check, FileText, Layout, Zap, Globe, ClipboardList, Mail, BookOpenText } from 'lucide-react'
import type { ProjectTemplateId } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'

export const WORD_TEMPLATE_CARDS: {
 id: ProjectTemplateId
 name: string
 desc: string
  /** guía de formato para generar con IA. */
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
  id: 'report',
  name: 'Informe',
  desc: 'Formato IA de reporte',
  structure:
   'Título, resumen ejecutivo, introducción, análisis o desarrollo por apartados y conclusiones. Pensado para informes técnicos o de investigación.',
  icon: Layout,
  accent: 'from-blue-50/90 to-white',
 },
 {
  id: 'proposal',
  name: 'Propuesta',
  desc: 'Formato IA comercial',
  structure:
   'Contexto del problema, propuesta de valor, alcance y entregables, inversión o presupuesto y cierre. Orientado a propuestas comerciales o de proyecto.',
  icon: Zap,
  accent: 'from-amber-50/90 to-white',
 },
 {
  id: 'wiki',
  name: 'Wiki',
  desc: 'Formato IA documental',
  structure:
   'Título, bloque de cita o resumen, índice navegable y artículos por secciones. Ideal para manuales internos o bases de conocimiento.',
  icon: Globe,
  accent: 'from-emerald-50/90 to-white',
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
 {
  id: 'memo',
  name: 'Acta (prueba)',
  desc: 'Guía IA · reuniones',
  structure:
   'Apartados fijos: asistentes, orden del día, acuerdos y próximos pasos. Plantilla de demostración; se puede retirar cuando integres backend.',
  icon: ClipboardList,
  accent: 'from-violet-50/90 to-white',
 },
 {
  id: 'carta',
  name: 'Carta (prueba)',
  desc: 'Guía IA · formal',
  structure:
   'Encabezado, destinatario y fecha, cuerpo del mensaje y cierre con firma. Plantilla de demostración para cartas breves.',
  icon: Mail,
  accent: 'from-rose-50/90 to-white',
 },
]

type PickerMode = 'link' | 'select'

type WordTemplatePickerProps = {
 mode: PickerMode
 /** Solo modo `select` */
 selectedId?: string | null
 onSelect?: (id: ProjectTemplateId) => void
 /** Subconjunto (p. ej. tras buscar). `undefined` = todas las plantillas. */
 items?: typeof WORD_TEMPLATE_CARDS
 /** Muestra el texto de estructura  bajo cada miniatura en modo `select`. */
 showFullStructure?: boolean
 /** Columna única para sidebar del editor. */
 variant?: 'default' | 'sidebar'
 className?: string
}

function TemplateThumbnail({
 tpl,
 selected,
 mode,
}: {
 tpl: (typeof WORD_TEMPLATE_CARDS)[number]
 selected: boolean
 mode: PickerMode
}) {
 const Icon = tpl.icon
 return (
  <div className="relative">
   <div
    className={cn(
     'mb-2 flex aspect-[4/5] flex-col overflow-hidden rounded-md border bg-gradient-to-b shadow-sm transition',
     'border-[#E1DFDD]',
     mode === 'select' &&
      (selected
       ? 'border-primary ring-2 ring-primary/35 shadow-md'
       : 'group-hover:border-primary/45 group-hover:shadow-md'),
     mode === 'link' && 'group-hover:border-primary/40 group-hover:shadow-md',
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
    <div className="flex items-center gap-1.5 border-t border-black/[0.06] bg-white/90 px-2 py-1.5">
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

export function WordTemplatePicker({
 mode,
 selectedId,
 onSelect,
 items,
 showFullStructure = false,
 variant = 'default',
 className,
}: WordTemplatePickerProps) {
 const list = items === undefined ? WORD_TEMPLATE_CARDS : items
 const selectLayout =
  variant === 'sidebar'
   ? 'flex max-h-[min(520px,calc(100vh-16rem))] flex-col gap-3 overflow-y-auto pr-1'
   : 'grid grid-cols-2 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4'
 return (
  <div
   className={cn(
    mode === 'link'
     ? 'flex gap-3 overflow-x-auto pb-2 sm:gap-4 md:flex-wrap md:overflow-visible'
     : selectLayout,
    className
   )}
  >
   {list.map((tpl, i) => {
    const selected = mode === 'select' && selectedId === tpl.id
    const anim = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: i * 0.05 } }

    if (mode === 'link') {
     return (
      <motion.div
       key={tpl.id}
       {...anim}
       className="w-[140px] shrink-0 sm:w-[160px] md:w-[148px]"
      >
       <Link
        href={`/proyectos/nuevo#${tpl.id}`}
        title={tpl.structure}
        className="group block outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
       >
        <TemplateThumbnail tpl={tpl} selected={false} mode="link" />
        <p className="px-0.5 text-center text-[11px] text-[#605E5C]">{tpl.desc}</p>
       </Link>
      </motion.div>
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
        'group w-full rounded-lg text-left outline-none transition',
        'focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
        variant === 'sidebar' && 'scale-[0.98] origin-top'
       )}
      >
       <div className={cn(variant === 'sidebar' && 'mx-auto max-w-[200px]')}>
        <TemplateThumbnail tpl={tpl} selected={selected} mode="select" />
       </div>
       <p
        className={cn(
         'mt-1.5 px-0.5 text-center text-[11px] transition-colors',
         selected ? 'font-semibold text-primary' : 'text-[#605E5C] group-hover:text-[#323130]'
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
  </div>
 )
}
