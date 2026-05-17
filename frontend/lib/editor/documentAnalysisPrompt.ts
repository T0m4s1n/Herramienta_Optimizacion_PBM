import type { DocumentAnalysisOptionId } from '@/lib/editor/documentAnalysisTypes'

export function buildDocumentAnalysisPrompt(
  analysisType: DocumentAnalysisOptionId,
  scope: 'full-document' | 'active-section',
  documentJson: string
): string {
  const schema = `Responde ÚNICAMENTE con un JSON válido usando exactamente esta estructura (sin texto antes ni después ni bloques markdown):\n{\n  "sections": [\n    {\n      "sectionId": string,\n      "sectionTitle": string,\n      "issues": [\n        {\n          "type": "coherence"|"grammar"|"style"|"structure",\n          "severity": "error"|"warning"|"suggestion",\n          "description": string,\n          "originalText": string | null,\n          "suggestedText": string | null\n        }\n      ],\n      "score": number\n    }\n  ],\n  "globalSummary": string,\n  "overallScore": number,\n  "documentReadiness": "draft"|"incomplete"|"complete",\n  "documentReadinessSummary": string\n}`
  const scopeHint =
    scope === 'active-section'
      ? 'Alcance: solo la sección enviada en el JSON — analizá ese bloque en profundidad (gramática, estilo y encaje típico de un trabajo académico).'
      : 'Alcance: todas las secciones del JSON — revisá coherencia global, transiciones, repeticiones y equilibrio por apartados.'

  const typeHint: Record<DocumentAnalysisOptionId, string> = {
    general: 'Enfocate en claridad argumental, mensaje central y orden de ideas. Issues en las cuatro categorías según aplique.',
    grammar: 'Priorizá type grammar (ortografía, concordancia, tiempos, puntuación). Agregá style solo si el error es muy estilístico.',
    'section-improve': `Devolvé observations por cada sección con type style o structure muy concretos.${scope === 'full-document' ? ' Compará proporciones relativas entre secciones cuando sume.' : ''}`,
    'executive-summary': 'Orientá los issues principalmente al type coherence en la síntesis; score alto si el trabajo es comunicable.',
    full: `Análisis exhaustivo:${scope === 'full-document' ? ' coherencia global, repetición entre secciones, índices y señales de borrador;' : ''} gramática, estilo formal académico y estructura interna.`,
  }

  const rules = `Reglas:
- Basate solo en el JSON del documento; no inventes citas ni datos que no figuren ahí.
- originalText debe ser el fragmento exacto del contenido cuando el hallazgo es localizable en el texto; si no, null.
- suggestedText debe ser reemplazo o redacción concreta, no vaguedades tipo "corregí la redacción".
- documentReadiness: draft si faltan secciones clave o hay muchísimas partes sin desarrollo/incompletas según evidencia textual; incomplete si es trabajable pero faltan secciones, conclusiones incompletas, listas incompletas, placeholders tipo "todo", muy pocas palabras donde se espera desarrollo; complete si todas las piezas están cubiertas con desarrollo suficiente para revisión editorial final (salvo mejoras opcionales).
- documentReadinessSummary: dos or menos frases sobre por qué asignás ese nivel.
- overallScore debe ser coherente con la gravedad media de los hallazgos (issues).
- Idioma de las descripciones: el mismo predominante que el texto del usuario.

${schema}`

  return [
    'Eres quien revisa documentación académica (tesis informes trabajo final) antes de tutoría editorial.',
    `Tipo de revisión solicitada: "${analysisType}". ${typeHint[analysisType]}`,
    scopeHint,
    'Documento fuente único:',
    documentJson,
    rules,
  ].join('\n\n')
}
