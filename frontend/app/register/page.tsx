'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { motion } from 'framer-motion'
import { ArrowLeft, Check, Eye, EyeOff, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/AuthContext'
import GranularBackground from '@/components/GranularBackground'
import { registerStoredAccount } from '@/lib/authAccounts'
import { startGoogleOAuth } from '@/lib/oauthRedirect'
import { securePasswordSchema } from '@/lib/passwordPolicy'

const registerSchema = z.object({
  firstName: z.string().min(2, 'El nombre es requerido'),
  lastName: z.string().min(2, 'El apellido es requerido'),
  company: z.string().optional(),
  email: z.string().email('Correo electrónico inválido'),
  password: securePasswordSchema,
  acceptTerms: z.boolean().refine(v => v === true, {
    message: 'Debes aceptar los términos de servicio',
  }),
})

type RegisterValues = z.infer<typeof registerSchema>

export default function RegisterPage() {
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [focusedField, setFocusedField] = useState<string | null>(null)
  const { login } = useAuth()
  const router = useRouter()

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
  })

  const onSubmit = async (data: RegisterValues) => {
    setIsLoading(true)
    const displayName = `${data.firstName} ${data.lastName}`.trim()
    const saved = await registerStoredAccount({
      email: data.email,
      name: displayName,
      password: data.password,
    })
    setIsLoading(false)
    if (!saved.ok) {
      setError('email', {
        message:
          saved.reason === 'EMAIL_TAKEN'
            ? 'Este correo ya está registrado. Inicia sesión o usa otro correo.'
            : 'No se pudo crear la cuenta. Inténtalo nuevamente.',
      })
      return
    }
    login(saved.user, saved.token)
    router.push('/proyectos/nuevo')
  }

  const registerWithGoogle = () => {
    if (!startGoogleOAuth('/proyectos/nuevo')) {
      setError('root', {
        message:
          'Google OAuth no está configurado en el frontend (NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID).',
      })
    }
  }

  const features = [
    { title: 'Gestión Centralizada', desc: 'Controla todos tus proyectos desde un solo panel intuitivo.' },
    { title: 'Colaboración en Tiempo Real', desc: 'Trabaja con tu equipo simultáneamente sin fricciones.' },
    { title: 'Seguridad Empresarial', desc: 'Tus datos están protegidos con encriptación de grado militar.' },
  ]

  return (
    <div className="relative min-h-screen overflow-hidden bg-vue-dark font-poppins" data-theme="dark">
      <GranularBackground />

      <div className="container relative z-10 mx-auto flex min-h-screen flex-col px-4 py-8 lg:px-8">
        <div className="mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver
          </Link>
        </div>

        <div className="grid flex-1 items-center gap-12 lg:grid-cols-2 lg:gap-20">
          {/* Left Column: Info */}
          <div className="hidden space-y-12 lg:block">
            <h1 className="text-4xl font-bold leading-tight text-white lg:text-5xl">
              Únete a Wordy y crea el futuro de tus proyectos.
            </h1>
            
            <div className="space-y-8">
              {features.map((feature, i) => (
                <motion.div
                  key={i}
                  initial={{ x: -20, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ delay: i * 0.1 }}
                  className="flex gap-4"
                >
                  <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/20">
                    <Check className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">{feature.title}</h3>
                    <p className="mt-1 text-white/80">{feature.desc}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>

          {/* Right Column: Card */}
          <div className="flex justify-center lg:justify-end">
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="w-full max-w-[460px] rounded-[32px] bg-card p-8 shadow-2xl lg:p-12"
            >
              <div className="text-center">
                <h2 className="text-3xl font-bold text-card-foreground">Crear cuenta</h2>
                <p className="mt-2 text-sm font-medium text-slate-600">
                  Empieza tu viaje con nosotros hoy mismo.
                </p>
              </div>

              <div className="mt-8 space-y-6">
                {errors.root && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700">
                    {errors.root.message}
                  </p>
                )}
                {/* Google Auth */}
                <button
                  type="button"
                  onClick={registerWithGoogle}
                  title="Registrarse o entrar con Google"
                  className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 12-4.53z" fill="#EA4335" />
                  </svg>
                  Registrarse con Google
                </button>

                <div className="relative flex items-center py-2">
                  <div className="flex-grow border-t border-slate-200"></div>
                  <span className="mx-4 shrink text-xs uppercase font-bold text-slate-500">o correo electrónico</span>
                  <div className="flex-grow border-t border-slate-200"></div>
                </div>

                <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    {/* First Name */}
                    <div className="space-y-1">
                      <label className={cn("text-xs font-bold transition-colors", focusedField === 'firstName' ? "text-primary" : "text-slate-600")}>NOMBRE</label>
                      <input
                        {...register('firstName')}
                        onFocus={() => setFocusedField('firstName')}
                        onBlur={() => setFocusedField(null)}
                        className="input-minimalist w-full text-card-foreground font-medium"
                        placeholder="Ej. Alex"
                      />
                      {errors.firstName && <p className="text-[10px] text-red-500">{errors.firstName.message}</p>}
                    </div>
                    {/* Last Name */}
                    <div className="space-y-1">
                      <label className={cn("text-xs font-bold transition-colors", focusedField === 'lastName' ? "text-primary" : "text-slate-600")}>APELLIDO</label>
                      <input
                        {...register('lastName')}
                        onFocus={() => setFocusedField('lastName')}
                        onBlur={() => setFocusedField(null)}
                        className="input-minimalist w-full text-card-foreground font-medium"
                        placeholder="Ej. García"
                      />
                      {errors.lastName && <p className="text-[10px] text-red-500">{errors.lastName.message}</p>}
                    </div>
                  </div>

                  {/* Company */}
                  <div className="space-y-1">
                    <label className={cn("text-xs font-bold transition-colors", focusedField === 'company' ? "text-primary" : "text-slate-600")}>EMPRESA (OPCIONAL)</label>
                    <input
                      {...register('company')}
                      onFocus={() => setFocusedField('company')}
                      onBlur={() => setFocusedField(null)}
                      className="input-minimalist w-full text-card-foreground font-medium"
                      placeholder="Ej. InnovaTech S.A."
                    />
                  </div>

                  {/* Email */}
                  <div className="space-y-1">
                    <label className={cn("text-xs font-bold transition-colors", focusedField === 'email' ? "text-primary" : "text-slate-600")}>CORREO ELECTRÓNICO</label>
                    <input
                      {...register('email')}
                      onFocus={() => setFocusedField('email')}
                      onBlur={() => setFocusedField(null)}
                      className="input-minimalist w-full text-card-foreground font-medium"
                      placeholder="alex.garcia@empresa.com"
                    />
                    {errors.email && <p className="text-[10px] text-red-500">{errors.email.message}</p>}
                  </div>

                  {/* Password */}
                  <div className="space-y-1">
                    <label className={cn("text-xs font-bold transition-colors", focusedField === 'password' ? "text-primary" : "text-slate-600")}>CONTRASEÑA</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        {...register('password')}
                        onFocus={() => setFocusedField('password')}
                        onBlur={() => setFocusedField(null)}
                        className="input-minimalist w-full pr-10 text-card-foreground font-medium"
                        placeholder="Escribe una contraseña segura"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-0 top-2 text-slate-400 hover:text-primary transition-colors"
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                    {errors.password && <p className="text-[10px] text-red-500">{errors.password.message}</p>}
                  </div>

                  {/* Terms */}
                  <div className="flex items-start gap-3">
                    <div className="relative flex h-5 items-center">
                      <input
                        type="checkbox"
                        {...register('acceptTerms')}
                        className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary accent-primary cursor-pointer"
                      />
                    </div>
                    <label className="text-xs leading-relaxed text-slate-600 font-medium cursor-pointer">
                      Acepto los <Link href="/terms" className="font-bold text-primary hover:underline">Términos de servicio</Link> y la <Link href="/privacy" className="font-bold text-primary hover:underline">Política de privacidad</Link>.
                    </label>
                  </div>
                  {errors.acceptTerms && <p className="text-[10px] text-red-500 font-semibold">{errors.acceptTerms.message}</p>}

                  {/* CTA Button */}
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    disabled={isLoading}
                    className="flex w-full items-center justify-center rounded-2xl bg-primary py-4 text-sm font-bold text-primary-foreground shadow-xl shadow-primary/20 transition-all hover:shadow-primary/30 disabled:opacity-50"
                  >
                    {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Crear mi cuenta'}
                  </motion.button>
                </form>

                <p className="text-center text-sm text-slate-500">
                  ¿Ya tienes cuenta?{' '}
                  <Link href="/login" className="font-bold text-primary hover:underline">
                    Inicia sesión
                  </Link>
                </p>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-auto flex flex-col items-center justify-between gap-4 border-t border-white/5 py-8 text-xs text-white/40 sm:flex-row">
          <p>© 2026 Wordy. Todos los derechos reservados.</p>
          <div className="flex gap-6">
            <Link href="/privacy" className="hover:text-white">Privacidad</Link>
            <Link href="/terms" className="hover:text-white">Términos</Link>
            <Link href="/help" className="hover:text-white">Ayuda</Link>
          </div>
        </footer>
      </div>
    </div>
  )
}
