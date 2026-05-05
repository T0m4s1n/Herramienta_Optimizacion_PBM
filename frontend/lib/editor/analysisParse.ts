import type { DocumentAnalysisResult } from '@/lib/editor/documentAnalysisTypes'

export function tryParseAnalysisJsonFromAi(raw: string): DocumentAnalysisResult | null {
  const trimmed = raw.trim()
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/)
  const jsonPart = fence ? fence[1].trim() : trimmed
  const startObj = jsonPart.indexOf('{')
  const braceSlice = startObj >= 0 ? jsonPart.slice(startObj) : jsonPart
  try {
    const parsed = JSON.parse(braceSlice) as DocumentAnalysisResult
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sections)) return null
    return parsed
  } catch {
    return null
  }
}
