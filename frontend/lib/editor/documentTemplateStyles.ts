/**
 * Styled template profiles (mirror of backend/projects/document_template_styles.py).
 * SuperDoc applies these styles via Document API after loading initial markdown.
 */

import type { CoverLayoutProfile } from '@/lib/thesisCoverContent'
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
  layout?: 'thesis_cover' | 'report_cover'
  coverLayoutId?: string
  coverLayout?: CoverLayoutProfile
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

const THESIS_UCC_LAYOUT: CoverLayoutProfile = {
  id: 'thesis_ucc',
  label: 'Portada de tesis (formato académico)',
  description: 'Diseño clásico de tesis. Los campos vacíos no aparecen en la portada.',
  mode: 'structured',
  typography: { fontFamily: 'Times New Roman', fontSizePt: 12 },
  fields: [
    { id: 'title', label: 'Título del trabajo', transform: 'upper' },
    { id: 'author1', label: 'Autor(a)', transform: 'upper' },
    { id: 'author2', label: 'Segundo autor(a)', transform: 'upper', optional: true },
    { id: 'advisor', label: 'Asesor(a) o director(a)', hint: 'Puedes anteponer «Asesor:» o «Director:».' },
    { id: 'university', label: 'Universidad', transform: 'upper' },
    { id: 'faculty', label: 'Facultad', transform: 'upper' },
    { id: 'program', label: 'Programa académico', transform: 'upper' },
    { id: 'city', label: 'Ciudad', transform: 'upper' },
    { id: 'year', label: 'Año' },
  ],
}

const REPORT_SIMPLE_LAYOUT: CoverLayoutProfile = {
  id: 'report_simple',
  label: 'Portada de informe',
  mode: 'structured',
  typography: { fontFamily: 'Calibri', fontSizePt: 12 },
  fields: [
    { id: 'title', label: 'Título', transform: 'upper' },
    { id: 'author1', label: 'Autor(a) o equipo' },
    { id: 'year', label: 'Fecha o año' },
  ],
}

const TEMPLATE_STYLE_BUNDLES: Partial<Record<ProjectTemplateId, TemplateStyleBundle>> = {
  thesis: {
    documentDefaults: { fontFamily: 'Times New Roman', fontSizePt: 12 },
    styledSections: [
      {
        sectionTitle: 'PORTADA',
        layout: 'thesis_cover',
        coverLayoutId: 'thesis_ucc',
        coverLayout: THESIS_UCC_LAYOUT,
        typography: { fontFamily: 'Times New Roman', fontSizePt: 12 },
        paragraphStyles: THESIS_COVER_PARAGRAPH_STYLES,
        seedOnCreate: true,
        aiInstructions: THESIS_UCC_LAYOUT.aiInstructions,
      },
    ],
  },
  report: {
    documentDefaults: { fontFamily: 'Calibri', fontSizePt: 12 },
    styledSections: [
      {
        sectionTitle: 'RESUMEN',
        layout: 'report_cover',
        coverLayoutId: 'report_simple',
        coverLayout: REPORT_SIMPLE_LAYOUT,
        typography: { fontFamily: 'Calibri', fontSizePt: 12 },
        paragraphStyles: [
          { alignment: 'center', textTransform: 'uppercase' },
          { alignment: 'center', spacingBeforePt: 72 },
          { alignment: 'center' },
          { alignment: 'center' },
        ],
        seedOnCreate: true,
      },
    ],
  },
}

export function getCoverSectionTitle(templateId: string): string | null {
  const bundle = getTemplateStyleBundle(templateId)
  const first = bundle?.styledSections?.[0]
  return first?.sectionTitle ?? null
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

/** Section titles with a styled profile (for editor formatting). */
export function listStyledSectionTitles(templateId: string): string[] {
  const bundle = getTemplateStyleBundle(templateId)
  return (bundle?.styledSections ?? []).map((s) => s.sectionTitle)
}

export function templateHasStyledSections(templateId: string): boolean {
  return listStyledSectionTitles(templateId).length > 0
}
