'use client'

/**
 * Orquestador del editor: delega la implementación en `frontend/editor/workspace/`.
 * El dominio editor (paneles, utilidades lib, navegación) vive bajo `@/editor/*` y `@/lib/editor/*`.
 */
export { ProjectEditorWorkspaceV2 as ProjectEditorWorkspace } from '@/editor/workspace/ProjectEditorWorkspaceV2'
