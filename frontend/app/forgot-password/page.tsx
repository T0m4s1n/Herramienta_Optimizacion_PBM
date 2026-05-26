'use client'

import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { motion } from 'framer-motion'
import { Mail, ArrowLeft, Loader2, CheckCircle2, Copy, Check } from 'lucide-react'
import Image from 'next/image'
import { cn, isLocalhost } from '@/lib/utils'
import Link from 'next/link'
import GranularBackground from '@/components/GranularBackground'
import { useAuth } from '@/lib/AuthContext'
import {
  createPasswordResetRequest,
  resetLinkFromToken,
  PASSWORD_RESET_TTL_MS,
} from '@/lib/authAccounts'

const forgotPasswordSchema = z.object({
  email: z.string().email('Introduce un correo electrónico válido'),
})

type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>

const EXPIRY_MIN = PASSWORD_RESET_TTL_MS / 60000

export default function ForgotPasswordPage() {
  const { isAuthenticated, sessionReady } = useAuth()
  const [isLoading, setIsLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const [devHost, setDevHost] = useState(false)
  const [recoveryUrl, setRecoveryUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
  })

  useEffect(() => {
    setDevHost(isLocalhost())
  }, [])

  const onSubmit = async (data: ForgotPasswordValues) => {
    clearErrors('root')
    setIsLoading(true)
    const req = await createPasswordResetRequest(data.email)

    if (!req.ok) {
      setIsLoading(false)
      setError('root', {
        message:
          'No encontramos una cuenta con ese correo. Comprueba el texto o regístrate si aún no tienes cuenta.',
      })
      return
    }

    const url = req.token ? resetLinkFromToken(req.token) : null
    setRecoveryUrl(devHost ? url : null)
    if (typeof window !== 'undefined' && !devHost && url) {
      // Simulación de envío: en producción aquí iría la llamada al backend / servicio de correo
      console.info('[Wordy] Enlace de recuperación generado (mock sin correo real):', url)
    }

    setIsLoading(false)
    setIsSuccess(true)
  }

  const copyLink = async () => {
    if (!recoveryUrl) return
    try {
      await navigator.clipboard.writeText(recoveryUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* ignore */
    }
  }

  return (
    <div
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-vue-dark p-4 font-poppins"
      data-theme="dark"
    >
      <GranularBackground />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="mb-8 flex justify-center">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary shadow-lg shadow-primary/20">
              <Image
                src="/wordy-logo.png"
                alt="Logo Wordy"
                width={32}
                height={32}
                className="h-8 w-8 rounded-xl object-contain"
                priority
              />
            </div>
            <span className="text-2xl font-bold tracking-tight text-white">Wordy</span>
          </Link>
        </div>

        <div className="relative overflow-hidden rounded-[32px] bg-white p-8 shadow-2xl lg:p-10">
          {sessionReady && isAuthenticated && (
            <div className="mb-6 rounded-2xl border border-primary/25 bg-primary/5 p-4 text-left text-sm text-slate-700">
              <p className="font-semibold text-slate-900">Tienes la sesión iniciada</p>
              <p className="mt-2 leading-relaxed">
                Esta pantalla es para <strong>recuperar</strong> el acceso cuando no recuerdas la contraseña (enlace por
                correo). Si la conoces y solo quieres cambiarla, usa{' '}
                <Link href="/account/password" className="font-bold text-primary underline-offset-2 hover:underline">
                  Cambiar contraseña
                </Link>
                .
              </p>
              <Link
                href="/projects"
                className="mt-3 inline-block text-xs font-bold text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
              >
                Volver a la app sin cerrar sesión
              </Link>
            </div>
          )}
          {isSuccess ? (
            <div className="space-y-6 text-center">
              <motion.div
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-primary/10"
              >
                <CheckCircle2 className="h-10 w-10 text-primary" />
              </motion.div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-900">Revisa tu correo</h2>
                <p className="text-sm font-medium leading-relaxed text-slate-500">
                  Hemos generado el enlace de recuperación y lo hemos enviado a tu bandeja (en este entorno el envío
                  real depende del backend). El enlace caduca en{' '}
                  <span className="font-bold text-slate-700">{EXPIRY_MIN} minutos</span>.
                </p>
              </div>

              {devHost && recoveryUrl && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left">
                  <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Modo localhost</p>
                  <p className="mt-1 text-xs text-amber-900/90">
                    No hay servidor de correo. Usa este enlace único (válido {EXPIRY_MIN} min):
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      readOnly
                      value={recoveryUrl}
                      className="min-w-0 flex-1 truncate rounded-lg border border-amber-200 bg-white px-2 py-2 text-[11px] text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={copyLink}
                      className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-2 text-amber-900 transition hover:bg-amber-100"
                      aria-label="Copiar enlace"
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                  <Link
                    href={recoveryUrl}
                    className="mt-3 inline-block text-xs font-bold text-primary hover:underline"
                  >
                    Abrir enlace de recuperación
                  </Link>
                </div>
              )}

              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center rounded-xl bg-primary py-4 text-sm font-bold text-white shadow-xl shadow-primary/20 transition-all hover:shadow-primary/30"
              >
                Volver al inicio de sesión
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="space-y-2 text-center">
                <h2 className="text-3xl font-bold text-slate-900">¿Olvidaste tu contraseña?</h2>
                <p className="text-sm font-medium text-slate-500">
                  Introduce el correo con el que te registraste. Te enviaremos un enlace con un token único y tiempo
                  de expiración.
                </p>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                {errors.root && (
                  <p
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-center text-xs font-semibold text-red-700"
                    role="alert"
                  >
                    {errors.root.message}
                  </p>
                )}
                <div className="space-y-2">
                  <label className="ml-1 text-sm font-bold text-slate-900">Correo electrónico</label>
                  <div className="group relative">
                    <Mail className="absolute left-4 top-3.5 h-5 w-5 text-slate-400 transition-colors group-focus-within:text-primary" />
                    <input
                      {...register('email')}
                      className={cn(
                        'w-full rounded-2xl border-2 border-slate-100 bg-slate-50 py-3.5 pl-12 pr-4 text-sm font-medium transition-all placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/5',
                        errors.email && 'border-red-500 focus:border-red-500 focus:ring-red-500/5'
                      )}
                      placeholder="ejemplo@correo.com"
                      autoComplete="email"
                    />
                  </div>
                  {errors.email && (
                    <p className="ml-1 text-[10px] font-bold text-red-500">{errors.email.message}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex w-full items-center justify-center rounded-2xl bg-primary py-4 text-sm font-bold text-white shadow-xl shadow-primary/20 transition-all hover:shadow-primary/30 disabled:opacity-50"
                >
                  {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Enviar enlace de recuperación'}
                </button>
              </form>

              <div className="text-center">
                <Link
                  href="/login"
                  className="group inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline"
                >
                  <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
                  Volver al inicio de sesión
                </Link>
              </div>
            </div>
          )}
        </div>

        <p className="mt-8 text-center text-xs font-medium text-white/40">© 2026 Wordy Inc. Todos los derechos reservados.</p>
      </motion.div>
    </div>
  )
}
