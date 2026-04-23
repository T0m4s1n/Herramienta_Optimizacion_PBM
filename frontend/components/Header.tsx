'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { Rocket } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/lib/AuthContext'
import { useEffect, useRef, useState } from 'react'
import { UserProfileMenu } from '@/components/UserProfileMenu'

const SCROLL_DOWN_THRESHOLD = 8
const SCROLL_UP_THRESHOLD = 4
const HIDE_AFTER = 72

export function Header() {
  const { isAuthenticated } = useAuth()
  const [isHidden, setIsHidden] = useState(false)
  const lastYRef = useRef(0)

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

  return (
    <motion.header
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: isHidden ? -80 : 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 400, damping: 35 }}
      className={cn(
        'fixed top-0 z-50 w-full border-b border-white/5 bg-background/40 backdrop-blur-2xl',
        'will-change-transform'
      )}
    >
      <div className="container mx-auto flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Floating Logo */}
        <Link href="/" className="group flex items-center gap-2.5 transition-all">
          <motion.div 
            whileHover={{ rotate: 12, scale: 1.1 }}
            className="relative"
          >
            <div className="absolute inset-0 bg-primary/20 blur-xl rounded-full scale-150 animate-pulse" />
            <Rocket className="relative h-7 w-7 text-primary transition-transform" />
          </motion.div>
          <span className="text-xl font-bold tracking-tighter text-foreground group-hover:text-primary transition-colors">Wordy</span>
        </Link>

        {/* Center nav: explorar; proyectos (cuando sesión) viven en el menú de usuario */}
        <nav className="hidden items-center gap-1 md:flex">
          <Link
            href="/explorar"
            className="relative px-4 py-2 text-sm font-medium text-foreground/60 transition-colors group hover:text-foreground"
          >
            <span className="relative z-10">Explorar</span>
            <div className="absolute bottom-1 left-4 right-4 h-0.5 origin-left scale-x-0 bg-primary transition-transform group-hover:scale-x-100" />
          </Link>
          {!isAuthenticated && (
            <Link
              href="/proyectos"
              className="relative px-4 py-2 text-sm font-medium text-foreground/60 transition-colors group hover:text-foreground"
            >
              <span className="relative z-10">Proyectos</span>
              <div className="absolute bottom-1 left-4 right-4 h-0.5 origin-left scale-x-0 bg-primary transition-transform group-hover:scale-x-100" />
            </Link>
          )}
        </nav>

        {/* Actions Area */}
        <div className="flex items-center gap-2">
          {!isAuthenticated ? (
            <div className="flex items-center gap-3">
              <Link
                href="/login"
                className="relative text-sm font-semibold text-foreground/60 hover:text-foreground transition-all px-4 py-2 group"
              >
                <span className="relative z-10">Entrar</span>
                <div className="absolute inset-0 scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100 bg-white/5 rounded-xl transition-all duration-300" />
              </Link>
              <motion.div 
                whileHover={{ scale: 1.05, y: -1 }} 
                whileTap={{ scale: 0.95 }}
              >
                <Link
                  href="/register"
                  className={cn(
                    "inline-flex h-10 items-center justify-center rounded-xl bg-primary px-6 text-sm font-bold text-white shadow-lg shadow-primary/20 transition-all hover:shadow-primary/40 hover:brightness-110"
                  )}
                >
                  Regístrate
                </Link>
              </motion.div>
            </div>
          ) : (
            <UserProfileMenu variant="app" />
          )}
        </div>
      </div>
    </motion.header>
  )
}
