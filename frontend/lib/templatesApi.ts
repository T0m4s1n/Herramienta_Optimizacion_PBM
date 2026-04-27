import { pbmFetch } from '@/lib/pbmApi'
import { PROJECT_TEMPLATE_IDS, isProjectTemplateId, type ProjectTemplateId } from '@/lib/projectTypes'

type TemplateItem = {
  id: string
}

const DEFAULT_TEMPLATE_IDS: ProjectTemplateId[] = [...PROJECT_TEMPLATE_IDS]

export async function listAvailableTemplateIds(): Promise<ProjectTemplateId[]> {
  try {
    const data = await pbmFetch<{ items: TemplateItem[] }>('/api/templates', { auth: false })
    const ids = (data.items ?? [])
      .map((x) => x.id)
      .filter((id): id is ProjectTemplateId => isProjectTemplateId(id))
    return ids.length > 0 ? ids : DEFAULT_TEMPLATE_IDS
  } catch {
    return DEFAULT_TEMPLATE_IDS
  }
}
