export const PROJECT_TEMPLATE_IDS = [
 'blank',
 'report',
 'proposal',
 'wiki',
 /** Plantillas de prueba temporales (demo) */
 'memo',
 'carta',
] as const

export type ProjectTemplateId = (typeof PROJECT_TEMPLATE_IDS)[number]

/** estado visible en listado y editor. */
export const PROJECT_STATUSES = ['draft', 'review', 'ready'] as const

export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

/** apartado dentro del documento. */
export interface ProjectSection {
 id: string
 title: string
 body: string
}

export interface Project {
 id: string
 name: string
 /** propietario del proyecto (correo normalizado en minúsculas). */
 ownerEmail?: string
 template: ProjectTemplateId
 content: string
 createdAt: string
 updatedAt: string
 /** Opcional por compatibilidad con proyectos antiguos en localStorage. */
 status?: ProjectStatus
 /** apartados; si falta se deriva de `content`. */
 sections?: ProjectSection[]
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
 return (
  typeof o.id === 'string' &&
  typeof o.title === 'string' &&
  typeof o.body === 'string'
 )
}

export function isValidSectionsList(v: unknown): v is ProjectSection[] {
 return Array.isArray(v) && v.length > 0 && v.every(isValidSection)
}

export function isProjectSection(s: unknown): s is ProjectSection {
 return isValidSection(s)
}
