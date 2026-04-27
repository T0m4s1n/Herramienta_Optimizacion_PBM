import os
import threading
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Mapping
from urllib.parse import urlparse

from dotenv import dotenv_values


class EnvVar(StrEnum):
    AI_API_KEY = "AI_API_KEY"
    AI_API_URL = "AI_API_URL"
    AI_MODEL_NAME = "AI_MODEL_NAME"
    AI_TIMEOUT = "AI_TIMEOUT"
    AI_RATE_LIMIT = "AI_RATE_LIMIT"
    AI_MAX_TOKENS = "AI_MAX_TOKENS"
    AI_TEMPERATURE = "AI_TEMPERATURE"
    AI_PREPARE_MODEL_NAME = "AI_PREPARE_MODEL_NAME"
    AI_PREPARE_REASONING_EFFORT = "AI_PREPARE_REASONING_EFFORT"
    ENVIRONMENT = "ENVIRONMENT"


class ConfigError(ValueError):
    pass


@dataclass(frozen=True)
class AIConfig:
    api_key: str
    api_url: str
    model_name: str
    timeout_ms: int
    rate_limit_per_min: int
    max_tokens: int
    temperature: float
    prepare_model_name: str
    prepare_reasoning_effort: str
    environment: str


def _parse_int(name: str, raw: str, *, min_value: int | None = None, max_value: int | None = None) -> int:
    try:
        value = int(raw)
    except (TypeError, ValueError) as e:
        raise ConfigError(f"{name} must be an integer") from e
    if min_value is not None and value < min_value:
        raise ConfigError(f"{name} must be >= {min_value}")
    if max_value is not None and value > max_value:
        raise ConfigError(f"{name} must be <= {max_value}")
    return value


def _parse_float(name: str, raw: str, *, min_value: float | None = None, max_value: float | None = None) -> float:
    try:
        value = float(raw)
    except (TypeError, ValueError) as e:
        raise ConfigError(f"{name} must be a float") from e
    if min_value is not None and value < min_value:
        raise ConfigError(f"{name} must be >= {min_value}")
    if max_value is not None and value > max_value:
        raise ConfigError(f"{name} must be <= {max_value}")
    return value


def _parse_url(name: str, raw: str) -> str:
    raw = (raw or "").strip()
    if not raw:
        raise ConfigError(f"{name} is required")
    parsed = urlparse(raw)
    if parsed.scheme not in ("https", "http") or not parsed.netloc:
        raise ConfigError(f"{name} must be a valid http(s) URL")
    return raw


def _read_dotenv_values(base_dir: Path) -> dict[str, str]:
    merged: dict[str, str] = {}
    base_path = base_dir / ".env"
    local_path = base_dir / ".env.local"
    if base_path.exists():
        merged.update({k: v for k, v in dotenv_values(base_path).items() if isinstance(k, str) and isinstance(v, str)})
    if local_path.exists():
        merged.update({k: v for k, v in dotenv_values(local_path).items() if isinstance(k, str) and isinstance(v, str)})
    return merged


def load_ai_config(
    *,
    base_dir: Path,
    environ: Mapping[str, str] | None = None,
    defaults: Mapping[str, str] | None = None,
) -> AIConfig:
    env = environ if environ is not None else os.environ
    dotenv_map = _read_dotenv_values(base_dir)
    defaults_map = dict(defaults or {})

    def pick(name: str) -> str | None:
        if name in env and (env[name] or "").strip():
            return (env[name] or "").strip()
        if name in dotenv_map and (dotenv_map[name] or "").strip():
            return (dotenv_map[name] or "").strip()
        if name in defaults_map and (defaults_map[name] or "").strip():
            return (defaults_map[name] or "").strip()
        return None

    api_key = pick(EnvVar.AI_API_KEY)
    if not api_key:
        raise ConfigError(f"{EnvVar.AI_API_KEY} is required")

    api_url = _parse_url(EnvVar.AI_API_URL, pick(EnvVar.AI_API_URL) or "")

    model_name = pick(EnvVar.AI_MODEL_NAME)
    if not model_name:
        raise ConfigError(f"{EnvVar.AI_MODEL_NAME} is required")

    timeout_ms = _parse_int(EnvVar.AI_TIMEOUT, pick(EnvVar.AI_TIMEOUT) or "", min_value=100, max_value=300_000)
    rate_limit = _parse_int(EnvVar.AI_RATE_LIMIT, pick(EnvVar.AI_RATE_LIMIT) or "", min_value=1, max_value=60_000)
    max_tokens = _parse_int(EnvVar.AI_MAX_TOKENS, pick(EnvVar.AI_MAX_TOKENS) or "", min_value=1, max_value=1_000_000)
    temperature = _parse_float(EnvVar.AI_TEMPERATURE, pick(EnvVar.AI_TEMPERATURE) or "", min_value=0.0, max_value=1.0)
    prepare_model_name = (pick(EnvVar.AI_PREPARE_MODEL_NAME) or model_name).strip()
    prepare_reasoning_effort = (pick(EnvVar.AI_PREPARE_REASONING_EFFORT) or "high").strip().lower()
    allowed_efforts = {"none", "minimal", "low", "medium", "high", "xhigh"}
    if prepare_reasoning_effort not in allowed_efforts:
        raise ConfigError(
            f"{EnvVar.AI_PREPARE_REASONING_EFFORT} must be one of: "
            + ", ".join(sorted(allowed_efforts))
        )

    environment = (pick(EnvVar.ENVIRONMENT) or "").lower()
    if environment not in ("development", "staging", "production"):
        raise ConfigError(f"{EnvVar.ENVIRONMENT} must be one of: development, staging, production")

    return AIConfig(
        api_key=api_key,
        api_url=api_url,
        model_name=model_name,
        timeout_ms=timeout_ms,
        rate_limit_per_min=rate_limit,
        max_tokens=max_tokens,
        temperature=temperature,
        prepare_model_name=prepare_model_name,
        prepare_reasoning_effort=prepare_reasoning_effort,
        environment=environment,
    )


_lock = threading.RLock()
_cached: AIConfig | None = None
_cached_mtimes: tuple[float | None, float | None] | None = None


def _dotenv_mtimes(base_dir: Path) -> tuple[float | None, float | None]:
    base_path = base_dir / ".env"
    local_path = base_dir / ".env.local"
    return (
        base_path.stat().st_mtime if base_path.exists() else None,
        local_path.stat().st_mtime if local_path.exists() else None,
    )


def reload_ai_config() -> AIConfig:
    global _cached, _cached_mtimes
    base_dir = Path(__file__).resolve().parent.parent
    with _lock:
        _cached = load_ai_config(
            base_dir=base_dir,
            defaults={
                EnvVar.AI_TIMEOUT: "60000",
                EnvVar.AI_RATE_LIMIT: "120",
                EnvVar.AI_MAX_TOKENS: "4096",
                EnvVar.AI_TEMPERATURE: "0.2",
                EnvVar.AI_PREPARE_MODEL_NAME: "deepseek-v4-pro",
                EnvVar.AI_PREPARE_REASONING_EFFORT: "high",
            },
        )
        _cached_mtimes = _dotenv_mtimes(base_dir)
        return _cached


def get_ai_config(*, auto_reload: bool | None = None) -> AIConfig:
    global _cached, _cached_mtimes
    base_dir = Path(__file__).resolve().parent.parent
    with _lock:
        if _cached is None:
            return reload_ai_config()

        ar = auto_reload
        if ar is None:
            ar = _cached.environment != "production"
        if ar:
            current_mtimes = _dotenv_mtimes(base_dir)
            if current_mtimes != _cached_mtimes:
                return reload_ai_config()
        return _cached
