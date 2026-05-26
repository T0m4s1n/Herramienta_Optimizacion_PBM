/**
 * Stable contract for swapping the editing engine (SuperDoc today, another tomorrow).
 */
export type EditorEngineSnapshot = {
  json: Record<string, unknown>
  markdown: string
}

export interface EditorEngine {
  getSnapshot(): Promise<EditorEngineSnapshot | null>
}
