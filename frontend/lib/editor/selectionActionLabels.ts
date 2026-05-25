import type { DocumentSelectionQuickAction } from '@/lib/projectApi'

export const SELECTION_QUICK_ACTIONS_UI: Array<{
  action: DocumentSelectionQuickAction
  label: string
  title: string
}> = [
  { action: 'improve', label: 'Mejorar', title: 'Mejorar claridad y estilo' },
  { action: 'shorten', label: 'Acortar', title: 'Resumir manteniendo ideas clave' },
  { action: 'expand', label: 'Expandir', title: 'Añadir detalle y precisión' },
  { action: 'proofread', label: 'Corregir', title: 'Ortografía y gramática' },
  { action: 'translate', label: 'Traducir', title: 'Traducir al inglés (si no indicas otro idioma)' },
]

export const SELECTION_ACTION_HISTORY_LABEL: Record<DocumentSelectionQuickAction, string> = {
  improve: 'Mejoraste texto seleccionado (IA)',
  shorten: 'Acortaste texto seleccionado (IA)',
  expand: 'Expandiste texto seleccionado (IA)',
  proofread: 'Corregiste texto seleccionado (IA)',
  translate: 'Tradujiste texto seleccionado (IA)',
}
