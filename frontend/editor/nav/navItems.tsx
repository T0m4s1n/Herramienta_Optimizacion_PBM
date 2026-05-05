import { Archive, Folder, HelpCircle, Home, MessageSquare, Sparkles, Users } from 'lucide-react'

import type { SidebarTab } from '@/lib/editor/editorTypes'

export const EDITOR_NAV_ITEMS: Array<{
  tab: SidebarTab
  icon: typeof Home
  label: string
}> = [
  { tab: 'home', icon: Home, label: 'Inicio' },
  { tab: 'ai', icon: MessageSquare, label: 'Mensajes' },
  { tab: 'analysis', icon: Sparkles, label: 'Análisis' },
  { tab: 'sections', icon: Users, label: 'Apartados' },
  { tab: 'templates', icon: Folder, label: 'Plantillas' },
  { tab: 'references', icon: Archive, label: 'Recursos' },
  { tab: 'history', icon: HelpCircle, label: 'Historial' },
]
