'use client'

import { useId, useMemo } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

type Props = {
  progress: number
  currentSectionIndex?: number | null
  totalSections?: number
  className?: string
}

const LINE_COUNT = 14
const PAGE_W = 120
const PAGE_H = 154
const MARGIN_X = 16
const MARGIN_TOP = 22
const LINE_GAP = 7.2
/** Anchos relativos de cada línea (estilo párrafo). */
const LINE_WIDTHS = [0.88, 0.94, 0.72, 0.9, 0.55, 0.86, 0.68, 0.92, 0.78, 0.5, 0.84, 0.62, 0.8, 0.42]

export function PrepareDocumentSvg({
  progress,
  currentSectionIndex,
  totalSections,
  className,
}: Props) {
  const uid = useId().replace(/:/g, '')
  const shouldReduce = useReducedMotion()
  const p = Math.min(100, Math.max(0, progress))

  const lineProgress = (p / 100) * LINE_COUNT
  const activeLineIndex = Math.min(LINE_COUNT - 1, Math.floor(lineProgress))
  const activeLineFrac = lineProgress - activeLineIndex
  const isWriting = p > 0 && p < 99.5

  const lines = useMemo(() => {
    const maxInner = PAGE_W - MARGIN_X * 2
    return LINE_WIDTHS.map((w, i) => {
      const y = MARGIN_TOP + i * LINE_GAP
      const maxLen = maxInner * w
      let fill = 0
      if (i < activeLineIndex) fill = 1
      else if (i === activeLineIndex) fill = activeLineFrac
      const visibleLen = maxLen * fill
      return { i, y, maxLen, visibleLen, fill }
    })
  }, [activeLineIndex, activeLineFrac])

  const activeLine = lines[activeLineIndex]
  const caretX = activeLine ? MARGIN_X + activeLine.visibleLen + 1 : MARGIN_X
  const caretY = activeLine?.y ?? MARGIN_TOP

  const sectionFraction =
    totalSections && currentSectionIndex != null && totalSections > 0
      ? Math.min(1, (currentSectionIndex + 1) / totalSections)
      : p / 100

  const titleWidth = 8 + (p / 100) * 44

  return (
    <motion.svg
      viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
      className={className}
      aria-hidden
      initial={false}
      animate={
        shouldReduce || !isWriting
          ? undefined
          : { scale: [1, 1.008, 1], opacity: [0.98, 1, 0.98] }
      }
      transition={
        shouldReduce ? undefined : { duration: 4, repeat: Infinity, ease: 'easeInOut' }
      }
    >
      <defs>
        <filter id={`${uid}-shadow`} x="-15%" y="-8%" width="130%" height="120%">
          <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#0f172a" floodOpacity="0.08" />
        </filter>
        <linearGradient id={`${uid}-accent`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#185ABD" />
          <stop offset="100%" stopColor="#42b883" />
        </linearGradient>
        <linearGradient id={`${uid}-ink`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
      </defs>

      {/* Hoja */}
      <rect
        x="3"
        y="3"
        width={PAGE_W - 6}
        height={PAGE_H - 6}
        rx="4"
        fill="#ffffff"
        stroke="#e2e8f0"
        strokeWidth="1"
        filter={`url(#${uid}-shadow)`}
      />

      {/* Barra de progreso lateral */}
      <rect x="3" y="3" width="3.5" height={PAGE_H - 6} rx="1.75" fill="#f1f5f9" />
      <motion.rect
        x="3"
        y="3"
        width="3.5"
        rx="1.75"
        fill={`url(#${uid}-accent)`}
        initial={{ height: 0 }}
        animate={{ height: Math.max(4, (PAGE_H - 6) * sectionFraction) }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
      />

      {/* Título */}
      <rect
        x={MARGIN_X}
        y={MARGIN_TOP - 12}
        width={titleWidth}
        height={5}
        rx="2.5"
        fill={p > 2 ? '#185ABD' : '#e2e8f0'}
        style={{ transition: 'width 0.35s ease, fill 0.35s ease' }}
      />

      {/* Líneas fantasma (pendientes) */}
      {lines.map(({ i, y, maxLen, fill }) => (
        <line
          key={`ghost-${i}`}
          x1={MARGIN_X}
          y1={y}
          x2={MARGIN_X + maxLen}
          y2={y}
          stroke="#e8edf2"
          strokeWidth="2"
          strokeLinecap="round"
          opacity={fill > 0 ? 0 : 0.85}
        />
      ))}

      {/* Texto “escrito” */}
      {lines.map(({ i, y, maxLen, visibleLen, fill }) => {
        if (fill <= 0) return null
        const isActive = i === activeLineIndex && isWriting
        return (
          <g key={`ink-${i}`}>
            <line
              x1={MARGIN_X}
              y1={y}
              x2={MARGIN_X + visibleLen}
              y2={y}
              stroke={isActive ? `url(#${uid}-accent)` : `url(#${uid}-ink)`}
              strokeWidth={isActive ? 2.6 : 2.4}
              strokeLinecap="round"
              style={{
                transition: shouldReduce
                  ? 'none'
                  : 'stroke 0.25s ease, stroke-width 0.25s ease',
              }}
            />
            {isActive && !shouldReduce ? (
              <line
                x1={MARGIN_X}
                y1={y}
                x2={MARGIN_X + visibleLen}
                y2={y}
                stroke="#185ABD"
                strokeWidth="2.6"
                strokeLinecap="round"
                opacity="0.35"
                className="prepare-doc-line-shimmer"
              />
            ) : null}
          </g>
        )
      })}

      {/* Cursor de escritura */}
      {isWriting && activeLine && !shouldReduce ? (
        <motion.rect
          width="1.5"
          height="10"
          rx="0.75"
          fill="#185ABD"
          initial={false}
          animate={{
            x: caretX,
            y: caretY - 5,
            opacity: [1, 0.15, 1],
          }}
          transition={{
            x: { duration: 0.15, ease: 'easeOut' },
            y: { duration: 0.15, ease: 'easeOut' },
            opacity: { duration: 0.85, repeat: Infinity, ease: 'easeInOut' },
          }}
        />
      ) : null}

      {/* Brillo sutil en la zona activa */}
      {isWriting && activeLine && !shouldReduce ? (
        <motion.rect
          x={MARGIN_X - 2}
          y={activeLine.y - 4}
          width={activeLine.maxLen + 8}
          height="12"
          rx="3"
          fill="#185ABD"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0.04, 0.1, 0.04] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        />
      ) : null}
    </motion.svg>
  )
}
