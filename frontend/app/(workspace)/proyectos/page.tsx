'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { Clock, Trash2 } from 'lucide-react'
import { deleteProject, listProjects } from '@/lib/projectsStorage'
import type { Project, ProjectStatus } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'
import { WordTemplatePicker } from '@/components/WordTemplatePicker'

const templateLabel: Record<Project['template'], string> = {
  blank: 'En blanco',
  report: 'Reporte',
  proposal: 'Propuesta',
  wiki: 'Wiki',
  memo: 'Acta (prueba)',
  carta: 'Carta (prueba)',
}

const STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: 'Borrador',
  review: 'En revisión',
  ready: 'Listo',
}

function statusStyles(s?: ProjectStatus) {
  switch (s ?? 'draft') {
    case 'ready':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800'
    case 'review':
      return 'border-amber-200 bg-amber-50 text-amber-900'
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700'
  }
}

function relativeUpdated(iso: string): string {
  const t = new Date(iso).getTime()
  const sec = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (sec < 45) return 'Hace un momento'
  const min = Math.floor(sec / 60)
  if (min < 60) return min <= 1 ? 'Hace 1 min' : `Hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return h === 1 ? 'Hace 1 h' : `Hace ${h} h`
  const days = Math.floor(h / 24)
  if (days < 7) return days === 1 ? 'Ayer' : `Hace ${days} días`
  return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short' })
}

function WordDocPreview({ project }: { project: Project }) {
  const title = project.name.trim() || 'Sin título'
  return (
    <div className="relative flex aspect-[4/3] flex-col overflow-hidden rounded-t-md bg-[#EDEBE9] p-2 sm:p-3">
      <div
        className={cn(
          'flex h-full flex-col rounded-sm border border-slate-200/90 bg-white shadow-sm',
          'ring-1 ring-black/[0.04]'
        )}
      >
        <div className="border-b border-slate-100 px-2 py-1.5 sm:px-3 sm:py-2">
          <p className="font-serif text-[10px] font-semibold leading-snug text-slate-800 line-clamp-2 sm:text-[11px]">
            {title}
          </p>
        </div>
        <div className="flex flex-1 flex-col gap-1 px-2 py-2 sm:gap-1.5 sm:px-3 sm:py-3">
          {[72, 88, 64, 92, 56].map((w, i) => (
            <div
              key={i}
              className="h-0.5 rounded-full bg-slate-100"
              style={{ width: `${w}%` }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export default function ProyectosPage() {
  const [items, setItems] = useState<Project[] | null>(null)

  const refresh = useCallback(() => {
    setItems(listProjects())
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'wordy_projects_v1') refresh()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('wordy-projects-changed', refresh)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('wordy-projects-changed', refresh)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refresh])

  const handleDelete = (e: React.MouseEvent, p: Project) => {
    e.preventDefault()
    e.stopPropagation()
    if (
      !confirm(
        `¿Eliminar «${p.name}»? Esta acción no se puede deshacer en este dispositivo.`
      )
    ) {
      return
    }
    deleteProject(p.id)
    refresh()
  }

  return (
    <div className="min-h-full bg-[#FAFAFA]">
      <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-8 sm:py-10 lg:px-10">
        <motion.header
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: 'easeOut' }}
          className="mb-8 sm:mb-10"
        >
          <h1 className="text-2xl font-semibold tracking-tight text-[#323130] sm:text-[28px]">
            Inicio
          </h1>
          <p className="mt-1 text-sm text-[#605E5C] sm:text-[15px]">
            Crea un proyecto o continúa donde lo dejaste. La lista se actualiza al guardar, crear o eliminar.
          </p>
        </motion.header>

        <motion.section
          aria-labelledby="tpl-heading"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06, duration: 0.3, ease: 'easeOut' }}
          className="mb-10 sm:mb-12"
        >
          <h2 id="tpl-heading" className="mb-4 text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">
            Nuevo
          </h2>
          <motion.div whileHover={{ y: -1 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }}>
            <WordTemplatePicker mode="link" />
          </motion.div>
        </motion.section>

        <motion.section
          aria-labelledby="recent-heading"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, duration: 0.34, ease: 'easeOut' }}
        >
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 id="recent-heading" className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">
              Mis proyectos
            </h2>
          </div>

          {items === null && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="overflow-hidden rounded-lg border border-[#E1DFDD] bg-white shadow-sm">
                  <div className="aspect-[4/3] animate-pulse bg-[#EDEBE9]" />
                  <div className="space-y-2 p-3">
                    <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                    <div className="h-2 w-1/2 animate-pulse rounded bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {items && items.length === 0 && (
            <div className="rounded-lg border border-dashed border-[#C8C6C4] bg-white/80 px-6 py-14 text-center shadow-sm">
              <p className="text-base font-semibold text-[#323130]">No hay documentos recientes</p>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#605E5C]">
                Elige una plantilla arriba para crear tu primer proyecto. Aparecerá aquí como en el inicio de Word.
              </p>
              <Link
                href="/proyectos/nuevo#blank"
                className="mt-6 inline-flex items-center justify-center rounded-md bg-[#185ABD] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
              >
                Documento en blanco
              </Link>
            </div>
          )}

          {items && items.length > 0 && (
            <ul className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              {items.map((p, i) => {
                const st = p.status ?? 'draft'
                return (
                  <motion.li
                    key={p.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.04, 0.35) }}
                    whileHover={{ y: -3 }}
                    className="group relative h-full"
                  >
                    <button
                      type="button"
                      title="Eliminar proyecto"
                      className="absolute right-2 top-2 z-20 flex h-8 w-8 items-center justify-center rounded-md border border-[#E1DFDD] bg-white/95 text-[#605E5C] opacity-0 shadow-sm transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                      onClick={(e) => handleDelete(e, p)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <Link
                      href={`/proyectos/${p.id}/editar`}
                      className={cn(
                        'group/link flex flex-col overflow-hidden rounded-lg border border-[#E1DFDD] bg-white shadow-sm',
                        'h-full',
                        'transition-all duration-200 hover:border-primary/35 hover:shadow-md'
                      )}
                    >
                      <WordDocPreview project={p} />
                      <div className="flex h-[92px] flex-col justify-between border-t border-[#F3F2F1] px-2.5 py-2 sm:px-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#323130] group-hover/link:text-primary">
                            {p.name}
                          </p>
                          <span
                            className={cn(
                              'shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                              statusStyles(st)
                            )}
                          >
                            {STATUS_LABEL[st]}
                          </span>
                        </div>
                        <div className="mt-1 flex min-h-[16px] items-center gap-x-1.5 text-[11px] text-[#605E5C]">
                          <Clock className="h-3 w-3 shrink-0 opacity-80" />
                          <span>{relativeUpdated(p.updatedAt)}</span>
                          <span className="truncate text-[10px] opacity-90">· {templateLabel[p.template]}</span>
                        </div>
                      </div>
                    </Link>
                  </motion.li>
                )
              })}
            </ul>
          )}
        </motion.section>
      </div>
    </div>
  )
}
