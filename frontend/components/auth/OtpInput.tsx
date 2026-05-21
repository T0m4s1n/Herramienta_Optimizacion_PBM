'use client'

import { useRef, useState, ClipboardEvent, KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

interface OtpInputProps {
  length?: number
  onComplete: (code: string) => void
  disabled?: boolean
  error?: boolean
}

export default function OtpInput({ length = 6, onComplete, disabled, error }: OtpInputProps) {
  const [digits, setDigits] = useState<string[]>(Array(length).fill(''))
  const [justCompleted, setJustCompleted] = useState(false)
  const refs = useRef<Array<HTMLInputElement | null>>([])

  const focus = (i: number) => refs.current[i]?.focus()

  const update = (newDigits: string[]) => {
    setDigits(newDigits)
    if (newDigits.every((d) => d !== '')) {
      setJustCompleted(true)
      onComplete(newDigits.join(''))
    } else {
      setJustCompleted(false)
    }
  }

  const handleChange = (i: number, value: string) => {
    const digit = value.replace(/\D/g, '').slice(-1)
    const next = [...digits]
    next[i] = digit
    update(next)
    if (digit && i < length - 1) focus(i + 1)
  }

  const handleKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[i]) {
        const next = [...digits]
        next[i] = ''
        update(next)
      } else if (i > 0) {
        focus(i - 1)
      }
    } else if (e.key === 'ArrowLeft' && i > 0) {
      focus(i - 1)
    } else if (e.key === 'ArrowRight' && i < length - 1) {
      focus(i + 1)
    }
  }

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length)
    if (!pasted) return
    const next = Array(length).fill('')
    pasted.split('').forEach((ch, idx) => {
      next[idx] = ch
    })
    update(next)
    focus(Math.min(pasted.length, length - 1))
  }

  return (
    <div className="flex justify-center gap-2">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={1}
          value={digit}
          disabled={disabled}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          className={cn(
            'h-14 w-11 rounded-lg border bg-white text-center font-mono text-xl text-[#323130] shadow-sm',
            'transition focus:outline-none focus:ring-2 focus:ring-[#185ABD]/35',
            error ? 'border-red-400 text-red-700 focus:ring-red-200' : 'border-[#D1D1D1]',
            disabled && 'cursor-not-allowed opacity-50',
            justCompleted && !error && 'border-primary/50',
          )}
        />
      ))}
    </div>
  )
}
