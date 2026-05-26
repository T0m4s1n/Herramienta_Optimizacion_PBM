import type { Project, ProjectSection, ProjectSavedCitation } from '@/lib/projectTypes'
import { PROJECT_BRIEF_SENTINEL, isBriefSection } from '@/lib/projectBrief'

export function normalizeSectionTitleKey(title: string): string {
  return title
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function isCoverSection(title: string, template: string): boolean {
  const key = normalizeSectionTitleKey(title)
  if (key === 'PORTADA' || key === 'RESUMEN') return true
  if (template === 'thesis' && key === 'PORTADA') return true
  return false
}

export function isBibliographySection(title: string): boolean {
  const key = normalizeSectionTitleKey(title)
  return key.includes('BIBLIOGRAF') || key === 'REFERENCIAS' || key === 'REFERENCES'
}

export function isTableOfContentsSection(title: string): boolean {
  const key = normalizeSectionTitleKey(title)
  return key.includes('TABLA DE CONTENIDO') || key === 'INDICE' || key.includes('ÍNDICE')
}

/** Apartados que no se generan con IA en paralelo (portada, brief, índice local). */
export function shouldSkipAiSectionGeneration(
  section: Pick<ProjectSection, 'title' | 'body' | 'id'>,
  template: string
): boolean {
  if (isBriefSection(section)) return true
  if (isCoverSection(section.title, template)) return true
  if (isTableOfContentsSection(section.title)) return true
  if (isBibliographySection(section.title)) return true
  return false
}

export function buildTableOfContentsBody(sections: ReadonlyArray<Pick<ProjectSection, 'title'>>): string {
  const lines = sections
    .filter((s) => {
      const key = normalizeSectionTitleKey(s.title)
      if (isTableOfContentsSection(s.title)) return false
      if (key === 'PORTADA') return false
      return true
    })
    .map((s, i) => `${i + 1}. ${s.title.trim()}`)
  return lines.join('\n')
}

const PLACEHOLDER_RE =
  /\[(?:nombre(?:\s+del)?\s+(?:autor|estudiante|director)|título|titulo|universidad|año|fecha|logo)[^\]]*\]/i

export function looksLikePlaceholderText(text: string): boolean {
  const t = text.trim()
  if (!t) return true
  if (PLACEHOLDER_RE.test(t)) return true
  if (/NOMBRE DEL ESTUDIANTE|TU NOMBRE|INSERTAR|PLACEHOLDER|Lorem ipsum/i.test(t)) return true
  return false
}

export function extractSectionBodyFromAi(raw: string, sectionTitle: string): string {
  let text = raw.trim()
  const fenced = text.match(/```(?:markdown|md)?\s*([\s\S]*?)```/i)
  if (fenced?.[1]) text = fenced[1].trim()

  text = text
    .replace(/<think>[\s\S]*?<\/redacted_thinking>/gi, '')
    .replace(/<\/think>/gi, '')
    .replace(/\[(?:[^\[\]]|[\r\n]){40,}\]/g, '')
    .trim()

  const contentMatch = text.match(/(?:^|\n)Contenido\s*:\s*([\s\S]*)$/im)
  if (contentMatch?.[1]) text = contentMatch[1].trim()

  const headingRe = new RegExp(
    `^#{1,3}\\s*${sectionTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n?`,
    'im'
  )
  text = text.replace(headingRe, '').trim()

  if (looksLikePlaceholderText(text)) return ''
  return text
}

export function buildParallelSectionPrompt(input: {
  projectName: string
  sectionTitle: string
  outline: string
  contextBlock: string
  minParagraphs: number
  extensiveMode: boolean
  existingBody?: string
}): string {
  const { projectName, sectionTitle, outline, contextBlock, minParagraphs, extensiveMode, existingBody } =
    input

  return [
    'Eres un redactor experto. Escribe ÚNICAMENTE el cuerpo del apartado en markdown (sin encabezado ##).',
    'Prohibido: meta-texto, narración de proceso, inglés de razonamiento.',
    'Prohibido: placeholders de portada ([Nombre del autor], [Título], etc.).',
    `Longitud: al menos ${minParagraphs} párrafos sustantivos en español.`,
    extensiveMode
      ? 'Desarrolla con detalle académico. Incluye al menos 3 sub-apartados con encabezados ### (ej. "### 1.1 Nombre") y citas en texto como (Autor, año) cuando aplique.'
      : 'Organiza con sub-apartados ### cuando el contenido lo requiera. Incluye citas en texto (Autor, año) si aplica. Sé claro y directo.',
    'Tablas: usa sintaxis GFM (| col | col | / | --- | --- | / | dato | dato |) cuando convenga organizar datos comparativos.',
    'Imágenes: escribe [IMAGEN: search terms in English] donde una ilustración real aportaría valor educativo.',
    'Diagramas: usa ```mermaid con código Mermaid válido para flujos o relaciones complejas.',
    '',
    `Proyecto: ${projectName}`,
    `Apartado: ${sectionTitle}`,
    '',
    'Estructura del documento:',
    outline,
    '',
    contextBlock ? `Contexto del proyecto:\n${contextBlock}` : '',
    existingBody ? `Borrador previo (mejorar y completar):\n${existingBody}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/** Convierte el cuerpo de BIBLIOGRAFÍA en entradas del panel de referencias. */
export function parseBibliographyToCitations(body: string): ProjectSavedCitation[] {
  const blocks = body
    .split(/\n{2,}/)
    .map((b) => b.replace(/^[-*]\s+/gm, '').trim())
    .filter((b) => b.length > 20 && !looksLikePlaceholderText(b))

  const now = new Date().toISOString()
  return blocks.map((apa) => ({
    id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `cite_${Date.now()}`,
    apa,
    authors: '',
    title: '',
    year: '',
    source: 'ai' as const,
    savedAt: now,
  }))
}

export function mergeCitations(
  existing: ProjectSavedCitation[],
  incoming: ProjectSavedCitation[]
): ProjectSavedCitation[] {
  const out = [...existing]
  for (const c of incoming) {
    const apa = c.apa.trim().toLowerCase()
    if (!apa) continue
    if (out.some((x) => x.apa.trim().toLowerCase() === apa)) continue
    out.push(c)
  }
  return out.slice(0, 160)
}

export function sectionsForParallelGeneration(
  project: Pick<Project, 'sections' | 'template'> | null | undefined
): ProjectSection[] {
  if (!project?.sections?.length) return []
  return project.sections.filter((s) => !shouldSkipAiSectionGeneration(s, project.template ?? 'blank'))
}
