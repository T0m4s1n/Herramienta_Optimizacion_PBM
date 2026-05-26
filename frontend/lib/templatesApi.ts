import { pbmFetch } from '@/lib/pbmApi'
import { PROJECT_TEMPLATE_IDS, isProjectTemplateId, type ProjectTemplateId } from '@/lib/projectTypes'

type TemplateItem = {
  id: string
}

const DEFAULT_TEMPLATE_IDS: ProjectTemplateId[] = [...PROJECT_TEMPLATE_IDS]

export async function listAvailableTemplateIds(): Promise<ProjectTemplateId[]> {
  try {
    const data = await pbmFetch<{ items: TemplateItem[] }>('/api/templates', { auth: false })
    const idsFromBackend = (data.items ?? [])
      .map((x) => x.id)
      .filter((id): id is ProjectTemplateId => isProjectTemplateId(id))
    // Mantiene visibilidad de plantillas frontend (p. ej. thesis)
    // even when the backend does not yet publish them on /api/templates.
    const merged = Array.from(new Set<ProjectTemplateId>([...idsFromBackend, ...DEFAULT_TEMPLATE_IDS]))
    return merged.length > 0 ? merged : DEFAULT_TEMPLATE_IDS
  } catch {
    return DEFAULT_TEMPLATE_IDS
  }
}
