'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutGrid,
  Plus,
  CreditCard,
  Settings,
  User,
  Menu,
  X,
  Rocket,
} from 'lucide-react'
import { UserProfileMenu } from '@/components/UserProfileMenu'
import { cn } from '@/lib/utils'
import { listProjects } from '@/lib/projectsStorage'
import type { Project } from '@/lib/projectTypes'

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
  const isFacturacion = pathname.startsWith('/cuenta/facturacion')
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
      <Link href="/cuenta/facturacion" className={item(isFacturacion)}>
        <CreditCard className="h-[18px] w-[18px] shrink-0 text-[#605E5C]" strokeWidth={1.75} />
        Facturación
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
  const [mobileNav, setMobileNav] = useState(false)
  const [recent, setRecent] = useState<Project[]>([])

  useEffect(() => {
    setMobileNav(false)
  }, [pathname])

  useEffect(() => {
    const refresh = () => {
      setRecent(listProjects().slice(0, 4))
    }
    refresh()
    window.addEventListener('wordy-projects-changed', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('wordy-projects-changed', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  if (EDITOR_PATH.test(pathname)) {
    return <>{children}</>
  }

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] font-poppins text-slate-900">
      {/* Escritorio: sidebar fija */}
      <aside
        className={cn(
          'fixed left-0 top-0 z-40 hidden h-screen w-[232px] flex-col border-r border-[#E1DFDD] bg-[#F3F3F3] md:flex'
        )}
      >
        <div className="border-b border-[#E1DFDD] px-3 py-4">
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
                    href={`/proyectos/${p.id}/editar`}
                    className="block rounded-md px-2 py-2 transition-all duration-200 hover:translate-x-0.5 hover:bg-white/70 hover:shadow-sm"
                    title={p.name}
                  >
                    <p className="truncate text-[12px] font-semibold text-[#323130]">{p.name || 'Sin título'}</p>
                    <p className="mt-0.5 text-[10px] text-[#8A8886]">{relativeUpdated(p.updatedAt)}</p>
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
          'fixed left-0 top-0 z-50 flex h-screen w-[min(280px,88vw)] flex-col border-r border-[#E1DFDD] bg-[#F3F3F3] transition-transform duration-200 ease-out md:hidden',
          mobileNav ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center justify-between border-b border-[#E1DFDD] px-3 py-3">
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
                    href={`/proyectos/${p.id}/editar`}
                    onClick={() => setMobileNav(false)}
                    className="block rounded-md px-2 py-2 transition-all duration-200 hover:translate-x-0.5 hover:bg-white/70 hover:shadow-sm"
                    title={p.name}
                  >
                    <p className="truncate text-[12px] font-semibold text-[#323130]">{p.name || 'Sin título'}</p>
                    <p className="mt-0.5 text-[10px] text-[#8A8886]">{relativeUpdated(p.updatedAt)}</p>
                  </Link>
                ))
              )}
            </div>
          </div>
          <SidebarNav className="mt-3" onNavigate={() => setMobileNav(false)} />
        </div>
      </aside>

      <div className="flex min-h-screen flex-1 flex-col md:pl-[232px]">
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-[#E1DFDD] bg-[#F3F3F3] px-3">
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
          </div>
          <UserProfileMenu
            variant="app"
            avatarOnly
            onItemSelect={() => setMobileNav(false)}
          />
        </header>
        <div className="flex-1">{children}</div>
      </div>
    </div>
  )
}
