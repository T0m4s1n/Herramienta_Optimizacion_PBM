'use client'

import Link from 'next/link'
import { ArrowRight, FolderKanban, Sparkles, Wand2 } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'

const features = [
  {
    title: 'Plantillas para empezar',
    description:
      'Comienza con una base estructurada y evita el bloqueo de la hoja en blanco.',
    icon: Sparkles,
  },
  {
    title: 'Editor enfocado en proyectos',
    description:
      'Ordena secciones, mantén la vista del contexto y escribe de forma continua.',
    icon: FolderKanban,
  },
  {
    title: 'Flujo sin fricción',
    description:
      'Guarda cambios automáticamente y vuelve a trabajar donde te quedaste.',
    icon: Wand2,
  },
]

export default function ExplorarPage() {
  const { isAuthenticated, sessionReady } = useAuth()
  const ctaHref = sessionReady && isAuthenticated ? '/proyectos' : '/register'
  const ctaLabel = sessionReady && isAuthenticated ? 'Ir a mis proyectos' : 'Crear cuenta gratis'

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-background">
      <section className="mx-auto w-full max-w-6xl px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-10">
        <div className="rounded-3xl border border-border/60 bg-card p-6 shadow-sm sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Explorar Wordy</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-foreground sm:text-4xl">
            Todo lo que necesitas para escribir proyectos con estructura real
          </h1>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Esta vista reúne lo esencial de Wordy para que puedas evaluar el flujo antes de crear o abrir
            un proyecto. Desde aquí puedes continuar al editor en un solo paso.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href={ctaHref}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground transition hover:brightness-110"
            >
              {ctaLabel}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/proyectos/nuevo"
              className="inline-flex items-center rounded-xl border border-border px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-muted"
            >
              Crear nuevo proyecto
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 lg:px-8">
        {features.map((feature) => (
          <article key={feature.title} className="rounded-2xl border border-border/70 bg-card p-5">
            <feature.icon className="h-5 w-5 text-primary" />
            <h2 className="mt-3 text-lg font-bold text-foreground">{feature.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
          </article>
        ))}
      </section>
    </div>
  )
}
