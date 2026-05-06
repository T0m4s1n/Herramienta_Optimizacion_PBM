import type { DocumentAnalysisOptionId } from '@/lib/editor/documentAnalysisTypes'

export function buildDocumentAnalysisPrompt(
  analysisType: DocumentAnalysisOptionId,
  scope: 'full-document' | 'active-section',
  documentJson: string
): string {
  const schema = `Responde ÚNICAMENTE con un JSON válido (sin texto fuera del JSON ni bloques markdown) usando exactamente esta estructura:
{
  "sections": [
    {
      "sectionId": string,
      "sectionTitle": string,
      "issues": [
        {
          "type": "coherence"|"grammar"|"style"|"structure",
          "severity": "error"|"warning"|"suggestion",
          "description": string,
          "originalText": string | null,
          "suggestedText": string | null
        }
      ],
      "score": number
    }
  ],
  "globalSummary": string,
  "overallScore": number
}`
  const rules = `Reglas:
- Solo problemas reales; nada genérico.
- originalText debe ser el fragmento exacto tomado del documento (si aplica).
- suggestedText debe ser texto de reemplazo concreto, no instrucciones.
- Igual idioma que el documento.

${schema}`

  return [
    'Eres un asistente de análisis de documentos profesionales.',
    `Trigger: manual-cmd-shift-a. Alcance solicitado por el usuario: ${scope}.`,
    `Tipo de análisis: ${analysisType}.`,
    'Usa este documento como única fuente de verdad (JSON siguiente):',
    documentJson,
    rules,
  ].join('\n\n')
}
