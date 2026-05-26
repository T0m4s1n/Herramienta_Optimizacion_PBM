'use client'

import { usePathname } from 'next/navigation'
import { Header } from '@/components/Header'
import { cn } from '@/lib/utils'

export function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage =
    pathname === '/register' ||
    pathname.startsWith('/login') ||
    pathname === '/' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname.startsWith('/auth')
  const isWorkspaceApp =
    pathname.startsWith('/projects') ||
    pathname.startsWith('/account') ||
    pathname.startsWith('/help') ||
    pathname.startsWith('/support')
  // /legal trae su propio header sticky con breadcrumb (estilo GitHub Docs);
  // mostrar el header global encima causaría doble navbar.
  const isStandalone = pathname.startsWith('/legal')
  const showHeader = !isAuthPage && !isWorkspaceApp && !isStandalone
  const mainTopPadding = isAuthPage || isWorkspaceApp || isStandalone ? '' : 'pt-20'

  return (
    <>
      {showHeader && <Header />}
      <main className={cn('flex-1', mainTopPadding)}>
        {children}
      </main>
    </>
  );
}
