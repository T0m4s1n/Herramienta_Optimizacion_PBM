import type { DocumentReadinessLevel } from '@/lib/editor/documentAnalysisTypes'
import type { ProjectSection } from '@/lib/projectTypes'

export type SectionContentStat = {
  sectionId: string
  title: string
  wordCount: number
  chars: number
  state: 'empty' | 'stub' | 'ok'
}

function stripMarkdownish(markdownBody: string): string {
  return markdownBody
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`\n]*)`/g, ' $1 ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/[#*_>|]+/g, ' ')
}

/** Conteo aproximado de palabras (ignora marcado habitual de Markdown). */
export function countWordsApprox(markdownBody: string): number {
  const stripped = markdownBody.replace(/\s+/g, ' ').trim()
  if (!stripped) return 0
  const lite = stripMarkdownish(stripped).replace(/\s+/g, ' ').trim()
  if (!lite) return 0
  return lite.split(/\s+/).filter(Boolean).length
}

export function classifySectionWords(wordCount: number): SectionContentStat['state'] {
  if (wordCount === 0) return 'empty'
  if (wordCount < 25) return 'stub'
  return 'ok'
}

/**
 * Vista local del documento antes del análisis con IA — sin llamadas de red.
 */
export function computeSectionContentStats(sections: ProjectSection[]): SectionContentStat[] {
  return sections.map((s) => {
    const wc = countWordsApprox(s.body ?? '')
    return {
      sectionId: s.id,
      title: (s.title ?? '').trim() || 'Sin título',
      wordCount: wc,
      chars: (s.body ?? '').trim().length,
      state: classifySectionWords(wc),
    }
  })
}

export function estimateDocumentReadinessFromStats(stats: SectionContentStat[]): {
  level: DocumentReadinessLevel
  summary: string
} {
  if (stats.length === 0) {
    return { level: 'draft', summary: 'No hay secciones en el documento.' }
  }
  const empty = stats.filter((s) => s.state === 'empty').length
  const stub = stats.filter((s) => s.state === 'stub').length
  const ok = stats.filter((s) => s.state === 'ok').length
  const totalWords = stats.reduce((a, s) => a + s.wordCount, 0)

  if (empty === stats.length || totalWords < 40) {
    return {
      level: 'draft',
      summary: `${empty}/${stats.length} secciones vacías · ~${totalWords} palabras. Redactá contenido antes de considerar la entrega.`,
    }
  }
  if (empty > 0 || stub >= Math.ceil(stats.length * 0.4) || totalWords < 200) {
    return {
      level: 'incomplete',
      summary: `${empty} vacías · ${stub} muy breves · ~${totalWords} palabras. Faltan partes claras para un documento entregable.`,
    }
  }
  if (stub > 0 || empty > 0) {
    return {
      level: 'incomplete',
      summary: `${ok}/${stats.length} secciones con buen desarrollo · ${stub} muy breves. Revisión fina antes de dar por cerrado.`,
    }
  }
  return {
    level: 'complete',
    summary: `Todas las secciones tienen desarrollo (~${totalWords} palabras en total). Revisión final y coherencia con las consignas.`,
  }
}
