'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ChevronLeft,
  CreditCard,
  Loader2,
  Receipt,
  Wallet,
  Building2,
  Zap,
} from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'

const SECTIONS = [
  { id: 'plan' as const, label: 'Plan y uso', icon: Zap, description: 'Tu suscripción y límites' },
  { id: 'metodos' as const, label: 'Métodos de pago', icon: Wallet, description: 'Tarjetas y cobro' },
  { id: 'historial' as const, label: 'Historial de facturas', icon: Receipt, description: 'PDF y estados' },
  { id: 'fiscal' as const, label: 'Datos fiscales', icon: Building2, description: 'Empresa y NIF/CIF' },
]

type SectionId = (typeof SECTIONS)[number]['id']

function parseHash(): SectionId {
  if (typeof window === 'undefined') return 'plan'
  const h = window.location.hash.replace(/^#/, '')
  if (SECTIONS.some((s) => s.id === h)) return h as SectionId
  return 'plan'
}

export default function FacturacionPage() {
  const router = useRouter()
  const { user, isAuthenticated, sessionReady } = useAuth()
  const [active, setActive] = useState<SectionId>('plan')

  useEffect(() => {
    if (!sessionReady) return
    if (!isAuthenticated) router.replace('/login')
  }, [sessionReady, isAuthenticated, router])

  useEffect(() => {
    setActive(parseHash())
    const onHash = () => setActive(parseHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const selectSection = useCallback((id: SectionId) => {
    setActive(id)
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${id}`)
    }
  }, [])

  if (!sessionReady || !user) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center bg-[var(--background)] font-poppins">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 to-[var(--background)] font-poppins">
      <div className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:h-16 sm:px-6">
          <Link
            href="/proyectos"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
            aria-label="Volver a proyectos"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <h1 className="flex items-center gap-2 text-base font-bold text-slate-900 sm:text-lg">
            <CreditCard className="h-5 w-5 text-primary" />
            Facturación
          </h1>
        </div>
      </div>

      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:gap-10 lg:py-10">
        {/* Menú lateral / pestañas */}
        <nav
          className="shrink-0 lg:w-56"
          aria-label="Secciones de facturación"
        >
          <p className="mb-2 hidden text-[11px] font-bold uppercase tracking-widest text-slate-400 lg:block">
            Menú
          </p>
          <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
            {SECTIONS.map((s) => {
              const Icon = s.icon
              const isOn = active === s.id
              return (
                <li key={s.id} className="shrink-0 lg:w-full">
                  <button
                    type="button"
                    onClick={() => selectSection(s.id)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13px] transition lg:px-3 lg:py-3',
                      isOn
                        ? 'border-primary/30 bg-primary/10 font-semibold text-primary shadow-sm'
                        : 'border-transparent bg-white/60 text-slate-600 hover:border-slate-200 hover:bg-white hover:text-slate-900 lg:bg-transparent'
                    )}
                  >
                    <Icon className={cn('h-4 w-4 shrink-0', isOn ? 'text-primary' : 'text-slate-400')} />
                    <span className="whitespace-nowrap">{s.label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* Contenido */}
        <div className="min-w-0 flex-1">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.1)] sm:p-8">
            {active === 'plan' && (
              <section aria-labelledby="fact-plan-heading">
                <h2 id="fact-plan-heading" className="text-lg font-bold text-slate-900">
                  Plan y uso
                </h2>
                <p className="mt-1 text-sm text-slate-500">{SECTIONS.find((s) => s.id === 'plan')?.description}</p>
                <div className="mt-6 rounded-xl border border-primary/20 bg-primary/[0.06] p-5">
                  <p className="text-xs font-bold uppercase tracking-widest text-primary">Plan actual</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">Desarrollo local</p>
                  <p className="mt-2 text-sm text-slate-600">
                    Sin cobro mientras Wordy use solo el navegador. Al conectar un backend podrás elegir plan y método
                    de pago.
                  </p>
                  <ul className="mt-4 space-y-2 text-sm text-slate-700">
                    <li className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                      Proyectos ilimitados en esta sesión
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                      Datos guardados en este dispositivo
                    </li>
                  </ul>
                </div>
              </section>
            )}

            {active === 'metodos' && (
              <section aria-labelledby="fact-metodos-heading">
                <h2 id="fact-metodos-heading" className="text-lg font-bold text-slate-900">
                  Métodos de pago
                </h2>
                <p className="mt-1 text-sm text-slate-500">{SECTIONS.find((s) => s.id === 'metodos')?.description}</p>
                <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/80 py-12 text-center">
                  <Wallet className="h-10 w-10 text-slate-300" />
                  <p className="mt-4 max-w-sm text-sm font-medium text-slate-600">
                    No hay métodos de pago guardados. Cuando actives facturación real, podrás añadir tarjetas de
                    forma segura.
                  </p>
                  <button
                    type="button"
                    disabled
                    className="mt-6 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-400"
                  >
                    Añadir método (próximamente)
                  </button>
                </div>
              </section>
            )}

            {active === 'historial' && (
              <section aria-labelledby="fact-historial-heading">
                <h2 id="fact-historial-heading" className="text-lg font-bold text-slate-900">
                  Historial de facturas
                </h2>
                <p className="mt-1 text-sm text-slate-500">{SECTIONS.find((s) => s.id === 'historial')?.description}</p>
                <div className="mt-6 overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Fecha</th>
                        <th className="px-4 py-3">Importe</th>
                        <th className="px-4 py-3">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td colSpan={3} className="px-4 py-12 text-center text-slate-500">
                          Sin facturas todavía.
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {active === 'fiscal' && (
              <section aria-labelledby="fact-fiscal-heading">
                <h2 id="fact-fiscal-heading" className="text-lg font-bold text-slate-900">
                  Datos fiscales
                </h2>
                <p className="mt-1 text-sm text-slate-500">{SECTIONS.find((s) => s.id === 'fiscal')?.description}</p>
                <div className="mt-6 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-bold text-slate-800">Razón social</label>
                    <input
                      disabled
                      placeholder="—"
                      className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-bold text-slate-800">NIF / CIF / VAT</label>
                    <input
                      disabled
                      placeholder="—"
                      className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-500"
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Estos campos se habilitarán cuando la facturación esté conectada al servidor.
                  </p>
                </div>
              </section>
            )}
          </div>

          <p className="mt-4 text-center text-sm text-slate-500 lg:text-left">
            <Link href="/cuenta" className="font-bold text-primary hover:underline">
              Volver a tu perfil
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
