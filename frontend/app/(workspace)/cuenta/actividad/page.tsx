'use client'

import Link from 'next/link'
import { Activity, ChevronLeft, Clock3, FileText, Sparkles } from 'lucide-react'

export default function CuentaActividadPage() {
  const events = [
    { label: 'Perfil actualizado', detail: 'Se guardaron cambios de nombre/correo.', when: 'Hace unos minutos', icon: Sparkles },
    { label: 'Preferencias revisadas', detail: 'Configuración de cuenta consultada.', when: 'Hoy', icon: Activity },
    { label: 'Documento generado', detail: 'Se completó una preparación con IA.', when: 'Esta semana', icon: FileText },
  ]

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
          <h1 className="text-base font-bold text-slate-900 sm:text-lg">Actividad de la cuenta</h1>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="mb-4 text-sm text-slate-600">
            Resumen de actividad reciente dentro del dashboard y flujo de documentos.
          </p>
          <ul className="space-y-3">
            {events.map((event) => {
              const Icon = event.icon
              return (
                <li key={event.label} className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-primary ring-1 ring-slate-200">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{event.label}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{event.detail}</p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                        <Clock3 className="h-3.5 w-3.5" />
                        {event.when}
                      </p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </div>
  )
}
