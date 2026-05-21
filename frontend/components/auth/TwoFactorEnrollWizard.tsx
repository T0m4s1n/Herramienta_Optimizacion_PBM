'use client'

import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Copy, Check } from 'lucide-react'
import OtpInput from '@/components/auth/OtpInput'
import BackupCodesPanel from '@/components/auth/BackupCodesPanel'
import { enrollTwoFactor, confirmTwoFactor } from '@/lib/twoFactor'
import { TwoFactorEnrollStepper, type EnrollStepId } from '@/components/auth/TwoFactorEnrollStepper'
import { cn } from '@/lib/utils'

interface TwoFactorEnrollWizardProps {
  onDone: () => void
}

type Step = EnrollStepId

/** Crossfade entre pasos — sin slide lateral, blur ni rebotes. */
const stepMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
}

const stepTransition = { duration: 0.4, ease: [0.25, 0.1, 0.25, 1] as const }

const fadeIn = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
}

export default function TwoFactorEnrollWizard({ onDone }: TwoFactorEnrollWizardProps) {
  const [step, setStep] = useState<Step>('intro')
  const [enrollData, setEnrollData] = useState<{ secret: string; qrDataUrl: string } | null>(null)
  const [backupCodes, setBackupCodes] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copiedSecret, setCopiedSecret] = useState(false)

  const handleStartEnroll = async () => {
    setIsLoading(true)
    setError(null)
    const result = await enrollTwoFactor()
    setIsLoading(false)
    if (!result.ok) {
      setError('No se pudo iniciar la configuración. Intenta de nuevo.')
      return
    }
    setEnrollData({ secret: result.secret, qrDataUrl: result.qrDataUrl })
    setStep('qr')
  }

  const handleConfirm = async (code: string) => {
    setIsLoading(true)
    setError(null)
    const result = await confirmTwoFactor(code)
    setIsLoading(false)
    if (!result.ok) {
      setError('Código incorrecto. Verifica que la hora de tu teléfono sea correcta.')
      return
    }
    setBackupCodes(result.backupCodes)
    setStep('backup')
  }

  const copySecret = async () => {
    if (!enrollData) return
    await navigator.clipboard.writeText(enrollData.secret)
    setCopiedSecret(true)
    setTimeout(() => setCopiedSecret(false), 2000)
  }

  return (
    <motion.div layout className="space-y-4">
      <TwoFactorEnrollStepper current={step} />

      <div className="relative min-h-[12rem] overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {step === 'intro' && (
            <motion.div
              key="intro"
              variants={stepMotion}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={stepTransition}
              className="space-y-4"
            >
              <motion.p
                variants={fadeIn}
                transition={{ delay: 0.06, duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                className="text-sm leading-relaxed text-[#605E5C]"
              >
                La autenticación de dos pasos añade una capa extra de seguridad. Necesitarás una app como{' '}
                <span className="font-semibold text-[#323130]">Google Authenticator</span>,{' '}
                <span className="font-semibold text-[#323130]">Authy</span> o{' '}
                <span className="font-semibold text-[#323130]">1Password</span>.
              </motion.p>
              <AnimatePresence>
                {error && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden text-sm text-red-600"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>
              <motion.button
                variants={fadeIn}
                transition={{ delay: 0.1, duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                type="button"
                onClick={() => void handleStartEnroll()}
                disabled={isLoading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#185ABD] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c] disabled:opacity-50"
              >
                {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Empezar configuración
              </motion.button>
            </motion.div>
          )}

          {step === 'qr' && enrollData && (
            <motion.div
              key="qr"
              variants={stepMotion}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={stepTransition}
              className="space-y-4"
            >
              <motion.p
                variants={fadeIn}
                transition={{ delay: 0.06, duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                className="text-center text-sm text-[#605E5C]"
              >
                Escanea el código QR con tu app de autenticación.
              </motion.p>
              <div className="flex justify-center">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.38, ease: [0.25, 0.1, 0.25, 1], delay: 0.1 }}
                  className="rounded-2xl border border-[#D1D1D1] bg-white p-4 shadow-[0_8px_24px_-12px_rgba(24,90,189,0.25)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={enrollData.qrDataUrl}
                    alt="Código QR para autenticación de dos factores"
                    className="h-44 w-44 sm:h-48 sm:w-48"
                  />
                </motion.div>
              </div>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.14, duration: 0.32, ease: [0.25, 0.1, 0.25, 1] }}
                className="flex items-center gap-2 rounded-xl border border-[#D1D1D1] bg-[#F8FAFF] p-3"
              >
                <span className="flex-1 break-all font-mono text-xs text-[#323130]">{enrollData.secret}</span>
                <button
                  type="button"
                  onClick={() => void copySecret()}
                  className={cn(
                    'inline-flex flex-shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#605E5C] transition',
                    'hover:bg-white hover:text-[#323130]',
                  )}
                  title="Copiar clave"
                >
                  {copiedSecret ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" />
                      <span className="text-emerald-700">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </motion.div>
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.18, duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                className="text-center text-xs text-[#8A8886]"
              >
                O introduce la clave manualmente en tu app.
              </motion.p>
              <motion.button
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.22, duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                type="button"
                onClick={() => {
                  setError(null)
                  setStep('confirm')
                }}
                className="w-full rounded-xl bg-[#185ABD] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
              >
                Ya escaneé el código
              </motion.button>
            </motion.div>
          )}

          {step === 'confirm' && (
            <motion.div
              key="confirm"
              variants={stepMotion}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={stepTransition}
              className="space-y-4"
            >
              <motion.p
                variants={fadeIn}
                transition={{ delay: 0.06, duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                className="text-center text-sm text-[#605E5C]"
              >
                Ingresa el código de 6 dígitos de tu app para confirmar.
              </motion.p>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.1, duration: 0.32, ease: [0.25, 0.1, 0.25, 1] }}
              >
                <OtpInput onComplete={handleConfirm} disabled={isLoading} error={!!error} />
              </motion.div>
              <AnimatePresence>
                {error && (
                  <motion.p
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="text-center text-sm text-red-600"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>
              <AnimatePresence>
                {isLoading && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex justify-center"
                  >
                    <Loader2 className="h-5 w-5 animate-spin text-[#185ABD]" />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {step === 'backup' && (
            <motion.div
              key="backup"
              variants={stepMotion}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={stepTransition}
            >
              <BackupCodesPanel codes={backupCodes} onConfirmed={onDone} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
