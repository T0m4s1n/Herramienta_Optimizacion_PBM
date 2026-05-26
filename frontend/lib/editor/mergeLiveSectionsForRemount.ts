import type { ProjectSection } from '@/lib/projectTypes'

/**
 * When remounting from markdown, some real content lives only in SuperDoc.
 * Merges the AI-rewritten section with bodies extracted from the live editor.
 */
export function mergeLiveSectionsForRemount(
  liveSections: ProjectSection[],
  pendingSections: ProjectSection[],
  rewrittenSectionId?: string | null
): ProjectSection[] {
  if (!rewrittenSectionId) {
    return liveSections.length > 0 ? liveSections : pendingSections
  }
  const pendingById = new Map(pendingSections.map((s) => [s.id, s]))
  const liveById = new Map(liveSections.map((s) => [s.id, s]))

  return pendingSections.map((pending) => {
    const live = liveById.get(pending.id)
    if (pending.id === rewrittenSectionId) {
      const rewritten = pendingById.get(rewrittenSectionId)
      const rewrittenBody = (rewritten?.body ?? pending.body ?? '').trim()
      const liveBody = (live?.body ?? '').trim()
      return {
        ...(live ?? pending),
        body: rewrittenBody.length >= liveBody.length ? rewrittenBody : live?.body ?? rewrittenBody,
      }
    }
    const liveBody = (live?.body ?? '').trim()
    const pendingBody = (pending.body ?? '').trim()
    if (live && liveBody.length >= pendingBody.length && liveBody.length > 0) {
      return { ...pending, body: live.body }
    }
    if (pendingBody.length > liveBody.length) {
      return { ...pending, body: pending.body }
    }
    return live ? { ...pending, body: live.body } : pending
  })
}
