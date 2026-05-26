'use client'

import Link from 'next/link'
import { BookOpen, ChevronLeft, ExternalLink, Lightbulb, ShieldCheck, Wand2 } from 'lucide-react'

const LEARNING_LINKS = [
  {
    title: 'Cómo crear mejores briefs',
    desc: 'Guía rápida para obtener documentos más precisos al preparar con IA.',
    href: '/help',
    icon: Lightbulb,
  },
  {
    title: 'Buenas prácticas de seguridad',
    desc: 'Recomendaciones para gestionar cuenta, contraseña y privacidad.',
    href: '/legal#privacidad',
    icon: ShieldCheck,
  },
  {
    title: 'Flujo de generación con IA',
    desc: 'Qué ocurre entre requisitos, preparando y editor.',
    href: '/support',
    icon: Wand2,
  },
]

export default function CuentaAprendizajePage() {
  return (
    <div className="min-h-screen bg-[#F7F7F8] font-poppins">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-6 flex items-center gap-2 text-sm">
          <Link
            href="/proyectos"
            className="inline-flex items-center gap-1.5 font-semibold text-slate-500 transition hover:text-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
            Volver
          </Link>
          <span className="text-slate-300">/</span>
          <h1 className="text-base font-bold text-slate-900 sm:text-lg">Centro de aprendizaje</h1>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
            <BookOpen className="h-4 w-4 text-primary" />
            Recursos para dominar el flujo del dashboard
          </p>
          <div className="space-y-3">
            {LEARNING_LINKS.map((item) => {
              const Icon = item.icon
              return (
                <Link
                  key={item.title}
                  href={item.href}
                  className="group flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 transition hover:border-primary/35 hover:bg-white"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-primary ring-1 ring-slate-200">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{item.desc}</p>
                    </div>
                  </div>
                  <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-primary" />
                </Link>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
