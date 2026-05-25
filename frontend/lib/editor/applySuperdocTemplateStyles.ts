/**
 * Aplica perfiles de plantilla estilizada usando la Document API de SuperDoc
 * (format.paragraph.*, format.fontFamily, format.fontSize).
 *
 * Expone dos funciones:
 *  - applyTemplateStylesToSuperdoc: estilos fijos de plantilla (PORTADA tesis, etc.)
 *  - applyAiStylesToSuperdoc: estilos decididos por la IA durante PrepareJob
 */
import type { SuperDoc } from 'superdoc'

import {
  getStyledSectionProfile,
  listStyledSectionTitles,
  paragraphStyleForIndex,
  type ParagraphStyleSpec,
} from '@/lib/editor/documentTemplateStyles'
import type { BlockStyleSpec, EditorStyleProfile, ProjectSection, SectionStyleData } from '@/lib/projectTypes'

type ExtractBlock = {
  nodeId?: string
  type?: string
  text?: string
  headingLevel?: number
}

type DocExtract = {
  blocks?: ExtractBlock[]
}

type BlockTarget = {
  kind: 'block'
  nodeId: string
  nodeType: 'paragraph' | 'heading'
}

type TextSelectionTarget = {
  kind: 'selection'
  start: { kind: 'text'; blockId: string; offset: number }
  end: { kind: 'text'; blockId: string; offset: number }
}

type DocFormatApi = {
  extract?: () => DocExtract
  format?: {
    paragraph?: {
      setAlignment?: (args: { target: BlockTarget; alignment: string }) => { success?: boolean }
      setSpacing?: (args: { target: BlockTarget; before?: number }) => { success?: boolean }
    }
    fontFamily?: (args: { target: TextSelectionTarget; value: string }) => { success?: boolean }
    fontSize?: (args: { target: TextSelectionTarget; sizePt: number }) => { success?: boolean }
    bold?: (args: { target: TextSelectionTarget }) => { success?: boolean }
    italic?: (args: { target: TextSelectionTarget }) => { success?: boolean }
  }
}

function getDocApi(inst: InstanceType<typeof SuperDoc> | null): DocFormatApi | null {
  const ed = inst?.activeEditor as { doc?: DocFormatApi } | null | undefined
  return ed?.doc ?? null
}

function blockTarget(nodeId: string, nodeType: 'paragraph' | 'heading' = 'paragraph'): BlockTarget {
  return { kind: 'block', nodeId, nodeType }
}

function textSelection(blockId: string, length: number): TextSelectionTarget {
  const end = Math.max(0, length)
  return {
    kind: 'selection' as const,
    start: { kind: 'text' as const, blockId, offset: 0 },
    end: { kind: 'text' as const, blockId, offset: end },
  }
}

function normalizeHeadingTitle(text: string): string {
  return text.replace(/^#+\s*/, '').trim()
}

type ApplyStyleSpec = ParagraphStyleSpec & {
  bold?: boolean
  italic?: boolean
}

function applyParagraphStyle(
  doc: DocFormatApi,
  nodeId: string,
  nodeType: 'paragraph' | 'heading',
  spec: ApplyStyleSpec,
  textLength: number
) {
  const target = blockTarget(nodeId, nodeType)
  const fmt = doc.format
  if (!fmt?.paragraph) return

  if (spec.alignment) {
    try {
      fmt.paragraph.setAlignment?.({ target, alignment: spec.alignment })
    } catch {
      /* capability may be unavailable */
    }
  }

  const beforeTwips = spec.spacingBeforeTwips
  if (beforeTwips != null && beforeTwips > 0) {
    try {
      fmt.paragraph.setSpacing?.({ target, before: beforeTwips })
    } catch {
      /* noop */
    }
  }

  if (textLength > 0) {
    const sel = textSelection(nodeId, textLength)
    if (spec.fontFamily) {
      try {
        fmt.fontFamily?.({ target: sel, value: spec.fontFamily })
      } catch {
        /* noop */
      }
    }
    if (spec.fontSizePt != null) {
      try {
        fmt.fontSize?.({ target: sel, sizePt: spec.fontSizePt })
      } catch {
        /* noop */
      }
    }
    if (spec.bold === true) {
      try {
        fmt.bold?.({ target: sel })
      } catch {
        /* noop — API may not support bold() yet */
      }
    }
    if (spec.italic === true) {
      try {
        fmt.italic?.({ target: sel })
      } catch {
        /* noop */
      }
    }
  }
}

function normalizeSectionKey(title: string): string {
  return title.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
}

function isSectionStyleData(pm: unknown): pm is SectionStyleData {
  return (
    typeof pm === 'object' &&
    pm !== null &&
    'version' in pm &&
    (pm as { version?: unknown }).version === 1
  )
}

function mergeBlockStyleSpec(
  base: BlockStyleSpec | undefined,
  override: BlockStyleSpec | null | undefined
): ApplyStyleSpec | null {
  const merged: ApplyStyleSpec = { ...(base ?? {}), ...(override ?? {}) }
  if (Object.keys(merged).length === 0) return null
  if (merged.spacingBeforePt != null) {
    merged.spacingBeforeTwips = Math.max(0, Math.round(merged.spacingBeforePt * 20))
  }
  return merged
}

/**
 * Aplica estilos tipográficos decididos por la IA durante PrepareJob.
 *
 * Lee `section.bodyPm` (SectionStyleData version:1) para cada sección y aplica
 * block_styles[n] (override) mezclado con section_style (default) a cada párrafo.
 * Corre DESPUÉS de applyTemplateStylesToSuperdoc para que los estilos IA tengan
 * prioridad sobre el bundle fijo de plantilla.
 *
 * Devuelve true si aplicó al menos un estilo.
 */
export function applyAiStylesToSuperdoc(
  inst: InstanceType<typeof SuperDoc> | null,
  sections: ProjectSection[],
  profile?: EditorStyleProfile
): boolean {
  void profile // reserved for global document defaults; used by callers for future SuperDoc API
  const doc = getDocApi(inst)
  if (!doc?.extract) return false

  const sectionStyleMap = new Map<string, SectionStyleData>()
  for (const s of sections) {
    if (!isSectionStyleData(s.bodyPm)) continue
    sectionStyleMap.set(normalizeSectionKey(s.title), s.bodyPm)
  }
  if (sectionStyleMap.size === 0) return false

  let extracted: DocExtract
  try {
    extracted = doc.extract()
  } catch {
    return false
  }

  const blocks = extracted.blocks ?? []
  let currentBp: SectionStyleData | null = null
  let paragraphIndex = 0
  let applied = false

  for (const block of blocks) {
    const type = block.type ?? 'paragraph'
    const text = (block.text ?? '').trim()
    const nodeId = block.nodeId
    if (!nodeId) continue

    if (type === 'heading') {
      const key = normalizeHeadingTitle(text).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
      currentBp = sectionStyleMap.get(key) ?? null
      paragraphIndex = 0
      continue
    }

    if (!currentBp || type !== 'paragraph') continue

    const blockStyle = currentBp.block_styles?.[paragraphIndex] ?? null
    const sectionStyle = currentBp.section_style
    const spec = mergeBlockStyleSpec(sectionStyle, blockStyle)

    if (spec) {
      applyParagraphStyle(doc, nodeId, 'paragraph', spec, text.length)
      applied = true
    }
    paragraphIndex++
  }

  return applied
}

/**
 * Recorre bloques del documento, detecta secciones por encabezados `heading` (## en markdown)
 * y aplica estilos de párrafo según la plantilla.
 */
export function applyTemplateStylesToSuperdoc(
  inst: InstanceType<typeof SuperDoc> | null,
  templateId: string
): boolean {
  const doc = getDocApi(inst)
  if (!doc?.extract) return false

  const styledTitles = new Set(
    listStyledSectionTitles(templateId).map((t) =>
      t
        .trim()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toUpperCase()
    )
  )
  if (styledTitles.size === 0) return false

  let extracted: DocExtract
  try {
    extracted = doc.extract()
  } catch {
    return false
  }

  const blocks = extracted.blocks ?? []
  let currentSection: string | null = null
  let paragraphIndex = 0
  let applied = false

  for (const block of blocks) {
    const type = block.type ?? 'paragraph'
    const text = (block.text ?? '').trim()
    const nodeId = block.nodeId
    if (!nodeId) continue

    if (type === 'heading') {
      const titleKey = normalizeHeadingTitle(text)
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toUpperCase()
      if (styledTitles.has(titleKey)) {
        currentSection = titleKey
        paragraphIndex = 0
      } else {
        currentSection = null
      }
      continue
    }

    if (!currentSection || type !== 'paragraph') continue

    const profile = getStyledSectionProfile(templateId, currentSection)
    if (!profile) continue

    const spec = paragraphStyleForIndex(templateId, currentSection, paragraphIndex)
    if (spec) {
      applyParagraphStyle(doc, nodeId, 'paragraph', spec, text.length)
      applied = true
    }
    paragraphIndex += 1
  }

  return applied
}
