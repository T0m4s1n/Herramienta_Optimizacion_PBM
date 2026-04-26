const ARCHIVE_KEY = 'wordy_archived_projects_v1'

function readArchivedSet(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem(ARCHIVE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0))
  } catch {
    return new Set()
  }
}

function writeArchivedSet(set: Set<string>) {
  if (typeof window === 'undefined') return
  localStorage.setItem(ARCHIVE_KEY, JSON.stringify(Array.from(set)))
  window.dispatchEvent(new CustomEvent('wordy-project-archive-changed'))
}

export function isProjectArchived(projectId: string): boolean {
  return readArchivedSet().has(projectId)
}

export function listArchivedProjectIds(): string[] {
  return Array.from(readArchivedSet())
}

export function setProjectArchived(projectId: string, archived: boolean) {
  const set = readArchivedSet()
  if (archived) set.add(projectId)
  else set.delete(projectId)
  writeArchivedSet(set)
}
