'use client'

import { motion } from 'framer-motion'
import { Loader2, Sparkles, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import type {
  DocumentAnalysisOptionId,
  DocumentAnalysisResult,
  DocumentReadinessLevel,
} from '@/lib/editor/documentAnalysisTypes'
import type { SectionContentStat } from '@/lib/editor/documentSectionReadiness'

export type {
  DocumentAnalysisIssue,
  DocumentAnalysisIssueType,
  DocumentAnalysisOptionId,
  DocumentAnalysisResult,
  DocumentAnalysisSectionResult,
  DocumentAnalysisSeverity,
} from '@/lib/editor/documentAnalysisTypes'

export { buildDocumentAnalysisPrompt } from '@/lib/editor/documentAnalysisPrompt'

const ANALYSIS_OPTIONS: Array<{ id: DocumentAnalysisOptionId; label: string; description: string }> = [
  { id: 'general', label: 'Revisión general', description: 'Coherencia, estructura y tono' },
  { id: 'grammar', label: 'Ortografía y gramática', description: 'Errores y correcciones puntuales' },
  {
    id: 'section-improve',
    label: 'Mejoras por sección',
    description: 'Sugerencias concretas por apartado',
  },
  {
    id: 'executive-summary',
    label: 'Resumen ejecutivo',
    description: 'Síntesis del documento',
  },
  { id: 'full', label: 'Análisis completo', description: 'Incluye todo lo anterior' },
]

type PanelMode = 'awaiting-confirmation' | 'processing' | 'results'

type Props = {
  layout?: 'modal' | 'sidebar'
  open: boolean
  mode: PanelMode
  selectedAnalysisType: DocumentAnalysisOptionId
  onAnalysisTypeChange: (id: DocumentAnalysisOptionId) => void
  analysisScope: 'full-document' | 'active-section'
  onAnalysisScopeChange: (scope: 'full-document' | 'active-section') => void
  sectionLabels: Array<{ id: string; title: string }>
  selectedSectionId: string | null
  silentSaveAck: boolean
  /** Si viene definido, deshabilita “Ejecutar” cuando es false (p. ej. guardando en segundo plano). */
  canRunAnalysis?: boolean
  /** En sidebar suele omitirse el aviso modal de autosave ficticio */
  showAutosaveBadge?: boolean
  processingMessage: string
  analysisProgress: number
  analysisError: string | null
  result: DocumentAnalysisResult | null
  resultTab: 'coherence' | 'grammar' | 'style' | 'structure'
  onResultTabChange: (tab: 'coherence' | 'grammar' | 'style' | 'structure') => void
  onClose: () => void
  onCancel: () => void
  onRun: () => void
  onViewInDocument: (sectionId: string) => void
  /** Navegar al índice / secciones para aplicar a mano (las sugerencias no se insertan automáticamente). */
  onNavigateSections?: () => void
  /** Heurísticas locales según texto guardado por sección (instantáneas). */
  sectionContentStats?: SectionContentStat[]
  localReadiness?: { level: DocumentReadinessLevel; summary: string } | null
}

export function DocumentAnalysisPanel(props: Props) {
  const {
    layout = 'modal',
    open,
    mode,
    selectedAnalysisType,
    onAnalysisTypeChange,
    analysisScope,
    onAnalysisScopeChange,
    sectionLabels,
    selectedSectionId,
    silentSaveAck,
    canRunAnalysis,
    showAutosaveBadge = true,
    processingMessage,
    analysisProgress,
    analysisError,
    result,
    resultTab,
    onResultTabChange,
    onClose,
    onCancel,
    onRun,
    onViewInDocument,
    onNavigateSections,
    sectionContentStats = [],
    localReadiness = null,
  } = props

  // The error message invites a retry, so it must not block the run button.
  const runBlocked = typeof canRunAnalysis === 'boolean' ? !canRunAnalysis : !silentSaveAck


  if (!open) return null

  const isSidebar = layout === 'sidebar'

  const resultTabs = [
    { id: 'coherence' as const, label: 'Coherencia' },
    { id: 'grammar' as const, label: 'Gramática' },
    { id: 'style' as const, label: 'Mejoras' },
    { id: 'structure' as const, label: 'Estructura' },
  ]

  const readinessChipClass = (level: DocumentReadinessLevel) =>
    ({
      draft: 'border-amber-200 bg-amber-50 text-amber-950',
      incomplete: 'border-sky-200 bg-sky-50 text-sky-950',
      complete: 'border-blue-200 bg-blue-50 text-blue-950',
    })[level]

  const readinessLabel = (level: DocumentReadinessLevel) =>
    ({
      draft: 'Borrador',
      incomplete: 'Incompleto',
      complete: 'Completo para revisión',
    })[level]

  const filteredIssues = (sid: string) => {
    if (!result) return []
    const sec = result.sections.find((s) => s.sectionId === sid)
    if (!sec) return []
    return sec.issues.filter((i) => i.type === resultTab)
  }

  const hasAnyIssueTab = !!result?.sections.some((s) => s.issues.some((i) => i.type === resultTab))

  const stateWord = (s: SectionContentStat['state']) =>
    ({ empty: 'vacía', stub: 'muy corta', ok: '~ok' })[s]

  return (
    <div
      className={
        isSidebar
          ? 'flex h-full min-h-0 w-full flex-col overflow-hidden'
          : 'pointer-events-none fixed inset-0 z-[130] flex justify-end sm:justify-center sm:p-6'
      }
    >
      <motion.div
        role={isSidebar ? 'region' : 'dialog'}
        aria-modal={isSidebar ? undefined : 'false'}
        aria-labelledby="doc-analysis-heading"
        className={cn(
          'flex flex-col overflow-hidden',
          isSidebar
            ? 'h-full min-h-0 flex-1 rounded-2xl border border-transparent bg-transparent shadow-none'
            : cn(
                'pointer-events-auto mt-[5.25rem] max-h-[min(640px,calc(100vh-8rem))] w-full max-w-lg rounded-t-2xl border border-[#E2E8F0]',
                'bg-white/96 shadow-[0_28px_80px_-36px_rgba(15,23,42,0.55)] backdrop-blur-md sm:mt-24 sm:rounded-2xl'
              )
        )}
        {...(isSidebar
          ? {
              initial: { opacity: 0, y: 10 },
              animate: { opacity: 1, y: 0 },
              transition: { duration: 0.3, delay: 0.05, ease: [0.4, 0, 0.2, 1] as const },
            }
          : {})}
        onMouseDown={isSidebar ? undefined : (e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[#EEF2F7] bg-gradient-to-br from-[#FAFBFF] to-white px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F1FC] text-blue-700">
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
            </span>
            <div className="min-w-0">
              <p id="doc-analysis-heading" className="truncate text-sm font-bold text-[#0F172A]">
                {mode === 'processing'
                  ? 'Analizando documento…'
                  : mode === 'results'
                    ? 'Resultados del análisis'
                    : 'Análisis de documento'}
              </p>
              {mode !== 'processing' && mode !== 'results' && !isSidebar && (
                <p className="text-[11px] text-[#64748B]">Atajo ⌘⇧A / Ctrl+Shift+A · sin ejecutar hasta confirmar.</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-[#64748B] hover:bg-[#F1F5F9]"
            aria-label="Cerrar panel de análisis"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {mode === 'processing' && (
            <div className="space-y-4 px-1">
              <div className="h-2.5 overflow-hidden rounded-full bg-[#EEF2F7]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-blue-600 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, Math.max(6, analysisProgress))}%` }}
                />
              </div>
              <p className="text-xs leading-relaxed text-[#475569]">{processingMessage}</p>
              <p className="text-[11px] text-[#94A3B8]">
                Puedes seguir editando o cerrar este panel: el trabajo continúa en segundo plano.
              </p>
            </div>
          )}

          {mode !== 'processing' && analysisError && mode !== 'results' && (
            <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {analysisError}
            </p>
          )}

          {mode === 'awaiting-confirmation' && (
            <div className="space-y-4">
              {localReadiness && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Estado (contenido local)
                    </p>
                    <span
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[11px] font-bold',
                        readinessChipClass(localReadiness.level)
                      )}
                    >
                      {readinessLabel(localReadiness.level)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[#475569]">{localReadiness.summary}</p>
                </div>
              )}

              {sectionContentStats.length > 0 && (
                <details className="rounded-xl border border-[#EEF2F7] bg-white px-3 py-2">
                  <summary className="cursor-pointer text-xs font-semibold text-[#0F172A]">
                    Alcance seleccionado: {sectionContentStats.length} apartado(s) ·{' '}
                    {sectionContentStats.reduce((n, x) => n + x.wordCount, 0)} palabras aprox.
                  </summary>
                  <ul className="mt-2 max-h-[min(240px,40vh)] space-y-1 overflow-y-auto text-[11px] text-[#475569]">
                    {sectionContentStats.map((s) => (
                      <li key={s.sectionId} className="flex justify-between gap-2 border-b border-[#F1F5F9] pb-1 last:border-0">
                        <span className="min-w-0 truncate font-medium text-[#0F172A]">{s.title}</span>
                        <span className="shrink-0 text-[#64748B]">
                          {s.wordCount} pal. · {stateWord(s.state)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {showAutosaveBadge && (
                <p
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold',
                    silentSaveAck
                      ? 'border-blue-200 bg-blue-50 text-blue-900'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  )}
                >
                  {silentSaveAck ? (
                    <>
                      <span aria-hidden>✓</span> Documento guardado
                    </>
                  ) : (
                    <>Pendiente de guardado silencioso…</>
                  )}
                </p>
              )}

              <div>
                <p className="mb-2 text-xs font-semibold text-[#0F172A]">¿Qué tipo de análisis ejecutar?</p>
                <ul className="space-y-1.5">
                  {ANALYSIS_OPTIONS.map((opt) => (
                    <li key={opt.id}>
                      <label className="flex cursor-pointer gap-2 rounded-xl border border-transparent px-2 py-1.5 hover:border-[#E2E8F0] hover:bg-[#F8FAFC]">
                        <input
                          type="radio"
                          name="analysis-type"
                          className="mt-0.5"
                          checked={selectedAnalysisType === opt.id}
                          onChange={() => onAnalysisTypeChange(opt.id)}
                        />
                        <span className="min-w-0 text-xs leading-snug">
                          <span className="font-semibold text-[#0F172A]">{opt.label}</span>
                          <span className="block text-[11px] text-[#64748B]">{opt.description}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold text-[#0F172A]">Alcance</p>
                <select
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-primary"
                  value={analysisScope}
                  onChange={(e) =>
                    onAnalysisScopeChange(e.target.value as 'full-document' | 'active-section')
                  }
                >
                  <option value="full-document">Documento completo</option>
                  <option value="active-section">
                    Solo sección activa
                    {selectedSectionId &&
                      sectionLabels.find((s) => s.id === selectedSectionId)?.title &&
                      ` — ${sectionLabels.find((s) => s.id === selectedSectionId)?.title ?? ''}`}
                  </option>
                </select>
              </div>
            </div>
          )}

          {mode === 'results' && result && (
            <div className="space-y-4">
              {analysisError && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  {analysisError}
                </p>
              )}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFBFF] px-3 py-2">
                <p className="text-[11px] leading-relaxed text-[#475569]">
                  <strong className="text-[#0F172A]">Puntuación global:</strong> {result.overallScore.toFixed(0)}{' '}
                  ·{' '}
                  <span>{result.globalSummary}</span>
                </p>
                {(result.documentReadiness || result.documentReadinessSummary) && (
                  <div className="mt-2 flex flex-wrap items-start gap-2">
                    {result.documentReadiness && (
                      <span
                        className={cn(
                          'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold',
                          readinessChipClass(result.documentReadiness)
                        )}
                      >
                        IA · {readinessLabel(result.documentReadiness)}
                      </span>
                    )}
                    {result.documentReadinessSummary && (
                      <p className="min-w-0 flex-1 text-[11px] leading-snug text-[#475569]">
                        {result.documentReadinessSummary}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 border-b border-[#EEF2F7] pb-2">
                {resultTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onResultTabChange(t.id)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors',
                      resultTab === t.id
                        ? 'bg-[#E8F1FC] text-blue-900'
                        : 'text-[#64748B] hover:bg-[#F1F5F9]'
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {!hasAnyIssueTab ? (
                <p className="rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] px-3 py-4 text-[11px] leading-relaxed text-[#64748B]">
                  En esta vista no hay hallazgos con la categoría <strong>{resultTabs.find((t) => t.id === resultTab)?.label ?? resultTab}</strong>.
                  Prueba otra pestaña o un tipo de revisión diferente antes de ejecutar de nuevo.
                </p>
              ) : (
                <ul className="space-y-3">
                  {result.sections.map((sec) =>
                    filteredIssues(sec.sectionId).length === 0 ? null : (
                      <li key={sec.sectionId} className="rounded-xl border border-[#EEF2F7] bg-[#FAFBFF] px-3 py-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#94A3B8]">
                          {sec.sectionTitle}
                          <span className="ml-2 font-normal normal-case tracking-normal text-[#94A3B8]">
                            · nota apartado {Math.round(sec.score)}
                          </span>
                        </p>
                        <ul className="mt-2 space-y-2">
                          {filteredIssues(sec.sectionId).map((issue, idx) => (
                            <li key={`${issue.description}-${idx}`} className="text-xs leading-relaxed">
                              <p className="font-semibold text-[#0F172A]">
                                <span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-[#94A3B8]">
                                  {issue.severity}
                                </span>
                                {issue.description}
                              </p>
                              {(issue.originalText || issue.suggestedText) && (
                                <p className="mt-1 text-[11px] text-[#475569]">
                                  {issue.originalText && (
                                    <span className="block">
                                      <span className="font-semibold">Original:</span> {issue.originalText}
                                    </span>
                                  )}
                                  {issue.suggestedText && (
                                    <span className="block">
                                      <span className="font-semibold">Sugerido:</span> {issue.suggestedText}
                                    </span>
                                  )}
                                </p>
                              )}
                              <button
                                type="button"
                                className="mt-1 text-[11px] font-semibold text-primary underline"
                                onClick={() => onViewInDocument(sec.sectionId)}
                              >
                                Ver en documento →
                              </button>
                            </li>
                          ))}
                        </ul>
                      </li>
                    )
                  )}
                </ul>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onNavigateSections}
                  disabled={!onNavigateSections}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-[11px] font-bold text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-35"
                >
                  Abrir índice de secciones
                </button>
              </div>
            </div>
          )}
        </div>

        {mode !== 'processing' && mode !== 'results' && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[#EEF2F7] px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={runBlocked}
              onClick={onRun}
              className="inline-flex items-center gap-2 rounded-xl bg-[#185ABD] px-4 py-2 text-xs font-bold text-white hover:brightness-105 disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ejecutar análisis
            </button>
          </div>
        )}
        {mode === 'processing' && (
          <div className="flex shrink-0 items-center gap-2 border-t border-[#EEF2F7] px-4 py-2.5 text-[11px] text-[#64748B] sm:px-5">
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden />
            Segundo plano…
          </div>
        )}
        {mode === 'results' && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-[#EEF2F7] px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              Cerrar
            </button>
          </div>
        )}
      </motion.div>
    </div>
  )
}
