import type { SuperDoc } from 'superdoc'

type EditorChain = {
  chain?: () => {
    focus?: () => {
      deleteSelection?: () => {
        insertContent?: (content: string) => { run?: () => boolean }
      }
    }
  }
}

/** Replaces the current selection in SuperDoc / ProseMirror. */
export function replaceSuperdocSelection(
  inst: InstanceType<typeof SuperDoc> | null,
  replacementText: string
): boolean {
  const text = replacementText.trim()
  if (!text) return false

  const editor = inst?.activeEditor as EditorChain | null | undefined
  try {
    const ran = editor?.chain?.()?.focus?.()?.deleteSelection?.()?.insertContent?.(text)?.run?.()
    if (ran) return true
  } catch {
    /* fallback */
  }

  try {
    const ok = document.execCommand('insertText', false, text)
    if (ok) return true
  } catch {
    /* */
  }

  return false
}
