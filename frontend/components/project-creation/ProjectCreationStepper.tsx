'use client'

import { CheckCircle2, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ProjectCreationStepId = 'nombre' | 'requisitos' | 'estilos' | 'generacion'

const STEPS: { id: ProjectCreationStepId; label: string }[] = [
  { id: 'nombre', label: 'Nombre' },
  { id: 'requisitos', label: 'Requisitos' },
  { id: 'estilos', label: 'Estilos' },
  { id: 'generacion', label: 'Generación' },
]

const ORDER: ProjectCreationStepId[] = ['nombre', 'requisitos', 'estilos', 'generacion']

function stepIndex(id: ProjectCreationStepId): number {
  return ORDER.indexOf(id)
}

type ProjectCreationStepperProps = {
  current: ProjectCreationStepId
  /** Si la plantilla no tiene secciones estilizadas, ocultamos el paso Estilos. */
  showStylesStep?: boolean
  className?: string
}

export function ProjectCreationStepper({
  current,
  showStylesStep = true,
  className,
}: ProjectCreationStepperProps) {
  const visible = showStylesStep ? STEPS : STEPS.filter((s) => s.id !== 'estilos')
  const currentIdx = stepIndex(current)

  return (
    <div className={cn('flex flex-wrap items-center gap-2 text-xs font-semibold', className)}>
      {visible.map((step, idx) => {
        const stepIdx = stepIndex(step.id)
        const done = stepIdx < currentIdx
        const active = step.id === current
        return (
          <span key={step.id} className="inline-flex items-center gap-2">
            {idx > 0 ? <ChevronRight className="h-3.5 w-3.5 text-[#8A8886]" aria-hidden /> : null}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1',
                done && 'bg-emerald-100 text-emerald-800',
                active && 'bg-primary text-white',
                !done && !active && 'bg-white/80 text-[#605E5C] ring-1 ring-[#E1DFDD]'
              )}
            >
              {done ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : null}
              {step.label}
            </span>
          </span>
        )
      })}
    </div>
  )
}

/** Etiqueta «Paso X de Y» según pasos visibles. */
export function projectCreationStepLabel(
  current: ProjectCreationStepId,
  showStylesStep: boolean
): string {
  const visible = showStylesStep ? ORDER : ORDER.filter((id) => id !== 'estilos')
  const idx = visible.indexOf(current)
  const labels: Record<ProjectCreationStepId, string> = {
    nombre: 'Nombre del proyecto',
    requisitos: 'Brief inicial',
    estilos: 'Estilos del documento',
    generacion: 'Generación con IA',
  }
  return `Paso ${idx + 1} de ${visible.length} · ${labels[current]}`
}
