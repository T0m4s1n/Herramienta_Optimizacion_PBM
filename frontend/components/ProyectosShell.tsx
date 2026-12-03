'use client'

import { useEffect, useRef, useState, type ComponentType } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import {
  ChevronRight,
  CircleHelp,
  FolderOpen,
  LifeBuoy,
  LayoutGrid,
  Plus,
  Menu,
  Settings,
  Clock3,
  User,
  X,
} from 'lucide-react'
import { UserProfileMenu } from '@/components/UserProfileMenu'
import { listProjects } from '@/lib/projectsStorage'
import type { Project } from '@/lib/projectTypes'
import {
  clearProjectCreationState,
  getAllProjectCreationStates,
  setProjectCreationState,
  type ProjectCreationState,
} from '@/lib/projectCreationState'
import { getPrepareStatus } from '@/lib/projectApi'
import { ApiError } from '@/lib/pbmApi'
import { cn } from '@/lib/utils'

const EDITOR_PATH = /^\/projects\/[^/]+\/edit\/?$/

function SidebarNav({
  onNavigate,
  className,
}: {
  onNavigate?: () => void
  className?: string
}) {
  const pathname = usePathname() || ''
  const items: Array<{
    id: string
    href: string
    label: string
    icon: ComponentType<{ className?: string; strokeWidth?: number }>
    badge?: string
    chevron?: boolean
  }> = [
    { id: 'home', href: '/projects', label: 'Inicio', icon: LayoutGrid },
    { id: 'new-project', href: '/projects/new', label: 'Nuevo proyecto', icon: Plus },
    { id: 'projects', href: '/projects', label: 'Mis proyectos', icon: FolderOpen, chevron: true },
    { id: 'account', href: '/account', label: 'Cuenta', icon: User },
    { id: 'help', href: '/help', label: 'Ayuda', icon: CircleHelp },
    { id: 'support', href: '/support', label: 'Soporte', icon: LifeBuoy },
    { id: 'settings', href: '/account/settings', label: 'Ajustes', icon: Settings, chevron: true },
  ] as const

  return (
    <nav className={cn('flex flex-col gap-1', className)} onClick={onNavigate}>
      {items.map((item) => {
        const active =
          item.href === '/projects'
            ? pathname === '/projects' || pathname === '/projects/'
            : pathname === item.href || pathname.startsWith(`${item.href}/`)
        const Icon = item.icon
        return (
          <Link
            key={item.id}
            href={item.href}
            className={cn(
              'group flex items-center gap-3 rounded-xl px-3 py-3 text-[14px] transition-all duration-200',
              active ? 'bg-[#ECECEC] font-semibold text-slate-900' : 'text-[#323130] hover:bg-white/80'
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0 text-[#5f5f5f]" strokeWidth={1.9} />
            <span className="truncate">{item.label}</span>
            {item.badge && (
              <span className="ml-auto rounded-full bg-[#EEE8FF] px-2 py-0.5 text-[11px] font-semibold text-[#7556C8]">
                {item.badge}
              </span>
            )}
            {item.chevron && <ChevronRight className="ml-auto h-4 w-4 text-[#7b7b7b]" />}
          </Link>
        )
      })}
    </nav>
  )
}

function RecentProjects({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname() || ''
  const [recent, setRecent] = useState<Project[]>([])
  const [creationById, setCreationById] = useState<Record<string, ProjectCreationState>>({})
  const recentRef = useRef<Project[]>([])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      const items = await listProjects()
      if (!mounted) return
      const sorted = [...items]
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 4)
      recentRef.current = sorted
      setRecent(sorted)
    }
    void load()
    let debounceProjectsChanged: number | undefined
    const onChanged = () => {
      if (debounceProjectsChanged) window.clearTimeout(debounceProjectsChanged)
      debounceProjectsChanged = window.setTimeout(() => {
        debounceProjectsChanged = undefined
        void load()
      }, 450)
    }
    const syncCreation = () => {
      setCreationById(getAllProjectCreationStates())
    }
    syncCreation()
    window.addEventListener('wordy-projects-changed', onChanged)
    window.addEventListener('wordy-project-creation-state-changed', syncCreation)

    /** Proyecto cuya preparación ya cubre la página dedicada (SSE + estado): no duplicar GET prepare/status. */
    const preparandoMatch = pathname.match(/^\/projects\/([^/]+)\/preparing\/?$/i)
    const preparingOnPageId = preparandoMatch?.[1]?.toLowerCase() ?? ''

    // Timers para mostrar brevemente "100%" antes de borrar el estado de un proyecto
    // que terminó en segundo plano (sin el usuario en la página /preparing).
    const completionFlashTimers = new Map<string, number>()
    /**
     * The backend worker is the source of truth. We sync every project that either has a
     * local creation state or is in `review` on the server (generation started from another
     * tab/device), and map the job status onto the sidebar.
     */
    const syncWithWorker = async () => {
      const map = getAllProjectCreationStates()
      const candidates = new Set<string>([
        ...Object.keys(map),
        ...recentRef.current.filter((p) => p.status === 'review').map((p) => p.id),
      ])
      // A finished run whose 100% flash is over is leftover state (e.g. written by a late
      // /preparing event after the editor opened): drop it instead of showing «Listo» forever.
      const now = Date.now()
      for (const [id, st] of Object.entries(map)) {
        const finished = st.phase === 'creating' && (st.progress ?? 0) >= 100
        if (finished && !completionFlashTimers.has(id) && now - Date.parse(st.updatedAt || '') > 5000) {
          clearProjectCreationState(id)
          candidates.delete(id)
        }
      }
      const activeIds = Array.from(candidates).filter(
        (id) => !preparingOnPageId || id.toLowerCase() !== preparingOnPageId
      )
      if (!activeIds.length) return
      await Promise.all(
        activeIds.map(async (projectId) => {
          try {
            const job = await getPrepareStatus(projectId)
            // No job yet (still on the brief/cover steps), project gone, or cancelled by the user:
            // there is nothing running to show.
            if (!job.id || job.status === 'cancelled') {
              if (map[projectId]) clearProjectCreationState(projectId)
              return
            }
            if (job.status === 'done') {
              // Only a run we were tracking gets the 100% flash. A project merely in «En
              // revisión» with an old finished job was re-flagged «Listo» on every poll.
              if (!map[projectId]) return
              // The backend worker drafted every section: show a brief 100% flash so the
              // bar doesn't jump from ~95% to invisible.
              if (completionFlashTimers.has(projectId)) return
              const currentProgress = map[projectId]?.progress ?? 0
              if (currentProgress < 100) {
                setProjectCreationState(projectId, {
                  phase: 'creating',
                  attempt: map[projectId]?.attempt ?? 0,
                  lastError: null,
                  nextRetryAt: null,
                  progress: 100,
                  message: job.message || 'Preparación lista.',
                })
              }
              const timeoutId = window.setTimeout(() => {
                completionFlashTimers.delete(projectId)
                clearProjectCreationState(projectId)
              }, 1200)
              completionFlashTimers.set(projectId, timeoutId)
              // The worker already marked the project as draft; refresh the list so routing sees it.
              window.dispatchEvent(new CustomEvent('wordy-projects-changed'))
              return
            }
            if (job.status === 'failed') {
              setProjectCreationState(projectId, {
                phase: 'retry_wait',
                attempt: map[projectId]?.attempt ?? 1,
                lastError: job.message || 'La generación se detuvo.',
                nextRetryAt: null,
                progress: Math.max(0, Math.min(100, job.progress || 0)),
                message: job.message || 'La generación se detuvo. Ábrelo para reintentar.',
              })
              return
            }
            // Background polling: the worker reports the whole generation as 0..100, the same
            // scale /preparing shows, so generation keeps going (and showing) from any page.
            setProjectCreationState(projectId, {
              phase: 'creating',
              attempt: map[projectId]?.attempt ?? 0,
              lastError: null,
              nextRetryAt: null,
              progress: Math.max(0, Math.min(100, job.progress || 0)),
              message: job.message || 'Preparando...',
            })
          } catch (error) {
            // The project is gone (deleted, other account): nothing will ever finish it.
            if (error instanceof ApiError && error.status === 404) {
              clearProjectCreationState(projectId)
              return
            }
            // Mantener último estado local si no hay conectividad temporal.
          }
        })
      )
    }
    const firstSync = window.setTimeout(() => void syncWithWorker(), 600)
    const poll = window.setInterval(() => void syncWithWorker(), 4000)
    return () => {
      window.clearTimeout(firstSync)
      mounted = false
      if (debounceProjectsChanged) window.clearTimeout(debounceProjectsChanged)
      window.removeEventListener('wordy-projects-changed', onChanged)
      window.removeEventListener('wordy-project-creation-state-changed', syncCreation)
      window.clearInterval(poll)
      completionFlashTimers.forEach((timeoutId) => window.clearTimeout(timeoutId))
      completionFlashTimers.clear()
    }
  }, [pathname])

  if (!recent.length) return null

  return (
    <div className="mt-4 border-t border-[#D8D8D8] pt-4">
      <p className="mb-2 px-2 text-[10px] font-black uppercase tracking-[0.14em] text-[#8A8886]">
        Recientes
      </p>
      <div className="space-y-1" onClick={onNavigate}>
        {recent.map((project) => {
          const href = `/projects/${project.id}`
          const active = pathname === href || pathname.startsWith(`${href}/`)
          const creation = creationById[project.id]
          const isCreating = creation?.phase === 'creating'
          const isRetryWait = creation?.phase === 'retry_wait'
          const progress = Math.max(0, Math.min(100, creation?.progress ?? 0))
          const isComplete = isCreating && progress >= 100
          return (
            <div key={project.id} className="rounded-lg">
              <Link
                href={href}
                className={cn(
                  'flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] transition-colors',
                  active ? 'bg-[#ECECEC] font-semibold text-slate-900' : 'text-[#4B5563] hover:bg-white/80'
                )}
              >
                <Clock3
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 text-[#7b7b7b]',
                    isCreating && !isComplete && 'animate-pulse text-primary',
                    isComplete && 'text-blue-600'
                  )}
                />
                <span className="truncate">{project.name}</span>
                {(isCreating || isRetryWait) && (
                  <span
                    className={cn(
                      'ml-auto shrink-0 text-[10px] font-bold tabular-nums',
                      isComplete ? 'text-blue-600' : isRetryWait ? 'text-[#A4262C]' : 'text-slate-500'
                    )}
                  >
                    {isCreating ? (isComplete ? 'Listo' : `${progress}%`) : 'Detenido'}
                  </span>
                )}
              </Link>
              {(isCreating || isRetryWait) && (
                <div className="px-2.5 pb-2">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={cn(
                        'h-full rounded-full transition-[width] duration-500',
                        isComplete
                          ? 'bg-blue-600'
                          : isCreating
                            ? 'bg-gradient-to-r from-primary to-blue-500'
                            : 'bg-[#E8A0A5]'
                      )}
                      style={{ width: `${Math.max(isCreating ? progress : creation?.progress ?? 0, 4)}%` }}
                    />
                  </div>
                  <p
                    className={cn('mt-1 line-clamp-2 text-[10px] leading-snug', isRetryWait ? 'text-[#A4262C]' : 'text-slate-500')}
                    title={creation?.message ?? undefined}
                  >
                    {isRetryWait
                      ? 'Se detuvo. Ábrelo para reintentar; se conserva lo ya redactado.'
                      : creation?.message || (isComplete ? 'Documento listo.' : 'Redactando en segundo plano…')}
                  </p>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ProyectosShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || ''
  const [mobileNav, setMobileNav] = useState(false)
  const currentFlow = pathname.match(
    /^\/projects\/([^/]+)\/(requirements|styles|preparing|edit)\/?$/
  )
  const inProjectFlow = !!currentFlow
  const inRequirements = currentFlow?.[2] === 'requirements'
  const inPreparing = currentFlow?.[2] === 'preparing'

  if (EDITOR_PATH.test(pathname)) {
    return <>{children}</>
  }

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] font-poppins text-slate-900">
      {/* Escritorio: sidebar fija */}
      <aside
        className={cn(
          'fixed left-0 top-0 z-40 hidden h-screen w-[248px] flex-col border-r border-[#D8D8D8] bg-[#F5F5F5] md:flex'
        )}
      >
        <div className="border-b border-[#D8D8D8] px-4 py-5">
          <Link
            href="/projects"
            className="flex items-center gap-2 rounded-md px-1 py-1 text-[#171717] transition hover:bg白/50"
          >
            <Image
              src="/wordy-logo.png"
              alt="Logo Wordy"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-lg object-contain"
              priority
            />
            <span className="text-[26px] font-black tracking-tight">Wordy</span>
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <SidebarNav />
          <RecentProjects />
        </div>
        <div className="border-t border-[#D8D8D8] p-3">
          <Link
            href="/account"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-[14px] font-medium text-[#323130] hover:bg-white"
          >
            <User className="h-[18px] w-[18px] text-[#5f5f5f]" />
            Perfil y preferencias
          </Link>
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
          'fixed left-0 top-0 z-50 flex h-screen w-[min(286px,88vw)] flex-col border-r border-[#D8D8D8] bg-[#F5F5F5] transition-transform duration-200 ease-out md:hidden',
          mobileNav ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center justify-between border-b border-[#D8D8D8] px-4 py-4">
          <Link href="/projects" className="flex items-center gap-2 font-bold" onClick={() => setMobileNav(false)}>
            <Image
              src="/wordy-logo.png"
              alt="Logo Wordy"
              width={28}
              height={28}
              className="h-7 w-7 rounded-lg object-contain"
              priority
            />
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
        <div className="flex-1 overflow-y-auto px-3 py-4">
          {inProjectFlow && (
            <div className="mb-3 rounded-xl border border-[#D1E9D9] bg-[#EEF9F1] px-3 py-2.5">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-blue-700">
                Flujo actual
              </p>
              <p className="mt-1 text-xs font-semibold text-blue-900">
                {inRequirements
                  ? 'Completa requisitos previos'
                  : inPreparing
                    ? 'Preparando con IA'
                    : 'Edición de documento'}
              </p>
            </div>
          )}
          <SidebarNav onNavigate={() => setMobileNav(false)} />
          <RecentProjects onNavigate={() => setMobileNav(false)} />
        </div>
      </aside>

      <div className="relative flex min-h-screen flex-1 flex-col md:pl-[248px]">
        <button
          type="button"
          aria-label="Abrir menú"
          className="fixed left-3 top-2 z-30 rounded-xl border border-[#D8D8D8] bg-white/90 p-2 text-[#323130] shadow-sm backdrop-blur hover:bg-white md:hidden"
          onClick={() => setMobileNav(true)}
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="fixed right-3 top-2 z-30 md:right-4">
          <UserProfileMenu
            variant="app"
            hideSettingsIcon
            onItemSelect={() => setMobileNav(false)}
          />
        </div>
        <div className="flex-1 pt-0">{children}</div>
      </div>
    </div>
  )
}
