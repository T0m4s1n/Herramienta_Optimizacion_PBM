'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { LogOut, Plus, Settings, CreditCard, LayoutGrid, Pencil, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'

type Variant = 'app' | 'landing'

const triggerBase =
  'group flex items-stretch overflow-hidden rounded-lg border transition-all duration-200'
const triggerWidthDefault = 'max-w-[min(18rem,40vw)]'
const triggerWidthFull = 'w-full min-w-0'

const triggerClosed = (variant: Variant, fullWidth: boolean) =>
  cn(
    triggerBase,
    fullWidth ? triggerWidthFull : triggerWidthDefault,
    variant === 'landing'
      ? 'border-slate-200/90 bg-white/95 shadow-sm hover:border-slate-300 hover:shadow'
      : 'border-slate-200/80 bg-white/90 shadow-sm hover:border-slate-300/90 hover:bg-white'
  )

const triggerOpen = (fullWidth: boolean) =>
  cn(
    triggerBase,
    fullWidth ? triggerWidthFull : triggerWidthDefault,
    'border-slate-300 bg-white shadow-md ring-1 ring-slate-200/60'
  )

const menuPanel =
  'w-64 overflow-hidden rounded-lg border border-slate-200/90 bg-white py-1 shadow-[0_8px_30px_-8px_rgba(15,23,42,0.12),0_4px_12px_-4px_rgba(15,23,42,0.08)]'

const itemClass =
  'group flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-normal leading-tight text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900'

const itemIconClass = 'h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-slate-500'

const dividerClass = 'my-0 border-0 border-t border-slate-100'

export function UserProfileMenu({
  variant = 'app',
  onItemSelect,
  fullWidthTrigger = false,
  menuAbove = false,
  avatarOnly = false,
}: {
  variant?: Variant
  onItemSelect?: () => void
  /** Ancho completo en sidebar estrecho */
  fullWidthTrigger?: boolean
  /** Abre el menú hacia arriba (útil abajo del layout) */
  menuAbove?: boolean
  /** Botón compacto circular solo con avatar. */
  avatarOnly?: boolean
}) {
  const router = useRouter()
  const { user, logout, sessionReady } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const fallbackInitial = (user?.name || user?.email || 'U').trim().charAt(0).toUpperCase() || 'U'
  const colorSeed = fallbackInitial.charCodeAt(0) || 85
  const hue = (colorSeed * 17) % 360

  const handleLogout = () => {
    setOpen(false)
    onItemSelect?.()
    logout()
    router.push('/login')
  }

  const afterSelect = () => {
    setOpen(false)
    onItemSelect?.()
  }

  const closeOnly = () => setOpen(false)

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
                'flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:scale-[1.03] hover:border-slate-300',
                open && 'border-slate-300 ring-1 ring-slate-200/80'
              )
            : open
              ? triggerOpen(fullWidthTrigger)
              : triggerClosed(variant, fullWidthTrigger)
        }
      >
        <div className={cn('flex min-w-0 flex-1 items-center gap-2.5 pl-1.5 pr-2 py-1 sm:pl-2 sm:pr-1', avatarOnly && 'flex-none p-0')}>
          <div
            className={cn(
              'relative h-8 w-8 shrink-0 overflow-hidden ring-1 ring-black/5',
              avatarOnly ? 'rounded-full' : 'rounded-md'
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
          <div
            className={cn(
              'min-w-0 flex-1',
              avatarOnly ? 'hidden' : fullWidthTrigger ? 'block' : 'hidden sm:block'
            )}
          >
            <p className="truncate text-left text-sm font-semibold text-slate-800">
              {!sessionReady ? 'Cuenta' : user?.name || 'Tu cuenta'}
            </p>
            <p className="truncate text-left text-[11px] text-slate-500">
              {sessionReady && user?.email ? user.email : '\u00a0'}
            </p>
          </div>
        </div>
        {!avatarOnly && (
          <div
            className={cn(
              'flex w-10 shrink-0 items-center justify-center border-l border-slate-200/80 bg-slate-50/80 text-slate-500 transition group-hover:bg-slate-100/80 group-hover:text-slate-800',
              open && 'bg-slate-100 text-primary'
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
            <p className="px-3 py-2 text-[11px] text-slate-500">
              <span className="block truncate font-medium text-slate-700" title={user?.email ?? undefined}>
                {user?.email}
              </span>
            </p>

            <div className={dividerClass} />

            <div className="py-0.5">
              <Link
                href="/cuenta"
                role="menuitem"
                onClick={afterSelect}
                className={cn(itemClass, 'font-medium text-slate-700')}
              >
                <Pencil className={itemIconClass} />
                Editar perfil
              </Link>
              <Link
                href="/proyectos"
                role="menuitem"
                onClick={afterSelect}
                className={itemClass}
              >
                <LayoutGrid className={itemIconClass} />
                Mis proyectos
              </Link>
              <Link
                href="/proyectos/nuevo"
                role="menuitem"
                onClick={afterSelect}
                className={itemClass}
              >
                <Plus className={itemIconClass} />
                Nuevo proyecto
              </Link>
            </div>

            <div className={dividerClass} />

            <div className="py-0.5">
              <Link
                href="/cuenta/facturacion"
                role="menuitem"
                onClick={afterSelect}
                className={itemClass}
              >
                <CreditCard className={itemIconClass} />
                Facturación
              </Link>
              <Link
                href="/cuenta/ajustes"
                role="menuitem"
                onClick={afterSelect}
                className={itemClass}
              >
                <Settings className={itemIconClass} />
                Ajustes
              </Link>
            </div>

            <div className={dividerClass} />

            <div className="py-0.5">
              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                className={cn(
                  itemClass,
                  'font-medium text-red-600 hover:bg-red-50 hover:text-red-700'
                )}
              >
                <LogOut className="h-3.5 w-3.5 shrink-0 text-red-500" />
                Cerrar sesión
              </button>
            </div>

            <div className={dividerClass} />

            <div className="px-1 pb-1 pt-0.5">
              <button
                type="button"
                onClick={closeOnly}
                className="w-full rounded-md py-2 text-center text-[13px] text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
              >
                Cerrar
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
