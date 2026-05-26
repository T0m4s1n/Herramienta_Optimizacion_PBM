import type { SuperDoc } from 'superdoc'

import { resolveSectionBodiesFromLiveEditor } from '@/lib/editor/extractSectionBodiesFromSuperDoc'
import { isSubstantivePmJson, pmPlainTextLength } from '@/lib/editor-v2/documentContent'
import { normalizeMarkdownAssetUrls } from '@/lib/editor/assetProxyUrl'
import {
  readSuperdocMedia,
  WORDY_MEDIA_KEY,
  type SuperdocMediaMap,
} from '@/lib/editor/superdocImageMedia'
import type { ProjectSection } from '@/lib/projectTypes'

type EditorSnapshotCapable = {
  getJSON?: () => Record<string, unknown>
}

/**
 * Reads live editor state (PM + media) and section bodies from markdown/extract/DOM.
 */
export async function exportLiveEditorSnapshot(
  instance: InstanceType<typeof SuperDoc> | null | undefined,
  sections: ProjectSection[]
): Promise<{
  sections: ProjectSection[]
  editorDocumentPm: Record<string, unknown>
  media: SuperdocMediaMap
} | null> {
  const ed = (instance?.activeEditor as EditorSnapshotCapable | null | undefined) ?? null
  if (!ed?.getJSON) return null

  const json = ed.getJSON()
  const media = readSuperdocMedia(instance)
  const hasMedia = Object.keys(media).length > 0
  const editorDocumentPm = hasMedia ? { ...json, [WORDY_MEDIA_KEY]: media } : json

  const nextSections = (await resolveSectionBodiesFromLiveEditor(instance, sections)).map((s) => ({
    ...s,
    body: normalizeMarkdownAssetUrls(s.body ?? '', media),
  }))

  const totalBody = nextSections.reduce((n, s) => n + (s.body?.trim().length ?? 0), 0)
  const pmText = pmPlainTextLength(editorDocumentPm)

  if (!isSubstantivePmJson(editorDocumentPm) && pmText < 5 && totalBody < 20) {
    return null
  }

  return { sections: nextSections, editorDocumentPm, media }
}
