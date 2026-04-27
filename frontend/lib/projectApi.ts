import { ApiError, type ApiErrorCode, getStoredToken, pbmFetch } from '@/lib/pbmApi'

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

export type RequirementsStatus = {
  hasRequirements: boolean
  missingFields: string[]
}

export type PrepareJob = {
  id: string
  projectId: string
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  phase: 'receive' | 'docs' | 'sections' | 'draft'
  progress: number
  message: string
  startedAt: string | null
  updatedAt: string
  finishedAt: string | null
  errorCode: string | null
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
    `${(process.env.NEXT_PUBLIC_PBM_API_BASE?.trim() || 'https://impartial-cooperation-production-3e2b.up.railway.app').replace(/\/+$/, '')}/api/projects/${encodeURIComponent(projectId)}/requirements/attachments`,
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

export async function sendAiEditMessage(input: {
  projectId: string
  prompt: string
  selectedText?: string
  reasoning?: ReasoningPayload
  timeoutMs?: number
}) {
  const payload = {
    prompt: input.prompt,
    scope: input.selectedText?.trim()
      ? { mode: 'selection' as const, selectedText: input.selectedText.trim() }
      : { mode: 'document' as const },
    ...(input.reasoning?.effort ? { reasoning: { effort: input.reasoning.effort } } : {}),
  }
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

type AiMessageStreamEvent = 'message_started' | 'message_delta' | 'message_completed' | 'message_failed'

type AiMessageStreamPayload = {
  id?: string
  response?: string
  delta?: string
  errorCode?: string
  message?: string
}

export async function sendAiEditMessageStream(
  input: {
    projectId: string
    prompt: string
    selectedText?: string
    reasoning?: ReasoningPayload
    timeoutMs?: number
  },
  handlers?: {
    onEvent?: (event: AiMessageStreamEvent, payload: AiMessageStreamPayload) => void
  }
) {
  const token = getStoredToken()
  if (!token) {
    throw new ApiError('Debes iniciar sesión para usar IA.', 'UNAUTHORIZED', 401)
  }
  const payload = {
    prompt: input.prompt,
    scope: input.selectedText?.trim()
      ? { mode: 'selection' as const, selectedText: input.selectedText.trim() }
      : { mode: 'document' as const },
    ...(input.reasoning?.effort ? { reasoning: { effort: input.reasoning.effort } } : {}),
  }
  const base = (process.env.NEXT_PUBLIC_PBM_API_BASE?.trim() || 'https://impartial-cooperation-production-3e2b.up.railway.app').replace(/\/+$/, '')
  const controller = new AbortController()
  const timeout = globalThis.setTimeout(() => controller.abort('timeout'), input.timeoutMs ?? 120000)

  try {
    const res = await fetch(
      `${base}/api/projects/${encodeURIComponent(input.projectId)}/ai/messages?stream=1`,
      {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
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

    if (!lastPayload.response?.trim()) {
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
  const base = (process.env.NEXT_PUBLIC_PBM_API_BASE?.trim() || 'https://impartial-cooperation-production-3e2b.up.railway.app').replace(/\/+$/, '')
  const controller = new AbortController()
  const res = await fetch(
    `${base}/api/projects/${encodeURIComponent(projectId)}/prepare/events`,
    {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    }
  )
  if (!res.ok || !res.body) {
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
