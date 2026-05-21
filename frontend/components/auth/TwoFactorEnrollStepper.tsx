'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { cn } from '@/lib/utils'

const STEPS = [
  { id: 'intro', label: 'Inicio' },
  { id: 'qr', label: 'Escanear' },
  { id: 'confirm', label: 'Confirmar' },
  { id: 'backup', label: 'Respaldo' },
] as const

export type EnrollStepId = (typeof STEPS)[number]['id']

type TwoFactorEnrollStepperProps = {
  current: EnrollStepId
}

const tween = { duration: 0.3, ease: [0.25, 0.1, 0.25, 1] as const }

export function TwoFactorEnrollStepper({ current }: TwoFactorEnrollStepperProps) {
  const currentIndex = STEPS.findIndex((s) => s.id === current)

  return (
    <nav aria-label="Progreso de configuración 2FA" className="mb-6">
      <ol className="flex items-center justify-between gap-1">
        {STEPS.map((step, index) => {
          const done = index < currentIndex
          const active = index === currentIndex
          return (
            <li key={step.id} className="flex flex-1 items-center">
              <div className="flex min-w-0 flex-col items-center gap-1">
                <motion.span
                  layout
                  initial={false}
                  animate={{ scale: active ? 1 : 1 }}
                  transition={tween}
                  className={cn(
                    'relative flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-colors duration-300',
                    done && 'bg-primary text-white',
                    active && !done && 'bg-primary/10 text-primary ring-2 ring-primary/40',
                    !done && !active && 'bg-[#F3F4F6] text-[#8A8886]',
                  )}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {done ? (
                      <motion.span
                        key="check"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={tween}
                      >
                        ✓
                      </motion.span>
                    ) : (
                      <motion.span
                        key="num"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={tween}
                      >
                        {index + 1}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.span>
                <motion.span
                  layout
                  animate={{ color: active ? '#185ABD' : '#8A8886' }}
                  transition={tween}
                  className="hidden max-w-[4.5rem] truncate text-center text-[10px] font-semibold uppercase tracking-wide sm:block"
                >
                  {step.label}
                </motion.span>
              </div>
              {index < STEPS.length - 1 && (
                <span className="relative mx-1 hidden h-0.5 flex-1 overflow-hidden rounded-full bg-[#E8E8E8] sm:block">
                  <motion.span
                    className="absolute inset-y-0 left-0 rounded-full bg-primary"
                    initial={false}
                    animate={{ width: done ? '100%' : '0%' }}
                    transition={{ duration: 0.4, ease: [0.25, 0.1, 0.25, 1] }}
                  />
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
