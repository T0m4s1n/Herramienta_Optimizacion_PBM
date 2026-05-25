import { extractAiRewriteText, extractMarkdownFromAiResponse } from '@/lib/editor/aiTextHelpers'

const WORDY_BLOCK_HINT = `

---
Formato de respuesta (obligatorio cuando propones texto para el documento):
[EXPLICACION]
Hasta 3–6 oraciones en tono natural. Si resumas parámetros de formato, usa tabla markdown GFM (| col | col | + |---|---|) o viñetas cortas; evita párrafos enormes sin estructura.
[/EXPLICACION]
[PROPUESTA]
Solo el texto listo para insertar o reemplazar (sin explicaciones).
[/PROPUESTA]
Si el usuario solo hace una pregunta y no hace falta cambiar el documento, omite [PROPUESTA] por completo.
---`

export function appendWordyFormatHint(userPrompt: string): string {
  if (userPrompt.includes('[EXPLICACION]')) return userPrompt
  return `${userPrompt.trim()}${WORDY_BLOCK_HINT}`
}

export function splitWordyAssistantResponse(raw: string): { explanation: string; proposal: string | null } {
  const normalized = raw.trim()
  const expl = normalized.match(/\[EXPLICACION\]\s*([\s\S]*?)(?:\[\/EXPLICACION\]|(?=\[PROPUESTA\]))/i)
  const prop = normalized.match(/\[PROPUESTA\]\s*([\s\S]*?)\[\/PROPUESTA\]/i)
  let explanation = expl?.[1]?.trim() ?? ''
  const proposal = prop?.[1]?.trim() ?? null
  if (!explanation && !proposal) {
    const fallback = extractAiRewriteText(extractMarkdownFromAiResponse(normalized))
    return { explanation: normalized, proposal: fallback || null }
  }
  if (!explanation) explanation = normalized.replace(/\[PROPUESTA\][\s\S]*\[\/PROPUESTA\]/gi, '').trim()
  return { explanation, proposal }
}

export function countLines(s: string): number {
  const t = s.trim()
  if (!t) return 0
  return t.split(/\r?\n/).length
}
