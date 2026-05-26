'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, ChevronLeft, Languages } from 'lucide-react'

const LANGUAGE_KEY = 'wordy_ui_language_v1'

const OPTIONS = [
  { id: 'es', label: 'Español', hint: 'Interfaz principal actual.' },
  { id: 'en', label: 'English', hint: 'Disponible próximamente.' },
]

export default function CuentaIdiomaPage() {
  const [language, setLanguage] = useState(() => {
    if (typeof window === 'undefined') return 'es'
    return localStorage.getItem(LANGUAGE_KEY) || 'es'
  })

  const applyLanguage = (next: string) => {
    setLanguage(next)
    if (typeof window !== 'undefined') {
      localStorage.setItem(LANGUAGE_KEY, next)
    }
  }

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
          <h1 className="text-base font-bold text-slate-900 sm:text-lg">Idioma</h1>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Languages className="h-4 w-4 text-primary" />
            Selecciona el idioma del dashboard
          </p>
          <div className="space-y-2.5">
            {OPTIONS.map((option) => {
              const active = language === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => applyLanguage(option.id)}
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                    active
                      ? 'border-primary/45 bg-primary/5 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span>
                    <p className="text-sm font-semibold">{option.label}</p>
                    <p className="text-xs text-slate-500">{option.hint}</p>
                  </span>
                  {active ? <Check className="h-4 w-4 text-primary" /> : null}
                </button>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
