import type { SuperDoc } from 'superdoc'

import { applyAiStylesToSuperdoc } from '@/lib/editor/applySuperdocTemplateStyles'
import { applyDocumentFormatToSuperdoc } from '@/lib/editor/applyDocumentFormatToSuperdoc'
import { applyTemplateStylesToSuperdoc } from '@/lib/editor/applySuperdocTemplateStyles'
import { applyPageNumbersToSuperdoc } from '@/lib/editor/pageNumbers'
import type { PageNumbersConfig } from '@/lib/editor/pageNumberTypes'
import type { PaperSizeId } from '@/lib/editor/paperSizes'
import type { EditorStyleProfile, ProjectSection } from '@/lib/projectTypes'

export type ReapplyEditorStylesInput = {
  templateId: string
  sections: ProjectSection[]
  editorStyleProfile?: EditorStyleProfile
  documentFormat?: string
  documentFormatOverrides?: Record<string, unknown>
  pageNumbers?: PageNumbersConfig
  paperSize?: PaperSizeId
}

/** Order: fixed template → global academic format → per-section styles (bodyPm). */
export function reapplyEditorDocumentStyles(
  inst: InstanceType<typeof SuperDoc> | null,
  input: ReapplyEditorStylesInput
): void {
  if (!inst) return
  applyTemplateStylesToSuperdoc(inst, input.templateId)
  applyDocumentFormatToSuperdoc(
    inst,
    input.documentFormat ?? 'apa7',
    input.documentFormatOverrides
  )
  applyAiStylesToSuperdoc(inst, input.sections, input.editorStyleProfile)
  if (input.pageNumbers) {
    applyPageNumbersToSuperdoc(inst, input.pageNumbers, input.paperSize ?? 'carta')
  }
}
