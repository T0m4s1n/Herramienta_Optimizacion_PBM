'use client'

import { useEffect, useRef, useState } from 'react'

const GranularBackground = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [colorScheme, setColorScheme] = useState<'dark' | 'light'>('light')

  const convertToRGBA = (color: string, alpha: number = 1) => {
    if (typeof window === 'undefined') return `rgba(17, 17, 17, ${alpha})`
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return `rgba(17, 17, 17, ${alpha})`

    ctx.fillStyle = color
    const rgbColor = ctx.fillStyle
    const match = rgbColor.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)

    if (match) {
      return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${alpha})`
    }

    return `rgba(17, 17, 17, ${alpha})`
  }

  useEffect(() => {
    const detectTheme = () => {
      const rootElement = document.documentElement
      const localTheme = containerRef.current?.closest('[data-theme]')?.getAttribute('data-theme')
      const isDark = localTheme === 'dark' || rootElement.classList.contains('dark') || rootElement.getAttribute('data-theme') === 'dark'
      return isDark ? 'dark' : 'light'
    }

    setColorScheme(detectTheme())

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (
          mutation.type === 'attributes' && 
          (mutation.attributeName === 'data-theme' || mutation.attributeName === 'class')
        ) {
          setColorScheme(detectTheme())
        }
      }
    })

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class']
    })

    if (containerRef.current) {
      const parentThemeTarget = containerRef.current.closest('[data-theme]')
      if (parentThemeTarget) {
        observer.observe(parentThemeTarget, {
          attributes: true,
          attributeFilter: ['data-theme']
        })
      }
    }

    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    if (!containerRef.current) return

    if (canvasRef.current && containerRef.current.contains(canvasRef.current)) {
      containerRef.current.removeChild(canvasRef.current)
      canvasRef.current = null
    }

    const container = containerRef.current
    const width = container.clientWidth
    const height = container.clientHeight

    if (width <= 0 || height <= 0) return

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.style.transition = 'opacity 0.5s ease-in-out'
    canvas.style.position = 'absolute'
    canvas.style.inset = '0'
    container.appendChild(canvas)
    canvasRef.current = canvas

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const drawBackground = (drawWidth: number, drawHeight: number) => {
      const rootStyles = getComputedStyle(document.documentElement)
      const backgroundColor = colorScheme === 'dark'
        ? rootStyles.getPropertyValue('--deluge-900').trim() || '#2c3e50'
        : rootStyles.getPropertyValue('--background').trim() || '#f8fafc'

      ctx.fillStyle = backgroundColor
      ctx.fillRect(0, 0, drawWidth, drawHeight)

      const imageData = ctx.getImageData(0, 0, drawWidth, drawHeight)
      const data = imageData.data
      for (let i = 0; i < data.length; i += 4) {
        if (Math.random() < 0.15) {
          const noiseValue = colorScheme === 'dark'
            ? Math.floor(Math.random() * 40) + 10
            : Math.floor(Math.random() * 40) + 215
          data[i] = noiseValue
          data[i + 1] = noiseValue
          data[i + 2] = noiseValue
          data[i + 3] = 255
        }
      }
      ctx.putImageData(imageData, 0, 0)

      const centerX = drawWidth * 0.7
      const centerY = drawHeight * 0.5
      const maxRadius = Math.max(drawWidth, drawHeight) * 0.8
      const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, maxRadius)
      if (colorScheme === 'dark') {
        gradient.addColorStop(0, convertToRGBA(backgroundColor, 0))
        gradient.addColorStop(0.3, convertToRGBA(backgroundColor, 0.1))
        gradient.addColorStop(0.5, convertToRGBA(backgroundColor, 0.3))
        gradient.addColorStop(0.7, convertToRGBA(backgroundColor, 0.6))
        gradient.addColorStop(1, convertToRGBA(backgroundColor, 0.9))
        ctx.fillStyle = gradient
        ctx.fillRect(0, 0, drawWidth, drawHeight)
      }

      const spacing = 60
      const dashLength = 15
      const gapLength = 15
      const diagonalLength = Math.sqrt(drawWidth * drawWidth + drawHeight * drawHeight)
      const numLines = Math.ceil(diagonalLength / spacing) * 2
      const delugeColors = colorScheme === 'dark'
        ? [
            rootStyles.getPropertyValue('--deluge-150').trim() || '#d1f0e1',
            rootStyles.getPropertyValue('--deluge-300').trim() || '#85d7b5',
            rootStyles.getPropertyValue('--deluge-500').trim() || '#185abd',
          ]
        : [
            rootStyles.getPropertyValue('--deluge-300').trim() || '#85d7b5',
            rootStyles.getPropertyValue('--deluge-500').trim() || '#185abd',
            rootStyles.getPropertyValue('--deluge-700').trim() || '#35495e',
          ]

      ctx.lineWidth = 1
      const startOffset = -diagonalLength / 2
      for (let i = 0; i < numLines; i++) {
        const offset = startOffset + i * spacing
        ctx.strokeStyle = delugeColors[i % delugeColors.length]
        ctx.globalAlpha = colorScheme === 'dark' ? 0.2 : 0.15
        ctx.save()
        ctx.translate(drawWidth / 2, drawHeight / 2)
        ctx.rotate(Math.PI / 4)
        ctx.translate(-drawWidth / 2, -drawHeight / 2)
        ctx.beginPath()
        ctx.setLineDash([dashLength, gapLength])
        ctx.moveTo(0, offset)
        ctx.lineTo(diagonalLength, offset)
        ctx.stroke()
        ctx.restore()
      }
      ctx.globalAlpha = 1
    }

    drawBackground(width, height)

    const handleResize = () => {
      if (!containerRef.current || !canvasRef.current) return
      const nextWidth = containerRef.current.clientWidth
      const nextHeight = containerRef.current.clientHeight
      if (nextWidth <= 0 || nextHeight <= 0) return

      canvasRef.current.width = nextWidth
      canvasRef.current.height = nextHeight
      drawBackground(nextWidth, nextHeight)
    }

    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)

      if (canvasRef.current && container.contains(canvasRef.current)) {
        container.removeChild(canvasRef.current)
      }
    }
  }, [colorScheme])

  return (
    <div 
      ref={containerRef} 
      className="absolute inset-0 h-full w-full overflow-hidden bg-[var(--background)] transition-colors duration-500 pointer-events-none z-0"
    />
  )
}

export default GranularBackground
