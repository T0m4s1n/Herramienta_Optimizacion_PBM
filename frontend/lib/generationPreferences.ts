const GENERATION_PREFS_KEY = 'wordy_generation_prefs_v1'

type GenerationPrefsMap = Record<string, { extensiveMode?: boolean }>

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

export function getGenerationPreferences(projectId: string): { extensiveMode: boolean } {
  const all = readAllPrefs()
  return { extensiveMode: !!all[projectId]?.extensiveMode }
}

export function setGenerationPreferences(projectId: string, prefs: { extensiveMode?: boolean }) {
  if (!projectId) return
  const all = readAllPrefs()
  all[projectId] = {
    ...all[projectId],
    ...prefs,
  }
  writeAllPrefs(all)
}
