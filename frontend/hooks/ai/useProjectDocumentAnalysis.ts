'use client'

import { useCallback, useState } from 'react'

import { buildDocumentSliceForAnalysis, serializeDocumentSliceForPrompt } from '@/lib/editor/buildDocumentAnalysisPayload'
import { buildDocumentAnalysisPrompt } from '@/lib/editor/documentAnalysisPrompt'
import type { DocumentAnalysisOptionId, DocumentAnalysisResult } from '@/lib/editor/documentAnalysisTypes'
import { parseDocumentAnalysisResponse } from '@/lib/editor/parseDocumentAnalysisResponse'
import { ApiError } from '@/lib/pbmApi'
import type { ProjectSection } from '@/lib/projectTypes'

import { useAIChatStreaming } from '@/hooks/ai/useAIChatStreaming'

export type DocumentAnalysisPanelMode = 'awaiting-confirmation' | 'processing' | 'results'

export type UseProjectDocumentAnalysisOptions = {
  projectId?: string
  sections: ProjectSection[]
  activeSectionId: string | null
}

export function useProjectDocumentAnalysis({
  projectId,
  sections,
  activeSectionId,
}: UseProjectDocumentAnalysisOptions) {
  const { streamMessage } = useAIChatStreaming()

  const [mode, setMode] = useState<DocumentAnalysisPanelMode>('awaiting-confirmation')
  const [selectedAnalysisType, setSelectedAnalysisType] =
    useState<DocumentAnalysisOptionId>('general')
  const [analysisScope, setAnalysisScope] = useState<'full-document' | 'active-section'>(
    'full-document'
  )
  const [processingMessage, setProcessingMessage] = useState(
    'Conectando con el asistente de revisión…'
  )
  const [analysisProgress, setAnalysisProgress] = useState(0)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [result, setResult] = useState<DocumentAnalysisResult | null>(null)
  const [resultTab, setResultTab] = useState<'coherence' | 'grammar' | 'style' | 'structure'>(
    'grammar'
  )

  const resetAwaitingClearAll = useCallback(() => {
    setMode('awaiting-confirmation')
    setAnalysisProgress(0)
    setProcessingMessage('Conectando con el asistente de revisión…')
    setAnalysisError(null)
    setResult(null)
  }, [])

  const runAnalysis = useCallback(async () => {
    if (!projectId) {
      setAnalysisError('El proyecto no está listo.')
      return
    }
    if (analysisScope === 'active-section' && !activeSectionId) {
      setAnalysisError('Elige una sección activa desde el índice o el documento antes de usar “solo sección”.')
      return
    }

    const slice = buildDocumentSliceForAnalysis(sections, analysisScope, activeSectionId)
    if (slice.sections.length === 0 || slice.sections.every((s) => !String(s.bodyMarkdown ?? '').trim())) {
      setAnalysisError(
        analysisScope === 'active-section'
          ? 'La sección activa está vacía o no se encontró en el proyecto.'
          : 'No hay contenido de secciones para analizar.'
      )
      return
    }

    setAnalysisError(null)
    setMode('processing')
    setProcessingMessage(
      slice.sliceMode === 'active-section'
        ? 'Modelo revisando gramática coherencia y estilo del apartado seleccionado…'
        : 'Modelo revisando el documento completo por secciones…'
    )
    setAnalysisProgress(8)

    const documentJson = serializeDocumentSliceForPrompt(slice)
    const prompt = buildDocumentAnalysisPrompt(selectedAnalysisType, analysisScope, documentJson)

    try {
      const { response } = await streamMessage(
        {
          projectId,
          prompt,
          maxAttempts: 2,
          timeoutMs: 300_000,
        },
        {
          onDelta: (txt) =>
            setAnalysisProgress((p) => Math.max(p, Math.min(94, Math.floor(14 + txt.length / 90)))),
        }
      )
      const parsed = parseDocumentAnalysisResponse(response)
      setAnalysisProgress(100)
      if (!parsed || parsed.sections.length === 0) {
        setAnalysisError(
          'La respuesta no se reconoció como JSON de análisis. Prueba otro modo o ejecútalo de nuevo.'
        )
        setMode('awaiting-confirmation')
        return
      }

      let nextTab: 'coherence' | 'grammar' | 'style' | 'structure' = 'grammar'
      const totals = parsed.sections.flatMap((s) => s.issues)
      if (totals.some((i) => i.type === 'grammar')) nextTab = 'grammar'
      else if (totals.some((i) => i.type === 'coherence')) nextTab = 'coherence'
      else if (totals.some((i) => i.type === 'style')) nextTab = 'style'
      else nextTab = 'structure'
      setResult(parsed)
      setResultTab(nextTab)
      setMode('results')
    } catch (e) {
      const msg =
        e instanceof ApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : 'No se pudo completar el análisis.'
      setAnalysisError(msg)
      setMode('awaiting-confirmation')
      setProcessingMessage('Falló la solicitud.')
    }
  }, [
    projectId,
    analysisScope,
    activeSectionId,
    sections,
    selectedAnalysisType,
    streamMessage,
  ])

  return {
    mode,
    selectedAnalysisType,
    setSelectedAnalysisType,
    analysisScope,
    setAnalysisScope,
    processingMessage,
    analysisProgress,
    analysisError,
    result,
    resultTab,
    setResultTab,
    runAnalysis,
    resetAwaitingClearAll,
  }
}
