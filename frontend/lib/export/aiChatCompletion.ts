/**
 * Mirrors `backend/projects/ai_provider.py` chat completions URL semantics
 * against the project's OpenAI-compatible AI_API_URL base.
 */

function endpointForChatCompletions(apiUrl: string): string {
  const base = apiUrl.replace(/\/+$/, '')
  if (base.endsWith('/v1')) return `${base}/chat/completions`
  if (base.endsWith('/chat/completions')) return base
  return `${base}/chat/completions`
}

/** Extract assistant text string from Chat Completions style JSON responses. */
function pickAssistantContent(data: Record<string, unknown>): string | null {
  const choices = data.choices
  if (Array.isArray(choices) && choices.length > 0) {
    const c0 = choices[0] as Record<string, unknown>
    const msg = c0.message as Record<string, unknown> | undefined
    if (msg && typeof msg.content === 'string') return msg.content
    if (typeof msg?.content !== 'undefined' && msg.content !== null) return String(msg.content)
  }
  if (typeof data.output_text === 'string') return data.output_text
  if (typeof data.text === 'string') return data.text
  return null
}

export type AiChatCompletionConfig = {
  apiKey: string
  apiUrl: string
  modelName: string
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
}

export function readAiConfigFromEnv(): AiChatCompletionConfig | null {
  const apiKey = process.env.AI_API_KEY?.trim()
  const apiUrl = process.env.AI_API_URL?.trim()
  const modelName = process.env.AI_MODEL_NAME?.trim()
  if (!apiKey || !apiUrl || !modelName) return null
  const maxTokensRaw = process.env.AI_MAX_TOKENS?.trim()
  const tempRaw = process.env.AI_TEMPERATURE?.trim()
  const timeoutRaw = process.env.AI_TIMEOUT?.trim()

  let maxTokens = maxTokensRaw ? Number(maxTokensRaw) : 8192
  if (!Number.isFinite(maxTokens) || maxTokens < 1) maxTokens = 8192

  let temperature = tempRaw !== undefined ? Number(tempRaw) : 0.2
  if (!Number.isFinite(temperature)) temperature = 0.2
  temperature = Math.min(2, Math.max(0, temperature))

  let timeoutMs = timeoutRaw ? Number(timeoutRaw) : 120_000
  if (!Number.isFinite(timeoutMs) || timeoutMs < 5000) timeoutMs = 120_000

  return {
    apiKey,
    apiUrl,
    modelName,
    maxTokens,
    temperature,
    timeoutMs,
  }
}

export async function aiChatCompletion(
  system: string,
  user: string,
  config: AiChatCompletionConfig
): Promise<string> {
  const endpoint = endpointForChatCompletions(config.apiUrl)
  const abort = new AbortController()
  const t = globalThis.setTimeout(() => abort.abort(), config.timeoutMs ?? 120_000)

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.modelName,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: config.maxTokens,
        temperature: config.temperature,
      }),
      signal: abort.signal,
    })

    const raw = await res.text()
    let data: unknown = {}
    try {
      data = JSON.parse(raw) as unknown
    } catch {
      throw new Error('AI_PROVIDER_ERROR: Invalid JSON response')
    }

    if (!res.ok) {
      const err =
        typeof data === 'object' && data !== null && 'error' in data
          ? String((data as { error?: { message?: string } }).error?.message ?? res.statusText)
          : res.statusText
      throw new Error(`AI_PROVIDER_ERROR: ${err}`)
    }

    if (typeof data !== 'object' || data === null) {
      throw new Error('AI_PROVIDER_ERROR: Empty response payload')
    }

    const text = pickAssistantContent(data as Record<string, unknown>)
    if (!text || !text.trim()) {
      throw new Error('AI_PROVIDER_ERROR: Empty assistant content')
    }
    return text.trim()
  } finally {
    globalThis.clearTimeout(t)
  }
}
