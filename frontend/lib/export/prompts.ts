import { combineSectionsToMarkdown } from '@/lib/editor-v2/sectionMarkdown'
import type { ProjectSection } from '@/lib/projectTypes'

/** System prompt aligned with Django / OpenAI-compatible chat completions. */
export function docLayoutFormatterSystemPrompt(): string {
  return `You are a document formatter. The user will give you the content of a document as Markdown (sections titled with ## headings and bodies).

Return ONLY a valid JSON object (no markdown fences, no explanation) with exactly this shape:
{
  "header": { "left": string, "center": string, "right": string },
  "footer": { "left": string, "center": string, "right": string },
  "sections": [
    {
      "title": string,
      "level": 1 | 2 | 3,
      "paragraphs": [
        {
          "type": "paragraph" | "bullet" | "numbered" | "table",
          "text"?: string,
          "bold"?: boolean,
          "italic"?: boolean,
          "rows"?: string[][]   // only for type "table", non-empty rectangular grid
        }
      ]
    }
  ]
}

Rules:
- Use each ## section title from the Markdown as a section heading. Choose level (1–3): main chapters = 1, subsections = 2, finer = 3.
- Split body text into logical paragraphs / lists / simple tables Claude infers from the Markdown.
- For tables, populate rows[][] with plain cell strings only.
- Infer header/footer strings from the supplied project title and document context. Put the document or project title in header left when appropriate. Footer right SHOULD include "{{page}}" as the page-number placeholder unless the footer would be purely decorative.
- Do not invent URLs or authors not implied by the Markdown.
`
}

export function formatUserDocumentMessage(input: {
  projectName: string
  sections: ProjectSection[]
  hasRichPmSnapshot: boolean
}): string {
  const md = combineSectionsToMarkdown(input.sections)
  const lines = [
    `Project / document title: ${input.projectName.trim() || 'Untitled'}`,
    input.hasRichPmSnapshot
      ? 'Note: This project may also hold a richer ProseMirror snapshot in storage; treat the Markdown below as the authoritative section content for structuring this export.'
      : null,
    '',
    md,
  ].filter(Boolean) as string[]
  return lines.join('\n')
}
