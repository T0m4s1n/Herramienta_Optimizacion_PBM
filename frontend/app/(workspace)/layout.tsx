'use client'

import { ProyectosShell } from '@/components/ProyectosShell'

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <ProyectosShell>{children}</ProyectosShell>
}
