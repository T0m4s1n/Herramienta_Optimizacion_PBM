const GENERATION_PREFS_KEY = 'wordy_generation_prefs_v1'

export type PlannedSectionPreference = {
  title: string
  minParagraphs: number
}

export type GenerationPreferences = {
  extensiveMode: boolean
  plannedSections: PlannedSectionPreference[]
}

type GenerationPrefsMap = Record<
  string,
  { extensiveMode?: boolean; plannedSections?: PlannedSectionPreference[] }
>

const DEFAULT_PREFS: GenerationPreferences = {
  extensiveMode: false,
  plannedSections: [],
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

export function getGenerationPreferences(projectId: string): GenerationPreferences {
  const all = readAllPrefs()
  const current = all[projectId]
  if (!current) return DEFAULT_PREFS
  return {
    extensiveMode: !!current.extensiveMode,
    plannedSections: normalizePlannedSections(current.plannedSections),
  }
}

export function setGenerationPreferences(
  projectId: string,
  prefs: { extensiveMode?: boolean; plannedSections?: PlannedSectionPreference[] }
) {
  if (!projectId) return
  const all = readAllPrefs()
  const plannedSections =
    prefs.plannedSections !== undefined
      ? normalizePlannedSections(prefs.plannedSections)
      : all[projectId]?.plannedSections
  all[projectId] = {
    ...all[projectId],
    ...prefs,
    ...(plannedSections !== undefined ? { plannedSections } : {}),
  }
  writeAllPrefs(all)
}
