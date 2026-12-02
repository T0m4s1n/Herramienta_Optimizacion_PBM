import type { DocumentSelectionQuickAction } from '@/lib/projectApi'

export const SELECTION_QUICK_ACTIONS_UI: Array<{
  action: DocumentSelectionQuickAction
  label: string
  title: string
}> = [
  { action: 'improve', label: 'Mejorar', title: 'Mejorar claridad y estilo' },
  { action: 'shorten', label: 'Acortar', title: 'Resumir conservando las ideas clave' },
  { action: 'expand', label: 'Ampliar', title: 'Agregar detalle y precisión' },
  { action: 'proofread', label: 'Corregir', title: 'Ortografía y gramática' },
  { action: 'translate', label: 'Traducir', title: 'Traducir al inglés (salvo que indiques otro idioma)' },
]

export const SELECTION_ACTION_HISTORY_LABEL: Record<DocumentSelectionQuickAction, string> = {
  improve: 'Mejoraste el texto seleccionado (IA)',
  shorten: 'Acortaste el texto seleccionado (IA)',
  expand: 'Ampliaste el texto seleccionado (IA)',
  proofread: 'Corregiste el texto seleccionado (IA)',
  translate: 'Tradujiste el texto seleccionado (IA)',
}
