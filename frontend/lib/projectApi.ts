import { ApiError, type ApiErrorCode, getPbmApiBaseUrl, getStoredToken, pbmFetch } from '@/lib/pbmApi'

export type ProjectRequirementsPayload = {
  contexto: string
  historias: string
  documentos: string
  ideas: string
  objetivo: string
  audiencia: string
  tono: string
}

export type RequirementAttachment = {
  id: string
  filename: string
  mimeType: string
  sizeBytes: number
  url: string
  uploadedAt: string
}

export type ProjectRequirements = ProjectRequirementsPayload & {
  projectId: string
  attachments: RequirementAttachment[]
  updatedAt: string
}

export type RequirementsAutofillPayload = {
  attachmentIds: string[]
  mergeMode?: 'suggest' | 'overwrite_empty' | 'overwrite_all'
}

export type RequirementsStatus = {
  hasRequirements: boolean
  missingFields: string[]
}

export type PrepareJob = {
  id: string
  projectId: string
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  phase: 'receive' | 'docs' | 'sections' | 'thinking' | 'draft'
  progress: number
  message: string
  startedAt: string | null
  updatedAt: string
  finishedAt: string | null
  errorCode: string | null
  reasoningText?: string
}

export type AiMessageResponse = {
  id: string
  projectId: string
  role: 'user' | 'assistant' | 'system'
  prompt: string
  response: string
  scope: {
    mode: 'document' | 'selection'
    selectedText?: string | null
  }
  status: 'queued' | 'running' | 'done' | 'failed'
  createdAt: string
  updatedAt: string
  errorCode: string | null
}

export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh'

type ReasoningPayload = {
  effort?: ReasoningEffort
}

/** Botones rápidos de la barra de selección en el editor (POST …/ai/document-selection). */
export const DOCUMENT_SELECTION_QUICK_ACTIONS = ['improve', 'shorten', 'expand', 'proofread', 'translate'] as const

export type DocumentSelectionQuickAction = (typeof DOCUMENT_SELECTION_QUICK_ACTIONS)[number]

export type DocumentSelectionAssistAction = DocumentSelectionQuickAction | 'custom'

export type DocumentSelectionAssistContext = {
  sectionTitle: string
  /** Fragmento de markdown/HTML antes de la selección (recorte). */
  before: string
  /** Fragmento después de la selección. */
  after: string
  documentName: string
  paperSize?: string
  /** Idioma objetivo cuando action === 'translate'. */
  targetLanguage?: string
}

export type DocumentSelectionAssistRequest = {
  projectId: string
  sectionId: string
  blockIndex: number
  selectedText: string
  action: DocumentSelectionAssistAction
  /** Obligatorio cuando `action === 'custom'`. */
  customInstruction?: string
  context: DocumentSelectionAssistContext
  timeoutMs?: number
  /**
   * Selecciona el engine de IA:
   * - `'replace'` (default): chat completion, sigue instrucciones tipo "mejora esto".
   * - `'insert'`: FIM (Fill In the Middle), ~30–50% más rápido al primer token. Apto para
   *   completar texto en un cursor (Ctrl+K sin selección), no para transformar selección existente.
   */
  mode?: 'insert' | 'replace'
}

export type DocumentSelectionAssistResult = {
  replacementText: string
  message?: AiMessageResponse
}

/** True si el servidor aún no expone `POST …/ai/document-selection` (el front usa fallback a `ai/messages`). */
export function isDocumentSelectionAssistEndpointMissing(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return error.status === 404 || error.status === 405 || error.status === 501
}

export async function getProjectRequirements(projectId: string): Promise<ProjectRequirements | null> {
  // Evita 404 innecesarios cuando aún no existe registro de requisitos.
  try {
    const status = await pbmFetch<RequirementsStatus>(
      `/api/projects/${encodeURIComponent(projectId)}/requirements/status`
    )
    if (!status.hasRequirements) return null
  } catch {
    // Si falla este pre-check, continuamos con el GET tradicional como fallback.
  }
  try {
    const data = await pbmFetch<{ requirements: ProjectRequirements }>(
      `/api/projects/${encodeURIComponent(projectId)}/requirements`
    )
    return data.requirements ?? null
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.code === 'REQUIREMENTS_NOT_FOUND' || error.code === 'NOT_FOUND' || error.status === 404)
    ) {
      return null
    }
    throw error
  }
}

export async function putProjectRequirements(projectId: string, payload: ProjectRequirementsPayload) {
  const data = await pbmFetch<{ requirements: ProjectRequirements }>(
    `/api/projects/${encodeURIComponent(projectId)}/requirements`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  )
  return data.requirements
}

export type CoverSuggestResponse = {
  thesisCover: Record<string, unknown>
  coverBody: string
  layoutId: string
}

export async function suggestProjectCover(projectId: string): Promise<CoverSuggestResponse> {
  return pbmFetch<CoverSuggestResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/cover/suggest`,
    { method: 'POST', body: JSON.stringify({}) }
  )
}

export async function getProjectRequirementsStatus(projectId: string) {
  try {
    return await pbmFetch<RequirementsStatus>(
      `/api/projects/${encodeURIComponent(projectId)}/requirements/status`
    )
  } catch (error) {
    if (error instanceof ApiError && (error.code === 'NOT_FOUND' || error.status === 404)) {
      return { hasRequirements: false, missingFields: [] }
    }
    throw error
  }
}

export async function uploadRequirementAttachment(projectId: string, file: File) {
  const token = getStoredToken()
  if (!token) {
    throw new ApiError('Debes iniciar sesión para adjuntar archivos.', 'UNAUTHORIZED', 401)
  }
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(
    `${getPbmApiBaseUrl()}/api/projects/${encodeURIComponent(projectId)}/requirements/attachments`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    }
  )
  const text = await res.text()
  let data: { attachment?: RequirementAttachment; error?: { code?: string; message?: string } } = {}
  if (text) {
    try {
      data = JSON.parse(text) as { attachment?: RequirementAttachment; error?: { code?: string; message?: string } }
    } catch {
      data = {}
    }
  }
  if (!res.ok || !data.attachment) {
    const code = (data.error?.code as ApiErrorCode | undefined) ?? 'UNKNOWN'
    throw new ApiError(
      data.error?.message || `Request failed (${res.status})`,
      code,
      res.status
    )
  }
  return data.attachment
}

export async function deleteRequirementAttachment(projectId: string, attachmentId: string) {
  await pbmFetch(`/api/projects/${encodeURIComponent(projectId)}/requirements/attachments/${encodeURIComponent(attachmentId)}`, {
    method: 'DELETE',
  })
}

export async function getRequirementAttachmentContent(
  projectId: string,
  attachmentId: string,
  options?: { mode?: 'preview' | 'full'; maxChars?: number }
) {
  const query = new URLSearchParams()
  if (options?.mode) query.set('mode', options.mode)
  if (options?.maxChars) query.set('maxChars', String(options.maxChars))
  const qs = query.toString()
  try {
    const data = await pbmFetch<{
      attachmentId: string
      mode: 'preview' | 'full'
      content: string
      truncated?: boolean
    }>(
      `/api/projects/${encodeURIComponent(projectId)}/requirements/attachments/${encodeURIComponent(attachmentId)}/content${qs ? `?${qs}` : ''}`
    )
    return data
  } catch {
    return null
  }
}

export async function autofillRequirementsFromAttachments(
  projectId: string,
  payload: RequirementsAutofillPayload
) {
  try {
    const data = await pbmFetch<ProjectRequirementsPayload & { sources?: Array<{ attachmentId: string; confidence?: number }> }>(
      `/api/projects/${encodeURIComponent(projectId)}/requirements/autofill`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    )
    return data
  } catch {
    return null
  }
}

export async function createPrepareJob(
  projectId: string,
  options?: { reasoning?: ReasoningPayload; timeoutMs?: number }
) {
  const payload = options?.reasoning?.effort ? { reasoning: { effort: options.reasoning.effort } } : {}
  const data = await pbmFetch<{ job: PrepareJob }>(`/api/projects/${encodeURIComponent(projectId)}/prepare`, {
    method: 'POST',
    body: JSON.stringify(payload),
    timeoutMs: options?.timeoutMs,
  })
  return data.job
}

export async function getPrepareStatus(projectId: string) {
  const data = await pbmFetch<{ job: PrepareJob }>(`/api/projects/${encodeURIComponent(projectId)}/prepare/status`)
  return data.job
}

export async function cancelPrepareJob(projectId: string): Promise<{ cancelled: boolean }> {
  const data = await pbmFetch<{ ok?: boolean; cancelled?: boolean }>(
    `/api/projects/${encodeURIComponent(projectId)}/prepare/cancel`,
    { method: 'POST', body: '{}' }
  )
  return { cancelled: !!data.cancelled }
}

function buildAiMessagePayload(input: { prompt: string; selectedText?: string }) {
  return {
    prompt: input.prompt,
    scope: input.selectedText?.trim()
      ? { mode: 'selection' as const, selectedText: input.selectedText.trim() }
      : { mode: 'document' as const },
  }
}

/**
 * Asistencia estructurada sobre texto seleccionado en el documento (mejorar, acortar, etc.).
 * Ruta dedicada para que el backend aplique prompts y límites distintos a los del chat genérico.
 */
export async function requestDocumentSelectionAssist(
  input: DocumentSelectionAssistRequest
): Promise<DocumentSelectionAssistResult> {
  if (input.action === 'custom' && !input.customInstruction?.trim()) {
    throw new ApiError('Falta la instrucción para la acción personalizada.', 'INVALID', 400)
  }
  const body: Record<string, unknown> = {
    sectionId: input.sectionId,
    blockIndex: input.blockIndex,
    selectedText: input.selectedText,
    action: input.action,
    context: {
      sectionTitle: input.context.sectionTitle,
      before: input.context.before,
      after: input.context.after,
      documentName: input.context.documentName,
      ...(input.context.paperSize ? { paperSize: input.context.paperSize } : {}),
    },
  }
  if (input.action === 'custom' && input.customInstruction?.trim()) {
    body.customInstruction = input.customInstruction.trim()
  }
  const data = await pbmFetch<{
    replacementText?: string
    proposedText?: string
    output?: string
    message?: AiMessageResponse
  }>(`/api/projects/${encodeURIComponent(input.projectId)}/ai/document-selection`, {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs: input.timeoutMs ?? 120_000,
  })
  const fromFields =
    typeof data.replacementText === 'string' && data.replacementText.trim()
      ? data.replacementText.trim()
      : typeof data.proposedText === 'string' && data.proposedText.trim()
        ? data.proposedText.trim()
        : typeof data.output === 'string' && data.output.trim()
          ? data.output.trim()
          : ''
  const fromMessage = data.message?.response?.trim() ?? ''
  const replacementText = fromFields || fromMessage
  if (!replacementText) {
    throw new ApiError('El backend no devolvió texto para reemplazar la selección.', 'UNKNOWN', 502)
  }
  return { replacementText, message: data.message }
}

export type InlineEditStreamEvent =
  | 'started'
  | 'connecting'
  | 'delta'
  | 'completed'
  | 'failed'

export type InlineEditStreamPayload = {
  action?: DocumentSelectionAssistAction
  delta?: string
  text?: string
  errorCode?: string
  message?: string
  provider?: string
}

/**
 * Endpoint dedicado para edits inline (Mejorar / Acortar / Expandir / Corregir / Traducir / custom).
 *
 * Optimizaciones vs `requestDocumentSelectionAssist`:
 * - SSE: muestra el texto de reemplazo a medida que el modelo lo genera (~1–2s al primer token).
 * - Sin persistencia en DB (zero writes): el backend usa `chat_completion_stream` y no crea AIMessage.
 * - Prompts cortos y específicos por acción → menos tokens de entrada, salida más enfocada.
 * - Contextos `before`/`after` recortados a 240 chars para no saturar el modelo.
 *
 * `handlers.onDelta(text)` recibe el acumulado completo en cada chunk (no solo el delta), para
 * que el caller pueda pintar la previsualización viva sin acumular él mismo.
 */
export async function streamInlineEdit(
  input: DocumentSelectionAssistRequest,
  handlers?: {
    onStarted?: (action: DocumentSelectionAssistAction) => void
    /** Backend confirmó conexión y está esperando al proveedor (útil para feedback fino). */
    onConnecting?: () => void
    onDelta?: (text: string, delta: string) => void
  }
): Promise<{ text: string }> {
  if (input.action === 'custom' && !input.customInstruction?.trim()) {
    throw new ApiError('Falta la instrucción para la acción personalizada.', 'INVALID', 400)
  }
  const token = getStoredToken()
  if (!token) {
    throw new ApiError('Debes iniciar sesión para usar IA.', 'UNAUTHORIZED', 401)
  }
  const body: Record<string, unknown> = {
    selectedText: input.selectedText,
    action: input.action,
    mode: input.mode ?? 'replace',
    context: {
      sectionTitle: input.context.sectionTitle,
      before: input.context.before,
      after: input.context.after,
      documentName: input.context.documentName,
      ...(input.context.paperSize ? { paperSize: input.context.paperSize } : {}),
      ...(input.context.targetLanguage ? { targetLanguage: input.context.targetLanguage } : {}),
    },
  }
  if (input.action === 'custom' && input.customInstruction?.trim()) {
    body.customInstruction = input.customInstruction.trim()
  }

  const controller = new AbortController()
  const timeout = globalThis.setTimeout(
    () => controller.abort('timeout'),
    input.timeoutMs ?? 90_000
  )

  let receivedAny = false
  try {
    const res = await fetch(
      `${getPbmApiBaseUrl()}/api/projects/${encodeURIComponent(input.projectId)}/ai/inline-edit`,
      {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream, application/json;q=0.1, */*;q=0.05',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      }
    )
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      throw new ApiError(
        'Endpoint inline-edit no disponible en este backend.',
        'NOT_FOUND',
        res.status
      )
    }
    if (!res.ok || !res.body) {
      // Si el server respondió con JSON (validation error), intentamos extraerlo.
      let detail = ''
      try {
        const txt = await res.text()
        if (txt) {
          const parsed = JSON.parse(txt) as { error?: { code?: string; message?: string } }
          detail = parsed?.error?.message ?? ''
          if (parsed?.error?.code) {
            throw new ApiError(
              detail || 'Error al iniciar la edición.',
              parsed.error.code as ApiErrorCode,
              res.status
            )
          }
        }
      } catch (parseError) {
        if (parseError instanceof ApiError) throw parseError
      }
      throw new ApiError(
        `No se pudo abrir el stream de edición (${res.status})`,
        'UNKNOWN',
        res.status
      )
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let lastText = ''

    const processBuffer = () => {
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        let event: InlineEditStreamEvent | null = null
        const dataLines: string[] = []
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim() as InlineEditStreamEvent
          if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
        }
        if (!event || !dataLines.length) continue
        let parsed: InlineEditStreamPayload = {}
        try {
          parsed = JSON.parse(dataLines.join('\n')) as InlineEditStreamPayload
        } catch {
          parsed = {}
        }
        if (event === 'started') {
          handlers?.onStarted?.((parsed.action as DocumentSelectionAssistAction) ?? input.action)
        } else if (event === 'connecting') {
          handlers?.onConnecting?.()
        } else if (event === 'delta') {
          receivedAny = true
          if (typeof parsed.text === 'string') {
            lastText = parsed.text
            handlers?.onDelta?.(lastText, parsed.delta ?? '')
          }
        } else if (event === 'completed') {
          if (typeof parsed.text === 'string' && parsed.text.trim()) {
            lastText = parsed.text
          }
        } else if (event === 'failed') {
          throw new ApiError(
            parsed.message || 'La IA falló durante la edición.',
            (parsed.errorCode as ApiErrorCode | undefined) ?? 'AI_PROVIDER_ERROR',
            502
          )
        }
      }
    }

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      processBuffer()
    }
    if (buffer.trim()) {
      buffer += '\n\n'
      processBuffer()
    }

    const finalText = lastText.trim()
    if (!finalText) {
      throw new ApiError(
        receivedAny
          ? 'La IA devolvió texto vacío.'
          : 'El stream de edición finalizó sin contenido.',
        'AI_PROVIDER_ERROR',
        502
      )
    }
    return { text: finalText }
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError(
        'La edición tardó demasiado en responder.',
        'TIMEOUT',
        408
      )
    }
    throw error
  } finally {
    globalThis.clearTimeout(timeout)
  }
}

export async function sendAiEditMessage(input: {
  projectId: string
  prompt: string
  selectedText?: string
  timeoutMs?: number
}) {
  const payload = buildAiMessagePayload(input)
  const data = await pbmFetch<{ message: AiMessageResponse }>(
    `/api/projects/${encodeURIComponent(input.projectId)}/ai/messages`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: input.timeoutMs,
    }
  )
  return data.message
}

/** Encola el mensaje en el backend (`?async=1`, 202) y retorna el registro en estado `queued`. */
export async function sendAiEditMessageAsync(input: {
  projectId: string
  prompt: string
  selectedText?: string
  timeoutMs?: number
}) {
  const payload = buildAiMessagePayload(input)
  const data = await pbmFetch<{ message: AiMessageResponse }>(
    `/api/projects/${encodeURIComponent(input.projectId)}/ai/messages?async=1`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: input.timeoutMs ?? 45_000,
    }
  )
  return data.message
}

export async function listProjectAiMessages(projectId: string) {
  const data = await pbmFetch<{ messages: AiMessageResponse[] }>(
    `/api/projects/${encodeURIComponent(projectId)}/ai/messages`,
    { timeoutMs: 30_000 }
  )
  return data.messages ?? []
}

/** Espera hasta que todos los mensajes indicados estén `done` o `failed` (consulta lista). */
export async function waitForAiMessageOutcomes(
  projectId: string,
  messageIds: readonly string[],
  options?: { pollMs?: number; timeoutMs?: number }
): Promise<Map<string, AiMessageResponse>> {
  if (messageIds.length === 0) return new Map()
  const pollMs = options?.pollMs ?? 450
  const timeoutMs = options?.timeoutMs ?? 600_000
  const deadline = Date.now() + timeoutMs
  const want = new Set(messageIds.map((id) => String(id)))

  while (Date.now() < deadline) {
    const messages = await listProjectAiMessages(projectId)
    const byId = new Map<string, AiMessageResponse>()
    for (const m of messages) {
      const mid = String(m.id)
      if (want.has(mid)) byId.set(mid, m)
    }

    const terminal = (m: AiMessageResponse) => m.status === 'done' || m.status === 'failed'
    const allPresent = messageIds.every((id) => {
      const m = byId.get(String(id))
      return m !== undefined && terminal(m)
    })
    if (allPresent) {
      const failed = messageIds
        .map((id) => byId.get(String(id)))
        .find((m) => m?.status === 'failed')
      if (failed) {
        throw new ApiError(
          failed.errorCode
            ? `La IA no completó el trabajo (${failed.errorCode}).`
            : 'La IA no completó el trabajo.',
          (failed.errorCode as ApiErrorCode | undefined) ?? 'AI_PROVIDER_ERROR',
          502
        )
      }
      return byId
    }
    await new Promise((r) => setTimeout(r, pollMs))
  }

  throw new ApiError(
    'La IA tardó demasiado en completar una o más solicitudes.',
    'AI_PROVIDER_TIMEOUT',
    408
  )
}

type AiMessageStreamEvent =
  | 'message_started'
  | 'message_delta'
  | 'message_completed'
  | 'message_failed'
  | 'tool_call_started'
  | 'tool_call_result'

type AiMessageStreamPayload = {
  id?: string
  response?: string
  delta?: string
  errorCode?: string
  message?: string
  // Agent tool call events
  toolCallId?: string
  name?: string
  argsPreview?: string
  status?: string
  summary?: string
  projectPatch?: Record<string, unknown>
  appliedActions?: Array<{ name: string; label: string }>
}

export async function sendAiEditMessageStream(
  input: {
    projectId: string
    prompt: string
    selectedText?: string
    timeoutMs?: number
    /** Modo compose: omite el agente de chat y hace streaming directo de texto plano.
     *  Usar siempre desde /preparando para generación paralela de secciones. */
    compose?: boolean
  },
  handlers?: {
    onEvent?: (event: AiMessageStreamEvent, payload: AiMessageStreamPayload) => void
  }
) {
  const token = getStoredToken()
  if (!token) {
    throw new ApiError('Debes iniciar sesión para usar IA.', 'UNAUTHORIZED', 401)
  }
  const payload = buildAiMessagePayload(input)
  const controller = new AbortController()
  const timeout = globalThis.setTimeout(() => controller.abort('timeout'), input.timeoutMs ?? 120000)

  try {
    const streamQs = input.compose ? 'stream=1&compose=1' : 'stream=1'
    const res = await fetch(
      `${getPbmApiBaseUrl()}/api/projects/${encodeURIComponent(input.projectId)}/ai/messages?${streamQs}`,
      {
        method: 'POST',
        headers: {
          // Incluir */* para evitar 406 por negociación estricta del contenido en algunos proxies/CDN.
          Accept: 'text/event-stream, application/json;q=0.1, */*;q=0.05',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }
    )
    if (!res.ok || !res.body) {
      throw new ApiError(`No se pudo abrir stream de IA (${res.status})`, 'UNKNOWN', res.status)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let lastPayload: AiMessageStreamPayload = {}

    const processBuffer = () => {
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        const lines = block.split('\n')
        let event: AiMessageStreamEvent | null = null
        const dataLines: string[] = []
        for (const line of lines) {
          if (line.startsWith('event:')) event = line.slice(6).trim() as AiMessageStreamEvent
          if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
        }
        if (!event || !dataLines.length) continue
        let parsed: AiMessageStreamPayload = {}
        try {
          parsed = JSON.parse(dataLines.join('\n')) as AiMessageStreamPayload
        } catch {
          parsed = {}
        }
        lastPayload = parsed
        handlers?.onEvent?.(event, parsed)
        if (event === 'message_failed') {
          throw new ApiError(
            parsed.message || 'La generación IA falló durante el stream.',
            (parsed.errorCode as ApiErrorCode | undefined) ?? 'UNKNOWN',
            500
          )
        }
      }
    }

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      processBuffer()
    }

    const hasText = !!(lastPayload.response?.trim())
    const hasActions = !!(lastPayload.appliedActions?.length)
    if (!hasText && !hasActions) {
      throw new ApiError('El stream de IA finalizó sin contenido.', 'UNKNOWN', 502)
    }

    return {
      id: lastPayload.id ?? `stream_${Date.now()}`,
      projectId: input.projectId,
      role: 'assistant' as const,
      prompt: input.prompt,
      response: lastPayload.response ?? '',
      scope: input.selectedText?.trim()
        ? { mode: 'selection' as const, selectedText: input.selectedText.trim() }
        : { mode: 'document' as const },
      status: 'done' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      errorCode: null,
    } satisfies AiMessageResponse
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError('La solicitud tardó demasiado en responder.', 'TIMEOUT', 408)
    }
    // Fallback de compatibilidad con backend sin stream o stream inestable.
    return sendAiEditMessage(input)
  } finally {
    globalThis.clearTimeout(timeout)
  }
}

type PrepareEventPayload = {
  jobId?: string
  status?: PrepareJob['status']
  phase?: PrepareJob['phase']
  progress?: number
  message?: string
  errorCode?: string
  reasoningText?: string
  currentSectionIndex?: number
}

type PrepareEventsHandlers = {
  onEvent?: (event: string, payload: PrepareEventPayload) => void
  onDone?: () => void
  onError?: (error: Error) => void
}

export async function streamPrepareEvents(projectId: string, handlers: PrepareEventsHandlers) {
  const token = getStoredToken()
  if (!token) {
    throw new ApiError('Debes iniciar sesión para escuchar eventos.', 'UNAUTHORIZED', 401)
  }
  const controller = new AbortController()
  const res = await fetch(
    `${getPbmApiBaseUrl()}/api/projects/${encodeURIComponent(projectId)}/prepare/events`,
    {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    }
  )
  if (!res.ok) {
    const text = await res.text()
    let data: unknown = null
    if (text) {
      try {
        data = JSON.parse(text) as unknown
      } catch {
        data = null
      }
    }
    const errorObj =
      data && typeof data === 'object' && 'error' in data
        ? (data as { error?: Record<string, unknown> & { code?: string; message?: string } }).error
        : undefined
    const code = (errorObj?.code as ApiErrorCode | undefined) ?? 'UNKNOWN'
    const message =
      (typeof errorObj?.message === 'string' ? errorObj.message : null) ??
      `No se pudo abrir el stream (${res.status})`
    const details: Record<string, unknown> = {}
    if (errorObj) {
      for (const [key, val] of Object.entries(errorObj)) {
        if (key !== 'code' && key !== 'message') {
          details[key] = val
        }
      }
    }
    throw new ApiError(message, code, res.status, Object.keys(details).length ? details : undefined)
  }
  if (!res.body) {
    throw new ApiError(`No se pudo abrir el stream (${res.status})`, 'UNKNOWN', res.status)
  }

  const decoder = new TextDecoder()
  const reader = res.body.getReader()
  let buffer = ''

  const processChunk = (chunk: string) => {
    const blocks = chunk.split('\n\n')
    buffer = blocks.pop() ?? ''
    for (const block of blocks) {
      const lines = block.split('\n')
      let event = 'message'
      const dataLines: string[] = []
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
      }
      if (!dataLines.length) continue
      let payload: PrepareEventPayload = {}
      try {
        payload = JSON.parse(dataLines.join('\n')) as PrepareEventPayload
      } catch {
        payload = {}
      }
      handlers.onEvent?.(event, payload)
      if (event === 'completed' || event === 'failed') {
        handlers.onDone?.()
      }
    }
  }

  const loop = async () => {
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) {
          handlers.onDone?.()
          break
        }
        buffer += decoder.decode(value, { stream: true })
        processChunk(buffer)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        handlers.onError?.(error instanceof Error ? error : new Error('Stream interrumpido'))
      }
    }
  }

  void loop()
  return () => controller.abort()
}

// ---------------------------------------------------------------------------
// ProjectAsset (imágenes embebidas en documentos)
// ---------------------------------------------------------------------------

export type ProjectAsset = {
  id: string
  kind: 'image' | 'file'
  originalFilename: string
  mimeType: string
  sizeBytes: number
  width: number | null
  height: number | null
  altText: string
  createdAt: string | null
  /** URL que el frontend inserta como `src` del `<img>`. Apunta al endpoint
   *  `/raw` del backend, que redirige a la URL firmada fresca de R2. Nunca
   *  expira. */
  url: string
}

/** Dimensiones intrínsecas de un blob de imagen (best-effort, vía `<img>`). */
async function probeImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof window === 'undefined') return null
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const w = img.naturalWidth || img.width || 0
      const h = img.naturalHeight || img.height || 0
      URL.revokeObjectURL(url)
      resolve(w > 0 && h > 0 ? { width: w, height: h } : null)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(null)
    }
    img.src = url
  })
}

/**
 * Sube una imagen al storage del proyecto. Devuelve el asset listo para
 * insertar en el editor: `asset.url` apunta al backend (no expira).
 *
 * Lanza `ApiError` con codes: `UNAUTHORIZED`, `FILE_TOO_LARGE`,
 * `UNSUPPORTED_MEDIA`, `VALIDATION_ERROR`, `NOT_FOUND` (proyecto ajeno).
 */
export async function uploadProjectAsset(
  projectId: string,
  file: File,
  options?: { altText?: string }
): Promise<ProjectAsset> {
  const token = getStoredToken()
  if (!token) {
    throw new ApiError('Debes iniciar sesión para subir imágenes.', 'UNAUTHORIZED', 401)
  }

  // Detectar dimensiones en cliente — el backend las acepta como hint y las
  // guarda en DB para que el editor pueda renderizar layouts sin "saltos".
  const dimensions = await probeImageDimensions(file)

  const form = new FormData()
  form.append('file', file)
  if (dimensions) {
    form.append('width', String(dimensions.width))
    form.append('height', String(dimensions.height))
  }
  if (options?.altText) {
    form.append('alt', options.altText)
  }

  const res = await fetch(
    `${getPbmApiBaseUrl()}/api/projects/${encodeURIComponent(projectId)}/assets`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }
  )

  const text = await res.text()
  let data: { asset?: ProjectAsset; error?: { code?: string; message?: string } } = {}
  if (text) {
    try {
      data = JSON.parse(text) as typeof data
    } catch {
      data = {}
    }
  }
  if (!res.ok || !data.asset) {
    const code = (data.error?.code as ApiErrorCode | undefined) ?? 'UNKNOWN'
    throw new ApiError(
      data.error?.message || `Request failed (${res.status})`,
      code,
      res.status
    )
  }
  return data.asset
}

export async function listProjectAssets(projectId: string): Promise<ProjectAsset[]> {
  try {
    const data = await pbmFetch<{ assets: ProjectAsset[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/assets`
    )
    return data.assets ?? []
  } catch {
    return []
  }
}

export async function deleteProjectAsset(projectId: string, assetId: string): Promise<void> {
  await pbmFetch(
    `/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}`,
    { method: 'DELETE' }
  )
}
