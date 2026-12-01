/**
 * Structured thesis cover content (aligned with document_template_styles / UCC Pasto).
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
    title: (projectName || '').trim().toUpperCase(),
    author1: '',
    author2: '',
    advisor: '',
    university: '',
    faculty: '',
    program: '',
    city: '',
    year,
  }
}

function normalizeLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim()
}

export type CoverLayoutProfile = {
  id: string
  label: string
  description?: string
  mode?: 'structured' | 'freeform'
  typography?: { fontFamily?: string; fontSizePt?: number }
  fields?: Array<{
    id: keyof ThesisCoverFields | string
    label: string
    transform?: 'upper' | 'none'
    hint?: string
    optional?: boolean
    group?: string
  }>
  aiInstructions?: string
}

function formatAdvisorLine(advisor: string): string {
  let line = normalizeLine(advisor)
  // Keep an explicit role the user (or the AI) wrote: «Director: …», «Tutora: …».
  if (line && !/^(asesora?|directora?|director|tutora?|codirectora?|codirector)\s*:/i.test(line)) {
    line = `Asesor: ${line}`
  }
  return line
}

/** Serializes fields to markdown; only lines with content (no placeholders). */
export function buildThesisCoverMarkdown(
  fields: ThesisCoverFields,
  layoutId: string = 'thesis_ucc'
): string {
  const title = normalizeLine(fields.title).toUpperCase()
  const author1 = normalizeLine(fields.author1).toUpperCase()
  const author2 = normalizeLine(fields.author2).toUpperCase()
  const advisor = formatAdvisorLine(fields.advisor)
  const university = normalizeLine(fields.university).toUpperCase()
  const faculty = normalizeLine(fields.faculty).toUpperCase()
  const program = normalizeLine(fields.program).toUpperCase()
  const city = normalizeLine(fields.city).toUpperCase()
  const year = normalizeLine(fields.year)

  if (layoutId === 'report_simple') {
    const parts: string[] = []
    if (title) parts.push(title)
    if (author1 || author2) {
      if (parts.length) parts.push('')
      if (author1) parts.push(author1)
      if (author2) parts.push(author2)
    }
    if (year) {
      if (parts.length) parts.push('')
      parts.push(year)
    }
    return parts.join('\n\n')
  }

  const blocks: string[] = []
  const push = (line: string) => {
    const t = line.trim()
    if (!t) return
    if (blocks.length) blocks.push('')
    blocks.push(t)
  }

  if (title) push(title)
  if (author1) push(author1)
  if (author2) push(author2)
  if (advisor) push(advisor)
  if (university) push(university)
  if (faculty) push(faculty)
  if (program) push(program)
  if (city) push(city)
  if (year) push(year)

  return blocks.join('\n\n')
}

export function buildCoverMarkdownFromRecord(cover: ThesisCoverWithConfidence): string {
  const md = (cover.bodyMarkdown ?? '').trim()
  if (md) return md
  const layoutId = cover.layoutId ?? 'thesis_ucc'
  return buildThesisCoverMarkdown(fieldsFromCoverWithConfidence(cover), layoutId)
}

/** Tries to reconstruct fields from existing PORTADA markdown. */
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

export type ThesisCoverConfidence = Partial<Record<keyof ThesisCoverFields, number>>

export type ThesisCoverWithConfidence = ThesisCoverFields & {
  confidence?: ThesisCoverConfidence
  layoutId?: string
  bodyMarkdown?: string
}

export function isFieldSuggested(
  field: keyof ThesisCoverFields,
  confidence?: ThesisCoverConfidence
): boolean {
  if (!confidence) return false
  const c = confidence[field]
  return c !== undefined && c < 0.5
}

export function fieldsFromCoverWithConfidence(cover: ThesisCoverWithConfidence): ThesisCoverFields {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { confidence: _c, layoutId: _l, bodyMarkdown: _b, ...fields } = cover
  return fields as ThesisCoverFields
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
