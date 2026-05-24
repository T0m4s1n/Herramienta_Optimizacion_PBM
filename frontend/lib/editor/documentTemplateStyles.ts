/**
 * Perfiles de plantilla estilizada (espejo de backend/projects/document_template_styles.py).
 * SuperDoc aplica estos estilos vía Document API tras cargar el markdown inicial.
 */

import type { ProjectTemplateId } from '@/lib/projectTypes'

export type ParagraphStyleSpec = {
  alignment?: 'left' | 'center' | 'right' | 'justify'
  textTransform?: 'uppercase' | 'none'
  spacingBeforePt?: number
  spacingBeforeTwips?: number
  fontFamily?: string
  fontSizePt?: number
}

export type StyledSectionProfile = {
  sectionTitle: string
  layout?: 'thesis_cover'
  typography?: { fontFamily?: string; fontSizePt?: number }
  paragraphStyles?: ParagraphStyleSpec[]
  aiInstructions?: string
  seedOnCreate?: boolean
}

export type TemplateStyleBundle = {
  documentDefaults?: { fontFamily?: string; fontSizePt?: number }
  styledSections?: StyledSectionProfile[]
}

const TWIPS_PER_PT = 20

function ptToTwips(pt: number): number {
  return Math.max(0, Math.round(pt * TWIPS_PER_PT))
}

function normalizeSectionKey(title: string): string {
  return title
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
}

const THESIS_COVER_PARAGRAPH_STYLES: ParagraphStyleSpec[] = [
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
  { alignment: 'center', spacingBeforePt: 120 },
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
  { alignment: 'center', spacingBeforePt: 96 },
  { alignment: 'center', textTransform: 'none', spacingBeforePt: 0 },
  { alignment: 'center', spacingBeforePt: 120 },
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
  { alignment: 'center', textTransform: 'uppercase', spacingBeforePt: 0 },
]

const TEMPLATE_STYLE_BUNDLES: Partial<Record<ProjectTemplateId, TemplateStyleBundle>> = {
  thesis: {
    documentDefaults: { fontFamily: 'Times New Roman', fontSizePt: 12 },
    styledSections: [
      {
        sectionTitle: 'PORTADA',
        layout: 'thesis_cover',
        typography: { fontFamily: 'Times New Roman', fontSizePt: 12 },
        paragraphStyles: THESIS_COVER_PARAGRAPH_STYLES,
        seedOnCreate: true,
        aiInstructions:
          'Portada de tesis (formato UCC Pasto): Times New Roman 12 pt, todo centrado. ' +
          'Título en MAYÚSCULAS, dos líneas de autores en MAYÚSCULAS, «Asesor: …» en caso normal, ' +
          'bloque institucional en MAYÚSCULAS y año al final.',
      },
    ],
  },
}

export function getTemplateStyleBundle(templateId: string): TemplateStyleBundle | null {
  const key = templateId as ProjectTemplateId
  return TEMPLATE_STYLE_BUNDLES[key] ?? null
}

export function getStyledSectionProfile(
  templateId: string,
  sectionTitle: string
): StyledSectionProfile | null {
  const bundle = getTemplateStyleBundle(templateId)
  if (!bundle?.styledSections?.length) return null
  const key = normalizeSectionKey(sectionTitle)
  return bundle.styledSections.find((s) => normalizeSectionKey(s.sectionTitle) === key) ?? null
}

export function paragraphStyleForIndex(
  templateId: string,
  sectionTitle: string,
  paragraphIndex: number
): ParagraphStyleSpec | null {
  const profile = getStyledSectionProfile(templateId, sectionTitle)
  if (!profile) return null
  const styles = profile.paragraphStyles
  if (styles && paragraphIndex >= 0 && paragraphIndex < styles.length) {
    const row = styles[paragraphIndex]
    return {
      ...row,
      fontFamily: row.fontFamily ?? profile.typography?.fontFamily,
      fontSizePt: row.fontSizePt ?? profile.typography?.fontSizePt,
      spacingBeforeTwips:
        row.spacingBeforeTwips ??
        (row.spacingBeforePt != null ? ptToTwips(row.spacingBeforePt) : undefined),
    }
  }
  if (profile.layout === 'thesis_cover') {
    return {
      alignment: 'center',
      fontFamily: profile.typography?.fontFamily,
      fontSizePt: profile.typography?.fontSizePt,
    }
  }
  return null
}

/** Títulos de sección con perfil estilizado (para aplicar formato en el editor). */
export function listStyledSectionTitles(templateId: string): string[] {
  const bundle = getTemplateStyleBundle(templateId)
  return (bundle?.styledSections ?? []).map((s) => s.sectionTitle)
}

export function templateHasStyledSections(templateId: string): boolean {
  return listStyledSectionTitles(templateId).length > 0
}
