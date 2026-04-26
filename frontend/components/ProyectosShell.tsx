'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutGrid,
  Plus,
  Settings,
  User,
  Menu,
  X,
  Rocket,
} from 'lucide-react'
import { UserProfileMenu } from '@/components/UserProfileMenu'
import { cn } from '@/lib/utils'
import { deleteProject, listProjects } from '@/lib/projectsStorage'
import type { Project } from '@/lib/projectTypes'
import { useAuth } from '@/lib/AuthContext'
import { getProjectDashboardState, projectPrimaryRoute } from '@/lib/projectBrief'
import { isProjectArchived, setProjectArchived } from '@/lib/projectArchive'
import { hasProjectRequirements } from '@/lib/projectRequirementsLocal'

const EDITOR_PATH = /^\/proyectos\/[^/]+\/editar\/?$/

function relativeUpdated(iso: string): string {
 const t = new Date(iso).getTime()
 const sec = Math.max(0, Math.round((Date.now() - t) / 1000))
 if (sec < 45) return 'Hace un momento'
 const min = Math.floor(sec / 60)
 if (min < 60) return min <= 1 ? 'Hace 1 min' : `Hace ${min} min`
 const h = Math.floor(min / 60)
 if (h < 24) return h === 1 ? 'Hace 1 h' : `Hace ${h} h`
 const d = Math.floor(h / 24)
 return d === 1 ? 'Ayer' : `Hace ${d} días`
}

const DASHBOARD_STATUS_LABEL = {
  requirements_pending: 'Requisitos',
  draft: 'Borrador',
  review: 'En revisión',
  ready: 'Listo',
} as const

function SidebarNav({
  onNavigate,
  className,
}: {
  onNavigate?: () => void
  className?: string
}) {
  const pathname = usePathname() || ''
  const isInicio = pathname === '/proyectos' || pathname === '/proyectos/'
  const isNuevo = pathname.startsWith('/proyectos/nuevo')
  const isPerfil = pathname === '/cuenta'
  const isAjustes = pathname.startsWith('/cuenta/ajustes')

  const item = (active: boolean) =>
    cn(
      'flex items-center gap-3 rounded-md px-3 py-2.5 text-[13px] transition-all duration-200',
      active
        ? 'bg-white font-semibold text-slate-900 shadow-sm ring-1 ring-[#E1DFDD]'
        : 'text-[#323130] hover:translate-x-0.5 hover:bg-white/60 hover:text-slate-900 hover:shadow-sm'
    )

  return (
    <nav className={cn('flex flex-col gap-0.5', className)} onClick={onNavigate}>
      <Link href="/proyectos" className={item(isInicio)}>
        <LayoutGrid className="h-[18px] w-[18px] shrink-0 text-[#605E5C]" strokeWidth={1.75} />
        Inicio
      </Link>
      <Link href="/proyectos/nuevo" className={item(isNuevo)}>
        <Plus className="h-[18px] w-[18px] shrink-0 text-[#605E5C]" strokeWidth={1.75} />
        Nuevo proyecto
      </Link>
      <div className="my-2 h-px bg-[#E1DFDD]" />
      <Link href="/cuenta" className={item(isPerfil)}>
        <User className="h-[18px] w-[18px] shrink-0 text-[#605E5C]" strokeWidth={1.75} />
        Perfil
      </Link>
      <Link href="/cuenta/ajustes" className={item(isAjustes)}>
        <Settings className="h-[18px] w-[18px] shrink-0 text-[#605E5C]" strokeWidth={1.75} />
        Ajustes
      </Link>
    </nav>
  )
}

export function ProyectosShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || ''
  const router = useRouter()
  const { user } = useAuth()
  const [mobileNav, setMobileNav] = useState(false)
  const [recent, setRecent] = useState<Project[]>([])
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; project: Project } | null>(null)
  const [suppressTapProjectId, setSuppressTapProjectId] = useState<string | null>(null)
  const longPressTimerRef = useRef<number | null>(null)
  const currentFlow = pathname.match(/^\/proyectos\/([^/]+)\/(requisitos|preparando|editar)\/?$/)
  const inProjectFlow = !!currentFlow
  const inRequirements = currentFlow?.[2] === 'requisitos'
  const inPreparing = currentFlow?.[2] === 'preparando'

  useEffect(() => {
    const refresh = () => {
      void listProjects().then((items) => setRecent(items.filter((p) => !isProjectArchived(p.id)).slice(0, 4)))
    }
    refresh()
    window.addEventListener('wordy-projects-changed', refresh)
    window.addEventListener('wordy-project-archive-changed', refresh)
    window.addEventListener('wordy-project-requirements-changed', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('wordy-projects-changed', refresh)
      window.removeEventListener('wordy-project-archive-changed', refresh)
      window.removeEventListener('wordy-project-requirements-changed', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [user?.email])

  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    window.addEventListener('click', close)
    window.addEventListener('contextmenu', close)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('contextmenu', close)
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

  if (EDITOR_PATH.test(pathname)) {
    return <>{children}</>
  }

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] font-poppins text-slate-900">
      {/* Escritorio: sidebar fija */}
      <aside
        className={cn(
          'fixed left-0 top-0 z-40 hidden h-screen w-[232px] flex-col border-r-2 border-[#C8C6C4] bg-[#F3F3F3] md:flex'
        )}
      >
        <div className="border-b-2 border-[#C8C6C4] px-3 py-4">
          <Link
            href="/proyectos"
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[#323130] transition hover:bg-white/50"
          >
            <Rocket className="h-6 w-6 shrink-0 text-primary" strokeWidth={1.75} />
            <span className="text-lg font-bold tracking-tight">Wordy</span>
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-3">
          <div className="border-b border-[#E1DFDD] pb-3">
            <p className="px-2 text-[10px] font-black uppercase tracking-[0.18em] text-[#605E5C]">
              Recientes
            </p>
            <div className="mt-2 space-y-1">
              {recent.length === 0 ? (
                <p className="px-2 text-xs text-[#8A8886]">Sin proyectos recientes</p>
              ) : (
                recent.map((p) => (
                  <Link
                    key={p.id}
                    href={projectPrimaryRoute(p, hasProjectRequirements(p.id))}
                    onClick={(e) => {
                      if (suppressTapProjectId === p.id) {
                        e.preventDefault()
                        e.stopPropagation()
                        setSuppressTapProjectId(null)
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setCtxMenu({ x: e.clientX, y: e.clientY, project: p })
                    }}
                    onTouchStart={(e) => {
                      const t = e.touches[0]
                      if (!t) return
                      startLongPress(p, t.clientX, t.clientY)
                    }}
                    onTouchEnd={clearLongPressTimer}
                    onTouchCancel={clearLongPressTimer}
                    onTouchMove={clearLongPressTimer}
                    className="block rounded-md px-2 py-2 transition-all duration-200 hover:translate-x-0.5 hover:bg-white/70 hover:shadow-sm"
                    title={p.name}
                  >
                    <p className="truncate text-[12px] font-semibold text-[#323130]">
                      {p.name || 'Sin título'}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <p className="text-[10px] font-semibold text-[#605E5C]">
                        {DASHBOARD_STATUS_LABEL[getProjectDashboardState(p, hasProjectRequirements(p.id))]}
                      </p>
                      <span className="text-[10px] text-[#C8C6C4]">·</span>
                      <p className="text-[10px] text-[#8A8886]">{relativeUpdated(p.updatedAt)}</p>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
          <SidebarNav className="mt-3" />
        </div>
      </aside>

      {/* Móvil: overlay */}
      <div
        className={cn(
          'fixed inset-0 z-40 bg-black/40 transition-opacity md:hidden',
          mobileNav ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
        aria-hidden={!mobileNav}
        onClick={() => setMobileNav(false)}
      />
      <aside
        className={cn(
          'fixed left-0 top-0 z-50 flex h-screen w-[min(280px,88vw)] flex-col border-r-2 border-[#C8C6C4] bg-[#F3F3F3] transition-transform duration-200 ease-out md:hidden',
          mobileNav ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center justify-between border-b-2 border-[#C8C6C4] px-3 py-3">
          <Link href="/proyectos" className="flex items-center gap-2 font-bold" onClick={() => setMobileNav(false)}>
            <Rocket className="h-6 w-6 text-primary" />
            Wordy
          </Link>
          <button
            type="button"
            aria-label="Cerrar menú"
            className="rounded-md p-2 text-slate-600 hover:bg-white/70"
            onClick={() => setMobileNav(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-3">
          <div className="border-b border-[#E1DFDD] pb-3">
                {inProjectFlow && (
                  <div className="mb-3 rounded-md border border-[#D1E9D9] bg-[#EEF9F1] px-2.5 py-2">
                    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">
                      Flujo actual
                    </p>
                    <p className="mt-1 text-xs font-semibold text-emerald-900">
                      {inRequirements
                        ? 'Completa requisitos previos'
                        : inPreparing
                          ? 'Preparando con IA'
                          : 'Edición de documento'}
                    </p>
                  </div>
                )}
            <p className="px-2 text-[10px] font-black uppercase tracking-[0.18em] text-[#605E5C]">
              Recientes
            </p>
            <div className="mt-2 space-y-1">
              {recent.length === 0 ? (
                <p className="px-2 text-xs text-[#8A8886]">Sin proyectos recientes</p>
              ) : (
                recent.map((p) => (
                  <Link
                    key={p.id}
                    href={projectPrimaryRoute(p, hasProjectRequirements(p.id))}
                    onClick={(e) => {
                      if (suppressTapProjectId === p.id) {
                        e.preventDefault()
                        e.stopPropagation()
                        setSuppressTapProjectId(null)
                      } else {
                        setMobileNav(false)
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setCtxMenu({ x: e.clientX, y: e.clientY, project: p })
                    }}
                    onTouchStart={(e) => {
                      const t = e.touches[0]
                      if (!t) return
                      startLongPress(p, t.clientX, t.clientY)
                    }}
                    onTouchEnd={clearLongPressTimer}
                    onTouchCancel={clearLongPressTimer}
                    onTouchMove={clearLongPressTimer}
                    className="block rounded-md px-2 py-2 transition-all duration-200 hover:translate-x-0.5 hover:bg-white/70 hover:shadow-sm"
                    title={p.name}
                  >
                    <p className="truncate text-[12px] font-semibold text-[#323130]">{p.name || 'Sin título'}</p>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <p className="text-[10px] font-semibold text-[#605E5C]">
                        {DASHBOARD_STATUS_LABEL[getProjectDashboardState(p, hasProjectRequirements(p.id))]}
                      </p>
                      <span className="text-[10px] text-[#C8C6C4]">·</span>
                      <p className="text-[10px] text-[#8A8886]">{relativeUpdated(p.updatedAt)}</p>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
          <SidebarNav className="mt-3" onNavigate={() => setMobileNav(false)} />
        </div>
      </aside>

      <div className="flex min-h-screen flex-1 flex-col md:pl-[232px]">
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b-2 border-[#C8C6C4] bg-[#F3F3F3] px-3">
          <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Abrir menú"
            className="rounded-md p-2 text-[#323130] hover:bg-white/70 md:hidden"
            onClick={() => setMobileNav(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link href="/proyectos" className="text-sm font-bold text-[#323130] md:hidden">
            Wordy
          </Link>
          {inProjectFlow && (
            <span className="hidden rounded bg-white px-2 py-1 text-[10px] font-semibold text-[#605E5C] sm:inline">
              {inRequirements ? 'Requisitos' : inPreparing ? 'Preparando' : 'Editor'}
            </span>
          )}
          </div>
          <UserProfileMenu
            variant="app"
            onItemSelect={() => setMobileNav(false)}
          />
        </header>
        <div className="flex-1">{children}</div>
      </div>
      {ctxMenu && (
        <div
          className="fixed z-[120] min-w-[190px] overflow-hidden rounded-md border border-[#E1DFDD] bg-white p-1 shadow-xl"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="block w-full rounded px-2 py-2 text-left text-sm text-[#323130] hover:bg-[#F3F3F3]"
            onClick={() => {
              router.push(
                projectPrimaryRoute(
                  ctxMenu.project,
                  hasProjectRequirements(ctxMenu.project.id)
                )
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
              router.push(`/proyectos/${ctxMenu.project.id}/requisitos`)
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
            onClick={async () => {
              await deleteProject(ctxMenu.project.id)
              setCtxMenu(null)
              const items = await listProjects()
              setRecent(items.filter((p) => !isProjectArchived(p.id)).slice(0, 4))
            }}
          >
            Eliminar
          </button>
        </div>
      )}
    </div>
  )
}
