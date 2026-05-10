'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { LayoutGrid, LifeBuoy, Mail, MessageCircleQuestion } from 'lucide-react'
import { cn } from '@/lib/utils'

const supportOptions = [
  {
    title: 'Centro de ayuda',
    description:
      'Guías rápidas para sesión, cuenta y creación de proyectos. Desde el workspace o la ayuda general.',
    cta: 'Ver ayuda',
    href: '/help',
    icon: MessageCircleQuestion,
  },
  {
    title: 'Soporte por correo',
    description: 'Reporta errores o pide ayuda con tu flujo; te respondemos por correo.',
    cta: 'Enviar correo',
    href: 'mailto:soporte@wordy.app',
    icon: Mail,
  },
  {
    title: 'Inicio del workspace',
    description: 'Vuelve a tus documentos, plantillas y el listado de trabajo.',
    cta: 'Ir a Inicio',
    href: '/proyectos',
    icon: LayoutGrid,
  },
]

export default function SupportPage() {
  return (
    <div className="grid-paper-bg min-h-full">
      <div className="mx-auto max-w-[1280px] px-4 py-5 sm:px-8 sm:py-6 lg:px-10">
        <motion.header
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: 'easeOut' }}
          className="mb-6 sm:mb-7"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#605E5C] shadow-sm backdrop-blur-sm">
            <LifeBuoy className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} />
            Soporte
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#323130] sm:text-[28px]">
            Te ayudamos a seguir avanzando
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#605E5C] sm:text-[15px]">
            Dudas de acceso, cuenta o edición de proyectos: usa estos accesos y te orientamos.
          </p>
        </motion.header>

        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06, duration: 0.3, ease: 'easeOut' }}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {supportOptions.map((item, i) => {
            const Icon = item.icon
            const isMail = item.href.startsWith('mailto:')
            return (
              <motion.article
                key={item.title}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 + i * 0.05, duration: 0.28, ease: 'easeOut' }}
                className={cn(
                  'flex flex-col rounded-xl border border-[#D1D1D1] bg-white p-5 shadow-[0_6px_18px_-14px_rgba(15,23,42,0.2)]',
                  'transition-[box-shadow,border-color] hover:border-primary/30 hover:shadow-[0_12px_28px_-16px_rgba(24,90,189,0.25)]'
                )}
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-[#FAFAFA]">
                  <Icon className="h-5 w-5 text-primary" strokeWidth={1.75} />
                </div>
                <h2 className="mt-4 text-base font-semibold tracking-tight text-[#323130]">{item.title}</h2>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-[#605E5C]">{item.description}</p>
                <Link
                  href={item.href}
                  className="mt-5 inline-flex w-fit items-center justify-center rounded-md bg-[#185ABD] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
                  {...(isMail ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  {item.cta}
                </Link>
              </motion.article>
            )
          })}
        </motion.section>
      </div>
    </div>
  )
}
