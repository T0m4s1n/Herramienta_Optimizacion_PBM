'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { BadgeInfo, Bell, BookOpen, ExternalLink, Languages, LogOut, Settings, ShieldCheck, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'

type Variant = 'app' | 'landing'

const triggerBase =
  'group flex items-stretch overflow-visible transition-all duration-200'
const triggerWidthDefault = 'max-w-[min(18rem,40vw)]'
const triggerWidthFull = 'w-full min-w-0'

const triggerClosed = (variant: Variant, fullWidth: boolean) =>
  cn(
    triggerBase,
    fullWidth ? triggerWidthFull : triggerWidthDefault,
    variant === 'landing'
      ? 'border-transparent bg-transparent shadow-none hover:border-transparent hover:bg-transparent'
      : 'border-transparent bg-transparent shadow-none hover:border-transparent hover:bg-transparent'
  )

const triggerOpen = (fullWidth: boolean) =>
  cn(
    triggerBase,
    fullWidth ? triggerWidthFull : triggerWidthDefault,
    'border-transparent bg-transparent shadow-none ring-0'
  )

const menuPanel =
  'w-[min(38rem,calc(100vw-1.2rem))] overflow-hidden rounded-[28px] border border-[#D7DAE0] bg-[#F8F8F9] p-4 shadow-[0_24px_54px_-20px_rgba(15,23,42,0.35)] backdrop-blur'

const itemClass =
  'group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium leading-tight text-slate-700 transition-colors hover:bg-white hover:text-slate-900'

const itemIconClass = 'h-5 w-5 shrink-0 text-slate-500 group-hover:text-slate-700'

const dividerClass = 'my-2 border-0 border-t border-[#D8DCE3]'

export function UserProfileMenu({
  variant = 'app',
  onItemSelect,
  fullWidthTrigger = false,
  menuAbove = false,
  avatarOnly = false,
  hideAvatar = false,
  hideSettingsIcon = false,
}: {
  variant?: Variant
  onItemSelect?: () => void
  /** Ancho completo en sidebar estrecho */
  fullWidthTrigger?: boolean
  /** Abre el menú hacia arriba (útil abajo del layout) */
  menuAbove?: boolean
  /** Botón compacto circular solo con avatar. */
  avatarOnly?: boolean
  /** Oculta la foto/avatar en el trigger. */
  hideAvatar?: boolean
  /** Oculta el ícono de ajustes del trigger. */
  hideSettingsIcon?: boolean
}) {
  const router = useRouter()
  const { user, logout, sessionReady } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const fallbackInitial = (user?.name || user?.email || 'U').trim().charAt(0).toUpperCase() || 'U'
  const colorSeed = fallbackInitial.charCodeAt(0) || 85
  const hue = (colorSeed * 17) % 360

  const handleLogout = async () => {
    setOpen(false)
    onItemSelect?.()
    await logout()
    router.push('/login')
  }

  const afterSelect = () => {
    setOpen(false)
    onItemSelect?.()
  }

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div
      ref={ref}
      className={cn(
        'relative z-[60]',
        fullWidthTrigger ? 'flex w-full min-w-0 flex-col' : 'flex items-center'
      )}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Cuenta y ajustes"
        onClick={() => setOpen((o) => !o)}
        className={
          avatarOnly
            ? cn(
                'flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12)] transition-all duration-200 hover:border-slate-300',
                open && 'border-slate-300 ring-1 ring-slate-200/70'
              )
            : open
              ? triggerOpen(fullWidthTrigger)
              : triggerClosed(variant, fullWidthTrigger)
        }
      >
        <div className={cn('flex min-w-0 flex-1 items-center gap-2.5 py-1 pl-0 pr-0', avatarOnly && 'flex-none p-0')}>
          {!hideAvatar && (
            <div
              className={cn(
                'relative h-[30px] w-[30px] shrink-0 overflow-hidden ring-1 ring-black/5',
                'rounded-full'
              )}
              style={
                user?.avatarUrl
                  ? undefined
                  : {
                      backgroundColor: `hsl(${hue} 85% 90%)`,
                      color: `hsl(${hue} 55% 30%)`,
                    }
              }
            >
              {!sessionReady || !user ? (
                <span className="flex h-full w-full items-center justify-center text-white/95" aria-hidden>
                  <User className="h-4 w-4" strokeWidth={2} />
                </span>
              ) : user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt=""
                  className="h-full w-full object-cover"
                  width={32}
                  height={32}
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-xs font-bold uppercase">
                  {fallbackInitial}
                </span>
              )}
            </div>
          )}
          <div
            className={cn(
              'min-w-0 flex-1',
              avatarOnly ? 'hidden' : fullWidthTrigger ? 'block' : 'hidden sm:block'
            )}
          >
            <p className="truncate border-0 border-b border-transparent text-left text-sm font-semibold text-slate-800 transition-colors group-hover:text-primary">
              {!sessionReady ? 'Cuenta' : user?.name || 'Tu cuenta'}
            </p>
            <p className="truncate text-left text-[11px] text-slate-500">
              {sessionReady && user?.email ? user.email : '\u00a0'}
            </p>
          </div>
        </div>
        {!avatarOnly && !hideSettingsIcon && (
          <div
            className={cn(
              'flex w-8 shrink-0 items-center justify-center border-l-0 bg-transparent text-slate-500 transition group-hover:text-primary',
              open && 'text-primary'
            )}
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </div>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: menuAbove ? -10 : 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: menuAbove ? -8 : 8, scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.7 }}
            role="menu"
            className={cn(
              'absolute z-[70] max-w-[min(18rem,calc(100vw-1rem))]',
              fullWidthTrigger ? 'left-0' : 'right-0',
              menuAbove ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
              menuAbove
                ? fullWidthTrigger
                  ? 'origin-bottom-left'
                  : 'origin-bottom-right'
                : fullWidthTrigger
                  ? 'origin-top-left'
                  : 'origin-top-right',
              menuPanel
            )}
          >
            <div className="border-b border-[#D8DCE3] px-2 pb-3 pt-2">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-black/5"
                  style={
                    user?.avatarUrl
                      ? undefined
                      : {
                          backgroundColor: `hsl(${hue} 85% 90%)`,
                          color: `hsl(${hue} 55% 30%)`,
                        }
                  }
                >
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" width={36} height={36} />
                  ) : (
                    <span className="text-xs font-bold uppercase">{fallbackInitial}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[20px] font-semibold leading-tight text-slate-900">
                    {user?.name?.trim() || 'Tu cuenta'}
                  </p>
                  <p className="truncate text-[16px] text-slate-600" title={user?.email ?? undefined}>
                    {user?.email}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-1 py-2">
              <Link href="/account" role="menuitem" onClick={afterSelect} className={itemClass}>
                <User className={itemIconClass} />
                Información de la cuenta
              </Link>
              <Link href="/account/password" role="menuitem" onClick={afterSelect} className={itemClass}>
                <ShieldCheck className={itemIconClass} />
                Seguridad
              </Link>
              <Link href="/account/activity" role="menuitem" onClick={afterSelect} className={itemClass}>
                <BadgeInfo className={itemIconClass} />
                Actividad de la cuenta
              </Link>
              <Link href="/account/settings" role="menuitem" onClick={afterSelect} className={itemClass}>
                <Bell className={itemIconClass} />
                Ajustes de notificaciones
              </Link>
              <Link href="/account/language" role="menuitem" onClick={afterSelect} className={cn(itemClass, 'justify-between')}>
                <span className="inline-flex items-center gap-3">
                  <Languages className={itemIconClass} />
                  Idioma
                </span>
                <span className="text-slate-500">Español</span>
              </Link>
            </div>

            <div className={dividerClass} />

            <div className="px-1 py-1">
              <Link
                href="/account/learning"
                className={cn(itemClass, 'justify-between')}
                onClick={afterSelect}
              >
                <span className="inline-flex items-center gap-3">
                  <BookOpen className={itemIconClass} />
                  Centro de aprendizaje
                </span>
                <ExternalLink className="h-4 w-4 text-slate-500" />
              </Link>
            </div>

            <div className={dividerClass} />

            <div className="px-1 py-1">
              <button type="button" role="menuitem" onClick={handleLogout} className={cn(itemClass, 'text-slate-800')}>
                <LogOut className="h-5 w-5 shrink-0 text-slate-600" />
                Salir
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
