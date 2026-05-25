'use client'

import { motion } from 'framer-motion'
import { useState } from 'react'

import { EDITOR_NAV_ITEMS } from '@/editor/nav/navItems'
import type { SidebarTab } from '@/lib/editor/editorTypes'
import { cn } from '@/lib/utils'

type EditorWorkspaceNavRailProps = {
  sidebarTab: SidebarTab
  onTabChange: (tab: SidebarTab) => void
  compact: boolean
}

export function EditorWorkspaceNavRail({ sidebarTab, onTabChange, compact }: EditorWorkspaceNavRailProps) {
  const [hoveredTab, setHoveredTab] = useState<SidebarTab | null>(null)
  const navActiveTab = hoveredTab ?? sidebarTab
  const navActiveIndex = Math.max(0, EDITOR_NAV_ITEMS.findIndex((item) => item.tab === navActiveTab))
  /** Debe coincidir con `.editor-navbar__link` height (compact 48px × 52px pill, normal 56px × 74px botón). */
  const gooeyStepPx = compact ? 48 : 56

  return (
    <aside
      className={cn(
        'z-40 flex shrink-0 items-center justify-center overflow-visible bg-transparent py-4',
        compact ? 'w-[52px]' : 'w-[92px]'
      )}
    >
      <nav
        className={cn('editor-navbar', compact && 'editor-navbar--compact')}
        aria-label="Navegación del editor"
      >
        <ul className="editor-navbar__menu">
          <motion.li
            aria-hidden
            className="editor-navbar__gooey"
            animate={{ y: navActiveIndex * gooeyStepPx, scale: hoveredTab ? 1.03 : 1 }}
            transition={
              hoveredTab
                ? { type: 'spring', stiffness: 520, damping: 32, mass: 0.42 }
                : { type: 'spring', stiffness: 180, damping: 28, mass: 0.75 }
            }
          />
          {EDITOR_NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isSelected = sidebarTab === item.tab
            const isVisualActive = navActiveTab === item.tab
            return (
              <li key={item.tab} className="editor-navbar__item">
                <button
                  type="button"
                  title={item.title}
                  className={cn(
                    'editor-navbar__link',
                    isSelected && 'is-selected',
                    isVisualActive && 'is-visual-active'
                  )}
                  onMouseEnter={() => setHoveredTab(item.tab)}
                  onMouseLeave={() => setHoveredTab(null)}
                  onFocus={() => setHoveredTab(item.tab)}
                  onBlur={() => setHoveredTab(null)}
                  onClick={() => onTabChange(item.tab)}
                >
                  <Icon className="h-[19px] w-[19px] transition-colors duration-200" strokeWidth={1.9} />
                  <span>{item.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </aside>
  )
}
