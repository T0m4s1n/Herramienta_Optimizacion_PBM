'use client'

import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, Loader2, KeyRound, CheckCircle2, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'
import { emailHasStoredAccount, changeStoredPasswordWithCurrent } from '@/lib/authAccounts'
import { securePasswordSchema } from '@/lib/passwordPolicy'

const changePasswordSchema = z
 .object({
  currentPassword: z.string().min(1, 'Introduce tu contraseña actual'),
  newPassword: securePasswordSchema,
  confirmNew: z.string().min(1, 'Confirma la nueva contraseña'),
 })
 .refine((d) => d.newPassword === d.confirmNew, {
  message: 'Las contraseñas no coinciden',
  path: ['confirmNew'],
 })

type ChangePasswordForm = z.infer<typeof changePasswordSchema>

export default function CambiarContrasenaPage() {
 const router = useRouter()
 const { user, isAuthenticated, sessionReady } = useAuth()
 const [hasLocalPassword, setHasLocalPassword] = useState(false)
 const [pwdSaved, setPwdSaved] = useState(false)
 const [showCurrent, setShowCurrent] = useState(false)
 const [showNew, setShowNew] = useState(false)
 const [showConfirm, setShowConfirm] = useState(false)

 const pwdForm = useForm<ChangePasswordForm>({
  resolver: zodResolver(changePasswordSchema),
  defaultValues: {
   currentPassword: '',
   newPassword: '',
   confirmNew: '',
  },
 })

 useEffect(() => {
  if (!sessionReady) return
  if (!isAuthenticated) router.replace('/login')
 }, [sessionReady, isAuthenticated, router])

 useEffect(() => {
  if (user?.email) setHasLocalPassword(emailHasStoredAccount(user.email))
 }, [user?.email])

 const onChangePassword = async (data: ChangePasswordForm) => {
  if (!user?.email) return
  const res = await changeStoredPasswordWithCurrent({
   email: user.email,
   currentPlain: data.currentPassword,
   newPlain: data.newPassword,
  })
  if (!res.ok) {
   if (res.reason === 'BAD_CURRENT') {
    pwdForm.setError('currentPassword', { message: 'La contraseña actual no es correcta.' })
   } else if (res.reason === 'SAME_PASSWORD') {
    pwdForm.setError('newPassword', { message: 'La nueva contraseña debe ser distinta a la actual.' })
   } else {
    pwdForm.setError('root', { message: 'No se pudo actualizar. Vuelve a intentarlo.' })
   }
   return
  }
  pwdForm.reset()
  setPwdSaved(true)
  window.setTimeout(() => setPwdSaved(false), 5000)
 }

 if (!sessionReady || !user) {
  return (
   <div className="flex min-h-[40vh] items-center justify-center font-poppins">
    <Loader2 className="h-8 w-8 animate-spin text-primary" />
   </div>
  )
 }

 return (
  <div className="min-h-screen bg-[var(--background)] font-poppins">
   <div className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
    <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4 sm:h-16 sm:px-6">
     <Link
      href="/cuenta/ajustes"
      className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
      aria-label="Volver a ajustes"
     >
      <ChevronLeft className="h-5 w-5" />
     </Link>
     <h1 className="flex items-center gap-2 text-base font-bold text-slate-900 sm:text-lg">
      <KeyRound className="h-5 w-5 text-primary" strokeWidth={2} />
      Cambiar contraseña
     </h1>
    </div>
   </div>

   <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
    <p className="text-sm text-slate-600">
     Aquí actualizas la contraseña <strong>sabiendo la actual</strong>. Si no la recuerdas, cierra esta pantalla y
     usa{' '}
     <Link href="/forgot-password" className="font-bold text-primary underline-offset-2 hover:underline">
      recuperar contraseña
     </Link>{' '}
     (enlace por correo en este entorno simulado).
    </p>

    <AnimatePresence>
     {pwdSaved && (
      <motion.div
       initial={{ opacity: 0, y: -8 }}
       animate={{ opacity: 1, y: 0 }}
       exit={{ opacity: 0, y: -8 }}
       className="flex items-center gap-2 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm font-bold text-primary"
      >
       <CheckCircle2 className="h-5 w-5 shrink-0" />
       Contraseña actualizada correctamente.
      </motion.div>
     )}
    </AnimatePresence>

    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
     <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-slate-400">
      <KeyRound className="h-4 w-4 text-primary" />
      Nueva clave
     </h2>
     <p className="mb-6 text-xs text-slate-500">
      mínimo 8 caracteres, letras y números. No confundir con la recuperación: allí no hace falta la
      contraseña actual.
     </p>

     {hasLocalPassword ? (
      <form onSubmit={pwdForm.handleSubmit(onChangePassword)} className="space-y-5">
       {pwdForm.formState.errors.root && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
         {pwdForm.formState.errors.root.message}
        </p>
       )}

       <div className="space-y-1.5">
        <label htmlFor="current-pwd" className="text-sm font-bold text-slate-800">
         Contraseña actual
        </label>
        <div className="relative">
         <input
          id="current-pwd"
          type={showCurrent ? 'text' : 'password'}
          autoComplete="current-password"
          className={cn(
           'w-full rounded-xl border border-slate-200 bg-slate-50/50 py-3 pl-4 pr-12 text-slate-900 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10',
           pwdForm.formState.errors.currentPassword && 'border-red-400'
          )}
          {...pwdForm.register('currentPassword')}
         />
         <button
          type="button"
          tabIndex={-1}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
          onClick={() => setShowCurrent((s) => !s)}
          aria-label={showCurrent ? 'Ocultar contraseña' : 'Mostrar contraseña'}
         >
          {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
         </button>
        </div>
        {pwdForm.formState.errors.currentPassword && (
         <p className="text-xs font-medium text-red-600">{pwdForm.formState.errors.currentPassword.message}</p>
        )}
       </div>

       <div className="space-y-1.5">
        <label htmlFor="new-pwd" className="text-sm font-bold text-slate-800">
         Nueva contraseña
        </label>
        <div className="relative">
         <input
          id="new-pwd"
          type={showNew ? 'text' : 'password'}
          autoComplete="new-password"
          className={cn(
           'w-full rounded-xl border border-slate-200 bg-slate-50/50 py-3 pl-4 pr-12 text-slate-900 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10',
           pwdForm.formState.errors.newPassword && 'border-red-400'
          )}
          {...pwdForm.register('newPassword')}
         />
         <button
          type="button"
          tabIndex={-1}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
          onClick={() => setShowNew((s) => !s)}
          aria-label={showNew ? 'Ocultar contraseña' : 'Mostrar contraseña'}
         >
          {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
         </button>
        </div>
        {pwdForm.formState.errors.newPassword && (
         <p className="text-xs font-medium text-red-600">{pwdForm.formState.errors.newPassword.message}</p>
        )}
        <p className="text-xs text-slate-500">Mínimo 8 caracteres, al menos una letra y un número.</p>
       </div>

       <div className="space-y-1.5">
        <label htmlFor="confirm-pwd" className="text-sm font-bold text-slate-800">
         Confirmar nueva contraseña
        </label>
        <div className="relative">
         <input
          id="confirm-pwd"
          type={showConfirm ? 'text' : 'password'}
          autoComplete="new-password"
          className={cn(
           'w-full rounded-xl border border-slate-200 bg-slate-50/50 py-3 pl-4 pr-12 text-slate-900 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10',
           pwdForm.formState.errors.confirmNew && 'border-red-400'
          )}
          {...pwdForm.register('confirmNew')}
         />
         <button
          type="button"
          tabIndex={-1}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
          onClick={() => setShowConfirm((s) => !s)}
          aria-label={showConfirm ? 'Ocultar contraseña' : 'Mostrar contraseña'}
         >
          {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
         </button>
        </div>
        {pwdForm.formState.errors.confirmNew && (
         <p className="text-xs font-medium text-red-600">{pwdForm.formState.errors.confirmNew.message}</p>
        )}
       </div>

       <button
        type="submit"
        disabled={pwdForm.formState.isSubmitting}
        className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 sm:w-auto sm:min-w-[200px]"
       >
        {pwdForm.formState.isSubmitting ? (
         <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
         'Guardar nueva contraseña'
        )}
       </button>
      </form>
     ) : (
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-4 text-sm text-amber-950">
       <p className="font-semibold">Cambio de contraseña no disponible para esta sesión</p>
       <p className="mt-2 text-amber-900/90">
        Solo las cuentas registradas con correo y contraseña en este dispositivo pueden usar esta pantalla. Si
        olvidaste la clave, usa{' '}
        <Link href="/forgot-password" className="font-bold text-primary underline-offset-2 hover:underline">
         recuperar contraseña
        </Link>
        .
       </p>
      </div>
     )}
    </section>
   </div>
  </div>
 )
}
