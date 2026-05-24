'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/lib/AuthContext'
import { loadPending2FA, clearPending2FA, verifyTwoFactor } from '@/lib/twoFactor'
import OtpInput from '@/components/auth/OtpInput'
import { AuthSplitLayout } from '@/components/auth/AuthSplitLayout'

function VerifyTwoFactorContent() {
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
    <AuthSplitLayout
      eyebrow="Seguridad"
      title="Protege tu cuenta con un segundo factor"
      description="El código cambia cada 30 segundos en tu app de autenticación."
    >
      <div className="space-y-6">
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
      </div>
    </AuthSplitLayout>
  )
}

export default function VerifyTwoFactorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white font-poppins">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <VerifyTwoFactorContent />
    </Suspense>
  )
}
