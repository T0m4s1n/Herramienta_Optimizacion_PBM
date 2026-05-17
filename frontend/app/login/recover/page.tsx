'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { motion } from 'framer-motion'
import { Loader2, Eye, EyeOff, Rocket } from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/lib/AuthContext'
import { recoverWithBackupCode } from '@/lib/twoFactor'
import { cn } from '@/lib/utils'

const schema = z.object({
  email: z.string().email('Correo inválido'),
  password: z.string().min(1, 'Contraseña requerida'),
  backupCode: z.string().min(1, 'Código requerido'),
})

type FormValues = z.infer<typeof schema>

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/35'

export default function RecoverAccountPage() {
  const { login } = useAuth()
  const router = useRouter()
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [remainingCodes, setRemainingCodes] = useState<number | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  const onSubmit = async (data: FormValues) => {
    setIsLoading(true)
    const result = await recoverWithBackupCode(data.email, data.password, data.backupCode)
    setIsLoading(false)
    if (!result.ok) {
      const msg =
        result.reason === 'INVALID_CREDENTIALS'
          ? 'Correo o contraseña incorrectos.'
          : result.reason === 'INVALID_BACKUP_CODE'
            ? 'Código de respaldo inválido o ya utilizado.'
            : 'No se pudo iniciar sesión.'
      setError('root', { message: msg })
      return
    }
    login(result.user, result.token)
    setRemainingCodes(result.remainingBackupCodes)
    setTimeout(() => router.push('/proyectos/nuevo'), 1500)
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
            <h1 className="text-3xl font-bold text-primary">Recuperar acceso</h1>
            <p className="text-sm font-medium text-slate-500">
              Usa un código de respaldo para entrar a tu cuenta.
            </p>
          </div>

          {remainingCodes !== null ? (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-center">
              <p className="font-semibold text-emerald-800">Acceso restaurado</p>
              <p className="text-sm text-slate-600">
                Te quedan <span className="font-semibold text-slate-900">{remainingCodes}</span> códigos de
                respaldo. Considera regenerarlos desde ajustes de seguridad.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium text-slate-700">Correo electrónico</label>
                <input {...register('email')} type="email" autoComplete="email" className={inputClass} />
                {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-slate-700">Contraseña</label>
                <div className="relative">
                  <input
                    {...register('password')}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    className={cn(inputClass, 'pr-10')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-slate-700">Código de respaldo</label>
                <input
                  {...register('backupCode')}
                  type="text"
                  placeholder="xxxx-xxxx"
                  className={cn(inputClass, 'font-mono')}
                />
                {errors.backupCode && <p className="text-xs text-red-600">{errors.backupCode.message}</p>}
              </div>

              {errors.root && <p className="text-center text-sm text-red-600">{errors.root.message}</p>}

              <button
                type="submit"
                disabled={isLoading}
                className={cn(
                  'flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition',
                  isLoading
                    ? 'cursor-not-allowed bg-slate-200 text-slate-400'
                    : 'bg-[#185ABD] text-white shadow-sm hover:bg-[#124a9c]',
                )}
              >
                {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Recuperar acceso
              </button>
            </form>
          )}

          <p className="text-center text-sm text-slate-400">
            <Link href="/login/verify" className="font-medium transition hover:text-slate-600">
              ← Tengo mi app de autenticación
            </Link>
          </p>
        </motion.div>
      </div>
    </div>
  )
}
