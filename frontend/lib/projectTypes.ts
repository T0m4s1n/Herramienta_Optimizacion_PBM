import type { ChangeHistoryEntry } from '@/lib/editor/editorTypes'
import type { DocumentSnapshot } from '@/lib/editor/documentSnapshots'
import type { ThesisCoverWithConfidence } from './thesisCoverContent'

export const PROJECT_TEMPLATE_IDS = [
 'blank',
 'report',
 'proposal',
 'wiki',
 'thesis',
 /** Temporary demo templates */
 'memo',
 'carta',
] as const

export type ProjectTemplateId = (typeof PROJECT_TEMPLATE_IDS)[number]

const USER_TEMPLATE_REF_RE = /^user:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/

/** Template reference: built-in or user-saved (`user:<uuid>`). */
export type ProjectTemplateRef = ProjectTemplateId | `user:${string}`

export function isUserTemplateRef(v: string): v is `user:${string}` {
  return USER_TEMPLATE_REF_RE.test(v)
}

export function isProjectTemplateRef(v: string): v is ProjectTemplateRef {
  return isProjectTemplateId(v) || isUserTemplateRef(v)
}

/** estado visible en listado y editor. */
export const PROJECT_STATUSES = ['draft', 'review', 'ready'] as const

export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

/** Section within the document. */
export type ProjectCitationSource = 'user' | 'ai'

/** APA entry (or other format) saved manually or suggested by AI. */
export interface ProjectSavedCitation {
  id: string
  /** Reference text ready to paste (e.g. APA 7th). */
  apa: string
  authors?: string
  title?: string
  year?: string
  url?: string
  doi?: string
  notes?: string
  source: ProjectCitationSource
  savedAt: string
}

/** Typography style spec per block or section (produced by AI during PrepareJob). */
export interface BlockStyleSpec {
  fontFamily?: string
  fontSizePt?: number
  alignment?: 'left' | 'center' | 'right' | 'justify'
  bold?: boolean
  italic?: boolean
  spacingBeforePt?: number
}

/** Metadatos de estilo almacenados en ProjectSection.bodyPm (version: 1). */
export interface SectionStyleData {
  version: 1
  section_style?: BlockStyleSpec
  block_styles?: (BlockStyleSpec | null)[]
}

/** Global typography profile chosen by AI during PrepareJob. */
export interface EditorStyleProfile {
  baseFontFamily?: string
  baseFontSizePt?: number
  baseLineHeight?: number
  headingFontFamily?: string
  paragraphSpacingPt?: number
}

export interface ProjectSection {
  id: string
  title: string
  body: string
  /** Per-section style metadata (SectionStyleData version:1) or future PM JSON. */
  bodyPm?: Record<string, unknown>
}

export interface Project {
  id: string
  name: string
  /** Project owner (normalized lowercase email). */
  ownerEmail?: string
  template: ProjectTemplateRef
  content: string
  createdAt: string
  updatedAt: string
  /** SuperDoc document (JSON) persisted at project level. */
  editorDocumentPm?: Record<string, unknown>
  editorSchemaVersion?: number
  /** Optional for compatibility with older localStorage projects. */
  status?: ProjectStatus
  /** Sections; if missing, derived from `content`. */
  sections?: ProjectSection[]
  /** Biblioteca APA / referencias persistente. */
  savedCitations?: ProjectSavedCitation[]
  /** Global typography profile chosen by AI during PrepareJob. */
  editorStyleProfile?: EditorStyleProfile
  /** Campos estructurados de portada (thesis). confidence[field]=1.0 → confirmado por usuario. */
  thesisCover?: ThesisCoverWithConfidence
  /** Academic format governing the document: apa7 | ieee | mla9 | chicago_author_date | vancouver */
  documentFormat?: string
  /** Optional overrides deep-merged onto the format spec. */
  documentFormatOverrides?: Record<string, unknown>
  /** Editor action history ({id, text, createdAt}). */
  editorChangeHistory?: ChangeHistoryEntry[]
  /** Restorable document versions (snapshots with sections + PM). */
  editorDocumentSnapshots?: DocumentSnapshot[]
}

export function isProjectTemplateId(v: string): v is ProjectTemplateId {
 return (PROJECT_TEMPLATE_IDS as readonly string[]).includes(v)
}

export function isProjectStatus(v: string): v is ProjectStatus {
 return (PROJECT_STATUSES as readonly string[]).includes(v)
}

function isValidSection(s: unknown): s is ProjectSection {
  if (!s || typeof s !== 'object') return false
  const o = s as Record<string, unknown>
  const bodyPmOk =
    o.bodyPm === undefined ||
    o.bodyPm === null ||
    (typeof o.bodyPm === 'object' && !Array.isArray(o.bodyPm))
  return (
    typeof o.id === 'string' &&
    typeof o.title === 'string' &&
    typeof o.body === 'string' &&
    bodyPmOk
  )
}

export function isValidSectionsList(v: unknown): v is ProjectSection[] {
 return Array.isArray(v) && v.every(isValidSection)
}

export function isValidSavedCitationsList(v: unknown): v is ProjectSavedCitation[] {
 if (!Array.isArray(v)) return false
 return v.every((c) => {
  if (!c || typeof c !== 'object') return false
  const o = c as Record<string, unknown>
  const apaOk = typeof o.apa === 'string' && o.apa.trim().length >= 3
  const idOk = typeof o.id === 'string' && o.id.length > 0
  const sOk =
   o.source === undefined || (typeof o.source === 'string' && (o.source === 'user' || o.source === 'ai'))
  return apaOk && idOk && sOk
 })
}

export function isProjectSection(s: unknown): s is ProjectSection {
 return isValidSection(s)
}
