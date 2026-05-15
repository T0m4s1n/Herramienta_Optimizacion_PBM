/**
 * Contrato estable para intercambiar el motor de edición (SuperDoc hoy, otro mañana).
 */
export type EditorEngineSnapshot = {
  json: Record<string, unknown>
  markdown: string
}

export interface EditorEngine {
  getSnapshot(): Promise<EditorEngineSnapshot | null>
}
