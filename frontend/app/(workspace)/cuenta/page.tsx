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

  const onSubmit = async (data: ProfileForm) => {
    if (!user) return
    const org = data.organization.trim()
    const next: User = {
      email: data.email.trim(),
      name: data.name.trim(),
      phone: data.phone.trim() || undefined,
      organization: org || undefined,
    }
    if (avatarPreview) next.avatarUrl = avatarPreview
    const ok = await updateProfile(next)
    if (!ok) return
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
    <div className="min-h-screen bg-[#F7F7F8] font-poppins">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-6 flex items-center gap-2 text-sm">
          <Link
            href="/proyectos"
            className="inline-flex items-center gap-1.5 font-semibold text-slate-500 transition hover:text-slate-800"
            aria-label="Volver a proyectos"
          >
            <ChevronLeft className="h-4 w-4" />
            Volver
          </Link>
          <span className="text-slate-300">/</span>
          <h1 className="text-base font-bold text-slate-900 sm:text-lg">Editar perfil</h1>
        </div>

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

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-7">
          {/* Hero: foto + nombre */}
          <div className="relative border-b border-[#D1D1D1] px-4 py-6 sm:px-0 sm:py-7">
            <div className="relative flex flex-col items-center text-center sm:flex-row sm:items-center sm:text-left sm:gap-8">
              <div className="relative shrink-0">
                <div className="relative h-28 w-28 overflow-hidden rounded-full border-2 border-white bg-gradient-to-br from-primary to-emerald-600 shadow-lg ring-1 ring-slate-200/80 sm:h-32 sm:w-32">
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
                    className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-sm transition hover:border-primary/30 hover:bg-primary/5 hover:text-primary"
                  >
                    <Camera className="h-4 w-4" />
                    Subir imagen
                  </button>
                  {(avatarPreview || user.avatarUrl) && (
                    <button
                      type="button"
                      onClick={clearAvatar}
                      className="inline-flex items-center gap-2 rounded-md border border-transparent px-4 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-red-50 hover:text-red-600"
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
          <div className="space-y-7 px-4 py-5 sm:space-y-8 sm:px-0 sm:py-6">
            <h3 className="flex items-center gap-2 border-b border-[#D1D1D1] pb-3 text-xs font-bold uppercase tracking-widest text-slate-500">
              <UserIcon className="h-4 w-4 text-primary" />
              Datos personales
            </h3>

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <div className="relative pt-4">
                  <input
                    id="name"
                    placeholder=" "
                    className={cn(
                      'peer w-full border-0 border-b-2 border-[#D1D1D1] bg-transparent px-0 pb-2 pt-2.5 text-slate-900 transition',
                      'focus:border-primary focus:outline-none',
                      errors.name && 'border-red-400'
                    )}
                    {...register('name')}
                  />
                  <label
                    htmlFor="name"
                    className="pointer-events-none absolute left-0 top-0 text-sm font-semibold text-slate-500 transition-all duration-150 peer-placeholder-shown:top-[1.2rem] peer-placeholder-shown:text-base peer-placeholder-shown:font-normal peer-placeholder-shown:text-slate-400 peer-focus:top-0 peer-focus:text-sm peer-focus:font-semibold peer-focus:text-primary"
                  >
                    Nombre completo
                  </label>
                </div>
                {errors.name && <p className="text-sm font-medium text-red-600">{errors.name.message}</p>}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <div className="relative pt-4">
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder=" "
                    className={cn(
                      'peer w-full border-0 border-b-2 border-[#D1D1D1] bg-transparent px-0 pb-2 pt-2.5 text-slate-900 transition',
                      'focus:border-primary focus:outline-none',
                      !user.emailEditable && 'cursor-not-allowed text-slate-500',
                      errors.email && 'border-red-400'
                    )}
                    disabled={!user.emailEditable}
                    {...register('email')}
                  />
                  <label
                    htmlFor="email"
                    className="pointer-events-none absolute left-0 top-0 text-sm font-semibold text-slate-500 transition-all duration-150 peer-placeholder-shown:top-[1.2rem] peer-placeholder-shown:text-base peer-placeholder-shown:font-normal peer-placeholder-shown:text-slate-400 peer-focus:top-0 peer-focus:text-sm peer-focus:font-semibold peer-focus:text-primary"
                  >
                    Correo electrónico
                  </label>
                </div>
                {errors.email && <p className="text-sm font-medium text-red-600">{errors.email.message}</p>}
                <p className="text-xs text-slate-500">
                  {user.emailEditable
                    ? 'Con este correo inicias sesión en Wordy (modo local).'
                    : 'Tu correo está bloqueado porque la cuenta se creó con login social.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="relative pt-4">
                  <input
                    id="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder=" "
                    className={cn(
                      'peer w-full border-0 border-b-2 border-[#D1D1D1] bg-transparent px-0 pb-2 pt-2.5 text-slate-900 transition',
                      'focus:border-primary focus:outline-none',
                      errors.phone && 'border-red-400'
                    )}
                    {...register('phone')}
                  />
                  <label
                    htmlFor="phone"
                    className="pointer-events-none absolute left-0 top-0 text-sm font-semibold text-slate-500 transition-all duration-150 peer-placeholder-shown:top-[1.2rem] peer-placeholder-shown:text-base peer-placeholder-shown:font-normal peer-placeholder-shown:text-slate-400 peer-focus:top-0 peer-focus:text-sm peer-focus:font-semibold peer-focus:text-primary"
                  >
                    Teléfono <span className="font-normal text-slate-400">(opcional)</span>
                  </label>
                </div>
                {errors.phone && <p className="text-sm font-medium text-red-600">{errors.phone.message}</p>}
              </div>

              <div className="space-y-1.5">
                <div className="relative pt-4">
                  <input
                    id="organization"
                    autoComplete="organization"
                    placeholder=" "
                    className={cn(
                      'peer w-full border-0 border-b-2 border-[#D1D1D1] bg-transparent px-0 pb-2 pt-2.5 text-slate-900 transition',
                      'focus:border-primary focus:outline-none',
                      errors.organization && 'border-red-400'
                    )}
                    {...register('organization')}
                  />
                  <label
                    htmlFor="organization"
                    className="pointer-events-none absolute left-0 top-0 text-sm font-semibold text-slate-500 transition-all duration-150 peer-placeholder-shown:top-[1.2rem] peer-placeholder-shown:text-base peer-placeholder-shown:font-normal peer-placeholder-shown:text-slate-400 peer-focus:top-0 peer-focus:text-sm peer-focus:font-semibold peer-focus:text-primary"
                  >
                    Organización <span className="font-normal text-slate-400">(opcional)</span>
                  </label>
                </div>
                {errors.organization && (
                  <p className="text-sm font-medium text-red-600">{errors.organization.message}</p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-[#D1D1D1] pt-6 sm:flex-row sm:justify-end">
              <Link
                href="/proyectos"
                className="inline-flex h-12 items-center justify-center rounded-md border border-slate-300 bg-white px-6 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                Cancelar
              </Link>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex h-12 min-w-[180px] items-center justify-center gap-2 rounded-md bg-[#185ABD] px-6 text-sm font-bold text-white shadow-lg transition hover:bg-[#124a9c] disabled:opacity-50"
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
