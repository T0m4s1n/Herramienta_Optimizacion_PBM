import { Layers } from 'lucide-react'
import type { WordTemplateCard } from '@/components/WordTemplatePicker'
import { pbmFetch } from '@/lib/pbmApi'

export type UserDocumentTemplateDto = {
  id: string
  name: string
  description: string
  structureHint: string
  sections: { title: string; minParagraphs: number }[]
  createdAt: string
  updatedAt: string
}

export async function listUserTemplates(): Promise<UserDocumentTemplateDto[]> {
  try {
    const data = await pbmFetch<{ items: UserDocumentTemplateDto[] }>('/api/user-templates')
    return data.items ?? []
  } catch {
    return []
  }
}

export async function createUserTemplate(payload: {
  name: string
  description?: string
  structureHint?: string
  sections: { title: string; minParagraphs: number }[]
}): Promise<UserDocumentTemplateDto | null> {
  try {
    const data = await pbmFetch<{ item: UserDocumentTemplateDto }>('/api/user-templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    return data.item ?? null
  } catch {
    return null
  }
}

export function userTemplateToRef(dto: UserDocumentTemplateDto): `user:${string}` {
  return `user:${dto.id}`
}

/** Tarjeta del picker (Inicio / nuevo proyecto) a partir de una plantilla guardada en cuenta. */
export function userDocumentTemplateToPickerCard(ut: UserDocumentTemplateDto): WordTemplateCard {
  const hint = ut.structureHint?.trim()
  const fromSections = ut.sections?.map((s) => s.title).join(' · ') ?? ''
  return {
    id: userTemplateToRef(ut),
    name: ut.name,
    desc: ut.description?.trim() || 'Plantilla guardada',
    structure: hint || fromSections || 'Estructura personalizada',
    icon: Layers,
    accent: 'from-violet-100/95 to-white',
  }
}
