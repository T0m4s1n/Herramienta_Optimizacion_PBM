import type {
  DocumentAnalysisIssue,
  DocumentAnalysisIssueType,
  DocumentAnalysisResult,
  DocumentAnalysisSeverity,
  DocumentReadinessLevel,
  DocumentAnalysisSectionResult,
} from '@/lib/editor/documentAnalysisTypes'

function stripMarkdownCodeFence(text: string): string {
  const t = text.trim()
  const m = t.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i)
  if (m) return m[1].trim()
  return t
}

function pickJsonObjectSubstring(text: string): string | null {
  const t = stripMarkdownCodeFence(text)
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  return t.slice(start, end + 1)
}

function asIssueType(x: unknown): DocumentAnalysisIssueType {
  const s = String(x)
  if (s === 'coherence' || s === 'grammar' || s === 'style' || s === 'structure') return s
  return 'coherence'
}

function asSeverity(x: unknown): DocumentAnalysisSeverity {
  const s = String(x)
  if (s === 'error' || s === 'warning' || s === 'suggestion') return s
  return 'suggestion'
}

function asOptionalString(x: unknown): string | null {
  if (x == null) return null
  if (typeof x === 'string') return x
  return String(x)
}

function parseIssues(raw: unknown): DocumentAnalysisIssue[] {
  if (!Array.isArray(raw)) return []
  const out: DocumentAnalysisIssue[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const description = typeof o.description === 'string' ? o.description.trim() : ''
    if (!description) continue
    out.push({
      type: asIssueType(o.type),
      severity: asSeverity(o.severity),
      description,
      originalText: asOptionalString(o.originalText),
      suggestedText: asOptionalString(o.suggestedText),
    })
  }
  return out
}

function parseSection(raw: unknown): DocumentAnalysisSectionResult | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const sectionId = typeof o.sectionId === 'string' ? o.sectionId.trim() : ''
  const sectionTitle = typeof o.sectionTitle === 'string' ? o.sectionTitle.trim() : 'Sección'
  if (!sectionId) return null
  const score = typeof o.score === 'number' && Number.isFinite(o.score) ? o.score : 50
  return {
    sectionId,
    sectionTitle,
    issues: parseIssues(o.issues),
    score,
  }
}

function asReadiness(x: unknown): DocumentReadinessLevel | undefined {
  const s = String(x)
  if (s === 'draft' || s === 'incomplete' || s === 'complete') return s
  return undefined
}

/**
 * Interpreta texto de modelo (idealmente solo JSON).
 */
export function parseDocumentAnalysisResponse(text: string): DocumentAnalysisResult | null {
  const jsonStr = pickJsonObjectSubstring(text)
  if (!jsonStr) return null
  try {
    const parsed: unknown = JSON.parse(jsonStr)
    if (!parsed || typeof parsed !== 'object') return null
    const o = parsed as Record<string, unknown>
    const sectionArr = Array.isArray(o.sections) ? o.sections : []
    const sections: DocumentAnalysisSectionResult[] = []
    for (const s of sectionArr) {
      const sec = parseSection(s)
      if (sec) sections.push(sec)
    }
    const globalSummary =
      typeof o.globalSummary === 'string' && o.globalSummary.trim()
        ? o.globalSummary.trim()
        : summaryFromSectionsFallback(sections)
    const rawScore = o.overallScore
    const overallScore =
      typeof rawScore === 'number' && Number.isFinite(rawScore)
        ? Math.min(100, Math.max(0, rawScore))
        : averageScores(sections)

    const documentReadiness = asReadiness(o.documentReadiness)
    const readinessSummary =
      typeof o.documentReadinessSummary === 'string' ? o.documentReadinessSummary.trim() : undefined

    return {
      sections,
      globalSummary,
      overallScore,
      documentReadiness,
      documentReadinessSummary: readinessSummary,
    }
  } catch {
    return null
  }
}

function averageScores(sections: DocumentAnalysisSectionResult[]): number {
  if (sections.length === 0) return 0
  const sum = sections.reduce((a, s) => a + s.score, 0)
  return Math.min(100, Math.max(0, sum / sections.length))
}

function summaryFromSectionsFallback(sections: DocumentAnalysisSectionResult[]): string {
  const nIssues = sections.reduce((a, s) => a + s.issues.length, 0)
  if (sections.length === 0) return 'No se encontraron secciones en la respuesta del modelo.'
  return `Hallazgos en ${sections.length} sección(es), ${nIssues} observaciones en total.`
}
