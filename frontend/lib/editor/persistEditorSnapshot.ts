import type { SuperDoc } from 'superdoc'

import { exportLiveEditorSnapshot } from '@/lib/editor/exportLiveEditorSnapshot'
import { isSubstantivePmJson } from '@/lib/editor-v2/documentContent'
import type { ProjectSection } from '@/lib/projectTypes'
import { updateProject } from '@/lib/projectsStorage'

/** Persiste PM + secciones + media tal como están en el editor en vivo. */
export async function persistLiveEditorSnapshot(
  projectId: string,
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  sections: ProjectSection[],
  extra?: { name?: string }
): Promise<ProjectSection[] | null> {
  const snap = await exportLiveEditorSnapshot(instance, sections)
  if (!snap) return null

  const patch: Parameters<typeof updateProject>[1] = {
    sections: snap.sections.map((s) => ({
      id: s.id,
      title: s.title,
      body: s.body,
      bodyPm: s.bodyPm ?? {},
    })),
    editorSchemaVersion: 1,
  }
  if (extra?.name !== undefined) patch.name = extra.name
  if (isSubstantivePmJson(snap.editorDocumentPm)) {
    patch.editorDocumentPm = snap.editorDocumentPm
  }

  const updated = await updateProject(projectId, patch)
  return updated?.sections ?? snap.sections
}
