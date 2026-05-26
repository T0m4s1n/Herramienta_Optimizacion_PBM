'use client'

import Link from 'next/link'
import Image from 'next/image'
import { motion } from 'framer-motion'
import GranularBackground from '@/components/GranularBackground'

type AuthSplitLayoutProps = {
  children: React.ReactNode
  eyebrow: string
  title: string
  description: string
}

export function AuthSplitLayout({ children, eyebrow, title, description }: AuthSplitLayoutProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex min-h-screen bg-white font-poppins"
    >
      <div className="relative z-10 flex w-full flex-col bg-white p-8 shadow-xl lg:w-[35%] lg:p-12 lg:shadow-none xl:w-[30%]">
        <Link href="/" className="mb-16 flex items-center gap-2">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary"
          >
            <Image
              src="/wordy-logo.png"
              alt="Logo Wordy"
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg object-contain"
              priority
            />
          </motion.div>
          <span className="text-xl font-bold tracking-tight text-slate-900">Wordy</span>
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center"
        >
          {children}
        </motion.div>

        <div className="mt-auto pt-8 text-center lg:hidden">
          <p className="text-[10px] font-medium text-slate-400">© 2026 Wordy. Todos los derechos reservados.</p>
        </div>
      </div>

      <div
        className="relative hidden flex-1 items-center overflow-hidden bg-vue-dark p-20 lg:flex"
        data-theme="dark"
      >
        <GranularBackground />

        <div className="relative z-10 max-w-xl">
          <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }}>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/60">{eyebrow}</p>
            <h2 className="mt-4 max-w-md text-4xl font-bold leading-tight tracking-tight text-white">{title}</h2>
            <p className="mt-4 max-w-sm text-lg font-medium leading-relaxed text-white/70">{description}</p>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
          className="absolute bottom-10 left-20"
        >
          <div className="flex items-center gap-6">
            <p className="text-xs font-medium text-white/30">© 2026 Wordy Inc.</p>
            <div className="h-4 w-px bg-white/10" aria-hidden />
            <Link href="/legal#privacidad" className="text-xs text-white/30 transition-colors hover:text-white/60">
              Privacidad
            </Link>
            <Link href="/legal#terminos" className="text-xs text-white/30 transition-colors hover:text-white/60">
              Términos
            </Link>
          </div>
        </motion.div>
      </div>
    </motion.div>
  )
}
