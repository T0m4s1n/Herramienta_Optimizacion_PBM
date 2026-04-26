'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { ProyectosShell } from '@/components/ProyectosShell'
import { useAuth } from '@/lib/AuthContext'

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { isAuthenticated, sessionReady } = useAuth()

  useEffect(() => {
    if (!sessionReady || isAuthenticated) return
    const nextPath = pathname || '/proyectos'
    router.replace(`/login?next=${encodeURIComponent(nextPath)}`)
  }, [sessionReady, isAuthenticated, pathname, router])

  if (!sessionReady || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] px-4">
        <p className="text-sm font-semibold text-[#605E5C]">Verificando sesión…</p>
      </div>
    )
  }

  return <ProyectosShell>{children}</ProyectosShell>
}
