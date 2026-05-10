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

/** Valores iniciales del formulario «Estructura» al crear un proyecto (antes de generar). */
export type PlannedSectionSeed = {
 title: string
 minParagraphs: number
}

const clampMinParagraphs = (n: number) => Math.max(1, Math.min(12, Math.round(n)))

function defaultMinParagraphsForPlannedSection(title: string, template: ProjectTemplateId): number {
 const u = title.toUpperCase()
 switch (template) {
  case 'thesis':
   if (u.includes('PORTADA') || u.includes('TABLA') || u.includes('BIBLIO')) return 1
   if (u.includes('METODOLOG') || u.includes('INTRODUCC')) return 4
   if (u.includes('CONCLUSION')) return 3
   if (u.includes('OBJETIV') || u.includes('JUSTIFIC') || u.includes('PLANTEAMIENTO')) return 2
   return 3
  case 'blank':
   return 3
  case 'wiki':
   if (u.includes('ÍNDICE') || u.includes('INDICE')) return 1
   return 3
  case 'memo':
   if (u.includes('ASISTENTES')) return 1
   if (u.includes('ORDEN DEL')) return 2
   return 2
  case 'carta':
   if (u.includes('ENCABEZADO') || u.includes('DESPEDIDA')) return 1
   return 3
  case 'proposal':
   if (u.includes('INVERSIÓN') || u.includes('CRONOGRAMA')) return 2
   return 3
  case 'report':
   if (u.includes('RESUMEN')) return 2
   return 3
  default:
   return 3
 }
}

/**
 * Secciones sugeridas para la preferencia de IA al crear un proyecto: mismos títulos que
 * los apartados del documento (`buildSectionsFromTemplate`), con mínimos de párrafos por heurística.
 */
export function getPlannedSectionSeedsForTemplate(template: ProjectTemplateId): PlannedSectionSeed[] {
 const titles = TEMPLATE_SECTION_TITLES[template] ?? TEMPLATE_SECTION_TITLES.blank
 return titles.map((t) => ({
  title: t,
  minParagraphs: clampMinParagraphs(defaultMinParagraphsForPlannedSection(t, template)),
 }))
}

const DEFAULT_BODY_HINT = ''

export function buildSectionsFromTemplate(
 template: ProjectTemplateId,
 _projectName: string
): ProjectSection[] {
 const titles = TEMPLATE_SECTION_TITLES[template] ?? ['Contenido principal']
 return buildSectionsFromTitles(titles)
}

export function buildSectionsFromTitles(titles: string[]): ProjectSection[] {
 const cleaned = titles.map((t) => t.trim()).filter(Boolean)
 const list = cleaned.length > 0 ? cleaned : ['Contenido principal']
 return list.map((title) => ({
  id: newSectionId(),
  title,
  body: DEFAULT_BODY_HINT,
 }))
}

/** Semillas para el formulario a partir de filas guardadas en una plantilla de usuario. */
export function getPlannedSectionSeedsFromRows(
 rows: { title: string; minParagraphs: number }[]
): PlannedSectionSeed[] {
 return rows
  .map((r) => ({
   title: (r.title || '').trim(),
   minParagraphs: clampMinParagraphs(typeof r.minParagraphs === 'number' ? r.minParagraphs : 3),
  }))
  .filter((r) => r.title.length > 0)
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
