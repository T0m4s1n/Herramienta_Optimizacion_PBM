'use client'

import { useState, useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { motion } from 'framer-motion'
import { ArrowRight, Eye, EyeOff, Loader2, Sparkles } from 'lucide-react'
import ReCAPTCHA from 'react-google-recaptcha'
import Image from 'next/image'

// Custom GitHub Icon since it might not be exported as 'Github' in some versions
const GithubIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="currentColor" viewBox="0 0 24 24">
    <path fillRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" clipRule="evenodd" />
  </svg>
)
import { useAuth } from '@/lib/AuthContext'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import Link from 'next/link'
import GranularBackground from '@/components/GranularBackground'
import { loginWithPassword } from '@/lib/authAccounts'
import { storePending2FA } from '@/lib/twoFactor'
import {
  clearLinkPasswordOAuthContext,
  startGithubOAuth,
  startGithubOAuthLinkPassword,
  startGoogleOAuth,
  startGoogleOAuthLinkPassword,
} from '@/lib/oauthRedirect'

const loginSchema = z.object({
  email: z.string().email('Correo electrónico inválido'),
  password: z.string().min(1, 'La contraseña es requerida'),
})

type LoginValues = z.infer<typeof loginSchema>

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const recaptchaRef = useRef<ReCAPTCHA>(null)
  const [resetOkBanner, setResetOkBanner] = useState(false)
  const [deletedOkBanner, setDeletedOkBanner] = useState(false)
  const [linkAlreadyBanner, setLinkAlreadyBanner] = useState(false)
  const [sessionExpiredBanner, setSessionExpiredBanner] = useState(false)
  const [oauthCollision, setOauthCollision] = useState<{ email: string; providers: Array<'google' | 'github'> } | null>(
    null
  )
  const { login } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (typeof window === 'undefined') return
    const sp = new URLSearchParams(window.location.search)
    if (sp.get('reset') === 'ok') {
      setResetOkBanner(true)
      window.history.replaceState({}, '', '/login')
      return
    }
    if (sp.get('deleted') === 'ok') {
      setDeletedOkBanner(true)
      window.history.replaceState({}, '', '/login')
    }
    if (sp.get('link') === 'already') {
      setLinkAlreadyBanner(true)
      window.history.replaceState({}, '', '/login')
    }
    if (sp.get('reason') === 'session_expired') {
      setSessionExpiredBanner(true)
      const next = sp.get('next')
      const qs = next ? `?next=${encodeURIComponent(next)}` : ''
      window.history.replaceState({}, '', `/login${qs}`)
    }
  }, [])

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  })

  const onSubmit = async (data: LoginValues) => {
    clearErrors('root')
    if (!captchaToken) {
      setError('root', { message: 'Completa el captcha antes de continuar.' })
      return
    }
    setIsLoading(true)
    const result = await loginWithPassword({ email: data.email, password: data.password })
    if (!result.ok) {
      setIsLoading(false)
      recaptchaRef.current?.reset()
      setCaptchaToken(null)
      if (result.reason === 'ACCOUNT_EXISTS_WITH_OAUTH') {
        if (!result.providers?.length) {
          setError('root', { message: 'No se pudo determinar cómo iniciaste sesión. Usa Google o GitHub desde arriba.' })
          return
        }
        setOauthCollision({
          email: data.email.trim().toLowerCase(),
          providers: result.providers,
        })
        return
      }
      const msg =
        result.reason === 'INVALID_CREDENTIALS' ? 'Correo o contraseña incorrectos.' : 'No se pudo iniciar sesión.'
      setError('root', { message: msg })
      return
    }

    if (result.kind === 'requires_2fa') {
      storePending2FA({ pendingToken: result.pendingToken, expiresAt: result.expiresAt })
      setIsLoading(false)
      const nextAfterLogin =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next') || '/projects/new'
          : '/projects/new'
      router.push(`/login/verify?next=${encodeURIComponent(nextAfterLogin)}`)
      return
    }

    login(result.user, result.token)

    setIsLoading(false)
    const nextAfterLogin =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('next') || '/projects/new'
        : '/projects/new'
    router.push(nextAfterLogin)
  }

  const loginNextParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('next') || undefined
      : undefined

  const runSocialLogin = (provider: 'google' | 'github') => {
    clearErrors('root')
    const next = loginNextParam
    const ok =
      provider === 'google' ? startGoogleOAuth(next) : startGithubOAuth(next)
    if (!ok) {
      setError('root', {
        message:
          provider === 'google'
            ? 'Google OAuth no está configurado en el frontend (NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID).'
            : 'GitHub OAuth no está configurado en el frontend (NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID).',
      })
    }
  }

  const runOAuthLinkFlow = (provider: 'google' | 'github') => {
    if (!oauthCollision) return
    clearErrors('root')
    const ok =
      provider === 'google'
        ? startGoogleOAuthLinkPassword(oauthCollision.email, loginNextParam)
        : startGithubOAuthLinkPassword(oauthCollision.email, loginNextParam)
    if (!ok) {
      setError('root', {
        message:
          provider === 'google'
            ? 'Google OAuth no está configurado en el frontend (NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID).'
            : 'GitHub OAuth no está configurado en el frontend (NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID).',
      })
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-white font-poppins">
      {/* Left Column - 30% */}
      <div className="w-full lg:w-[35%] xl:w-[30%] bg-white px-8 py-6 lg:px-12 lg:py-8 flex flex-col relative z-10 shadow-xl lg:shadow-none overflow-y-auto">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 mb-6">
          <Image
            src="/wordy-logo.png"
            alt="Logo Wordy"
            width={40}
            height={40}
            className="h-10 w-10 rounded-xl object-contain"
            priority
          />
          <span className="text-xl font-bold tracking-tight text-slate-900">Wordy</span>
        </Link>

        <div className="flex-1 flex flex-col justify-center max-w-sm mx-auto w-full">
          {oauthCollision && (
            <div className="mb-8 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-5 text-sm text-slate-800">
              <p className="font-bold text-amber-950">Ya tienes una cuenta con ese correo</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                Iniciaste antes con:
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {oauthCollision.providers.includes('google') && (
                  <li className="rounded-full bg-white px-3 py-1 text-xs font-bold shadow-sm ring-1 ring-slate-200">
                    Google
                  </li>
                )}
                {oauthCollision.providers.includes('github') && (
                  <li className="rounded-full bg-white px-3 py-1 text-xs font-bold shadow-sm ring-1 ring-slate-200">
                    GitHub
                  </li>
                )}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                Para añadir una contraseña, verifica tu identidad con uno de estos métodos.
              </p>
              <div className="mt-4 flex flex-col gap-2">
                {oauthCollision.providers.includes('google') && (
                  <button
                    type="button"
                    onClick={() => runOAuthLinkFlow('google')}
                    className="rounded-xl border border-slate-400 bg-white py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    Continuar con Google
                  </button>
                )}
                {oauthCollision.providers.includes('github') && (
                  <button
                    type="button"
                    onClick={() => runOAuthLinkFlow('github')}
                    className="rounded-xl border border-slate-400 bg-white py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    Continuar con GitHub
                  </button>
                )}
              </div>
              <button
                type="button"
                className="mt-4 text-xs font-bold text-primary underline"
                onClick={() => {
                  setOauthCollision(null)
                  clearLinkPasswordOAuthContext()
                }}
              >
                ← Volver al inicio de sesión
              </button>
            </div>
          )}

          <h1 className="text-3xl font-bold text-primary mb-1">
            Bienvenido
          </h1>
          <p className="text-sm text-slate-500 mb-5 font-medium">
            ¿No tienes cuenta? <Link href="/register" className="text-primary font-bold hover:underline">Regístrate</Link>
          </p>

          <div className="space-y-3 mb-5">
            <button
              type="button"
              onClick={() => runSocialLogin('google')}
              title="Iniciar sesión con Google"
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-400 bg-white py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 12-4.53z" fill="#EA4335" />
              </svg>
              Google
            </button>
            <button
              type="button"
              onClick={() => runSocialLogin('github')}
              title="Iniciar sesión con GitHub"
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-400 bg-white py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <GithubIcon className="h-5 w-5" />
              GitHub
            </button>
          </div>

          <div className="relative flex items-center mb-5">
            <div className="flex-grow border-t border-slate-400"></div>
            <span className="mx-4 shrink text-[10px] uppercase font-bold text-slate-400">O con correo y contraseña</span>
            <div className="flex-grow border-t border-slate-400"></div>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {resetOkBanner && (
              <p className="rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-center text-xs font-bold text-primary">
                Contraseña actualizada. Inicia sesión con tu nueva contraseña.
              </p>
            )}
            {deletedOkBanner && (
              <p className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-center text-xs font-bold text-blue-700">
                Cuenta eliminada correctamente.
              </p>
            )}
            {linkAlreadyBanner && (
              <p className="rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-center text-xs font-bold text-primary">
                Ya tienes una contraseña configurada. Inicia sesión normalmente con correo y contraseña.
              </p>
            )}
            {sessionExpiredBanner && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs font-bold text-amber-800">
                Tu sesión expiró por inactividad. Vuelve a iniciar sesión para continuar.
              </p>
            )}
            {errors.root && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700">
                {errors.root.message}
              </p>
            )}
            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-900">Correo Electrónico</label>
              <div className="relative group">
                <input
                  {...register('email')}
                  className={cn(
                    "w-full rounded-lg border border-slate-400 bg-white px-4 py-2.5 text-sm transition-all focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/5 placeholder:text-slate-400",
                    errors.email && "border-red-500"
                  )}
                  placeholder="ejemplo@correo.com"
                  autoComplete="email"
                />
              </div>
              {errors.email && <p className="text-[10px] text-red-500 font-medium">{errors.email.message}</p>}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-900">Contraseña</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  {...register('password')}
                  className={cn(
                    "w-full rounded-lg border border-slate-400 px-4 py-2.5 text-sm transition-all focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/5 placeholder:text-slate-500",
                    errors.password && "border-red-500"
                  )}
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-3.5 text-slate-400 hover:text-primary transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <div className="text-right">
                <Link href="/forgot-password" className="text-xs font-bold text-primary hover:underline">
                  ¿Olvidaste tu contraseña?
                </Link>
              </div>
              {errors.password && <p className="text-[10px] text-red-500 font-medium">{errors.password.message}</p>}
            </div>

            <div className="flex justify-start">
              <ReCAPTCHA
                ref={recaptchaRef}
                sitekey={process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ?? ''}
                onChange={(token) => setCaptchaToken(token)}
                onExpired={() => setCaptchaToken(null)}
                hl="es"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={isLoading || !captchaToken}
                className="inline-flex items-center justify-center rounded-xl bg-slate-100 px-8 py-2.5 text-sm font-bold text-slate-900 transition-all hover:bg-slate-200 disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Iniciar sesión'}
              </button>
            </div>
          </form>
        </div>

        {/* Mobile Footer */}
        <div className="mt-auto pt-4 text-center lg:hidden">
          <p className="text-[10px] text-slate-400 font-medium">© 2026 Word2. Todos los derechos reservados.</p>
        </div>
      </div>

      {/* Right Column - 70% */}
      <div className="hidden lg:flex flex-1 bg-vue-dark relative overflow-hidden items-center p-20" data-theme="dark">
        <GranularBackground />

        <div className="relative z-10 max-w-xl">
          <motion.div
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-bold mb-8 uppercase tracking-wider">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              Próxima generación de gestión
            </div>

            <h2 className="text-6xl font-bold text-white mb-8 leading-[1.1] tracking-tight">
              Diseña tu éxito con <span className="text-primary">Wordy</span>.
            </h2>
            
            <p className="text-xl text-white/70 mb-10 leading-relaxed font-medium">
              La herramienta definitiva que combina simplicidad con potencia. 
              Organiza, colabora y escala tus proyectos como nunca antes.
            </p>

            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }}>
              <Link
                href="/explore"
                className={cn(
                  'group/eco relative inline-flex items-center gap-3 overflow-hidden rounded-2xl px-6 py-3.5',
                  'border border-white/15 bg-white/[0.07] font-semibold text-white shadow-lg shadow-black/25',
                  'backdrop-blur-md transition-all hover:border-primary/45 hover:bg-white/[0.12] hover:text-primary',
                  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
                )}
              >
                <Sparkles className="h-4 w-4 text-primary opacity-90 transition-transform group-hover/eco:rotate-12" aria-hidden />
                <span className="tracking-wide">Explora cómo otros usan Wordy</span>
                <motion.span className="text-primary transition-transform group-hover/eco:translate-x-1" aria-hidden>
                  <ArrowRight className="h-5 w-5" />
                </motion.span>
                <span className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-r from-transparent via-white/[0.07] to-transparent opacity-0 transition-opacity group-hover/eco:opacity-100" />
              </Link>
            </motion.div>
          </motion.div>
        </div>

        {/* Footer */}
        <div className="absolute bottom-10 left-20">
          <div className="flex items-center gap-6">
            <p className="text-xs text-white/30 font-medium">© 2026 Wordy Inc.</p>
            <div className="h-4 w-[1px] bg-white/10" />
            <Link href="/legal#privacidad" className="text-xs text-white/30 hover:text-white/60 transition-colors">Privacidad</Link>
            <Link href="/legal#terminos" className="text-xs text-white/30 hover:text-white/60 transition-colors">Términos</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
