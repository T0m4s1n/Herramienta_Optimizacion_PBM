'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Loader2, Bell, Shield, KeyRound, AlertTriangle, Trash2, UserCircle2, ArrowRight, Settings } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { FloatingWorkspacePageHeading } from '@/components/FloatingWorkspacePageHeading'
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
      <div className="grid-paper-bg flex min-h-[50vh] items-center justify-center font-poppins">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  const isHttpsAvatar = (u: string | null | undefined) => !!u && /^https?:\/\//i.test(u.trim())
  const githubProfileImageUrl =
    user.githubLogin?.trim() != null && user.githubLogin.trim() !== ''
      ? `https://github.com/${encodeURIComponent(user.githubLogin.trim())}.png?size=96`
      : isHttpsAvatar(user.avatarUrl)
        ? user.avatarUrl!.trim()
        : null
  const googleProfileImageUrl =
    user.socialProviders?.includes('google') && isHttpsAvatar(user.avatarUrl)
      ? user.avatarUrl!.trim()
      : null

  const cardClass =
    'rounded-xl border border-[#D1D1D1] bg-white p-5 sm:p-6 shadow-[0_6px_18px_-14px_rgba(15,23,42,0.2)] transition-[box-shadow,border-color] hover:border-primary/25 hover:shadow-[0_12px_28px_-16px_rgba(24,90,189,0.12)]'

  const sectionTitleClass =
    'mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]'

  return (
    <div className="grid-paper-bg min-h-full font-poppins">
      <div className="mx-auto max-w-[1280px] px-4 py-5 sm:px-8 sm:py-6 lg:px-10">
        <div className="mx-auto max-w-2xl space-y-6">
          <FloatingWorkspacePageHeading backHref="/proyectos" title="Ajustes" />

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="space-y-6"
          >
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#605E5C] shadow-sm backdrop-blur-sm">
                <Settings className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} />
                Cuenta y preferencias
              </div>
              <p className="max-w-2xl text-sm leading-relaxed text-[#605E5C] sm:text-[15px]">
                Preferencias guardadas en este dispositivo. Cuando conectes un backend, se sincronizarán con tu
                cuenta.
              </p>
            </div>

            <section className={cardClass}>
          <h2 className={cn(sectionTitleClass, 'mb-4')}>
            <Bell className="h-4 w-4 text-primary" strokeWidth={1.75} />
            Notificaciones
          </h2>
          <label
            className={cn(
              'flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-[#ECECEC] bg-[#FAFAFA] p-4 transition hover:border-[#D1D1D1]'
            )}
          >
            <div>
              <p className="font-semibold text-[#323130]">Resumen semanal</p>
              <p className="mt-0.5 text-xs text-[#605E5C]">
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

            <section className={cardClass}>
          <h2 className={cn(sectionTitleClass, 'mb-3')}>
            <Shield className="h-4 w-4 text-primary" strokeWidth={1.75} />
            Redes sociales vinculadas
          </h2>
          <p className="mb-5 text-sm leading-relaxed text-[#605E5C]">
            Cada red muestra con qué identidad quedó vinculada tu cuenta Wordy (correo unificado del perfil; GitHub
            también guarda tu usuario si iniciaste o vinculaste después de la actualización).
          </p>
          <div className="space-y-4">
            <div className="rounded-lg border border-[#ECECEC] bg-[#FAFAFA]/90 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 gap-3">
                  {googleProfileImageUrl ? (
                    <img
                      src={googleProfileImageUrl}
                      alt=""
                      width={56}
                      height={56}
                      className="h-12 w-12 shrink-0 rounded-full border border-[#D1D1D1] bg-white object-cover shadow-sm ring-2 ring-white"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#323130]">Google</p>
                  {user.socialProviders?.includes('google') ? (
                    <div className="mt-2 space-y-1">
                      <p className="text-xs text-[#605E5C]">
                        Estado:{' '}
                        <span className="font-semibold text-emerald-800">Vinculado a esta cuenta Wordy</span>
                      </p>
                      <p className="text-xs text-[#605E5C]">
                        Correo de la sesión Google:{' '}
                        <span className="break-all font-medium text-[#323130]">{user.email}</span>
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-[#605E5C]">
                      Aún no conectas Google. Vincúlalo para entrar con tu cuenta de Google.
                    </p>
                  )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!!user.socialProviders?.includes('google')}
                  onClick={() => connectProvider('google')}
                  className="inline-flex shrink-0 items-center justify-center rounded-md border border-[#D1D1D1] bg-white px-4 py-2.5 text-sm font-semibold text-[#323130] shadow-sm transition hover:border-primary/35 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-[148px]"
                >
                  {user.socialProviders?.includes('google') ? 'Conectado' : 'Vincular Google'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-[#ECECEC] bg-[#FAFAFA]/90 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 gap-3">
                  {user.socialProviders?.includes('github') && githubProfileImageUrl ? (
                    <img
                      src={githubProfileImageUrl}
                      alt=""
                      width={56}
                      height={56}
                      className="h-12 w-12 shrink-0 rounded-full border border-[#D1D1D1] bg-white object-cover shadow-sm ring-2 ring-white"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#323130]">GitHub</p>
                  {user.socialProviders?.includes('github') ? (
                    <div className="mt-2 space-y-1">
                      <p className="text-xs text-[#605E5C]">
                        Estado:{' '}
                        <span className="font-semibold text-emerald-800">Vinculado a esta cuenta Wordy</span>
                      </p>
                      {user.githubLogin ? (
                        <p className="text-xs text-[#605E5C]">
                          Usuario GitHub:{' '}
                          <span className="font-mono font-medium text-[#323130]">@{user.githubLogin}</span>
                        </p>
                      ) : null}
                      <p className="text-xs text-[#605E5C]">
                        Correo verificado en GitHub (perfil):{' '}
                        <span className="break-all font-medium text-[#323130]">{user.email}</span>
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-[#605E5C]">
                      Aún no conectas GitHub. Vincúlalo para entrar con tu cuenta de GitHub.
                    </p>
                  )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!!user.socialProviders?.includes('github')}
                  onClick={() => connectProvider('github')}
                  className="inline-flex shrink-0 items-center justify-center rounded-md border border-[#D1D1D1] bg-white px-4 py-2.5 text-sm font-semibold text-[#323130] shadow-sm transition hover:border-primary/35 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-[148px]"
                >
                  {user.socialProviders?.includes('github') ? 'Conectado' : 'Vincular GitHub'}
                </button>
              </div>
            </div>
          </div>
        </section>

            <section className={cardClass}>
          <h2 className={cn(sectionTitleClass, 'mb-3')}>
            <KeyRound className="h-4 w-4 text-primary" strokeWidth={1.75} />
            Contraseña y acceso
          </h2>
          <p className="mb-5 text-sm leading-relaxed text-[#605E5C]">
            Son dos flujos distintos: <strong className="font-semibold text-[#323130]">cambiar</strong> (conoces la
            actual) frente a <strong className="font-semibold text-[#323130]">recuperar</strong> (no la recuerdas,
            enlace por correo simulado).
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href="/cuenta/contrasena"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-[#185ABD] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c] sm:flex-none sm:justify-start"
            >
              <KeyRound className="h-4 w-4" />
              Cambiar contraseña
            </Link>
            <Link
              href="/forgot-password"
              className="inline-flex flex-1 items-center justify-center rounded-md border border-[#D1D1D1] bg-white px-5 py-3 text-sm font-semibold text-[#323130] shadow-sm transition hover:border-primary/35 hover:bg-[#FAFAFA] sm:flex-none"
            >
              Recuperar contraseña
            </Link>
          </div>
          <p className="mt-4 text-xs text-[#605E5C]">
            Si entras en recuperación con la sesión abierta, puedes volver a la app: tu sesión no se cierra por navegar
            a esa página.
          </p>
        </section>

            <section className={cardClass}>
          <h2 className={cn(sectionTitleClass, 'mb-3')}>
            <Shield className="h-4 w-4 text-primary" strokeWidth={1.75} />
            Seguridad
          </h2>
          <Link
            href="/cuenta/seguridad"
            className="group block rounded-lg border border-[#D1D1D1] bg-gradient-to-br from-[#F8FAFF] via-white to-[#F4FBF8] p-4 shadow-sm transition hover:border-primary/35 hover:shadow-[0_12px_28px_-16px_rgba(24,90,189,0.2)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
                  <Shield className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-[#323130]">Autenticación de dos pasos</p>
                  <p className="mt-1 text-xs text-[#605E5C]">
                    Activa TOTP para proteger tu cuenta con una app de autenticación.
                  </p>
                </div>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#8A8886] transition group-hover:translate-x-0.5 group-hover:text-primary" />
            </div>
          </Link>
        </section>

            <section className={cardClass}>
          <h2 className={cn(sectionTitleClass, 'mb-3')}>
            <Shield className="h-4 w-4 text-primary" strokeWidth={1.75} />
            Cuenta
          </h2>
          <Link
            href="/cuenta"
            className="group block rounded-lg border border-[#D1D1D1] bg-gradient-to-br from-[#F8FAFF] via-white to-[#F4FBF8] p-4 shadow-sm transition hover:border-primary/35 hover:shadow-[0_12px_28px_-16px_rgba(24,90,189,0.2)]"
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

            <section className="overflow-hidden rounded-xl border border-red-200 bg-white shadow-[0_6px_18px_-14px_rgba(15,23,42,0.15)]">
              <div className="border-b border-red-100 bg-red-50/90 px-4 py-3 sm:px-5">
                <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-red-800">
                  <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />
                  Zona de riesgo
                </h2>
              </div>

              <div className="divide-y divide-red-100/80">
                <div className="flex flex-col gap-4 px-4 py-4 sm:px-5 sm:py-5 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#323130]">Eliminar cuenta</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#605E5C]">
                      Elimina tu cuenta y los datos locales asociados, incluidos tus proyectos en este dispositivo.
                    </p>
                    <p className="mt-2 text-xs text-[#605E5C]">
                      Escribe <strong className="text-[#323130]">ELIMINAR</strong> para confirmar.
                    </p>
                  </div>

                  <div className="w-full shrink-0 md:w-[270px]">
                    <input
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="ELIMINAR"
                      className="h-9 w-full rounded-md border border-[#D1D1D1] bg-white px-3 text-xs font-semibold text-[#323130] outline-none transition focus:border-red-400 focus:ring-2 focus:ring-red-100"
                    />
                    <button
                      type="button"
                      disabled={isDeleting || confirmText.trim().toUpperCase() !== 'ELIMINAR'}
                      onClick={handleDeleteAccount}
                      className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-red-700 bg-red-700 px-3 text-xs font-bold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      Eliminar esta cuenta
                    </button>
                  </div>
                </div>
              </div>

              {deletedMsg && (
                <p className="border-t border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 sm:px-5">
                  {deletedMsg}
                </p>
              )}
            </section>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
