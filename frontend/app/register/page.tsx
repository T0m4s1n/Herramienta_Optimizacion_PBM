'use client'

import { useRef, useState } from 'react'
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
import { startGithubOAuth, startGoogleOAuth } from '@/lib/oauthRedirect'
import { securePasswordSchema } from '@/lib/passwordPolicy'
import ReCAPTCHA from 'react-google-recaptcha'

const registerSchema = z.object({
  firstName: z.string().min(2, 'El nombre es requerido'),
  lastName: z.string().min(2, 'El apellido es requerido'),
  email: z.string().email('Correo electrónico inválido'),
  password: securePasswordSchema,
  acceptTerms: z.boolean().refine(v => v === true, {
    message: 'Debes aceptar los términos de servicio',
  }),
})

type RegisterValues = z.infer<typeof registerSchema>

const RECAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ?? ''

export default function RegisterPage() {
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [focusedField, setFocusedField] = useState<string | null>(null)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const recaptchaRef = useRef<ReCAPTCHA>(null)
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
    if (RECAPTCHA_SITE_KEY && !captchaToken) {
      setError('root', { message: 'Completa el captcha antes de continuar.' })
      return
    }
    setIsLoading(true)
    const displayName = `${data.firstName} ${data.lastName}`.trim()
    const saved = await registerStoredAccount({
      email: data.email,
      name: displayName,
      password: data.password,
    })
    setIsLoading(false)
    if (!saved.ok) {
      recaptchaRef.current?.reset()
      setCaptchaToken(null)
      setError('email', {
        message:
          saved.reason === 'EMAIL_TAKEN'
            ? 'Este correo ya está registrado. Inicia sesión o usa otro correo.'
            : 'No se pudo crear la cuenta. Inténtalo nuevamente.',
      })
      return
    }
    login(saved.user, saved.token)
    router.push('/projects/new')
  }

  const registerWithOAuth = (provider: 'google' | 'github') => {
    const ok =
      provider === 'google' ? startGoogleOAuth('/projects/new') : startGithubOAuth('/projects/new')
    if (!ok) {
      setError('root', {
        message:
          provider === 'google'
            ? 'Google OAuth no está configurado en el frontend (NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID).'
            : 'GitHub OAuth no está configurado en el frontend (NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID).',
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

      {/* Layout sin scroll: h-screen + flex con overflow controlado. La columna
       *  izquierda (hidden < lg) reduce su jerarquía visual; la columna derecha
       *  con la tarjeta del form se ajusta para entrar en ~720-900px de alto. */}
      <div className="container relative z-10 mx-auto flex h-screen flex-col px-4 py-4 lg:px-8 lg:py-5">
        <div className="mb-3 lg:mb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver
          </Link>
        </div>

        <div className="grid flex-1 items-center gap-8 lg:grid-cols-2 lg:gap-16">
          {/* Left Column: Info */}
          <div className="hidden space-y-7 lg:block">
            <h1 className="text-3xl font-bold leading-tight text-white lg:text-4xl">
              Únete a Wordy y crea el futuro de tus proyectos.
            </h1>

            <div className="space-y-5">
              {features.map((feature, i) => (
                <motion.div
                  key={i}
                  initial={{ x: -20, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ delay: i * 0.1 }}
                  className="flex gap-3"
                >
                  <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/20">
                    <Check className="h-3 w-3 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">{feature.title}</h3>
                    <p className="mt-0.5 text-sm text-white/80">{feature.desc}</p>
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
              className="w-full max-w-[440px] rounded-[28px] bg-card p-6 shadow-2xl lg:p-8"
            >
              <div className="text-center">
                <h2 className="text-2xl font-bold text-card-foreground">Crear cuenta</h2>
                <p className="mt-1 text-xs font-medium text-slate-600">
                  Empieza tu viaje con nosotros hoy mismo.
                </p>
              </div>

              <div className="mt-5 space-y-4">
                {errors.root && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700">
                    {errors.root.message}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => registerWithOAuth('google')}
                    title="Registrarse o entrar con Google"
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 py-2.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 sm:text-sm"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden>
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 12-4.53z" fill="#EA4335" />
                    </svg>
                    Google
                  </button>
                  <button
                    type="button"
                    onClick={() => registerWithOAuth('github')}
                    title="Registrarse o entrar con GitHub"
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 py-2.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 sm:text-sm"
                  >
                    <svg className="h-4 w-4 shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
                      <path
                        fillRule="evenodd"
                        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                        clipRule="evenodd"
                      />
                    </svg>
                    GitHub
                  </button>
                </div>

                <div className="relative flex items-center">
                  <div className="flex-grow border-t border-slate-200"></div>
                  <span className="mx-3 shrink text-[10px] uppercase font-bold text-slate-500">o correo electrónico</span>
                  <div className="flex-grow border-t border-slate-200"></div>
                </div>

                <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    {/* First Name */}
                    <div className="space-y-0.5">
                      <label className={cn("text-[10px] font-bold transition-colors", focusedField === 'firstName' ? "text-primary" : "text-slate-600")}>NOMBRE</label>
                      <input
                        {...register('firstName')}
                        onFocus={() => setFocusedField('firstName')}
                        onBlur={() => setFocusedField(null)}
                        className="input-minimalist w-full text-sm text-card-foreground font-medium"
                        placeholder="Tu nombre"
                      />
                      {errors.firstName && <p className="text-[10px] text-red-500">{errors.firstName.message}</p>}
                    </div>
                    {/* Last Name */}
                    <div className="space-y-0.5">
                      <label className={cn("text-[10px] font-bold transition-colors", focusedField === 'lastName' ? "text-primary" : "text-slate-600")}>APELLIDO</label>
                      <input
                        {...register('lastName')}
                        onFocus={() => setFocusedField('lastName')}
                        onBlur={() => setFocusedField(null)}
                        className="input-minimalist w-full text-sm text-card-foreground font-medium"
                        placeholder="Tu apellido"
                      />
                      {errors.lastName && <p className="text-[10px] text-red-500">{errors.lastName.message}</p>}
                    </div>
                  </div>

                  {/* Email */}
                  <div className="space-y-0.5">
                    <label className={cn("text-[10px] font-bold transition-colors", focusedField === 'email' ? "text-primary" : "text-slate-600")}>CORREO ELECTRÓNICO</label>
                    <input
                      {...register('email')}
                      onFocus={() => setFocusedField('email')}
                      onBlur={() => setFocusedField(null)}
                      className="input-minimalist w-full text-sm text-card-foreground font-medium"
                      placeholder="correo@ejemplo.com"
                    />
                    {errors.email && <p className="text-[10px] text-red-500">{errors.email.message}</p>}
                  </div>

                  {/* Password */}
                  <div className="space-y-0.5">
                    <label className={cn("text-[10px] font-bold transition-colors", focusedField === 'password' ? "text-primary" : "text-slate-600")}>CONTRASEÑA</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        {...register('password')}
                        onFocus={() => setFocusedField('password')}
                        onBlur={() => setFocusedField(null)}
                        className="input-minimalist w-full pr-9 text-sm text-card-foreground font-medium"
                        placeholder="Mínimo 8 caracteres"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-0 top-1.5 text-slate-400 hover:text-primary transition-colors"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {errors.password && <p className="text-[10px] text-red-500">{errors.password.message}</p>}
                  </div>

                  {/* Terms */}
                  <div className="flex items-start gap-2 pt-1">
                    <div className="relative flex h-4 items-center">
                      <input
                        type="checkbox"
                        {...register('acceptTerms')}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-primary focus:ring-primary accent-primary cursor-pointer"
                      />
                    </div>
                    <label className="text-[11px] leading-snug text-slate-600 font-medium cursor-pointer">
                      Acepto los <Link href="/legal#terminos" className="font-bold text-primary hover:underline">Términos</Link> y la <Link href="/legal#privacidad" className="font-bold text-primary hover:underline">Política de privacidad</Link>.
                    </label>
                  </div>
                  {errors.acceptTerms && <p className="text-[10px] text-red-500 font-semibold">{errors.acceptTerms.message}</p>}

                  {RECAPTCHA_SITE_KEY && (
                    <div className="flex justify-center">
                      <ReCAPTCHA
                        ref={recaptchaRef}
                        sitekey={RECAPTCHA_SITE_KEY}
                        onChange={(token) => setCaptchaToken(token)}
                        onExpired={() => setCaptchaToken(null)}
                        hl="es"
                      />
                    </div>
                  )}

                  {/* CTA Button */}
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    disabled={isLoading || (!!RECAPTCHA_SITE_KEY && !captchaToken)}
                    className="flex w-full items-center justify-center rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:shadow-primary/30 disabled:opacity-50"
                  >
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Crear mi cuenta'}
                  </motion.button>
                </form>

                <p className="text-center text-xs text-slate-500">
                  ¿Ya tienes cuenta?{' '}
                  <Link href="/login" className="font-bold text-primary hover:underline">
                    Inicia sesión
                  </Link>
                </p>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Footer compacto — solo desktop; en mobile el form ya ocupa toda la
         *  altura disponible y el footer estorba. */}
        <footer className="mt-3 hidden items-center justify-between gap-4 border-t border-white/5 pt-3 text-[10px] text-white/40 sm:flex">
          <p>© 2026 Wordy. Todos los derechos reservados.</p>
          <div className="flex gap-4">
            <Link href="/legal#privacidad" className="hover:text-white">Privacidad</Link>
            <Link href="/legal#terminos" className="hover:text-white">Términos</Link>
            <Link href="/help" className="hover:text-white">Ayuda</Link>
          </div>
        </footer>
      </div>
    </div>
  )
}
