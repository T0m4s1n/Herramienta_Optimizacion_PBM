'use client'

import { useState } from 'react'
import { Loader2, Copy, Check } from 'lucide-react'
import OtpInput from '@/components/auth/OtpInput'
import BackupCodesPanel from '@/components/auth/BackupCodesPanel'
import { enrollTwoFactor, confirmTwoFactor } from '@/lib/twoFactor'

interface TwoFactorEnrollWizardProps {
  onDone: () => void
}

type Step = 'intro' | 'qr' | 'confirm' | 'backup'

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

  if (step === 'intro') {
    return (
      <div className="space-y-4">
        <p className="text-sm text-[#605E5C]">
          La autenticación de dos pasos añade una capa extra de seguridad. Necesitarás una app como{' '}
          <span className="font-semibold text-[#323130]">Google Authenticator</span>,{' '}
          <span className="font-semibold text-[#323130]">Authy</span> o{' '}
          <span className="font-semibold text-[#323130]">1Password</span>.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          onClick={handleStartEnroll}
          disabled={isLoading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#185ABD] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c] disabled:opacity-50"
        >
          {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          Empezar configuración
        </button>
      </div>
    )
  }

  if (step === 'qr' && enrollData) {
    return (
      <div className="space-y-4">
        <p className="text-center text-sm text-[#605E5C]">
          Escanea el código QR con tu app de autenticación.
        </p>
        <div className="flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrollData.qrDataUrl} alt="QR Code 2FA" className="h-48 w-48 rounded-xl border border-[#D1D1D1] bg-white p-2 shadow-sm" />
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-[#D1D1D1] bg-[#F8FAFF] p-3">
          <span className="flex-1 break-all font-mono text-xs text-[#605E5C]">{enrollData.secret}</span>
          <button
            type="button"
            onClick={copySecret}
            className="flex-shrink-0 text-[#605E5C] transition hover:text-[#323130]"
          >
            {copiedSecret ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          </button>
        </div>
        <p className="text-center text-xs text-[#8A8886]">O introduce la clave manualmente en tu app.</p>
        <button
          onClick={() => { setError(null); setStep('confirm') }}
          className="w-full rounded-xl bg-[#185ABD] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
        >
          Ya escaneé el código
        </button>
      </div>
    )
  }

  if (step === 'confirm') {
    return (
      <div className="space-y-4">
        <p className="text-center text-sm text-[#605E5C]">
          Ingresa el código de 6 dígitos de tu app para confirmar.
        </p>
        <OtpInput onComplete={handleConfirm} disabled={isLoading} error={!!error} />
        {error && <p className="text-center text-sm text-red-600">{error}</p>}
        {isLoading && (
          <div className="flex justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-[#185ABD]" />
          </div>
        )}
      </div>
    )
  }

  if (step === 'backup') {
    return <BackupCodesPanel codes={backupCodes} onConfirmed={onDone} />
  }

  return null
}
