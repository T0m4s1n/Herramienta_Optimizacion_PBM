export type DocumentAnalysisOptionId =
  | 'general'
  | 'grammar'
  | 'section-improve'
  | 'executive-summary'
  | 'full'

export type DocumentAnalysisIssueType = 'coherence' | 'grammar' | 'style' | 'structure'

export type DocumentAnalysisSeverity = 'error' | 'warning' | 'suggestion'

export type DocumentAnalysisIssue = {
  type: DocumentAnalysisIssueType
  severity: DocumentAnalysisSeverity
  description: string
  originalText: string | null
  suggestedText: string | null
}

export type DocumentAnalysisSectionResult = {
  sectionId: string
  sectionTitle: string
  issues: DocumentAnalysisIssue[]
  score: number
}

export type DocumentAnalysisResult = {
  sections: DocumentAnalysisSectionResult[]
  globalSummary: string
  overallScore: number
}
