'use client'

import { usePathname } from 'next/navigation'
import { Header } from '@/components/Header'
import { cn } from '@/lib/utils'

export function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage =
    pathname === '/register' ||
    pathname === '/login' ||
    pathname === '/' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname.startsWith('/auth')
  const isWorkspaceApp =
    pathname.startsWith('/proyectos') ||
    pathname.startsWith('/cuenta') ||
    pathname.startsWith('/help') ||
    pathname.startsWith('/support')
  const showHeader = !isAuthPage && !isWorkspaceApp
  const mainTopPadding = isAuthPage || isWorkspaceApp ? '' : 'pt-20'

  return (
    <>
      {showHeader && <Header />}
      <main className={cn('flex-1', mainTopPadding)}>
        {children}
      </main>
    </>
  );
}
