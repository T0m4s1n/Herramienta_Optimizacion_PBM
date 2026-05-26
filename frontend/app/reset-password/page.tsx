'use client'

import { Suspense, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { motion } from 'framer-motion'
import { Loader2, CheckCircle2, KeyRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  consumePasswordResetToken,
  validatePasswordResetToken,
  PASSWORD_RESET_TTL_MS,
} from '@/lib/authAccounts'
import { securePasswordSchema } from '@/lib/passwordPolicy'
import GranularBackground from '@/components/GranularBackground'

const resetSchema = z
  .object({
    password: securePasswordSchema,
    confirm: z.string().min(1, 'Confirma la contraseña'),
  })
  .refine((d) => d.password === d.confirm, { message: 'Las contraseñas no coinciden', path: ['confirm'] })

type ResetValues = z.infer<typeof resetSchema>

function ResetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = (searchParams.get('token') ?? '').trim()

  const [tokenState, setTokenState] = useState<'pending' | 'valid' | 'invalid' | 'expired'>('pending')
  const [done, setDone] = useState(false)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
  })

  useEffect(() => {
    const run = async () => {
      if (!token) {
        setTokenState('invalid')
        return
      }
      const v = await validatePasswordResetToken(token)
      if (!v.ok) {
        setTokenState(v.reason === 'EXPIRED' ? 'expired' : 'invalid')
        return
      }
      setTokenState('valid')
    }
    void run()
  }, [token])

  const onSubmit = async (data: ResetValues) => {
    if (!token || tokenState !== 'valid') return
    const res = await consumePasswordResetToken(token, data.password)
    if (!res.ok) {
      if (res.reason === 'EXPIRED') setTokenState('expired')
      else setError('root', { message: 'No se pudo restablecer. Solicita un nuevo enlace.' })
      return
    }
    setDone(true)
    window.setTimeout(() => router.push('/login?reset=ok'), 2200)
  }

  if (tokenState === 'pending') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center font-poppins">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    )
  }

  if (tokenState === 'invalid' || tokenState === 'expired') {
    return (
      <div className="mx-auto max-w-md space-y-6 text-center">
        <h2 className="text-2xl font-bold text-slate-900">
          {tokenState === 'expired' ? 'Enlace caducado' : 'Enlace no válido'}
        </h2>
        <p className="text-sm text-slate-600">
          {tokenState === 'expired'
            ? `Los enlaces caducan tras ${PASSWORD_RESET_TTL_MS / 60000} minutos por seguridad. Solicita uno nuevo.`
            : 'Comprueba que hayas abierto el enlace completo o solicita uno nuevo desde recuperar contraseña.'}
        </p>
        <Link
          href="/forgot-password"
          className="inline-flex w-full items-center justify-center rounded-xl bg-primary py-3.5 text-sm font-bold text-white shadow-lg shadow-primary/25"
        >
          Solicitar nuevo enlace
        </Link>
        <Link href="/login" className="block text-sm font-bold text-primary hover:underline">
          Volver al inicio de sesión
        </Link>
      </div>
    )
  }

  if (done) {
    return (
      <div className="mx-auto max-w-md space-y-6 text-center">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-primary/15"
        >
          <CheckCircle2 className="h-10 w-10 text-primary" />
        </motion.div>
        <h2 className="text-2xl font-bold text-slate-900">Contraseña actualizada</h2>
        <p className="text-sm text-slate-600">Redirigiendo al inicio de sesión…</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
          <KeyRound className="h-7 w-7 text-primary" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Nueva contraseña</h2>
        <p className="mt-2 text-sm text-slate-500">Elige una contraseña segura para tu cuenta.</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {errors.root && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {errors.root.message}
          </p>
        )}
        <div className="space-y-2">
          <label className="text-sm font-bold text-slate-900">Nueva contraseña</label>
          <input
            type="password"
            autoComplete="new-password"
            className={cn(
              'w-full rounded-2xl border-2 border-slate-100 bg-slate-50 px-4 py-3.5 text-sm font-medium transition focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/5',
              errors.password && 'border-red-400'
            )}
            {...register('password')}
          />
          {errors.password && <p className="text-xs font-medium text-red-600">{errors.password.message}</p>}
        </div>
        <div className="space-y-2">
          <label className="text-sm font-bold text-slate-900">Confirmar contraseña</label>
          <input
            type="password"
            autoComplete="new-password"
            className={cn(
              'w-full rounded-2xl border-2 border-slate-100 bg-slate-50 px-4 py-3.5 text-sm font-medium transition focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/5',
              errors.confirm && 'border-red-400'
            )}
            {...register('confirm')}
          />
          {errors.confirm && <p className="text-xs font-medium text-red-600">{errors.confirm.message}</p>}
        </div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-2xl bg-primary py-4 text-sm font-bold text-white shadow-xl shadow-primary/20 transition hover:shadow-primary/30 disabled:opacity-50"
        >
          {isSubmitting ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : 'Guardar contraseña'}
        </button>
      </form>
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <div
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-vue-dark p-4 font-poppins"
      data-theme="dark"
    >
      <GranularBackground />
      <motion.div
        initial={{ opacity: 0, y: 16 }}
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
        <div className="rounded-[32px] bg-white p-8 shadow-2xl lg:p-10">
          <Suspense
            fallback={
              <div className="flex justify-center py-16">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
              </div>
            }
          >
            <ResetPasswordForm />
          </Suspense>
        </div>
      </motion.div>
    </div>
  )
}
