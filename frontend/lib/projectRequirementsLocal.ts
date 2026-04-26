const REQUIREMENTS_KEY = 'wordy_project_requirements_v1'

export type ProjectRequirementsDraft = {
  contexto: string
  historias: string
  documentos: string
  ideas: string
  objetivo: string
  audiencia: string
  tono: string
  adjuntos: string[]
  updatedAt: string
}

function readAll(): Record<string, ProjectRequirementsDraft> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(REQUIREMENTS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as Record<string, ProjectRequirementsDraft>
  } catch {
    return {}
  }
}

function writeAll(next: Record<string, ProjectRequirementsDraft>) {
  if (typeof window === 'undefined') return
  localStorage.setItem(REQUIREMENTS_KEY, JSON.stringify(next))
  window.dispatchEvent(new CustomEvent('wordy-project-requirements-changed'))
}

export function saveProjectRequirements(projectId: string, payload: Omit<ProjectRequirementsDraft, 'updatedAt'>) {
  if (!projectId) return
  const all = readAll()
  all[projectId] = { ...payload, updatedAt: new Date().toISOString() }
  writeAll(all)
}

export function getProjectRequirements(projectId: string): ProjectRequirementsDraft | null {
  const all = readAll()
  return all[projectId] ?? null
}

export function hasProjectRequirements(projectId: string): boolean {
  const data = getProjectRequirements(projectId)
  if (!data) return false
  return (
    !!data.contexto.trim() ||
    !!data.historias.trim() ||
    !!data.documentos.trim() ||
    !!data.ideas.trim() ||
    !!data.objetivo.trim() ||
    !!data.audiencia.trim() ||
    !!data.tono.trim() ||
    data.adjuntos.length > 0
  )
}
