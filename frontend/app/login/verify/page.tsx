'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Loader2, Rocket } from 'lucide-react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import { useAuth } from '@/lib/AuthContext'
import { loadPending2FA, clearPending2FA, verifyTwoFactor } from '@/lib/twoFactor'
import OtpInput from '@/components/auth/OtpInput'

export default function VerifyTwoFactorPage() {
  const { login } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const next = searchParams.get('next') || '/proyectos/nuevo'

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingToken] = useState<string | null>(() => loadPending2FA()?.pendingToken ?? null)

  useEffect(() => {
    if (!pendingToken) {
      router.replace('/login')
    }
  }, [pendingToken, router])

  const handleComplete = async (code: string) => {
    if (!pendingToken) return
    setError(null)
    setIsLoading(true)
    const result = await verifyTwoFactor(pendingToken, code)
    setIsLoading(false)
    if (!result.ok) {
      if (result.reason === 'PENDING_2FA_EXPIRED') {
        clearPending2FA()
        router.replace('/login')
        return
      }
      setError('Código incorrecto. Verifica la hora de tu teléfono e intenta de nuevo.')
      return
    }
    clearPending2FA()
    login(result.user, result.token)
    router.push(next)
  }

  return (
    <div className="flex min-h-screen bg-white font-poppins">
      <div className="relative z-10 flex w-full flex-col p-8 lg:w-[35%] lg:p-12 xl:w-[30%]">
        <Link href="/" className="mb-16 flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary">
            <Rocket className="h-6 w-6 text-primary-foreground" />
          </div>
          <span className="text-xl font-bold tracking-tight text-slate-900">Wordy</span>
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center space-y-6"
        >
          <div className="space-y-1 text-center sm:text-left">
            <h1 className="text-3xl font-bold text-primary">Verificación en dos pasos</h1>
            <p className="text-sm font-medium text-slate-500">
              Introduce el código de 6 dígitos de tu app de autenticación.
            </p>
          </div>

          <div className="space-y-4">
            <OtpInput onComplete={handleComplete} disabled={isLoading} error={!!error} />
            {error && <p className="text-center text-sm text-red-600">{error}</p>}
            {isLoading && (
              <div className="flex justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#185ABD]" />
              </div>
            )}
          </div>

          <p className="text-center text-sm text-slate-500">
            ¿No tienes acceso a tu app?{' '}
            <Link href="/login/recover" className="font-semibold text-primary underline underline-offset-2">
              Usa un código de respaldo
            </Link>
          </p>

          <p className="text-center text-sm text-slate-400">
            <Link href="/login" className="font-medium transition hover:text-slate-600">
              ← Volver al inicio de sesión
            </Link>
          </p>
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="relative hidden flex-1 overflow-hidden bg-slate-900 lg:block"
      >
        <div className="absolute inset-0 bg-gradient-to-br from-primary/30 via-slate-900 to-slate-950" />
        <div className="relative flex h-full flex-col justify-center px-16 text-white">
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-white/60">Seguridad</p>
          <h2 className="mt-4 max-w-md text-4xl font-bold leading-tight">
            Protege tu cuenta con un segundo factor
          </h2>
          <p className="mt-4 max-w-sm text-lg text-white/70">
            El código cambia cada 30 segundos en tu app de autenticación.
          </p>
        </div>
      </motion.div>
    </div>
  )
}
