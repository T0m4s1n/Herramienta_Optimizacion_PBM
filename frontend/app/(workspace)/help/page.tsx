'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { BookOpenText, CircleHelp, LifeBuoy, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

const blocks = [
  {
    title: 'Cuenta y acceso',
    description:
      'Si no puedes entrar, usa recuperar contraseña o revisa tu correo al registrarte para completar el acceso.',
    icon: ShieldCheck,
    href: '/forgot-password',
    cta: 'Recuperar contraseña',
  },
  {
    title: 'Uso de proyectos',
    description:
      'Crea proyectos nuevos, edita apartados y vuelve a tu panel para continuar donde lo dejaste.',
    icon: BookOpenText,
    href: '/proyectos',
    cta: 'Ir a Inicio',
  },
  {
    title: 'Soporte directo',
    description: 'Si necesitas acompañamiento, escríbenos y te ayudamos a resolverlo paso a paso.',
    icon: LifeBuoy,
    href: '/support',
    cta: 'Abrir soporte',
  },
]

export default function HelpPage() {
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
            <CircleHelp className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} />
            Ayuda
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#323130] sm:text-[28px]">
            Centro de ayuda Wordy
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#605E5C] sm:text-[15px]">
            Respuestas rápidas para cuenta, acceso y edición de proyectos. Si necesitas más, entra a soporte.
          </p>
        </motion.header>

        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06, duration: 0.3, ease: 'easeOut' }}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {blocks.map((block, i) => {
            const Icon = block.icon
            return (
              <motion.article
                key={block.title}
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
                <h2 className="mt-4 text-base font-semibold tracking-tight text-[#323130]">{block.title}</h2>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-[#605E5C]">{block.description}</p>
                <Link
                  href={block.href}
                  className="mt-5 inline-flex w-fit items-center justify-center rounded-md bg-[#185ABD] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
                >
                  {block.cta}
                </Link>
              </motion.article>
            )
          })}
        </motion.section>
      </div>
    </div>
  )
}
