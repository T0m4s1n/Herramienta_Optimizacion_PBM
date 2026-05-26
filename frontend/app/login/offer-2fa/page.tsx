'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Loader2, Shield } from 'lucide-react'

import { LoginSplitShell } from '@/components/auth/LoginSplitShell'
import TwoFactorEnrollWizard from '@/components/auth/TwoFactorEnrollWizard'
import { useAuth } from '@/lib/AuthContext'
import { pbmFetch, getStoredToken } from '@/lib/pbmApi'

type View = 'prompt' | 'enroll'

function OfferTwoFactorContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const next = searchParams.get('next') || '/projects/new'
  const { user, sessionReady, isAuthenticated, login } = useAuth()

  const [view, setView] = useState<View>('prompt')

  const goNext = useCallback(() => {
    router.replace(next)
  }, [router, next])

  useEffect(() => {
    if (!sessionReady) return
    if (!isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent(next)}`)
      return
    }
    if (user?.totpEnabled) {
      goNext()
    }
  }, [sessionReady, isAuthenticated, user?.totpEnabled, router, next, goNext])

  const handleEnrollDone = async () => {
    const token = getStoredToken()
    if (token) {
      try {
        const data = await pbmFetch<{ user: Parameters<typeof login>[0] }>('/api/auth/me')
        login(data.user, token)
      } catch {
        // Continuar aunque falle el refresh del perfil
      }
    }
    goNext()
  }

  if (!sessionReady || !isAuthenticated) {
    return (
      <LoginSplitShell>
        <div className="flex justify-center py-16">
          <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden />
        </div>
      </LoginSplitShell>
    )
  }

  if (user?.totpEnabled) {
    return (
      <LoginSplitShell>
        <div className="flex justify-center py-16">
          <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden />
        </div>
      </LoginSplitShell>
    )
  }

  return (
    <LoginSplitShell>
      {view === 'prompt' ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="space-y-6"
        >
          <div className="flex justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 ring-1 ring-primary/20">
              <Shield className="h-7 w-7 text-primary" strokeWidth={1.75} />
            </div>
          </div>

          <div className="space-y-2 text-center">
            <h1 className="text-3xl font-bold text-primary">¿Activar verificación en dos pasos?</h1>
            <p className="text-sm font-medium leading-relaxed text-slate-500">
              Acabas de iniciar sesión con Google o GitHub. Puedes añadir una capa extra de seguridad con una app
              como Google Authenticator o Authy.
            </p>
          </div>

          <ul className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-left text-xs font-medium text-slate-600">
            <li className="flex gap-2">
              <span className="text-primary">•</span>
              Código de 6 dígitos al iniciar sesión
            </li>
            <li className="flex gap-2">
              <span className="text-primary">•</span>
              Códigos de respaldo si pierdes el teléfono
            </li>
            <li className="flex gap-2">
              <span className="text-primary">•</span>
              Puedes activarlo más tarde en Ajustes → Seguridad
            </li>
          </ul>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setView('enroll')}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-white shadow-lg shadow-primary/20 transition hover:brightness-105"
            >
              Sí, activar ahora
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              className="w-full rounded-xl border border-slate-300 bg-white py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Ahora no, continuar
            </button>
          </div>

          <p className="text-center text-[11px] text-slate-400">
            Recomendado si compartes equipo o trabajas con documentos sensibles.
          </p>
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="space-y-5"
        >
          <div className="space-y-1 text-center">
            <h1 className="text-2xl font-bold text-slate-900">Configurar 2FA</h1>
            <p className="text-sm text-slate-500">Sigue los pasos para vincular tu app de autenticación.</p>
          </div>

          <TwoFactorEnrollWizard onDone={() => void handleEnrollDone()} />

          <button
            type="button"
            onClick={() => setView('prompt')}
            className="w-full text-center text-xs font-bold text-slate-500 underline-offset-2 hover:text-primary hover:underline"
          >
            ← Volver
          </button>
        </motion.div>
      )}
    </LoginSplitShell>
  )
}

export default function OfferTwoFactorPage() {
  return (
    <Suspense
      fallback={
        <LoginSplitShell>
          <div className="flex justify-center py-16">
            <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden />
          </div>
        </LoginSplitShell>
      }
    >
      <OfferTwoFactorContent />
    </Suspense>
  )
}
