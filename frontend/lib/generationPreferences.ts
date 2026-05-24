const GENERATION_PREFS_KEY = 'wordy_generation_prefs_v1'

import type { ThesisCoverFields } from '@/lib/thesisCoverContent'

export type PlannedSectionPreference = {
  title: string
  minParagraphs: number
}

export type DocumentStylePreferences = {
  thesisCover?: ThesisCoverFields
}

export type GenerationPreferences = {
  extensiveMode: boolean
  plannedSections: PlannedSectionPreference[]
  /** El usuario completó el paso de estilos antes de la generación con IA. */
  stylesConfigured: boolean
  documentStyles: DocumentStylePreferences
}

type GenerationPrefsMap = Record<
  string,
  {
    extensiveMode?: boolean
    plannedSections?: PlannedSectionPreference[]
    stylesConfigured?: boolean
    documentStyles?: DocumentStylePreferences
  }
>

const DEFAULT_PREFS: GenerationPreferences = {
  extensiveMode: false,
  plannedSections: [],
  stylesConfigured: false,
  documentStyles: {},
}

function readAllPrefs(): GenerationPrefsMap {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(GENERATION_PREFS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as GenerationPrefsMap
  } catch {
    return {}
  }
}

function writeAllPrefs(next: GenerationPrefsMap) {
  if (typeof window === 'undefined') return
  localStorage.setItem(GENERATION_PREFS_KEY, JSON.stringify(next))
}

function normalizePlannedSections(
  sections: unknown
): PlannedSectionPreference[] {
  if (!Array.isArray(sections)) return []
  return sections
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      if (typeof row.title !== 'string') return null
      const title = row.title.trim()
      if (!title) return null
      const rawMin = typeof row.minParagraphs === 'number' ? row.minParagraphs : Number(row.minParagraphs)
      const minParagraphs = Number.isFinite(rawMin) ? Math.max(1, Math.floor(rawMin)) : 3
      return { title, minParagraphs }
    })
    .filter((item): item is PlannedSectionPreference => item !== null)
}

function normalizeDocumentStyles(raw: unknown): DocumentStylePreferences {
  if (!raw || typeof raw !== 'object') return {}
  const o = raw as Record<string, unknown>
  const thesisCover = o.thesisCover
  if (!thesisCover || typeof thesisCover !== 'object') return {}
  const t = thesisCover as Record<string, unknown>
  const str = (k: string) => (typeof t[k] === 'string' ? t[k] : '')
  return {
    thesisCover: {
      title: str('title'),
      author1: str('author1'),
      author2: str('author2'),
      advisor: str('advisor'),
      university: str('university'),
      faculty: str('faculty'),
      program: str('program'),
      city: str('city'),
      year: str('year'),
    },
  }
}

export function getGenerationPreferences(projectId: string): GenerationPreferences {
  const all = readAllPrefs()
  const current = all[projectId]
  if (!current) return DEFAULT_PREFS
  return {
    extensiveMode: !!current.extensiveMode,
    plannedSections: normalizePlannedSections(current.plannedSections),
    stylesConfigured: !!current.stylesConfigured,
    documentStyles: normalizeDocumentStyles(current.documentStyles),
  }
}

export function setGenerationPreferences(
  projectId: string,
  prefs: {
    extensiveMode?: boolean
    plannedSections?: PlannedSectionPreference[]
    stylesConfigured?: boolean
    documentStyles?: DocumentStylePreferences
  }
) {
  if (!projectId) return
  const all = readAllPrefs()
  const plannedSections =
    prefs.plannedSections !== undefined
      ? normalizePlannedSections(prefs.plannedSections)
      : all[projectId]?.plannedSections
  const documentStyles =
    prefs.documentStyles !== undefined
      ? normalizeDocumentStyles(prefs.documentStyles)
      : all[projectId]?.documentStyles
  all[projectId] = {
    ...all[projectId],
    ...prefs,
    ...(plannedSections !== undefined ? { plannedSections } : {}),
    ...(documentStyles !== undefined ? { documentStyles } : {}),
  }
  writeAllPrefs(all)
}
