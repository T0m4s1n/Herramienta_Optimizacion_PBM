import type { Project, ProjectSection, ProjectTemplateId } from '@/lib/projectTypes'

export function newSectionId(): string {
 if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
  return crypto.randomUUID()
 }
 return `sec_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

/** Títulos de apartados por plantilla , orden fijo. Incluye plantillas de prueba temporales. */
export const TEMPLATE_SECTION_TITLES: Record<ProjectTemplateId, string[]> = {
 blank: ['Contenido principal'],
 report: ['Resumen', 'Introducción', 'Análisis', 'Conclusiones'],
 proposal: ['Problema', 'Propuesta de valor', 'Alcance y entregables', 'Inversión'],
 wiki: ['Índice', 'Artículo principal'],
 thesis: [
  'PORTADA',
  'INTRODUCCION',
  'TABLA DE CONTENIDO',
  'PLANTEAMIENTO DE PROBLEMA',
  'JUSTIFICACION',
  'OBJETIVOS',
  'METODOLOGIA',
  'CONCLUSIONES',
  'BIBLIOGRAFIA',
 ],
 /** Prueba temporal — acta breve */
 memo: ['Asistentes', 'Orden del día', 'Acuerdos', 'Próximos pasos'],
 /** Prueba temporal — carta formal */
 carta: ['Encabezado', 'Destinatario y fecha', 'Cuerpo', 'Despedida y firma'],
}

const DEFAULT_BODY_HINT = ''

export function buildSectionsFromTemplate(
 template: ProjectTemplateId,
 _projectName: string
): ProjectSection[] {
 const titles = TEMPLATE_SECTION_TITLES[template] ?? ['Contenido principal']
 return titles.map((title) => ({
  id: newSectionId(),
  title,
  body: DEFAULT_BODY_HINT,
 }))
}

/** Serializa apartados a markdown (compatibilidad con `content`). */
export function sectionsToMarkdown(sections: ProjectSection[], documentTitle?: string): string {
 const head = documentTitle?.trim() ? `# ${documentTitle.trim()}\n\n` : ''
 const body = sections
  .map((s) => {
   const t = s.title.trim() || 'Apartado'
   const b = s.body.trimEnd()
   return `## ${t}\n\n${b}${b ? '\n\n' : '\n'}`
  })
  .join('')
 return head + body
}

/** Migra `content` legacy a apartados si no hay `sections`. */
export function migrateMarkdownToSections(content: string, fallbackTitle: string): ProjectSection[] {
 const t = content.trim()
 if (!t) return [{ id: newSectionId(), title: fallbackTitle.trim() || 'Documento', body: '' }]

 const lines = t.split('\n')
 let docTitle: string | null = null
 const preamble: string[] = []
 type Acc = { title: string; body: string[] }
 const chunks: Acc[] = []
 let i = 0

 if (lines[0]?.startsWith('# ') && !lines[0].startsWith('## ')) {
  docTitle = lines[0].slice(2).trim()
  i = 1
 }

 for (; i < lines.length; i++) {
  const line = lines[i]
  if (line.startsWith('## ')) {
   chunks.push({ title: line.slice(3).trim() || 'Apartado', body: [] })
  } else if (chunks.length === 0) {
   preamble.push(line)
  } else {
   chunks[chunks.length - 1].body.push(line)
  }
 }

 const out: ProjectSection[] = []
 const preBody = preamble.join('\n').trim()
 if (preBody) {
  out.push({
   id: newSectionId(),
   title: docTitle ?? (fallbackTitle.trim() || 'Introducción'),
   body: preBody,
  })
 }
 for (const c of chunks) {
  out.push({
   id: newSectionId(),
   title: c.title,
   body: c.body.join('\n').trim(),
  })
 }

 if (out.length === 0) {
  return [{ id: newSectionId(), title: docTitle ?? (fallbackTitle.trim() || 'Documento'), body: t }]
 }
 return out
}

export function ensureProjectSections(project: Project): ProjectSection[] {
 if (project.sections && project.sections.length > 0) {
  return project.sections.map((s) => ({ ...s }))
 }
 return migrateMarkdownToSections(project.content, project.name)
}

export function applyTemplateStructure(
 template: ProjectTemplateId,
 projectName: string,
 options?: { preserveBodies?: boolean; previous?: ProjectSection[] }
): ProjectSection[] {
 const fresh = buildSectionsFromTemplate(template, projectName)
 if (!options?.preserveBodies || !options.previous?.length) return fresh

 const prevByTitle = new Map(
  options.previous.map((s) => [s.title.trim().toLowerCase(), s.body])
 )
 return fresh.map((s) => {
  const body = prevByTitle.get(s.title.trim().toLowerCase())
  return body !== undefined ? { ...s, body } : s
 })
}
