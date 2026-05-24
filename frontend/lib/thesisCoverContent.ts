/**
 * Contenido estructurado de portada de tesis (alineado con document_template_styles / UCC Pasto).
 */

export type ThesisCoverFields = {
  title: string
  author1: string
  author2: string
  advisor: string
  university: string
  faculty: string
  program: string
  city: string
  year: string
}

export const DEFAULT_THESIS_INSTITUTION = {
  university: 'UNIVERSIDAD COOPERATIVA DE COLOMBIA',
  faculty: 'FACULTAD DE INGENIERIA DE SOFTWARE',
  program: 'INGENIERIA DE SOFTWARE',
  city: 'PASTO',
} as const

export function defaultThesisCoverFields(projectName: string): ThesisCoverFields {
  const year = String(new Date().getFullYear())
  return {
    title: (projectName || 'Título del trabajo').trim().toUpperCase(),
    author1: '',
    author2: '',
    advisor: '',
    ...DEFAULT_THESIS_INSTITUTION,
    year,
  }
}

function normalizeLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim()
}

/** Serializa campos a markdown de cuerpo de sección (sin ## PORTADA). */
export function buildThesisCoverMarkdown(fields: ThesisCoverFields): string {
  const title = normalizeLine(fields.title).toUpperCase()
  const author1 = normalizeLine(fields.author1).toUpperCase()
  const author2 = normalizeLine(fields.author2).toUpperCase()
  let advisor = normalizeLine(fields.advisor)
  if (advisor && !/^asesor\s*:/i.test(advisor)) {
    advisor = `Asesor: ${advisor}`
  }
  const university = normalizeLine(fields.university).toUpperCase()
  const faculty = normalizeLine(fields.faculty).toUpperCase()
  const program = normalizeLine(fields.program).toUpperCase()
  const city = normalizeLine(fields.city).toUpperCase()
  const year = normalizeLine(fields.year)

  const lines = [
    title || 'TÍTULO DEL TRABAJO',
    '',
    author1 || 'NOMBRE DEL ESTUDIANTE 1',
    author2 || 'NOMBRE DEL ESTUDIANTE 2',
    '',
    advisor || 'Asesor: Nombre del asesor',
    '',
    university || DEFAULT_THESIS_INSTITUTION.university,
    faculty || DEFAULT_THESIS_INSTITUTION.faculty,
    program || DEFAULT_THESIS_INSTITUTION.program,
    city || DEFAULT_THESIS_INSTITUTION.city,
    year || String(new Date().getFullYear()),
  ]
  return lines.join('\n\n')
}

/** Intenta reconstruir campos desde el markdown de PORTADA existente. */
export function parseThesisCoverMarkdown(body: string, projectName: string): ThesisCoverFields {
  const defaults = defaultThesisCoverFields(projectName)
  const blocks = body
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((b) => b.replace(/\n/g, ' ').trim())
    .filter(Boolean)

  if (blocks.length === 0) return defaults

  const fields: ThesisCoverFields = { ...defaults }
  let i = 0
  if (blocks[i]) {
    fields.title = blocks[i]
    i += 1
  }

  const authors: string[] = []
  while (i < blocks.length) {
    const line = blocks[i]
    if (/^asesor\s*:/i.test(line)) {
      fields.advisor = line
      i += 1
      break
    }
    if (
      line.toUpperCase().includes('UNIVERSIDAD') ||
      line.toUpperCase().includes('FACULTAD') ||
      /^\d{4}$/.test(line)
    ) {
      break
    }
    authors.push(line)
    i += 1
  }
  if (authors[0]) fields.author1 = authors[0]
  if (authors[1]) fields.author2 = authors[1]

  const institution: string[] = []
  while (i < blocks.length) {
    const line = blocks[i]
    if (/^asesor\s*:/i.test(line)) {
      fields.advisor = line
      i += 1
      continue
    }
    if (/^\d{4}$/.test(line)) {
      fields.year = line
      i += 1
      break
    }
    institution.push(line)
    i += 1
  }
  if (institution[0]) fields.university = institution[0]
  if (institution[1]) fields.faculty = institution[1]
  if (institution[2]) fields.program = institution[2]
  if (institution[3]) fields.city = institution[3]
  if (institution[4] && /^\d{4}$/.test(institution[4])) fields.year = institution[4]

  if (i < blocks.length && /^\d{4}$/.test(blocks[i])) {
    fields.year = blocks[i]
  }

  return fields
}

export function mergeThesisCoverFields(
  base: ThesisCoverFields,
  patch: Partial<ThesisCoverFields> | undefined
): ThesisCoverFields {
  if (!patch) return base
  return {
    title: patch.title?.trim() ? patch.title : base.title,
    author1: patch.author1 !== undefined ? patch.author1 : base.author1,
    author2: patch.author2 !== undefined ? patch.author2 : base.author2,
    advisor: patch.advisor !== undefined ? patch.advisor : base.advisor,
    university: patch.university?.trim() ? patch.university : base.university,
    faculty: patch.faculty?.trim() ? patch.faculty : base.faculty,
    program: patch.program?.trim() ? patch.program : base.program,
    city: patch.city?.trim() ? patch.city : base.city,
    year: patch.year?.trim() ? patch.year : base.year,
  }
}
