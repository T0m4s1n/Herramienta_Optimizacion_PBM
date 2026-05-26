'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Shield, ShieldCheck, ShieldOff, Loader2, KeyRound } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { FloatingWorkspacePageHeading } from '@/components/FloatingWorkspacePageHeading'
import OtpInput from '@/components/auth/OtpInput'
import TwoFactorEnrollWizard from '@/components/auth/TwoFactorEnrollWizard'
import { disableTwoFactor } from '@/lib/twoFactor'
import { pbmFetch } from '@/lib/pbmApi'
import { cn } from '@/lib/utils'

type DisableStep = 'idle' | 'password' | 'code' | 'done'

const cardClass =
  'rounded-xl border border-[#D1D1D1] bg-white p-5 sm:p-6 shadow-[0_6px_18px_-14px_rgba(15,23,42,0.2)] transition-[box-shadow,border-color] hover:border-primary/25 hover:shadow-[0_12px_28px_-16px_rgba(24,90,189,0.12)]'

const sectionTitleClass =
  'mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]'

const inputClass =
  'w-full rounded-xl border border-[#D1D1D1] bg-white px-4 py-2.5 text-sm text-[#323130] placeholder:text-[#8A8886] focus:outline-none focus:ring-2 focus:ring-[#185ABD]/35'

export default function SeguridadPage() {
  const router = useRouter()
  const { user, sessionReady, isAuthenticated } = useAuth()
  const [showEnroll, setShowEnroll] = useState(false)
  const [disableStep, setDisableStep] = useState<DisableStep>('idle')
  const [disablePassword, setDisablePassword] = useState('')
  const [disableError, setDisableError] = useState<string | null>(null)
  const [disableLoading, setDisableLoading] = useState(false)

  useEffect(() => {
    if (!sessionReady) return
    if (!isAuthenticated) router.replace('/login')
  }, [sessionReady, isAuthenticated, router])

  const handleEnrollDone = async () => {
    setShowEnroll(false)
    try {
      await pbmFetch<{ user: unknown }>('/api/auth/me')
    } catch {
      // ignore, reload regardless
    }
    window.location.reload()
  }

  const handleDisableCode = async (code: string) => {
    setDisableLoading(true)
    setDisableError(null)
    const result = await disableTwoFactor(disablePassword, code)
    setDisableLoading(false)
    if (!result.ok) {
      setDisableError(
        result.reason === 'INVALID_CREDENTIALS'
          ? 'Contraseña incorrecta.'
          : result.reason === 'INVALID_2FA_CODE'
            ? 'Código TOTP incorrecto.'
            : 'No se pudo desactivar. Intenta de nuevo.',
      )
      return
    }
    setDisableStep('done')
    setTimeout(() => {
      setDisableStep('idle')
      window.location.reload()
    }, 1500)
  }

  if (!sessionReady || !user) {
    return (
      <div className="grid-paper-bg flex min-h-[50vh] items-center justify-center font-poppins">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  const totpEnabled = user.totpEnabled ?? false

  return (
    <div className="grid-paper-bg min-h-full font-poppins">
      <div className="mx-auto max-w-[1280px] px-4 py-5 sm:px-8 sm:py-6 lg:px-10">
        <div className="mx-auto max-w-2xl space-y-6">
          <FloatingWorkspacePageHeading title="Seguridad" backHref="/account/settings" />

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className={cardClass}
          >
            <h2 className={cn(sectionTitleClass, 'mb-5 normal-case tracking-normal text-base text-[#323130] sm:text-lg')}>
              <Shield className="h-5 w-5 text-primary" strokeWidth={1.75} />
              Contraseña y seguridad
            </h2>

            {/* Contraseña */}
            <section>
              <h3 className={sectionTitleClass}>
                <KeyRound className="h-4 w-4 text-primary" strokeWidth={1.75} />
                Contraseña
              </h3>
              <p className="mb-4 text-sm leading-relaxed text-[#605E5C]">
                <strong className="font-semibold text-[#323130]">Cambiar</strong> si conoces la actual;{' '}
                <strong className="font-semibold text-[#323130]">recuperar</strong> si no la recuerdas (enlace por
                correo).
              </p>
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Link
                  href="/account/password"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#185ABD] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c] sm:flex-none"
                >
                  <KeyRound className="h-4 w-4" />
                  Cambiar contraseña
                </Link>
                <Link
                  href="/forgot-password"
                  className="inline-flex flex-1 items-center justify-center rounded-xl border border-[#D1D1D1] bg-white px-5 py-3 text-sm font-semibold text-[#323130] shadow-sm transition hover:border-primary/35 hover:bg-[#FAFAFA] sm:flex-none"
                >
                  Recuperar contraseña
                </Link>
              </div>
            </section>

            <div className="my-6 border-t border-[#E8E8E8]" aria-hidden />

            {/* 2FA */}
            <section>
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <h3 className={cn(sectionTitleClass, 'mb-1')}>
                    {totpEnabled ? (
                      <ShieldCheck className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />
                    ) : (
                      <Shield className="h-4 w-4 text-primary" strokeWidth={1.75} />
                    )}
                    Autenticación de dos pasos
                  </h3>
                  <p className="text-sm text-[#605E5C]">
                    {totpEnabled
                      ? 'Activa. Tu cuenta está protegida con TOTP.'
                      : 'Añade una capa extra con una app de autenticación.'}
                  </p>
                </div>
                {totpEnabled ? (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-100">
                    Activo
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-[#605E5C]">
                    Inactivo
                  </span>
                )}
              </div>

              <div className="space-y-4">
                {!totpEnabled && !showEnroll && (
                  <button
                    type="button"
                    onClick={() => setShowEnroll(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#185ABD] py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
                  >
                    <Shield className="h-4 w-4" />
                    Activar autenticación de dos pasos
                  </button>
                )}

                {!totpEnabled && showEnroll && <TwoFactorEnrollWizard onDone={handleEnrollDone} />}

                {totpEnabled && disableStep === 'idle' && (
                  <button
                    type="button"
                    onClick={() => setDisableStep('password')}
                    className={cn(
                      'flex w-full items-center justify-center gap-2 rounded-xl border-2 border-red-200 bg-red-50 px-4 py-3',
                      'text-sm font-semibold text-red-700 shadow-sm transition',
                      'hover:border-red-300 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400',
                    )}
                  >
                    <ShieldOff className="h-4 w-4 shrink-0" strokeWidth={2} />
                    Desactivar autenticación de dos pasos
                  </button>
                )}

                {totpEnabled && disableStep === 'password' && (
                  <div className="space-y-3 rounded-xl border border-red-100 bg-red-50/50 p-4">
                    <p className="text-sm font-medium text-[#323130]">Confirmar desactivación</p>
                    <p className="text-sm text-[#605E5C]">Introduce tu contraseña para continuar.</p>
                    <input
                      type="password"
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      placeholder="Contraseña actual"
                      autoComplete="current-password"
                      className={inputClass}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDisableStep('idle')
                          setDisablePassword('')
                          setDisableError(null)
                        }}
                        className="flex-1 rounded-xl border border-[#D1D1D1] bg-white py-2.5 text-sm font-semibold text-[#323130] transition hover:bg-[#FAFAFA]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDisableError(null)
                          setDisableStep('code')
                        }}
                        disabled={!disablePassword}
                        className={cn(
                          'flex-1 rounded-xl py-2.5 text-sm font-semibold transition',
                          disablePassword
                            ? 'bg-red-600 text-white shadow-sm hover:bg-red-700'
                            : 'cursor-not-allowed bg-slate-200 text-slate-400',
                        )}
                      >
                        Continuar
                      </button>
                    </div>
                  </div>
                )}

                {totpEnabled && disableStep === 'code' && (
                  <div className="space-y-3 rounded-xl border border-red-100 bg-red-50/50 p-4">
                    <p className="text-center text-sm font-medium text-[#323130]">
                      Código de tu app de autenticación
                    </p>
                    <p className="text-center text-sm text-[#605E5C]">
                      Ingresa el código de 6 dígitos para confirmar la desactivación.
                    </p>
                    <OtpInput onComplete={handleDisableCode} disabled={disableLoading} error={!!disableError} />
                    {disableError && <p className="text-center text-sm text-red-600">{disableError}</p>}
                    {disableLoading && (
                      <div className="flex justify-center">
                        <Loader2 className="h-5 w-5 animate-spin text-[#185ABD]" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDisableStep('idle')
                        setDisablePassword('')
                        setDisableError(null)
                      }}
                      className="mx-auto block w-full rounded-xl border border-[#D1D1D1] bg-white py-2 text-sm font-medium text-[#605E5C] transition hover:bg-[#FAFAFA]"
                    >
                      Cancelar
                    </button>
                  </div>
                )}

                {totpEnabled && disableStep === 'done' && (
                  <p className="rounded-xl border border-emerald-200 bg-emerald-50 py-3 text-center text-sm font-medium text-emerald-700">
                    Autenticación de dos pasos desactivada.
                  </p>
                )}
              </div>
            </section>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
