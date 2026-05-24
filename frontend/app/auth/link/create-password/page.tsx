'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import * as z from 'zod'
import { CheckCircle2, Loader2 } from 'lucide-react'

import { completeAccountLinkPassword } from '@/lib/authAccounts'
import { storePending2FA } from '@/lib/twoFactor'
import { useAuth } from '@/lib/AuthContext'
import { consumeAfterLinkLoginNext } from '@/lib/oauthRedirect'
import { cn } from '@/lib/utils'

const passwordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Mínimo 8 caracteres')
      .regex(/[A-Z]/, 'Al menos una mayúscula')
      .regex(/[0-9]/, 'Al menos un número'),
    confirm: z.string().min(8, 'Confirma la contraseña'),
  })
  .refine((d) => d.password === d.confirm, { message: 'Las contraseñas no coinciden', path: ['confirm'] })

type PasswordValues = z.infer<typeof passwordSchema>

function CreatePasswordInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token')?.trim()
  const { login } = useAuth()
  const [expiredNotice, setExpiredNotice] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
    clearErrors,
  } = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
  })

  useEffect(() => {
    if (!token) setExpiredNotice(true)
  }, [token])

  const onSubmit = async (data: PasswordValues) => {
    if (!token) {
      setExpiredNotice(true)
      return
    }
    clearErrors()
    const result = await completeAccountLinkPassword({ linkToken: token, newPassword: data.password })
    if (!result.ok) {
      if (result.reason === 'INVALID_OR_EXPIRED_LINK_TOKEN') {
        setExpiredNotice(true)
        return
      }
      if (result.reason === 'METHOD_ALREADY_EXISTS') {
        router.replace('/login?link=already')
        return
      }
      setError('root', { message: 'No se pudo crear la contraseña. Intenta de nuevo.' })
      return
    }

    if (result.kind === 'requires_2fa') {
      storePending2FA({ pendingToken: result.pendingToken, expiresAt: result.expiresAt })
      const next = consumeAfterLinkLoginNext() ?? '/proyectos/nuevo'
      router.replace(`/login/verify?next=${encodeURIComponent(next)}`)
      return
    }

    login(result.user, result.token)
    const next = consumeAfterLinkLoginNext() ?? '/proyectos/nuevo'
    router.replace(next)
  }

  if (expiredNotice || !token) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white px-6 font-poppins">
        <p className="mb-6 max-w-md text-center text-sm font-medium text-slate-700">
          Este enlace expiró o no es válido. Vuelve al inicio de sesión para repetir el proceso.
        </p>
        <Link
          href="/login"
          className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground"
        >
          Volver al login
        </Link>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f7f8] px-4 py-10 font-poppins">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-lg">
        <div className="mb-6 flex items-center gap-2 text-emerald-600">
          <CheckCircle2 className="h-6 w-6 shrink-0" />
          <p className="text-sm font-bold">Identidad verificada</p>
        </div>
        <h1 className="text-xl font-bold text-slate-900">Crea una contraseña</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ya puedes añadir un inicio de sesión con correo y contraseña a tu cuenta.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5">
          {errors.root?.message ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700">
              {errors.root.message}
            </p>
          ) : null}
          <div>
            <label className="text-xs font-bold text-slate-700">Nueva contraseña</label>
            <input
              type="password"
              autoComplete="new-password"
              {...register('password')}
              className={cn(
                'mt-1 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm',
                errors.password && 'border-red-400'
              )}
            />
            {errors.password?.message ? (
              <p className="mt-1 text-xs text-red-600">{String(errors.password.message)}</p>
            ) : null}
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Confirmar contraseña</label>
            <input
              type="password"
              autoComplete="new-password"
              {...register('confirm')}
              className={cn(
                'mt-1 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm',
                errors.confirm && 'border-red-400'
              )}
            />
            {errors.confirm?.message ? (
              <p className="mt-1 text-xs text-red-600">{String(errors.confirm.message)}</p>
            ) : null}
          </div>
          <ul className="list-inside space-y-1 text-xs text-slate-500">
            <li>Mínimo 8 caracteres</li>
            <li>Al menos una mayúscula</li>
            <li>Al menos un número</li>
          </ul>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#185ABD] py-3 text-sm font-bold text-white hover:bg-[#124a9c] disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Crear contraseña y continuar
          </button>
          <Link href="/login" className="block text-center text-xs font-semibold text-slate-500 hover:text-primary">
            Cancelar
          </Link>
        </form>
      </div>
    </div>
  )
}

export default function CreatePasswordAfterLinkPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white font-poppins">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      }
    >
      <CreatePasswordInner />
    </Suspense>
  )
}
