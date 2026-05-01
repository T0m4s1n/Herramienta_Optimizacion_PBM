const PROJECT_CREATION_STATE_KEY = 'wordy_project_creation_state_v1'

export type ProjectCreationPhase = 'creating' | 'retry_wait' | 'completed'

export type ProjectCreationState = {
  phase: ProjectCreationPhase
  attempt: number
  lastError: string | null
  nextRetryAt: string | null
  progress?: number
  message?: string | null
  updatedAt: string
}

type ProjectCreationMap = Record<string, ProjectCreationState>

function readAll(): ProjectCreationMap {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(PROJECT_CREATION_STATE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as ProjectCreationMap
  } catch {
    return {}
  }
}

function writeAll(next: ProjectCreationMap) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(PROJECT_CREATION_STATE_KEY, JSON.stringify(next))
  window.dispatchEvent(new CustomEvent('wordy-project-creation-state-changed'))
}

export function getAllProjectCreationStates(): ProjectCreationMap {
  return readAll()
}

export function getProjectCreationState(projectId: string): ProjectCreationState | null {
  if (!projectId) return null
  const all = readAll()
  return all[projectId] ?? null
}

export function setProjectCreationState(projectId: string, state: Omit<ProjectCreationState, 'updatedAt'>) {
  if (!projectId) return
  const all = readAll()
  all[projectId] = {
    ...state,
    updatedAt: new Date().toISOString(),
  }
  writeAll(all)
}

export function clearProjectCreationState(projectId: string) {
  if (!projectId) return
  const all = readAll()
  if (!(projectId in all)) return
  delete all[projectId]
  writeAll(all)
}
