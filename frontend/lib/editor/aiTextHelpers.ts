import type { DocumentSelectionQuickAction } from '@/lib/projectApi'

/** Comando legible en el prompt si el backend no tiene `POST …/ai/document-selection`. */
export const SELECTION_QUICK_LEGACY_COMMAND: Record<DocumentSelectionQuickAction, string> = {
  improve: 'Mejora claridad y fluidez',
  shorten: 'Acorta manteniendo ideas clave',
  expand: 'Expande con mas detalle y precision',
  proofread: 'Corrige ortografia y gramatica',
  translate: 'Traduce al mismo idioma objetivo del documento',
}

export type SelectionAssistIntent =
  | { kind: 'quick'; action: DocumentSelectionQuickAction }
  | { kind: 'custom'; instruction: string }

export function selectionIntentUserCommand(intent: SelectionAssistIntent): string {
  if (intent.kind === 'custom') return intent.instruction.trim()
  return SELECTION_QUICK_LEGACY_COMMAND[intent.action]
}

export type AiSelectionAction = 'suggest' | 'rewrite'
export type AiApplyMode = 'suggest' | 'rewrite' | 'add'

export function inferAiApplyMode(prompt: string, action: AiSelectionAction): AiApplyMode {
  if (action === 'rewrite') return 'rewrite'
  const p = prompt.toLowerCase()
  if (
    p.includes('agrega') ||
    p.includes('agregar') ||
    p.includes('añade') ||
    p.includes('anade') ||
    p.includes('crear') ||
    p.includes('crea') ||
    p.includes('inserta')
  ) {
    return 'add'
  }
  if (p.includes('reescribe') || p.includes('reescribir') || p.includes('reformula')) {
    return 'rewrite'
  }
  return action === 'suggest' ? 'suggest' : 'add'
}

export function extractAiRewriteText(responseText: string): string {
  const proposalMatch = responseText.match(/Propuesta:\s*([\s\S]*)$/i)
  if (proposalMatch?.[1]?.trim()) return proposalMatch[1].trim()
  const cleaned = responseText
    .replace(/Explicacion:\s*[\s\S]*?(?=\n+Propuesta:|$)/i, '')
    .replace(/^Propuesta:\s*/i, '')
    .trim()
  return cleaned || responseText.trim()
}

export function extractMarkdownFromAiResponse(responseText: string): string {
  const fenced = responseText.match(/```(?:markdown|md)?\s*([\s\S]*?)```/i)
  if (fenced?.[1]?.trim()) return fenced[1].trim()
  return responseText.trim()
}
