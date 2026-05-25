import { Archive, History, Home, MessageSquare, Search, Sparkles, Users } from 'lucide-react'

import type { SidebarTab } from '@/lib/editor/editorTypes'

export const EDITOR_NAV_ITEMS: Array<{
  tab: SidebarTab
  icon: typeof Home
  label: string
  title?: string
}> = [
  { tab: 'home', icon: Home, label: 'Inicio' },
  { tab: 'ai', icon: MessageSquare, label: 'Mensajes' },
  { tab: 'analysis', icon: Sparkles, label: 'Análisis' },
  { tab: 'sections', icon: Users, label: 'Apartados' },
  {
    tab: 'search',
    icon: Search,
    label: 'Búsqueda',
    title: 'Buscar en el documento (Ctrl/⌘+F)',
  },
  { tab: 'references', icon: Archive, label: 'Recursos' },
  { tab: 'history', icon: History, label: 'Historial', title: 'Historial de cambios del documento' },
]
