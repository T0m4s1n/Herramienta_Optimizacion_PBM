'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Shield, ShieldCheck, ShieldOff, Loader2 } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { FloatingWorkspacePageHeading } from '@/components/FloatingWorkspacePageHeading'
import OtpInput from '@/components/auth/OtpInput'
import TwoFactorEnrollWizard from '@/components/auth/TwoFactorEnrollWizard'
import { disableTwoFactor } from '@/lib/twoFactor'
import { pbmFetch } from '@/lib/pbmApi'
import { cn } from '@/lib/utils'

type DisableStep = 'idle' | 'password' | 'code' | 'done'

const cardClass =
  'rounded-xl border border-[#D1D1D1] bg-white p-5 sm:p-6 shadow-[0_6px_18px_-14px_rgba(15,23,42,0.2)]'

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
          <FloatingWorkspacePageHeading title="Seguridad" backHref="/cuenta/ajustes" />

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className={cardClass}
          >
            <div className="flex items-start gap-3">
              {totpEnabled ? (
                <ShieldCheck className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-600" />
              ) : (
                <Shield className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#605E5C]" />
              )}
              <div className="flex-1">
                <h2 className="font-semibold text-[#323130]">Autenticación de dos pasos</h2>
                <p className="mt-0.5 text-sm text-[#605E5C]">
                  {totpEnabled
                    ? 'Activa. Tu cuenta está protegida con TOTP.'
                    : 'Añade una capa extra de seguridad con una app de autenticación.'}
                </p>
              </div>
              {totpEnabled ? (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                  Activo
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-[#605E5C]">
                  Inactivo
                </span>
              )}
            </div>

            <div className="mt-5 space-y-4 border-t border-[#E8E8E8] pt-5">
              {!totpEnabled && !showEnroll && (
                <button
                  type="button"
                  onClick={() => setShowEnroll(true)}
                  className="w-full rounded-xl bg-[#185ABD] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
                >
                  Activar autenticación de dos pasos
                </button>
              )}

              {!totpEnabled && showEnroll && <TwoFactorEnrollWizard onDone={handleEnrollDone} />}

              {totpEnabled && disableStep === 'idle' && (
                <button
                  type="button"
                  onClick={() => setDisableStep('password')}
                  className="flex items-center gap-2 text-sm text-red-600 transition hover:text-red-700"
                >
                  <ShieldOff className="h-4 w-4" />
                  Desactivar autenticación de dos pasos
                </button>
              )}

              {totpEnabled && disableStep === 'password' && (
                <div className="space-y-3">
                  <p className="text-sm text-[#605E5C]">Confirma tu contraseña para continuar.</p>
                  <input
                    type="password"
                    value={disablePassword}
                    onChange={(e) => setDisablePassword(e.target.value)}
                    placeholder="Contraseña"
                    className="w-full rounded-xl border border-[#D1D1D1] bg-white px-4 py-2.5 text-sm text-[#323130] placeholder:text-[#8A8886] focus:outline-none focus:ring-2 focus:ring-[#185ABD]/35"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDisableStep('idle')
                        setDisablePassword('')
                        setDisableError(null)
                      }}
                      className="flex-1 rounded-xl border border-[#D1D1D1] py-2 text-sm font-medium text-[#323130] transition hover:bg-[#FAFAFA]"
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
                        'flex-1 rounded-xl py-2 text-sm font-semibold transition',
                        disablePassword
                          ? 'bg-red-600 text-white hover:bg-red-700'
                          : 'cursor-not-allowed bg-slate-200 text-slate-400',
                      )}
                    >
                      Continuar
                    </button>
                  </div>
                </div>
              )}

              {totpEnabled && disableStep === 'code' && (
                <div className="space-y-3">
                  <p className="text-center text-sm text-[#605E5C]">
                    Ingresa el código de tu app para confirmar.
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
                    className="mx-auto block text-sm text-[#605E5C] transition hover:text-[#323130]"
                  >
                    Cancelar
                  </button>
                </div>
              )}

              {totpEnabled && disableStep === 'done' && (
                <p className="text-center text-sm font-medium text-emerald-700">
                  Autenticación de dos pasos desactivada.
                </p>
              )}
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
