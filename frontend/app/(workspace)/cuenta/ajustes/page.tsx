'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Loader2, Settings, Bell, Shield, KeyRound, AlertTriangle, Trash2, UserCircle2, ArrowRight } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'
import { deleteStoredAccount } from '@/lib/authAccounts'
import { pbmFetch } from '@/lib/pbmApi'
import { startGithubOAuth, startGoogleOAuth } from '@/lib/oauthRedirect'

type Prefs = {
  weeklyDigest: boolean
}

export default function AjustesPage() {
  const router = useRouter()
  const { user, isAuthenticated, sessionReady, logout } = useAuth()
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const [deletedMsg, setDeletedMsg] = useState<string | null>(null)

  const connectProvider = (provider: 'google' | 'github') => {
    const ok = provider === 'google' ? startGoogleOAuth('/cuenta/ajustes') : startGithubOAuth('/cuenta/ajustes')
    if (!ok) {
      alert(`Falta configurar ${provider === 'google' ? 'Google' : 'GitHub'} OAuth en el frontend.`)
    }
  }

  useEffect(() => {
    if (!sessionReady) return
    if (!isAuthenticated) router.replace('/login')
  }, [sessionReady, isAuthenticated, router])

  useEffect(() => {
    const load = async () => {
      try {
        const data = await pbmFetch<Prefs>('/api/account/preferences')
        setPrefs({ weeklyDigest: !!data.weeklyDigest })
      } catch {
        setPrefs({ weeklyDigest: false })
      }
    }
    void load()
  }, [])

  const setDigest = (weeklyDigest: boolean) => {
    const next = { weeklyDigest }
    setPrefs(next)
    void pbmFetch('/api/account/preferences', {
      method: 'PATCH',
      body: JSON.stringify(next),
    })
  }

  const handleDeleteAccount = async () => {
    if (!user || isDeleting) return
    if (confirmText.trim().toUpperCase() !== 'ELIMINAR') return
    const ok = confirm(
      'Esta acción eliminará tu cuenta y todos tus proyectos en este dispositivo. ¿Deseas continuar?'
    )
    if (!ok) return

    setIsDeleting(true)
    const accountDeleted = await deleteStoredAccount()
    await logout()
    setDeletedMsg(
      accountDeleted.ok
        ? 'Cuenta eliminada correctamente. Redirigiendo al inicio de sesión...'
        : 'No se pudo eliminar la cuenta. Inténtalo nuevamente.'
    )
    if (accountDeleted.ok) {
      window.setTimeout(() => {
        router.replace('/login?deleted=ok')
      }, 700)
    } else {
      setIsDeleting(false)
    }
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
            <Shield className="h-4 w-4 text-primary" />
            Redes sociales vinculadas
          </h2>
          <p className="mb-5 text-sm text-slate-600">
            Puedes vincular otra red social para iniciar sesión con más de un proveedor.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              disabled={!!user.socialProviders?.includes('google')}
              onClick={() => connectProvider('google')}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {user.socialProviders?.includes('google') ? 'Google vinculado' : 'Vincular Google'}
            </button>
            <button
              type="button"
              disabled={!!user.socialProviders?.includes('github')}
              onClick={() => connectProvider('github')}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {user.socialProviders?.includes('github') ? 'GitHub vinculado' : 'Vincular GitHub'}
            </button>
          </div>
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
            className="group block rounded-xl border border-[#D1DDEB] bg-[linear-gradient(135deg,#F8FBFF_0%,#FFFFFF_55%,#F4FBF8_100%)] p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
                  <UserCircle2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-[#323130]">Editar perfil y foto</p>
                  <p className="mt-1 text-xs text-[#605E5C]">
                    Actualiza nombre, correo y foto para personalizar tu cuenta.
                  </p>
                </div>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#8A8886] transition group-hover:translate-x-0.5 group-hover:text-primary" />
            </div>
          </Link>
        </section>

        <section className="overflow-hidden rounded-xl border border-red-300 bg-white shadow-sm">
          <div className="border-b border-red-200 bg-red-50/70 px-4 py-3 sm:px-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-red-700">
              <AlertTriangle className="h-4 w-4" />
              Danger zone
            </h2>
          </div>

          <div className="divide-y divide-red-100">
            <div className="flex flex-col gap-4 px-4 py-4 sm:px-5 sm:py-5 md:flex-row md:items-start md:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Delete account</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Delete your account and all associated local data, including your projects.
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Type <strong>ELIMINAR</strong> to confirm this action.
                </p>
              </div>

              <div className="w-full shrink-0 md:w-[270px]">
                <input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="ELIMINAR"
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 outline-none transition focus:border-red-400 focus:ring-2 focus:ring-red-100"
                />
                <button
                  type="button"
                  disabled={isDeleting || confirmText.trim().toUpperCase() !== 'ELIMINAR'}
                  onClick={handleDeleteAccount}
                  className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-red-700 bg-red-700 px-3 text-xs font-bold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  Delete this account
                </button>
              </div>
            </div>
          </div>

          {deletedMsg && (
            <p className="border-t border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 sm:px-5">
              {deletedMsg}
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
