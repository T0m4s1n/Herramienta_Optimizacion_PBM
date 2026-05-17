import { NextResponse, type NextRequest } from 'next/server'

import { isSubstantivePmJson } from '@/lib/editor-v2/documentContent'
import { aiChatCompletion, readAiConfigFromEnv } from '@/lib/export/aiChatCompletion'
import { buildDocxFromLayout, parseDocLayoutJson } from '@/lib/export/buildDocxFromLayout'
import { extractJSONObjectFromModelText } from '@/lib/export/extractLayoutJson'
import { docLayoutFormatterSystemPrompt, formatUserDocumentMessage } from '@/lib/export/prompts'
import { getPbmApiBaseUrl } from '@/lib/pbmApi'
import type { Project, ProjectSection } from '@/lib/projectTypes'

/** `docx` + `Buffer` — Node runtime only (Edge would fail packing). */
export const runtime = 'nodejs'

async function fetchProjectAuthorized(id: string, authorization: string | null): Promise<Project | null> {
  if (!authorization?.toLowerCase().startsWith('bearer ')) return null
  const base = getPbmApiBaseUrl()
  const res = await fetch(`${base}/api/projects/${encodeURIComponent(id)}`, {
    headers: {
      Accept: 'application/json',
      Authorization: authorization,
    },
    cache: 'no-store',
  })
  if (!res.ok) return null
  const data = (await res.json()) as { project?: Project }
  const p = data.project
  if (!p?.id || String(p.id) !== id || !Array.isArray(p.sections)) return null
  return p
}

function sanitizeDownloadFilename(name: string): string {
  const trimmed = name.replace(/[\r\n/\\:*?"<>|]+/g, '_').trim().slice(0, 160)
  return trimmed.length ? `${trimmed}.docx` : 'documento.docx'
}

/** AI-assisted .docx export: model proposes layout JSON; builder renders OOXML. */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  if (!id) return NextResponse.json({ error: { code: 'BAD_REQUEST', message: 'Missing project id' } }, { status: 400 })

  const authHeader = req.headers.get('authorization')
  const project = await fetchProjectAuthorized(id, authHeader)
  if (!project) {
    return NextResponse.json({ error: { code: 'UNAUTHORIZED', message: 'Invalid session or project not found' } }, { status: 401 })
  }

  const ai = readAiConfigFromEnv()
  if (!ai) {
    return NextResponse.json(
      {
        error: {
          code: 'AI_ENV_MISSING',
          message:
            'Server missing AI_API_KEY / AI_API_URL / AI_MODEL_NAME. Set these in frontend .env.local for Next.js Route Handlers (mirror backend AI env).',
        },
      },
      { status: 503 }
    )
  }

  const sections = (project.sections ?? []) as ProjectSection[]
  const hasPm = isSubstantivePmJson(project.editorDocumentPm)
  const userMsg = formatUserDocumentMessage({
    projectName: project.name,
    sections,
    hasRichPmSnapshot: hasPm,
  })

  const userPayload = hasPm
    ? `${userMsg}\n\n[Metadata] A rich ProseMirror JSON snapshot may exist server-side; still treat the Markdown above as authoritative text. Infer tables/lists where obvious from prose.]\n`
    : userMsg

  let rawModel: string
  try {
    rawModel = await aiChatCompletion(docLayoutFormatterSystemPrompt(), userPayload, ai)
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'AI call failed'
    return NextResponse.json({ error: { code: 'AI_PROVIDER_ERROR', message: msg } }, { status: 502 })
  }

  let layoutRaw: unknown
  try {
    layoutRaw = extractJSONObjectFromModelText(rawModel)
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'DOCX_LAYOUT_PARSE',
          message: 'Model did not return parseable JSON.',
          rawSnippet: rawModel.slice(0, 500),
        },
      },
      { status: 422 }
    )
  }

  let buffer: Buffer
  try {
    const layout = parseDocLayoutJson(layoutRaw, project.name || 'documento')
    buffer = await buildDocxFromLayout(layout)
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'DOCX generation failed'
    return NextResponse.json({ error: { code: 'DOCX_BUILD_FAILED', message: msg } }, { status: 500 })
  }

  const filename = sanitizeDownloadFilename(project.name || id)

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}
