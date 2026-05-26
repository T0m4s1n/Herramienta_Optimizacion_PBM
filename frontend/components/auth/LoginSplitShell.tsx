'use client'

import Link from 'next/link'
import Image from 'next/image'
import { motion } from 'framer-motion'

import GranularBackground from '@/components/GranularBackground'

type LoginSplitShellProps = {
  children: React.ReactNode
}

/** Mismo layout de dos columnas que `/login` (formulario + panel oscuro). */
export function LoginSplitShell({ children }: LoginSplitShellProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-white font-poppins">
      <div className="relative z-10 flex w-full flex-col overflow-y-auto bg-white px-8 py-6 shadow-xl lg:w-[35%] lg:px-12 lg:py-8 lg:shadow-none xl:w-[30%]">
        <Link href="/" className="mb-6 flex items-center gap-2">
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

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center">{children}</div>

        <div className="mt-auto pt-4 text-center lg:hidden">
          <p className="text-[10px] font-medium text-slate-400">© 2026 Wordy. Todos los derechos reservados.</p>
        </div>
      </div>

      <div
        className="relative hidden flex-1 items-center overflow-hidden bg-vue-dark p-20 lg:flex"
        data-theme="dark"
      >
        <GranularBackground />

        <div className="relative z-10 max-w-xl">
          <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2 }}>
            <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-2 text-xs font-bold uppercase tracking-wider text-primary">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
              </span>
              Seguridad de cuenta
            </div>

            <h2 className="mb-8 text-6xl font-bold leading-[1.1] tracking-tight text-white">
              Protege tu cuenta con <span className="text-primary">Wordy</span>.
            </h2>

            <p className="text-xl font-medium leading-relaxed text-white/70">
              La autenticación en dos pasos añade una capa extra cuando inicias sesión. Solo tarda un minuto
              configurarla.
            </p>
          </motion.div>
        </div>

        <div className="absolute bottom-10 left-20">
          <div className="flex items-center gap-6">
            <p className="text-xs font-medium text-white/30">© 2026 Wordy Inc.</p>
            <div className="h-4 w-px bg-white/10" />
            <Link href="/legal#privacidad" className="text-xs text-white/30 transition-colors hover:text-white/60">
              Privacidad
            </Link>
            <Link href="/legal#terminos" className="text-xs text-white/30 transition-colors hover:text-white/60">
              Términos
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
