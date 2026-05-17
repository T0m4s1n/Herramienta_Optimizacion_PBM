/** Logs de depuración del editor (activos en dev o con NEXT_PUBLIC_EDITOR_DEBUG=1). */
export function editorDebugEnabled(): boolean {
  if (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_EDITOR_DEBUG === '1') {
    return true
  }
  if (typeof process !== 'undefined' && process.env.NODE_ENV === 'development') {
    return true
  }
  return false
}

export function editorDebugLog(scope: string, payload: Record<string, unknown>): void {
  if (!editorDebugEnabled()) return
  console.info(`[editor:${scope}]`, payload)
}
