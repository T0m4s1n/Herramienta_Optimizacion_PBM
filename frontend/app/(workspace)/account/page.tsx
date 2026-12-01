'use client'

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  ShieldAlert,
  Trash2,
  User as UserIcon,
} from 'lucide-react'
import { useAuth, type User } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'

const MAX_AVATAR_BYTES = 600 * 1024
const ACCEPTED_IMAGE = /^image\/(jpeg|png|webp|gif)$/i

const profileSchema = z.object({
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(80, 'Máximo 80 caracteres'),
  email: z.string().trim().email('Correo electrónico no válido'),
  phone: z
    .string()
    .refine((v) => !v.trim() || /^[\d\s+().-]{7,}$/.test(v.trim()), {
      message: 'Introduce un teléfono válido o déjalo vacío',
    }),
  organization: z.string().max(120, 'Máximo 120 caracteres'),
})

type ProfileForm = z.infer<typeof profileSchema>

/* ------------------------------------------------------------------------- */

function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[#E1DFDD] bg-white shadow-sm">
      <header className="border-b border-[#EDEBE9] px-5 py-4 sm:px-6">
        <h2 className="text-[15px] font-semibold text-[#323130]">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-[#605E5C]">{description}</p>}
      </header>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </section>
  )
}

function Field({
  id,
  label,
  optional,
  icon,
  hint,
  error,
  trailing,
  children,
}: {
  id: string
  label: string
  optional?: boolean
  icon: ReactNode
  hint?: ReactNode
  error?: string
  trailing?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-center gap-1.5 text-[13px] font-medium text-[#323130]">
        {label}
        {optional && <span className="text-xs font-normal text-[#8A8886]">· opcional</span>}
      </label>
      <div
        className={cn(
          'flex items-center gap-2 rounded-md border bg-white px-3 transition focus-within:ring-2',
          error
            ? 'border-[#A4262C] focus-within:ring-[#A4262C]/15'
            : 'border-[#C8C6C4] hover:border-[#8A8886] focus-within:border-[#185ABD] focus-within:ring-[#185ABD]/15'
        )}
      >
        <span className="shrink-0 text-[#8A8886]">{icon}</span>
        {children}
        {trailing}
      </div>
      {error ? (
        <p className="flex items-center gap-1 text-xs font-medium text-[#A4262C]" role="alert">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-[#605E5C]">{hint}</p>
      )}
    </div>
  )
}

const inputClass =
  'h-10 w-full min-w-0 bg-transparent text-sm text-[#323130] placeholder:text-[#A19F9D] outline-none disabled:cursor-not-allowed disabled:text-[#605E5C]'

function ProviderBadge({ provider }: { provider: 'google' | 'github' | 'email' }) {
  const label = provider === 'google' ? 'Google' : provider === 'github' ? 'GitHub' : 'Correo y contraseña'
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E1DFDD] bg-[#FAF9F8] px-2.5 py-1 text-xs font-medium text-[#323130]">
      {provider === 'google' && (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
          <path fill="#4285F4" d="M22.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-7.9z" />
          <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
          <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8l3.7-2.8z" />
          <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
        </svg>
      )}
      {provider === 'github' && (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-[#24292F]" aria-hidden>
          <path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0C17.6 4.8 18.6 5.1 18.6 5.1c.7 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5z" />
        </svg>
      )}
      {provider === 'email' && <Mail className="h-3.5 w-3.5 text-[#605E5C]" />}
      {label}
    </span>
  )
}

/* ------------------------------------------------------------------------- */

export default function CuentaPerfilPage() {
  const router = useRouter()
  const { user, updateProfile, isAuthenticated, sessionReady } = useAuth()
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  /** undefined = no local change (show the saved avatar); null = removed; string = new image. */
  const [avatarDraft, setAvatarDraft] = useState<string | null | undefined>(undefined)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: '', email: '', phone: '', organization: '' },
  })

  const nameWatch = useWatch({ control, name: 'name' })

  useEffect(() => {
    if (!sessionReady) return
    if (!isAuthenticated) router.replace('/login')
  }, [sessionReady, isAuthenticated, router])

  useEffect(() => {
    if (!user) return
    reset({
      name: user.name,
      email: user.email,
      phone: user.phone ?? '',
      organization: user.organization ?? '',
    })
  }, [user, reset])

  useEffect(() => {
    if (!saved) return
    const t = window.setTimeout(() => setSaved(false), 4000)
    return () => window.clearTimeout(t)
  }, [saved])

  const savedAvatar = user?.avatarUrl ?? null
  const avatar = avatarDraft === undefined ? savedAvatar : avatarDraft
  const avatarDirty = avatarDraft !== undefined && avatarDraft !== savedAvatar
  const hasChanges = isDirty || avatarDirty

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!hasChanges) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasChanges])

  const loadFile = (file: File | undefined) => {
    if (!file) return
    if (!ACCEPTED_IMAGE.test(file.type)) {
      setAvatarError('Usa una imagen JPG, PNG, WebP o GIF.')
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError(`La imagen pesa ${Math.round(file.size / 1024)} KB; el máximo es 600 KB.`)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarDraft(reader.result)
        setAvatarError(null)
      }
    }
    reader.readAsDataURL(file)
  }

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    loadFile(file)
  }

  const onDrop = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault()
    setDragging(false)
    loadFile(e.dataTransfer.files?.[0])
  }

  const discard = () => {
    if (!user) return
    reset()
    setAvatarDraft(undefined)
    setAvatarError(null)
    setSaveError(null)
  }

  const onSubmit = async (data: ProfileForm) => {
    if (!user) return
    setSaveError(null)
    const next: User = {
      email: data.email.trim(),
      name: data.name.trim(),
      phone: data.phone.trim(),
      organization: data.organization.trim(),
      avatarUrl: avatar ?? '',
    }
    const ok = await updateProfile(next)
    if (!ok) {
      setSaveError('No se pudieron guardar los cambios. Si cambiaste el correo, puede que ya esté en uso.')
      return
    }
    setAvatarDraft(undefined)
    setSaved(true)
  }

  if (!sessionReady || !user) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-[var(--background)] font-poppins">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  const initial = (nameWatch || user.name || user.email || '?').trim().charAt(0).toUpperCase() || 'U'
  const providers = user.socialProviders ?? []
  const loginMethods: Array<'google' | 'github' | 'email'> = [
    ...(user.emailEditable ? (['email'] as const) : []),
    ...providers,
  ]

  return (
    <div className="min-h-screen bg-[#F7F7F8] font-poppins">
      <div className="mx-auto max-w-5xl px-4 pb-32 pt-8 sm:px-6 sm:pt-10">
        {/* Heading */}
        <Link
          href="/projects"
          className="inline-flex items-center gap-1 text-sm font-medium text-[#605E5C] transition hover:text-[#323130]"
        >
          <ChevronLeft className="h-4 w-4" />
          Volver a proyectos
        </Link>
        <div className="mt-3 mb-8">
          <h1 className="text-2xl font-semibold tracking-tight text-[#323130] sm:text-[28px]">Tu perfil</h1>
          <p className="mt-1 text-sm text-[#605E5C]">
            Así te identificas en Wordy. Tu nombre y tu foto aparecen en el menú y en tus proyectos.
          </p>
        </div>

        <form
          id="profile-form"
          onSubmit={handleSubmit(onSubmit)}
          className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]"
        >
          <div className="min-w-0 space-y-6">
            {/* Photo */}
            <Card title="Foto de perfil" description="Haz clic en la foto o arrastra una imagen sobre ella.">
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => {
                    setAvatarError(null)
                    fileRef.current?.click()
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  aria-label="Cambiar foto de perfil"
                  className={cn(
                    'group relative h-24 w-24 shrink-0 overflow-hidden rounded-full ring-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#185ABD]',
                    dragging ? 'ring-2 ring-[#185ABD]' : 'ring-1 ring-[#E1DFDD]'
                  )}
                >
                  {avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element -- data: URLs / external avatars
                    <img src={avatar} alt="" className="h-full w-full object-cover" width={96} height={96} />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#185ABD] to-[#2B88D8] text-4xl font-semibold text-white">
                      {initial}
                    </span>
                  )}
                  <span
                    className={cn(
                      'absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-[#201F1E]/55 text-[11px] font-medium text-white transition-opacity',
                      dragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                    )}
                  >
                    <Camera className="h-5 w-5" />
                    {dragging ? 'Suelta aquí' : 'Cambiar'}
                  </span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  tabIndex={-1}
                  onChange={onFileChange}
                />

                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <p className="truncate text-lg font-semibold text-[#323130]">{nameWatch?.trim() || user.name}</p>
                  <p className="truncate text-sm text-[#605E5C]">{user.email}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarError(null)
                        fileRef.current?.click()
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#C8C6C4] bg-white px-3 text-xs font-semibold text-[#323130] transition hover:bg-[#F3F2F1]"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {avatar ? 'Cambiar foto' : 'Subir foto'}
                    </button>
                    {avatar && (
                      <button
                        type="button"
                        onClick={() => {
                          setAvatarDraft(null)
                          setAvatarError(null)
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold text-[#605E5C] transition hover:bg-[#FDE7E9] hover:text-[#A4262C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Quitar
                      </button>
                    )}
                  </div>
                  {avatarError ? (
                    <p className="mt-2 flex items-center justify-center gap-1 text-xs font-medium text-[#A4262C] sm:justify-start" role="alert">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {avatarError}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-[#8A8886]">JPG, PNG, WebP o GIF · máximo 600 KB.</p>
                  )}
                </div>
              </div>
            </Card>

            {/* Personal info */}
            <Card title="Información personal">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field
                    id="name"
                    label="Nombre completo"
                    icon={<UserIcon className="h-4 w-4" />}
                    error={errors.name?.message}
                    hint="Se usa en tus documentos (p. ej. en la portada de una tesis)."
                  >
                    <input id="name" autoComplete="name" className={inputClass} {...register('name')} />
                  </Field>
                </div>

                <div className="sm:col-span-2">
                  <Field
                    id="email"
                    label="Correo electrónico"
                    icon={<Mail className="h-4 w-4" />}
                    error={errors.email?.message}
                    trailing={!user.emailEditable ? <Lock className="h-4 w-4 shrink-0 text-[#8A8886]" /> : undefined}
                    hint={
                      user.emailEditable
                        ? 'Lo usas para iniciar sesión y recuperar tu contraseña.'
                        : `No se puede cambiar: tu cuenta se creó con ${
                            providers.includes('google') ? 'Google' : providers.includes('github') ? 'GitHub' : 'un proveedor externo'
                          }.`
                    }
                  >
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      disabled={!user.emailEditable}
                      className={inputClass}
                      {...register('email')}
                    />
                  </Field>
                </div>

                <Field
                  id="phone"
                  label="Teléfono"
                  optional
                  icon={<Phone className="h-4 w-4" />}
                  error={errors.phone?.message}
                >
                  <input
                    id="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="Con código de país"
                    className={inputClass}
                    {...register('phone')}
                  />
                </Field>

                <Field
                  id="organization"
                  label="Organización"
                  optional
                  icon={<Building2 className="h-4 w-4" />}
                  error={errors.organization?.message}
                >
                  <input
                    id="organization"
                    autoComplete="organization"
                    placeholder="Universidad, empresa…"
                    className={inputClass}
                    {...register('organization')}
                  />
                </Field>
              </div>
            </Card>
          </div>

          {/* Account summary */}
          <aside className="space-y-6">
            <Card title="Tu cuenta">
              <dl className="space-y-4 text-sm">
                <div>
                  <dt className="text-xs font-medium text-[#605E5C]">Inicias sesión con</dt>
                  <dd className="mt-1.5 flex flex-wrap gap-1.5">
                    {loginMethods.map((m) => (
                      <ProviderBadge key={m} provider={m} />
                    ))}
                  </dd>
                  {user.githubLogin && <dd className="mt-1.5 text-xs text-[#605E5C]">GitHub: @{user.githubLogin}</dd>}
                </div>
              </dl>

              <div className="mt-5 -mx-2 space-y-1 border-t border-[#EDEBE9] pt-3">
                <Link
                  href="/account/security"
                  className="group flex items-center gap-3 rounded-md px-2 py-2 transition hover:bg-[#F3F2F1]"
                >
                  {user.totpEnabled ? (
                    <ShieldCheck className="h-5 w-5 shrink-0 text-[#107C10]" />
                  ) : (
                    <ShieldAlert className="h-5 w-5 shrink-0 text-[#C19C00]" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-[#323130]">Verificación en dos pasos</span>
                    <span className={cn('block text-xs', user.totpEnabled ? 'text-[#107C10]' : 'text-[#605E5C]')}>
                      {user.totpEnabled ? 'Activada' : 'Desactivada · recomendada'}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#A19F9D] transition group-hover:translate-x-0.5" />
                </Link>
                {user.emailEditable && (
                  <Link
                    href="/account/password"
                    className="group flex items-center gap-3 rounded-md px-2 py-2 transition hover:bg-[#F3F2F1]"
                  >
                    <KeyRound className="h-5 w-5 shrink-0 text-[#605E5C]" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-[#323130]">Contraseña</span>
                      <span className="block text-xs text-[#605E5C]">Cambiar contraseña</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-[#A19F9D] transition group-hover:translate-x-0.5" />
                  </Link>
                )}
              </div>
            </Card>
          </aside>
        </form>
      </div>

      {/* Save bar: only when there are changes, or right after saving */}
      <AnimatePresence>
        {(hasChanges || saved || saveError) && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
          >
            <div className="flex w-full max-w-xl items-center gap-3 rounded-xl border border-[#E1DFDD] bg-white px-4 py-3 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.25)]">
              {saveError ? (
                <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-[#A4262C]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span className="min-w-0">{saveError}</span>
                </p>
              ) : hasChanges ? (
                <p className="min-w-0 flex-1 truncate text-sm font-semibold text-[#323130]">
                  <span className="sm:hidden">Sin guardar</span>
                  <span className="hidden sm:inline">Cambios sin guardar</span>
                </p>
              ) : (
                <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-[#107C10]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Perfil actualizado
                </p>
              )}
              {hasChanges && (
                <>
                  <button
                    type="button"
                    onClick={discard}
                    disabled={isSubmitting}
                    className="h-9 shrink-0 rounded-md px-3 text-sm font-semibold text-[#605E5C] transition hover:bg-[#F3F2F1] disabled:opacity-50"
                  >
                    Descartar
                  </button>
                  <button
                    type="submit"
                    form="profile-form"
                    disabled={isSubmitting}
                    className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md bg-[#185ABD] px-4 text-sm font-semibold text-white transition hover:bg-[#124a9c] disabled:opacity-60"
                  >
                    {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Guardar
                  </button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
