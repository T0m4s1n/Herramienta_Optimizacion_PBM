'use client'

import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ChevronLeft,
  Loader2,
  User as UserIcon,
  CheckCircle2,
  Camera,
  Trash2,
} from 'lucide-react'
import { useAuth, type User } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'

const MAX_AVATAR_BYTES = 600 * 1024

const profileSchema = z.object({
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
  email: z.string().email('Correo electrónico no válido'),
  phone: z
    .string()
    .refine(
      (v) => {
        const t = v.trim()
        if (!t) return true
        return /^[\d\s+().-]{7,}$/.test(t)
      },
      { message: 'Introduce un teléfono válido o déjalo vacío' }
    ),
  organization: z.string().max(120, 'Máximo 120 caracteres'),
})

type ProfileForm = z.infer<typeof profileSchema>

export default function CuentaPerfilPage() {
  const router = useRouter()
  const { user, updateProfile, isAuthenticated, sessionReady } = useAuth()
  const [saved, setSaved] = useState(false)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      organization: '',
    },
  })

  const nameWatch = watch('name')

  useEffect(() => {
    if (!sessionReady) return
    if (!isAuthenticated) router.replace('/login')
  }, [sessionReady, isAuthenticated, router])

  useEffect(() => {
    if (user) {
      reset({
        name: user.name,
        email: user.email,
        phone: user.phone ?? '',
        organization: user.organization ?? '',
      })
      setAvatarPreview(user.avatarUrl ?? null)
    }
  }, [user, reset])

  const onPickFile = () => {
    setAvatarError(null)
    fileRef.current?.click()
  }

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      setAvatarError('Usa JPG, PNG, WebP o GIF.')
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError('La imagen debe pesar menos de 600 KB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (typeof result === 'string') {
        setAvatarPreview(result)
        setAvatarError(null)
      }
    }
    reader.readAsDataURL(file)
  }

  const clearAvatar = () => {
    setAvatarPreview(null)
    setAvatarError(null)
  }

  const onSubmit = (data: ProfileForm) => {
    if (!user) return
    const org = data.organization.trim()
    const next: User = {
      email: data.email.trim(),
      name: data.name.trim(),
      phone: data.phone.trim() || undefined,
      organization: org || undefined,
    }
    if (avatarPreview) next.avatarUrl = avatarPreview
    updateProfile(next)
    setSaved(true)
    window.setTimeout(() => setSaved(false), 4000)
  }

  const initial = (user?.name || user?.email || '?').trim().charAt(0).toUpperCase() || 'U'

  if (!sessionReady || !user) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-[var(--background)] font-poppins">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 to-[var(--background)] font-poppins">
      <div className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4 sm:h-16 sm:px-6">
          <Link
            href="/proyectos"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
            aria-label="Volver a proyectos"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-base font-bold text-slate-900 sm:text-lg">Editar perfil</h1>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        <AnimatePresence>
          {saved && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="mb-6 flex items-center gap-2 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm font-bold text-primary"
            >
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              Perfil actualizado correctamente
            </motion.div>
          )}
        </AnimatePresence>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-24px_rgba(15,23,42,0.12)]"
        >
          {/* Hero: foto + nombre */}
          <div className="relative border-b border-slate-100 bg-gradient-to-br from-primary/[0.07] via-white to-slate-50/80 px-6 py-8 sm:px-10 sm:py-10">
            <div className="pointer-events-none absolute right-0 top-0 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
            <div className="relative flex flex-col items-center text-center sm:flex-row sm:items-center sm:text-left sm:gap-8">
              <div className="relative shrink-0">
                <div className="relative h-28 w-28 overflow-hidden rounded-full border-4 border-white bg-gradient-to-br from-primary to-emerald-600 shadow-lg ring-1 ring-slate-200/80 sm:h-32 sm:w-32">
                  {avatarPreview ? (
                    <img
                      src={avatarPreview}
                      alt=""
                      className="h-full w-full object-cover"
                      width={128}
                      height={128}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-4xl font-bold text-white sm:text-5xl">
                      {initial}
                    </span>
                  )}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  onChange={onFileChange}
                />
              </div>
              <div className="mt-6 min-w-0 flex-1 sm:mt-0">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Foto de perfil</p>
                <h2 className="mt-1 truncate text-2xl font-bold text-slate-900 sm:text-3xl">
                  {nameWatch?.trim() || user.name}
                </h2>
                <p className="mt-1 truncate text-sm text-slate-500">{user.email}</p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  <button
                    type="button"
                    onClick={onPickFile}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-sm transition hover:border-primary/30 hover:bg-primary/5 hover:text-primary"
                  >
                    <Camera className="h-4 w-4" />
                    Subir imagen
                  </button>
                  {(avatarPreview || user.avatarUrl) && (
                    <button
                      type="button"
                      onClick={clearAvatar}
                      className="inline-flex items-center gap-2 rounded-xl border border-transparent px-4 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                      Quitar foto
                    </button>
                  )}
                </div>
                {avatarError && (
                  <p className="mt-3 text-center text-xs font-semibold text-red-600 sm:text-left">{avatarError}</p>
                )}
                <p className="mt-4 text-center text-xs leading-relaxed text-slate-500 sm:text-left">
                  JPG, PNG, WebP o GIF · máx. 600 KB. Se guarda en este dispositivo (sesión local).
                </p>
              </div>
            </div>
          </div>

          {/* Formulario */}
          <div className="space-y-6 px-6 py-8 sm:space-y-8 sm:px-10 sm:py-10">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-xs font-bold uppercase tracking-widest text-slate-400">
              <UserIcon className="h-4 w-4 text-primary" />
              Datos personales
            </h3>

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="name" className="text-sm font-bold text-slate-800">
                  Nombre completo
                </label>
                <input
                  id="name"
                  className={cn(
                    'w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-slate-900 transition',
                    'hover:border-slate-300 hover:bg-white focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10',
                    errors.name && 'border-red-400 ring-2 ring-red-100'
                  )}
                  {...register('name')}
                />
                {errors.name && <p className="text-sm font-medium text-red-600">{errors.name.message}</p>}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="email" className="text-sm font-bold text-slate-800">
                  Correo electrónico
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  className={cn(
                    'w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-slate-900 transition',
                    'hover:border-slate-300 hover:bg-white focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10',
                    errors.email && 'border-red-400 ring-2 ring-red-100'
                  )}
                  {...register('email')}
                />
                {errors.email && <p className="text-sm font-medium text-red-600">{errors.email.message}</p>}
                <p className="text-xs text-slate-500">
                  Con este correo inicias sesión en Wordy (modo local).
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="phone" className="text-sm font-bold text-slate-800">
                  Teléfono <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+34 600 000 000"
                  className={cn(
                    'w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-slate-900 placeholder:text-slate-400 transition',
                    'hover:border-slate-300 hover:bg-white focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10',
                    errors.phone && 'border-red-400 ring-2 ring-red-100'
                  )}
                  {...register('phone')}
                />
                {errors.phone && <p className="text-sm font-medium text-red-600">{errors.phone.message}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="organization" className="text-sm font-bold text-slate-800">
                  Organización <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  id="organization"
                  autoComplete="organization"
                  placeholder="Empresa, universidad, equipo…"
                  className={cn(
                    'w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-slate-900 placeholder:text-slate-400 transition',
                    'hover:border-slate-300 hover:bg-white focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10',
                    errors.organization && 'border-red-400 ring-2 ring-red-100'
                  )}
                  {...register('organization')}
                />
                {errors.organization && (
                  <p className="text-sm font-medium text-red-600">{errors.organization.message}</p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:justify-end">
              <Link
                href="/proyectos"
                className="inline-flex h-12 items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                Cancelar
              </Link>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex h-12 min-w-[180px] items-center justify-center gap-2 rounded-2xl bg-slate-900 px-6 text-sm font-bold text-white shadow-lg transition hover:bg-slate-800 disabled:opacity-50"
              >
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Guardar cambios
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
