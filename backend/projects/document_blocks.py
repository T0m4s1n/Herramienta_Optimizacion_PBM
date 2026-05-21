"""Convierte bloques estructurados de la IA a markdown para persistencia y SuperDoc."""

from __future__ import annotations

from typing import Any


def blocks_to_markdown(blocks: list[Any]) -> str:
    """Serializa bloques del tool `set_document_sections` a markdown legible."""
    if not isinstance(blocks, list) or not blocks:
        return ""

    parts: list[str] = []
    for block in blocks:
        if not isinstance(block, dict):
            continue
        kind = str(block.get("type") or "paragraph").strip().lower()
        text = str(block.get("text") or "").strip()

        if kind == "heading":
            level = block.get("level")
            try:
                lvl = max(1, min(6, int(level)))
            except (TypeError, ValueError):
                lvl = 2
            if text:
                parts.append(f"{'#' * lvl} {text}")
            continue

        if kind in ("paragraph", "p", "styled_paragraph"):
            if text:
                parts.append(text)
            continue

        if kind in ("bullet_list", "ul"):
            items = block.get("items")
            if isinstance(items, list):
                for item in items:
                    line = str(item).strip()
                    if line:
                        parts.append(f"- {line}")
            elif text:
                parts.append(f"- {text}")
            continue

        if kind in ("numbered_list", "ol"):
            items = block.get("items")
            if isinstance(items, list):
                for i, item in enumerate(items, start=1):
                    line = str(item).strip()
                    if line:
                        parts.append(f"{i}. {line}")
            continue

        if kind == "blockquote":
            if text:
                parts.append("> " + text.replace("\n", "\n> "))
            continue

        if text:
            parts.append(text)

    return "\n\n".join(p.strip() for p in parts if p.strip())


def section_payload_to_body(item: dict[str, Any]) -> str:
    """Acepta `content_blocks` (preferido) o `body_markdown` (legacy)."""
    blocks = item.get("content_blocks")
    if isinstance(blocks, list) and blocks:
        md = blocks_to_markdown(blocks)
        if md.strip():
            return md
    raw = item.get("body_markdown")
    if isinstance(raw, str):
        return raw.strip()
    return ""
