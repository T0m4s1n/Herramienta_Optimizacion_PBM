'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Loader2, Settings, Bell, Shield, KeyRound } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'

const PREFS_KEY = 'wordy_prefs_v1'

type Prefs = {
  weeklyDigest: boolean
}

function loadPrefs(): Prefs {
  if (typeof window === 'undefined') return { weeklyDigest: false }
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return { weeklyDigest: false }
    const o = JSON.parse(raw) as Record<string, unknown>
    return { weeklyDigest: Boolean(o.weeklyDigest) }
  } catch {
    return { weeklyDigest: false }
  }
}

function savePrefs(p: Prefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p))
}

export default function AjustesPage() {
  const router = useRouter()
  const { user, isAuthenticated, sessionReady } = useAuth()
  const [prefs, setPrefs] = useState<Prefs | null>(null)

  useEffect(() => {
    if (!sessionReady) return
    if (!isAuthenticated) router.replace('/login')
  }, [sessionReady, isAuthenticated, router])

  useEffect(() => {
    setPrefs(loadPrefs())
  }, [])

  const setDigest = (weeklyDigest: boolean) => {
    const next = { weeklyDigest }
    setPrefs(next)
    savePrefs(next)
  }

  if (!sessionReady || !user) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center font-poppins">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[var(--background)] font-poppins">
      <div className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4 sm:h-16 sm:px-6">
          <Link
            href="/proyectos"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
            aria-label="Volver"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <h1 className="flex items-center gap-2 text-base font-bold text-slate-900 sm:text-lg">
            <Settings className="h-5 w-5 text-primary" strokeWidth={2} />
            Ajustes
          </h1>
        </div>
      </div>

      <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        <p className="text-sm text-slate-600">
          Preferencias guardadas en este dispositivo. Cuando conectes un backend, se sincronizarán con tu cuenta.
        </p>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-slate-400">
            <Bell className="h-4 w-4 text-primary" />
            Notificaciones
          </h2>
          <label
            className={cn(
              'flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/80 p-4 transition hover:border-slate-200'
            )}
          >
            <div>
              <p className="font-semibold text-slate-900">Resumen semanal</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Simulación local: solo guarda la preferencia en el navegador.
              </p>
            </div>
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 rounded border-slate-300 accent-primary"
              checked={prefs?.weeklyDigest ?? false}
              disabled={prefs === null}
              onChange={(e) => setDigest(e.target.checked)}
            />
          </label>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-slate-400">
            <KeyRound className="h-4 w-4 text-primary" />
            Contraseña y acceso
          </h2>
          <p className="mb-5 text-sm text-slate-600">
            Son dos flujos distintos: <strong>cambiar</strong> (conoces la actual) frente a{' '}
            <strong>recuperar</strong> (no la recuerdas, enlace por correo simulado).
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href="/cuenta/contrasena"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white transition hover:bg-slate-800 sm:flex-none sm:justify-start"
            >
              <KeyRound className="h-4 w-4" />
              Cambiar contraseña
            </Link>
            <Link
              href="/forgot-password"
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50 sm:flex-none"
            >
              Recuperar contraseña
            </Link>
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Si entras en recuperación con la sesión abierta, puedes volver a la app: tu sesión no se cierra por navegar
            a esa página.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-slate-400">
            <Shield className="h-4 w-4 text-primary" />
            Cuenta
          </h2>
          <Link
            href="/cuenta"
            className="inline-flex text-sm font-bold text-primary underline-offset-2 hover:underline"
          >
            Editar perfil y foto
          </Link>
        </section>
      </div>
    </div>
  )
}
