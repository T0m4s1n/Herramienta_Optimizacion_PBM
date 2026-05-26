import type { DocumentSelectionQuickAction } from '@/lib/projectApi'

export const SELECTION_QUICK_ACTIONS_UI: Array<{
  action: DocumentSelectionQuickAction
  label: string
  title: string
}> = [
  { action: 'improve', label: 'Improve', title: 'Improve clarity and style' },
  { action: 'shorten', label: 'Shorten', title: 'Summarize while keeping key ideas' },
  { action: 'expand', label: 'Expand', title: 'Add detail and precision' },
  { action: 'proofread', label: 'Proofread', title: 'Spelling and grammar' },
  { action: 'translate', label: 'Translate', title: 'Translate to English (unless you specify another language)' },
]

export const SELECTION_ACTION_HISTORY_LABEL: Record<DocumentSelectionQuickAction, string> = {
  improve: 'Improved selected text (AI)',
  shorten: 'Shortened selected text (AI)',
  expand: 'Expanded selected text (AI)',
  proofread: 'Proofread selected text (AI)',
  translate: 'Translated selected text (AI)',
}
