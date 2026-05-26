import json
import socket
from dataclasses import dataclass
from typing import Iterator
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from backend.ai_config import get_ai_config


@dataclass(frozen=True)
class AIProviderResult:
    text: str


class AIProviderError(RuntimeError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class AIProviderStreamChunk:
    delta: str
    kind: str = "content"  # "content" | "thinking"


def _endpoint_for_chat_completions(api_url: str) -> str:
    base = api_url.rstrip("/")
    if base.endswith("/v1"):
        return base + "/chat/completions"
    if base.endswith("/chat/completions"):
        return base
    return base + "/chat/completions"


def _endpoint_for_responses(api_url: str) -> str:
    base = api_url.rstrip("/")
    if base.endswith("/v1"):
        return base + "/responses"
    if base.endswith("/responses"):
        return base
    if base.endswith("/chat/completions"):
        return base.rsplit("/", 2)[0] + "/responses"
    return base + "/responses"


def _endpoint_for_fim_completions(api_url: str) -> str:
    """DeepSeek FIM (Fill In the Middle) vive en `/beta/completions`.

    Si la base es `…/v1` la swap a `…/beta` para conservar el host. Cualquier
    otro proveedor que no soporte el shape OpenAI-completions clásico fallará
    en la llamada y se cae al chat completion vía el catch en el endpoint.
    """
    base = api_url.rstrip("/")
    # Normalizamos eliminando cualquier prefijo de chat/v1; usamos solo el host raíz.
    for suffix in ("/v1/chat/completions", "/chat/completions", "/v1"):
        if base.endswith(suffix):
            base = base[: -len(suffix)]
            break
    base = base.rstrip("/")
    if base.endswith("/beta/completions"):
        return base
    if base.endswith("/beta"):
        return base + "/completions"
    return base + "/beta/completions"


def chat_completion(*, system: str, user: str) -> AIProviderResult:
    cfg = get_ai_config()
    endpoint = _endpoint_for_chat_completions(cfg.api_url)
    payload = {
        "model": cfg.model_name,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "max_tokens": cfg.max_tokens,
        "temperature": cfg.temperature,
    }

    body = json.dumps(payload).encode("utf-8")
    req = Request(
        endpoint,
        data=body,
        headers={
            "Authorization": f"Bearer {cfg.api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(req, timeout=cfg.timeout_ms / 1000.0) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
    except HTTPError as e:
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider error") from e
    except SystemExit as e:
        # Gunicorn can interrupt long blocking calls by raising SystemExit in the worker.
        # Normalize it so the request fails gracefully instead of killing the worker mid-response.
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider aborted by worker timeout") from e
    except (URLError, socket.timeout, TimeoutError) as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider timeout") from e

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return AIProviderResult(text=raw.strip())

    content = None
    if isinstance(data, dict):
        choices = data.get("choices")
        if isinstance(choices, list) and choices:
            message = (choices[0] or {}).get("message") if isinstance(choices[0], dict) else None
            if isinstance(message, dict):
                content = message.get("content")
        if content is None:
            content = data.get("output_text") or data.get("text")

    if not isinstance(content, str):
        content = raw.strip()
    return AIProviderResult(text=content.strip())


# Tope para prepare: suficiente para un borrador completo sin alargar la latencia del proveedor.
_PREPARE_MAX_TOKENS_CAP = 10_240


def prepare_chat_completion(*, system: str, user: str) -> AIProviderResult:
    """Una sola petición (sin stream) con el modelo de prepare — más rápido que multi-turn tools."""
    cfg = get_ai_config()
    endpoint = _endpoint_for_chat_completions(cfg.api_url)
    max_tokens = min(int(cfg.max_tokens or 4096), _PREPARE_MAX_TOKENS_CAP)
    payload = {
        "model": cfg.prepare_model_name,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "max_tokens": max_tokens,
        "temperature": cfg.temperature,
    }

    body = json.dumps(payload).encode("utf-8")
    req = Request(
        endpoint,
        data=body,
        headers={
            "Authorization": f"Bearer {cfg.api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(req, timeout=cfg.timeout_ms / 1000.0) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
    except HTTPError as e:
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider error") from e
    except SystemExit as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider aborted by worker timeout") from e
    except (URLError, socket.timeout, TimeoutError) as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider timeout") from e

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return AIProviderResult(text=raw.strip())

    content = None
    if isinstance(data, dict):
        choices = data.get("choices")
        if isinstance(choices, list) and choices:
            message = (choices[0] or {}).get("message") if isinstance(choices[0], dict) else None
            if isinstance(message, dict):
                content = message.get("content")
        if content is None:
            content = data.get("output_text") or data.get("text")

    if not isinstance(content, str):
        content = raw.strip()
    return AIProviderResult(text=content.strip())


def reasoning_completion(*, system: str, user: str, model: str, reasoning_effort: str) -> AIProviderResult:
    cfg = get_ai_config()
    endpoint = _endpoint_for_chat_completions(cfg.api_url)
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "thinking": {"type": "enabled"},
        "reasoning_effort": reasoning_effort,
    }

    body = json.dumps(payload).encode("utf-8")
    req = Request(
        endpoint,
        data=body,
        headers={
            "Authorization": f"Bearer {cfg.api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(req, timeout=cfg.timeout_ms / 1000.0) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
    except HTTPError as e:
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider error") from e
    except SystemExit as e:
        # Gunicorn can interrupt long blocking calls by raising SystemExit in the worker.
        # Normalize it so the request fails gracefully instead of killing the worker mid-response.
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider aborted by worker timeout") from e
    except (URLError, socket.timeout, TimeoutError) as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider timeout") from e

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return AIProviderResult(text=raw.strip())

    content = None
    if isinstance(data, dict):
        choices = data.get("choices")
        if isinstance(choices, list) and choices:
            message = (choices[0] or {}).get("message") if isinstance(choices[0], dict) else None
            if isinstance(message, dict):
                content = message.get("content")
        if content is None:
            content = data.get("output_text") or data.get("text")
    if not isinstance(content, str):
        content = raw.strip()
    return AIProviderResult(text=content.strip())


def _extract_stream_delta(event: dict) -> tuple[str, str]:
    """Returns (text, kind) where kind is 'content' or 'thinking'."""
    choices = event.get("choices")
    if not isinstance(choices, list) or not choices:
        return "", "content"
    first = choices[0] if isinstance(choices[0], dict) else None
    if not isinstance(first, dict):
        return "", "content"
    delta = first.get("delta")
    if not isinstance(delta, dict):
        return "", "content"

    reasoning = delta.get("reasoning_content")
    if isinstance(reasoning, str) and reasoning:
        return reasoning, "thinking"

    content = delta.get("content")
    if isinstance(content, str):
        return content, "content"
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if not isinstance(item, dict):
                continue
            text = item.get("text")
            if isinstance(text, str):
                parts.append(text)
        return "".join(parts), "content"
    return "", "content"


def _extract_fim_stream_delta(event: dict) -> str:
    """Extrae el delta para el endpoint `/completions` (FIM).

    A diferencia de chat/completions, los chunks de `completions` no usan
    `delta.content` sino `choices[0].text` directamente.
    """
    choices = event.get("choices")
    if not isinstance(choices, list) or not choices:
        return ""
    first = choices[0] if isinstance(choices[0], dict) else None
    if not isinstance(first, dict):
        return ""
    text = first.get("text")
    if isinstance(text, str):
        return text
    delta = first.get("delta")
    if isinstance(delta, dict):
        inner = delta.get("content") or delta.get("text")
        if isinstance(inner, str):
            return inner
    return ""


def _stream_chat_completion(
    *,
    system: str,
    user: str,
    model: str,
    reasoning_effort: str | None,
) -> Iterator[AIProviderStreamChunk]:
    cfg = get_ai_config()
    endpoint = _endpoint_for_chat_completions(cfg.api_url)
    payload: dict[str, object] = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "stream": True,
        "max_tokens": cfg.max_tokens,
        "temperature": cfg.temperature,
    }
    if reasoning_effort:
        payload["thinking"] = {"type": "enabled"}
        payload["reasoning_effort"] = reasoning_effort

    body = json.dumps(payload).encode("utf-8")
    req = Request(
        endpoint,
        data=body,
        headers={
            "Authorization": f"Bearer {cfg.api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(req, timeout=cfg.timeout_ms / 1000.0) as resp:
            for raw_line in resp:
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line or not line.startswith("data:"):
                    continue
                data_part = line[5:].strip()
                if data_part == "[DONE]":
                    break
                try:
                    event = json.loads(data_part)
                except json.JSONDecodeError:
                    continue
                delta, kind = _extract_stream_delta(event) if isinstance(event, dict) else ("", "content")
                if delta:
                    yield AIProviderStreamChunk(delta=delta, kind=kind)
    except HTTPError as e:
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider error") from e
    except SystemExit as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider aborted by worker timeout") from e
    except (URLError, socket.timeout, TimeoutError) as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider timeout") from e


def chat_completion_stream(*, system: str, user: str) -> Iterator[AIProviderStreamChunk]:
    cfg = get_ai_config()
    yield from _stream_chat_completion(system=system, user=user, model=cfg.model_name, reasoning_effort=None)


def document_completion_stream(
    *, system: str, user: str, model: str
) -> Iterator[AIProviderStreamChunk]:
    """Stream sin thinking/reasoning: solo texto que va al documento (prepare fallback)."""
    yield from _stream_chat_completion(system=system, user=user, model=model, reasoning_effort=None)


def reasoning_completion_stream(
    *,
    system: str,
    user: str,
    model: str,
    reasoning_effort: str,
) -> Iterator[AIProviderStreamChunk]:
    yield from _stream_chat_completion(
        system=system,
        user=user,
        model=model,
        reasoning_effort=reasoning_effort,
    )


def chat_completion_reasoning_with_tools(
    *,
    messages: list[dict],
    tools: list[dict],
    tool_choice: str | dict | None,
    model: str,
    reasoning_effort: str | None,
    use_thinking: bool = True,
) -> dict:
    """
    Chat completions no streaming con tools (OpenAI-compatible: DeepSeek, etc.).
    Devuelve el dict `message` de `choices[0]` (content, tool_calls, …).
    """
    cfg = get_ai_config()
    endpoint = _endpoint_for_chat_completions(cfg.api_url)
    payload: dict[str, object] = {
        "model": model,
        "messages": messages,
        "tools": tools,
        "max_tokens": cfg.max_tokens,
        "temperature": cfg.temperature,
    }
    if tool_choice is not None:
        payload["tool_choice"] = tool_choice
    if use_thinking and reasoning_effort:
        payload["thinking"] = {"type": "enabled"}
        payload["reasoning_effort"] = reasoning_effort

    body = json.dumps(payload).encode("utf-8")
    req = Request(
        endpoint,
        data=body,
        headers={
            "Authorization": f"Bearer {cfg.api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(req, timeout=cfg.timeout_ms / 1000.0) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
    except HTTPError as e:
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider error") from e
    except SystemExit as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider aborted by worker timeout") from e
    except (URLError, socket.timeout, TimeoutError) as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider timeout") from e

    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        raise AIProviderError("AI_PROVIDER_ERROR", "Invalid JSON from AI provider") from e

    if not isinstance(data, dict):
        raise AIProviderError("AI_PROVIDER_ERROR", "Unexpected AI response shape")

    choices = data.get("choices")
    if not isinstance(choices, list) or not choices:
        err = data.get("error")
        if isinstance(err, dict) and isinstance(err.get("message"), str):
            raise AIProviderError("AI_PROVIDER_ERROR", err["message"])
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider returned no choices")

    first = choices[0] if isinstance(choices[0], dict) else None
    if not isinstance(first, dict):
        raise AIProviderError("AI_PROVIDER_ERROR", "Invalid choice object")

    msg = first.get("message")
    if not isinstance(msg, dict):
        raise AIProviderError("AI_PROVIDER_ERROR", "Invalid message object")
    return msg


def fim_completion_stream(
    *,
    prefix: str,
    suffix: str = "",
    model: str | None = None,
    max_tokens: int | None = None,
) -> Iterator[AIProviderStreamChunk]:
    """FIM (Fill In the Middle) completion en streaming.

    Usa el endpoint `/beta/completions` de DeepSeek. A diferencia de
    `chat_completion_stream`, este modo:
    - No tiene system/user separados: solo `prefix` y `suffix`.
    - Es ~30–50% más rápido al primer token porque no carga un system prompt
      ni instruction-following; es puro continuation.
    - Su uso ideal es "rellenar un hueco" entre dos fragmentos de texto/código.

    Esta función NO incluye fallback automático: el caller decide si captura
    `AIProviderError` y degrada a chat_completion_stream. Eso permite que la
    capa de transporte (SSE) emita un evento `failed` específico de FIM y el
    front pueda decidir si reintentar con otro modo.
    """
    cfg = get_ai_config()
    endpoint = _endpoint_for_fim_completions(cfg.api_url)
    chosen_model = (model or cfg.model_name).strip()
    # DeepSeek FIM Beta tiene un cap duro de 4096 tokens. Lo respetamos siempre.
    cap = 4096
    out_max = min(max_tokens or cfg.max_tokens or cap, cap)
    payload: dict[str, object] = {
        "model": chosen_model,
        "prompt": prefix,
        "suffix": suffix,
        "max_tokens": out_max,
        "temperature": cfg.temperature,
        "stream": True,
    }

    body = json.dumps(payload).encode("utf-8")
    req = Request(
        endpoint,
        data=body,
        headers={
            "Authorization": f"Bearer {cfg.api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(req, timeout=cfg.timeout_ms / 1000.0) as resp:
            for raw_line in resp:
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line or not line.startswith("data:"):
                    continue
                data_part = line[5:].strip()
                if data_part == "[DONE]":
                    break
                try:
                    event = json.loads(data_part)
                except json.JSONDecodeError:
                    continue
                delta = _extract_fim_stream_delta(event) if isinstance(event, dict) else ""
                if delta:
                    yield AIProviderStreamChunk(delta=delta)
    except HTTPError as e:
        # 404 típicamente significa "este proveedor no expone /beta/completions"
        # (no es DeepSeek o tiene otra ruta). Lo separamos como un código distinto
        # para que el caller pueda fallback a chat de forma silente.
        if e.code == 404:
            raise AIProviderError("AI_FIM_UNAVAILABLE", "FIM endpoint not available") from e
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider error") from e
    except SystemExit as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider aborted by worker timeout") from e
    except (URLError, socket.timeout, TimeoutError) as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider timeout") from e
