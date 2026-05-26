'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Menu, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/lib/AuthContext'
import { useEffect, useRef, useState } from 'react'
import { UserProfileMenu } from '@/components/UserProfileMenu'

const SCROLL_DOWN_THRESHOLD = 8
const SCROLL_UP_THRESHOLD = 4
const HIDE_AFTER = 72

export function Header() {
  const { isAuthenticated } = useAuth()
  const pathname = usePathname()
  const [isHidden, setIsHidden] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const lastYRef = useRef(0)
  const navItems = isAuthenticated
    ? [
        { href: '/projects', label: 'Mis proyectos' },
        { href: '/account', label: 'Mi cuenta' },
      ]
    : [
        { href: '/', label: 'Inicio' },
        { href: '/explore', label: 'Explorar' },
      ]

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY
      if (y < HIDE_AFTER) {
        setIsHidden(false)
        lastYRef.current = y
        return
      }
      const delta = y - lastYRef.current
      if (delta > SCROLL_DOWN_THRESHOLD) setIsHidden(true)
      else if (delta < -SCROLL_UP_THRESHOLD) setIsHidden(false)
      lastYRef.current = y
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname])

  return (
    <motion.header initial={{ y: -24, opacity: 0 }} animate={{ y: isHidden ? -120 : 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }} className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-4">
      <div className={cn('mx-auto flex h-16 w-full max-w-6xl items-center justify-between rounded-2xl border border-white/15 bg-background/75 px-4 shadow-xl shadow-black/5 backdrop-blur-xl sm:px-6', 'will-change-transform')}>
        <Link href="/" className="group flex items-center gap-3">
          <motion.div whileHover={{ rotate: 8, scale: 1.06 }} className="relative grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-primary/25 via-primary/15 to-transparent ring-1 ring-primary/25">
            <div className="absolute inset-0 rounded-xl bg-primary/10 blur-lg" />
            <Image
              src="/wordy-logo.png"
              alt="Logo Wordy"
              width={24}
              height={24}
              className="relative h-6 w-6 object-contain"
              priority
            />
          </motion.div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-black tracking-tight text-foreground transition-colors group-hover:text-primary">Wordy</span>
            <span className="hidden rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-primary sm:inline-flex">beta</span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.02] p-1 md:flex">
          {navItems.map((item) => {
            const isActive = pathname.startsWith(item.href)
            return (
              <Link key={item.href} href={item.href} className={cn('rounded-full px-4 py-2 text-sm font-semibold transition-all', isActive ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25' : 'text-foreground/70 hover:bg-white/10 hover:text-foreground')}>
                {item.label}
              </Link>
            )
          })}
        </nav>

        <div className="flex items-center gap-2">
          {!isAuthenticated ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Link href="/login" className="rounded-full px-4 py-2 text-sm font-semibold text-foreground/70 transition hover:bg-white/10 hover:text-foreground">
                Entrar
              </Link>
              <motion.div whileHover={{ scale: 1.02, y: -1 }} whileTap={{ scale: 0.98 }}>
                <Link href="/register" className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/30 transition-all hover:brightness-110">
                  Regístrate
                </Link>
              </motion.div>
            </div>
          ) : (
            <UserProfileMenu variant="app" />
          )}

          <button type="button" onClick={() => setMobileMenuOpen((prev) => !prev)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 text-foreground/80 transition hover:bg-white/10 md:hidden" aria-label={mobileMenuOpen ? 'Cerrar navegación' : 'Abrir navegación'}>
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.16 }} className="mx-auto mt-2 w-full max-w-6xl rounded-2xl border border-white/15 bg-background/90 p-3 shadow-xl shadow-black/10 backdrop-blur-xl md:hidden">
            <div className="flex flex-col gap-1">
              {navItems.map((item) => (
                <Link key={item.href} href={item.href} className={cn('rounded-xl px-4 py-3 text-sm font-semibold transition-all', pathname.startsWith(item.href) ? 'bg-primary text-primary-foreground' : 'text-foreground/80 hover:bg-white/10 hover:text-foreground')}>
                  {item.label}
                </Link>
              ))}
              {!isAuthenticated && (
                <>
                  <Link href="/login" className="rounded-xl px-4 py-3 text-sm font-semibold text-foreground/80 transition hover:bg-white/10 hover:text-foreground">
                    Entrar
                  </Link>
                  <Link href="/register" className="rounded-xl bg-primary px-4 py-3 text-center text-sm font-bold text-primary-foreground transition hover:brightness-110">
                    Regístrate
                  </Link>
                </>
              )}
              {isAuthenticated && (
                <Link href="/projects/new" className="rounded-xl bg-primary px-4 py-3 text-center text-sm font-bold text-primary-foreground transition hover:brightness-110">
                  Nuevo proyecto
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  )
}
