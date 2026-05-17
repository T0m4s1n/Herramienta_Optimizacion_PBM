import type { ProjectSavedCitation } from '@/lib/projectTypes'

export type CitationStyleId = 'apa' | 'iso690' | 'mla'

export type ParsedDiscoveryCitation = {
  apa: string
  authors?: string
  title?: string
  year?: string
  url?: string
  doi?: string
  notes?: string
}

export function buildCitationsSearchPrompt(query: string, style: CitationStyleId): string {
  const styleLabel =
    style === 'apa'
      ? 'APA 7'
      : style === 'mla'
        ? 'MLA (formato habitual para humanidades)'
        : 'ISO 690 (forma práctica coherente en español)'
  return [
    `Eres un bibliotecario académico. Devolvé hasta 6 referencias relacionadas con el tema del usuario.`,
    `Consulta/tema: ${query}`,
    `Formato solicitado (${styleLabel}). cada ítem lleva apa completa.`,
    'Responde ÚNICAMENTE con JSON válido (sin texto fuera) con:',
    '{"citations":[{"apa":string obligatoria (referencia bibliográfica completa)","authors":string|null,"title":string|null,"year":string|null,"url":string|null,"doi":string|null,"notes":string|null}]}',
    'Reglas: omití DOIs inventados — null si no tenés uno real. Sé honesto cuando no encuentres datos.',
  ].join('\n')
}

function stripJsonFence(text: string): string {
  const t = text.trim()
  const m = t.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i)
  return m ? m[1].trim() : t
}

export function parseCitationsDiscoveryResponse(raw: string): ParsedDiscoveryCitation[] {
  const t = stripJsonFence(raw)
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start === -1 || end <= start) return []
  try {
    const parsed: unknown = JSON.parse(t.slice(start, end + 1))
    const o = parsed as Record<string, unknown>
    const arr = Array.isArray(o.citations) ? o.citations : []
    const out: ParsedDiscoveryCitation[] = []
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      const apa = typeof r.apa === 'string' ? r.apa.trim() : ''
      if (apa.length < 6) continue
      const asStr = (x: unknown): string => (typeof x === 'string' ? x.trim() : '')
      out.push({
        apa,
        authors: asStr(r.authors) || undefined,
        title: asStr(r.title) || undefined,
        year: asStr(r.year) || undefined,
        url: asStr(r.url) || undefined,
        doi: asStr(r.doi) || undefined,
        notes: asStr(r.notes) || undefined,
      })
    }
    return out.slice(0, 8)
  } catch {
    return []
  }
}

export function toSavedCitationAi(parsed: ParsedDiscoveryCitation): ProjectSavedCitation {
  const now = new Date().toISOString()
  return {
    id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `cite_${now}`,
    apa: parsed.apa,
    authors: parsed.authors,
    title: parsed.title,
    year: parsed.year,
    url: parsed.url,
    doi: parsed.doi,
    notes: parsed.notes,
    source: 'ai',
    savedAt: now,
  }
}
