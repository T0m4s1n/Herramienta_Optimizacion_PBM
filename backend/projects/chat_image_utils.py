"""Utilidades para imágenes en herramientas del chat del editor."""
from __future__ import annotations

import re

_ASSET_URL_IN_TEXT = re.compile(
    r"(https?://[^\s\)\]]+/api/projects/[0-9a-f-]{36}/assets/[0-9a-f-]{36}/raw)",
    re.I,
)
_MARKDOWN_IMAGE = re.compile(r"!\[([^\]]*)\]\(([^)]+)\)")


def parse_markdown_images(body: str) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    for alt, url in _MARKDOWN_IMAGE.findall(body or ""):
        url = url.strip()
        if "/assets/" in url and "/raw" in url:
            out.append({"alt": (alt or "imagen").strip()[:300], "url": url})
    return out


def ensure_markdown_image_embedded(body: str, url: str, alt: str, caption: str = "") -> str:
    """Si el cuerpo menciona la URL pero no tiene sintaxis ![...](url), la añade."""
    text = (body or "").strip()
    url = (url or "").strip()
    if not url:
        return text
    if f"]({url})" in text or f"]({url.split('?', 1)[0]})" in text:
        return text
    alt_clean = (alt or "imagen").strip()[:300]
    block = f"![{alt_clean}]({url})"
    cap = (caption or "").strip()
    if cap:
        block = f"{block}\n\n*{cap}*"
    if url in text:
        return f"{text}\n\n{block}".strip()
    return f"{text}\n\n{block}".strip() if text else block
