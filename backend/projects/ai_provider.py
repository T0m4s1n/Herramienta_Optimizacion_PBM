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


def _extract_stream_delta(event: dict) -> str:
    choices = event.get("choices")
    if not isinstance(choices, list) or not choices:
        return ""
    first = choices[0] if isinstance(choices[0], dict) else None
    if not isinstance(first, dict):
        return ""
    delta = first.get("delta")
    if not isinstance(delta, dict):
        return ""
    content = delta.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if not isinstance(item, dict):
                continue
            text = item.get("text")
            if isinstance(text, str):
                parts.append(text)
        return "".join(parts)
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
                delta = _extract_stream_delta(event) if isinstance(event, dict) else ""
                if delta:
                    yield AIProviderStreamChunk(delta=delta)
    except HTTPError as e:
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider error") from e
    except SystemExit as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider aborted by worker timeout") from e
    except (URLError, socket.timeout, TimeoutError) as e:
        raise AIProviderError("AI_PROVIDER_TIMEOUT", "AI provider timeout") from e


def chat_completion_stream(*, system: str, user: str) -> Iterator[AIProviderStreamChunk]:
    cfg = get_ai_config()
    yield from _stream_chat_completion(system=system, user=user, model=cfg.model_name, reasoning_effort=None)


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
