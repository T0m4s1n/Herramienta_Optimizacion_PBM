/**
 * Write-ahead local backup of the editor autosave.
 *
 * Every autosave patch is written here BEFORE it is sent to the API and removed only once
 * the API confirms it. If the request fails (offline, server down) or the tab closes
 * mid-save, the next time the editor opens it pushes the backup first, so no draft
 * change is lost.
 */
import type { Project } from '@/lib/projectTypes'
import { updateProject } from '@/lib/projectsStorage'

type EditorPatch = Parameters<typeof updateProject>[1]

export type UnsavedEditorBackup = {
  patch: EditorPatch
  savedAt: string
}

const keyFor = (projectId: string) => `wordy_editor_unsaved_v1:${projectId}`

export function saveUnsavedEditorBackup(projectId: string, patch: EditorPatch): void {
  if (typeof window === 'undefined' || !projectId) return
  const write = (p: EditorPatch) =>
    window.localStorage.setItem(keyFor(projectId), JSON.stringify({ patch: p, savedAt: new Date().toISOString() }))
  try {
    write(patch)
  } catch {
    // Quota exceeded: the ProseMirror JSON can be large; keep at least the section bodies.
    try {
      const { editorDocumentPm: _pm, ...rest } = patch
      void _pm
      if (rest.sections) write(rest)
    } catch {
      /* storage unavailable: nothing else we can do */
    }
  }
}

export function readUnsavedEditorBackup(projectId: string): UnsavedEditorBackup | null {
  if (typeof window === 'undefined' || !projectId) return null
  try {
    const raw = window.localStorage.getItem(keyFor(projectId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as UnsavedEditorBackup
    return parsed && typeof parsed === 'object' && parsed.patch ? parsed : null
  } catch {
    return null
  }
}

export function clearUnsavedEditorBackup(projectId: string): void {
  if (typeof window === 'undefined' || !projectId) return
  try {
    window.localStorage.removeItem(keyFor(projectId))
  } catch {
    /* ignore */
  }
}

/** Push a pending backup to the API. Returns the updated project, or null if there was nothing / it failed. */
export async function flushUnsavedEditorBackup(projectId: string): Promise<Project | null> {
  const backup = readUnsavedEditorBackup(projectId)
  if (!backup) return null
  try {
    const updated = await updateProject(projectId, backup.patch)
    if (updated) clearUnsavedEditorBackup(projectId)
    return updated
  } catch {
    return null
  }
}

/** Overlay a backup that could not be pushed yet on top of the project loaded from the API. */
export function applyUnsavedEditorBackup(project: Project, backup: UnsavedEditorBackup): Project {
  const { patch } = backup
  return {
    ...project,
    name: patch.name ?? project.name,
    sections: (patch.sections as Project['sections'] | undefined) ?? project.sections,
    editorDocumentPm: patch.editorDocumentPm ?? project.editorDocumentPm,
  }
}
