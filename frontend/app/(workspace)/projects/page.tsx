'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Search, Trash2 } from 'lucide-react'
import { deleteProject, listProjects } from '@/lib/projectsStorage'
import type { Project } from '@/lib/projectTypes'
import { isUserTemplateRef } from '@/lib/projectTypes'
import {
  listUserTemplates,
  userDocumentTemplateToPickerCard,
  type UserDocumentTemplateDto,
} from '@/lib/userTemplatesApi'
import { cn } from '@/lib/utils'
import { EditorConfirmDialog } from '@/components/editor/EditorConfirmDialog'
import { WordTemplatePicker, WORD_TEMPLATE_CARDS, type WordTemplateCard } from '@/components/WordTemplatePicker'
import { getProjectDashboardState, projectPrimaryRoute } from '@/lib/projectBrief'
import { isProjectArchived, setProjectArchived } from '@/lib/projectArchive'

const templateLabel = {
  blank: 'En blanco',
  report: 'Reporte',
  proposal: 'Propuesta',
  wiki: 'Wiki',
  thesis: 'Tesis / Académico',
  memo: 'Acta (prueba)',
  carta: 'Carta (prueba)',
} as const

function templateRowLabel(template: Project['template'], userNameById: Map<string, string>): string {
  if (isUserTemplateRef(template)) {
    return userNameById.get(template.slice(5)) ?? 'Plantilla propia'
  }
  const k = template as keyof typeof templateLabel
  return templateLabel[k] ?? String(template)
}

const STATUS_LABEL: Record<ReturnType<typeof getProjectDashboardState>, string> = {
  requirements_pending: 'Requisitos',
  draft: 'Borrador',
  review: 'En revisión',
  ready: 'Listo',
}
type DashboardState = ReturnType<typeof getProjectDashboardState>

function statusStyles(s: ReturnType<typeof getProjectDashboardState>) {
  switch (s) {
    case 'requirements_pending':
      return 'border-indigo-200 bg-indigo-50 text-indigo-900'
    case 'ready':
      return 'border-blue-200 bg-blue-50 text-blue-800'
    case 'review':
      return 'border-amber-200 bg-amber-50 text-amber-900'
    default:
      return 'border-black bg-slate-100 text-slate-700'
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

function projectPreviewPhrase(project: Project): string {
  const phrasesByTemplate: Record<Project['template'], string[]> = {
    blank: [
      'Idea abierta: organiza tu primer esquema.',
      'Lienzo flexible para desarrollar tu argumento.',
      'Documento base listo para tomar forma.',
    ],
    report: [
      'Informe en construcción con enfoque técnico.',
      'Análisis en desarrollo: completa hallazgos clave.',
      'Reporte activo: estructura y evidencias en edición.',
    ],
    proposal: [
      'Propuesta en progreso: define valor y alcance.',
      'Documento comercial en construcción.',
      'Argumento de propuesta en fase de refinamiento.',
    ],
    wiki: [
      'Base documental en crecimiento por apartados.',
      'Contenido de referencia en edición continua.',
      'Wiki en progreso: organiza conceptos y fuentes.',
    ],
    thesis: [
      'Borrador académico en desarrollo por secciones.',
      'Documento de tesis en avance estructural.',
      'Investigación en edición: mejora marco y resultados.',
    ],
    memo: [
      'Acta en progreso: consolida acuerdos y tareas.',
      'Minuta en construcción con puntos clave.',
      'Resumen de reunión en edición activa.',
    ],
    carta: [
      'Carta en redacción: ajusta tono y cierre.',
      'Documento formal en fase de revisión.',
      'Mensaje principal en construcción.',
    ],
  }
  const options = phrasesByTemplate[project.template] ?? ['Documento en progreso.']
  const seed = Array.from(project.id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return options[seed % options.length]
}

function WordDocPreview({ project }: { project: Project }) {
  const title = project.name.trim() || 'Sin título'
  return (
    <div className="relative flex aspect-[4/3] flex-col overflow-hidden rounded-t-xl bg-gradient-to-br from-slate-100 via-slate-50 to-slate-100 p-2.5 sm:p-3">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_78%_20%,rgba(24,90,189,0.08),transparent_44%)]" />
      <div
        className={cn(
          'relative flex h-full flex-col rounded-md border border-slate-300 bg-white shadow-[0_10px_22px_-18px_rgba(15,23,42,0.55)]',
          'ring-1 ring-black/[0.03]'
        )}
      >
        <div className="border-b border-slate-200 px-2 py-1.5 sm:px-3 sm:py-2">
          <p className="line-clamp-2 font-serif text-[10px] font-semibold leading-snug text-slate-800 sm:text-[11px]">
            {title}
          </p>
        </div>
        <div className="flex flex-1 flex-col gap-1 px-2 py-2 sm:gap-1.5 sm:px-3 sm:py-3">
          {[72, 88, 64, 92, 56].map((w, i) => (
            <div key={i} className="h-0.5 rounded-full bg-slate-200/80" style={{ width: `${w}%` }} />
          ))}
          <p className="mt-1 text-[10px] font-medium text-slate-500">{projectPreviewPhrase(project)}</p>
        </div>
      </div>
    </div>
  )
}

function ProjectGridCard({
  project,
  status,
  templateDisplay,
  suppressTapProjectId,
  setSuppressTapProjectId,
  startLongPress,
  clearLongPressTimer,
  setCtxMenu,
  onDelete,
}: {
  project: Project
  status: DashboardState
  templateDisplay: string
  suppressTapProjectId: string | null
  setSuppressTapProjectId: (id: string | null) => void
  startLongPress: (project: Project, x: number, y: number) => void
  clearLongPressTimer: () => void
  setCtxMenu: (value: { x: number; y: number; project: Project } | null) => void
  onDelete: (e: React.MouseEvent, p: Project) => void
}) {
  return (
    <li className="group relative">
      <button
        type="button"
        title="Eliminar proyecto"
        className="absolute right-2.5 top-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white/95 text-[#605E5C] opacity-0 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
        onClick={(e) => onDelete(e, project)}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
      <Link
        href={projectPrimaryRoute(project)}
        onClick={(e) => {
          if (suppressTapProjectId === project.id) {
            e.preventDefault()
            e.stopPropagation()
            setSuppressTapProjectId(null)
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          setCtxMenu({
            x: e.clientX,
            y: e.clientY,
            project,
          })
        }}
        onTouchStart={(e) => {
          const t = e.touches[0]
          if (!t) return
          startLongPress(project, t.clientX, t.clientY)
        }}
        onTouchEnd={clearLongPressTimer}
        onTouchCancel={clearLongPressTimer}
        onTouchMove={clearLongPressTimer}
        className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-300/90 bg-white shadow-[0_6px_18px_-12px_rgba(15,23,42,0.45)] transition hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-[0_14px_28px_-18px_rgba(24,90,189,0.42)]"
      >
        <WordDocPreview project={project} />
        <div className="flex h-[96px] flex-col justify-between border-t border-slate-200 px-3 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[#323130]">{project.name}</p>
            <span className={cn('shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide', statusStyles(status))}>
              {STATUS_LABEL[status]}
            </span>
          </div>
          <div className="mt-1 flex min-h-[16px] items-center gap-x-2 text-[11px] text-[#605E5C]">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
              {relativeUpdated(project.updatedAt)}
            </span>
            <span className="truncate text-[10px] opacity-90">{templateDisplay}</span>
          </div>
        </div>
      </Link>
    </li>
  )
}

export default function ProyectosPage() {
  const pathname = usePathname()
  const [items, setItems] = useState<Project[] | null>(null)
  const [userTemplates, setUserTemplates] = useState<UserDocumentTemplateDto[]>([])
  const [listSearch, setListSearch] = useState('')
  const [ctxMenu, setCtxMenu] = useState<{
    x: number
    y: number
    project: Project
  } | null>(null)
  const [suppressTapProjectId, setSuppressTapProjectId] = useState<string | null>(null)
  const longPressTimerRef = useRef<number | null>(null)
  const router = useRouter()

  const refreshUserTemplates = useCallback(() => {
    void listUserTemplates().then(setUserTemplates)
  }, [])

  const refresh = useCallback(() => {
    void listProjects().then(setItems).catch(() => setItems([]))
  }, [])

  const pickerTemplateItems = useMemo((): WordTemplateCard[] => {
    const built = WORD_TEMPLATE_CARDS as WordTemplateCard[]
    return [...built, ...userTemplates.map(userDocumentTemplateToPickerCard)]
  }, [userTemplates])

  const userTemplateNameById = useMemo(() => {
    const m = new Map<string, string>()
    for (const u of userTemplates) {
      m.set(u.id, u.name)
    }
    return m
  }, [userTemplates])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    if (pathname !== '/projects' && pathname !== '/projects/') return
    refreshUserTemplates()
  }, [pathname, refreshUserTemplates])

  useEffect(() => {
    const onUserTemplates = () => refreshUserTemplates()
    window.addEventListener('wordy-user-templates-changed', onUserTemplates)
    return () => window.removeEventListener('wordy-user-templates-changed', onUserTemplates)
  }, [refreshUserTemplates])

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'wordy_projects_v1') refresh()
    }
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      refresh()
      refreshUserTemplates()
    }
    window.addEventListener('wordy-projects-changed', refresh)
    window.addEventListener('wordy-project-archive-changed', refresh)
    window.addEventListener('wordy-project-requirements-changed', refresh)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('wordy-projects-changed', refresh)
      window.removeEventListener('wordy-project-archive-changed', refresh)
      window.removeEventListener('wordy-project-requirements-changed', refresh)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refresh, refreshUserTemplates])

  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('click', close)
    window.addEventListener('contextmenu', close)
    window.addEventListener('keydown', onEsc)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('contextmenu', close)
      window.removeEventListener('keydown', onEsc)
    }
  }, [ctxMenu])

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }

  const startLongPress = (project: Project, x: number, y: number) => {
    clearLongPressTimer()
    longPressTimerRef.current = window.setTimeout(() => {
      setCtxMenu({ x, y, project })
      setSuppressTapProjectId(project.id)
      longPressTimerRef.current = null
    }, 450)
  }

  // In-app dialog: window.confirm is suppressed by embedded browsers (it returned false and
  // nothing happened), and the context-menu path deleted without asking at all.
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null)
  const handleDelete = (e: React.MouseEvent, p: Project) => {
    e.preventDefault()
    e.stopPropagation()
    setPendingDelete(p)
  }
  const cancelDelete = () => setPendingDelete(null)
  const confirmDelete = async () => {
    const p = pendingDelete
    setPendingDelete(null)
    if (!p) return
    await deleteProject(p.id)
    refresh()
  }

  const { activeItems, archivedItems } = useMemo(() => {
    if (!items) return { activeItems: null as Project[] | null, archivedItems: [] as Project[] }
    const archived: Project[] = []
    const active: Project[] = []
    for (const p of items) {
      if (isProjectArchived(p.id)) archived.push(p)
      else active.push(p)
    }
    return { activeItems: active, archivedItems: archived }
  }, [items])

  const latestFourItems = useMemo(() => {
    if (!activeItems) return null
    return [...activeItems]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 4)
  }, [activeItems])

  const filteredListItems = useMemo(() => {
    if (!activeItems) return null
    const sorted = [...activeItems].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    )
    const q = listSearch.trim().toLowerCase()
    if (!q) return sorted
    return sorted.filter((p) => {
      const status = getProjectDashboardState(p)
      const tplLabel = templateRowLabel(p.template, userTemplateNameById)
      return (
        p.name.toLowerCase().includes(q) ||
        tplLabel.toLowerCase().includes(q) ||
        STATUS_LABEL[status].toLowerCase().includes(q)
      )
    })
  }, [activeItems, listSearch, userTemplateNameById])

  return (
    <div className="grid-paper-bg min-h-full">
      <div className="mx-auto max-w-[1280px] px-4 py-5 sm:px-8 sm:py-6 lg:px-10">
        <motion.header
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: 'easeOut' }}
          className="mb-5 sm:mb-6"
        >
          <h1 className="text-2xl font-semibold tracking-tight text-[#323130] sm:text-[28px]">
            Inicio
          </h1>
          <p className="mt-1 text-sm text-[#605E5C] sm:text-[15px]">Abre, organiza y continúa tus documentos.</p>
        </motion.header>

        <motion.section
          aria-labelledby="tpl-heading"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06, duration: 0.3, ease: 'easeOut' }}
          className="mb-6 sm:mb-7"
        >
          <h2 id="tpl-heading" className="mb-3 text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">
            Nuevo
          </h2>
          <WordTemplatePicker
            mode="link"
            hrefCreateCustomTemplate="/projects/templates/new"
            items={pickerTemplateItems}
          />
        </motion.section>

        <motion.section
          aria-labelledby="recent-heading"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, duration: 0.34, ease: 'easeOut' }}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 id="recent-heading" className="text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]">
                Mis proyectos
              </h2>
              <p className="text-xs text-[#7A7876]">Tus últimos documentos activos, listos para continuar.</p>
            </div>
          </div>

          {items === null && (
            <div className="overflow-hidden rounded-lg border border-[#D1D1D1] bg-white">
              <div className="grid grid-cols-[1.8fr_0.9fr_0.8fr_0.7fr] border-b border-[#ECECEC] bg-[#F6F6F7] px-3 py-2 text-[11px] font-semibold text-[#605E5C]">
                <span>Nombre</span>
                <span>Plantilla</span>
                <span>Estado</span>
                <span>Actualizado</span>
              </div>
              {[1, 2, 3, 4, 5].map((k) => (
                <div key={k} className="grid animate-pulse grid-cols-[1.8fr_0.9fr_0.8fr_0.7fr] items-center border-b border-[#F3F2F1] px-3 py-2.5">
                  <div className="h-3 w-10/12 rounded bg-slate-100" />
                  <div className="h-3 w-8/12 rounded bg-slate-100" />
                  <div className="h-3 w-7/12 rounded bg-slate-100" />
                  <div className="h-3 w-6/12 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          )}

          {activeItems && activeItems.length === 0 && (
            <div className="rounded-lg border border-dashed border-black bg-white/80 px-6 py-10 text-center shadow-sm">
              <p className="text-base font-semibold text-[#323130]">No hay documentos recientes</p>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#605E5C]">
                Crea un proyecto desde “Nuevo” y aparecerá aquí.
              </p>
              <Link
                href="/projects/new#blank"
                className="mt-6 inline-flex items-center justify-center rounded-md bg-[#185ABD] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c]"
              >
                Documento en blanco
              </Link>
            </div>
          )}

          {latestFourItems && latestFourItems.length > 0 && (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {latestFourItems.map((p) => (
                <ProjectGridCard
                  key={p.id}
                  project={p}
                  status={getProjectDashboardState(p)}
                  templateDisplay={templateRowLabel(p.template, userTemplateNameById)}
                  suppressTapProjectId={suppressTapProjectId}
                  setSuppressTapProjectId={setSuppressTapProjectId}
                  startLongPress={startLongPress}
                  clearLongPressTimer={clearLongPressTimer}
                  setCtxMenu={setCtxMenu}
                  onDelete={handleDelete}
                />
              ))}
            </ul>
          )}

          {latestFourItems && latestFourItems.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#605E5C]">
                  Listado
                </h3>
                <label className="relative">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A8886]" />
                  <input
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    placeholder="Buscar en listado..."
                    className="h-8 w-[210px] rounded-md border border-[#D1D1D1] bg-white pl-7 pr-2 text-xs text-[#323130] outline-none focus:border-primary"
                  />
                </label>
              </div>
            <ul className="overflow-hidden rounded-lg border border-[#D1D1D1] bg-white">
              <li className="grid grid-cols-[minmax(220px,1.8fr)_minmax(110px,0.9fr)_minmax(120px,0.8fr)_minmax(90px,0.7fr)_36px] items-center border-b border-black bg-[#F3F3F3] px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-[#605E5C]">
                <span>Nombre</span>
                <span className="hidden sm:block">Plantilla</span>
                <span>Estado</span>
                <span className="hidden md:block">Actualizado</span>
                <span />
              </li>
              {filteredListItems?.map((p, i) => {
                const st = getProjectDashboardState(p)
                return (
                  <motion.li
                    key={p.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.025, 0.2) }}
                    className={cn(
                      'group relative border-b border-[#F3F2F1] last:border-b-0',
                      i % 2 === 0 ? 'bg-white' : 'bg-[#FCFCFC]'
                    )}
                  >
                    <div
                      onContextMenu={(e) => {
                        e.preventDefault()
                        setCtxMenu({
                          x: e.clientX,
                          y: e.clientY,
                          project: p,
                        })
                      }}
                      onTouchStart={(e) => {
                        const t = e.touches[0]
                        if (!t) return
                        startLongPress(p, t.clientX, t.clientY)
                      }}
                      onTouchEnd={clearLongPressTimer}
                      onTouchCancel={clearLongPressTimer}
                      onTouchMove={clearLongPressTimer}
                      className="grid grid-cols-[minmax(220px,1.8fr)_minmax(110px,0.9fr)_minmax(120px,0.8fr)_minmax(90px,0.7fr)_36px] items-center gap-2 px-3 py-2 transition-colors hover:bg-[#F7FAFF]"
                    >
                      <Link
                        href={projectPrimaryRoute(p)}
                        onClick={(e) => {
                          if (suppressTapProjectId === p.id) {
                            e.preventDefault()
                            e.stopPropagation()
                            setSuppressTapProjectId(null)
                          }
                        }}
                        className="min-w-0"
                      >
                        <p className="min-w-0 truncate text-[13px] font-semibold text-[#323130] transition-colors group-hover:text-primary">
                            {p.name}
                        </p>
                      </Link>
                      <p className="hidden truncate text-xs text-[#605E5C] sm:block">
                        {templateRowLabel(p.template, userTemplateNameById)}
                      </p>
                      <span
                        className={cn(
                          'w-fit rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                          statusStyles(st)
                        )}
                      >
                        {STATUS_LABEL[st]}
                      </span>
                      <p className="hidden text-xs text-[#605E5C] md:block">{relativeUpdated(p.updatedAt)}</p>
                      <button
                        type="button"
                        title="Eliminar proyecto"
                        className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-md text-[#8A8886] opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                        onClick={(e) => handleDelete(e, p)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </motion.li>
                )
              })}
            </ul>
            {filteredListItems && filteredListItems.length === 0 && (
              <div className="rounded-b-lg border-x border-b border-[#D1D1D1] bg-white px-3 py-6 text-center text-sm text-[#605E5C]">
                No hay coincidencias en el listado.
              </div>
            )}
            </div>
          )}

          {archivedItems.length > 0 && (
            <div className="mt-8">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.12em] text-[#8A8886]">Archivados</h3>
              <ul className="space-y-2">
                {archivedItems.map((p) => (
                  <li key={p.id} className="flex items-center justify-between rounded-md border border-black bg-white px-3 py-2">
                    <Link href={projectPrimaryRoute(p)} className="min-w-0 truncate text-sm font-medium text-[#323130]">
                      {p.name}
                    </Link>
                    <button
                      type="button"
                      className="text-xs font-semibold text-primary hover:underline"
                      onClick={() => setProjectArchived(p.id, false)}
                    >
                      Desarchivar
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </motion.section>
      </div>
      {ctxMenu && (
        <div
          className="fixed z-[120] min-w-[190px] overflow-hidden rounded-md border border-black bg-white p-1 shadow-xl"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="block w-full rounded px-2 py-2 text-left text-sm text-[#323130] hover:bg-[#F3F3F3]"
            onClick={() => {
              router.push(
                projectPrimaryRoute(ctxMenu.project)
              )
              setCtxMenu(null)
            }}
          >
            Abrir
          </button>
          <button
            type="button"
            className="block w-full rounded px-2 py-2 text-left text-sm text-[#323130] hover:bg-[#F3F3F3]"
            onClick={() => {
              router.push(`/projects/${ctxMenu.project.id}/requirements`)
              setCtxMenu(null)
            }}
          >
            Editar requisitos
          </button>
          <button
            type="button"
            className="block w-full rounded px-2 py-2 text-left text-sm text-[#323130] hover:bg-[#F3F3F3]"
            onClick={() => {
              setProjectArchived(ctxMenu.project.id, !isProjectArchived(ctxMenu.project.id))
              setCtxMenu(null)
            }}
          >
            {isProjectArchived(ctxMenu.project.id) ? 'Desarchivar' : 'Archivar'}
          </button>
          <button
            type="button"
            className="block w-full rounded px-2 py-2 text-left text-sm text-red-600 hover:bg-red-50"
            onClick={() => {
              setPendingDelete(ctxMenu.project)
              setCtxMenu(null)
            }}
          >
            Eliminar
          </button>
        </div>
      )}
      <EditorConfirmDialog
        open={!!pendingDelete}
        title="¿Eliminar este proyecto?"
        message={`Se eliminará «${pendingDelete?.name ?? ''}» con todo su contenido. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        onConfirm={() => void confirmDelete()}
        onCancel={cancelDelete}
      />
    </div>
  )
}
