"""Convert structured AI blocks to markdown for persistence and SuperDoc."""

from __future__ import annotations

from typing import Any

_ALLOWED_FONTS: frozenset[str] = frozenset([
    "Times New Roman", "Arial", "Calibri", "Cambria",
    "Georgia", "Verdana", "Helvetica", "Courier New",
])
_ALLOWED_ALIGN: frozenset[str] = frozenset(["left", "center", "right", "justify"])


def normalize_block_style(raw: Any) -> dict[str, Any] | None:
    """Validate and normalize a typography style dict per block or section.

    Drop values outside whitelist/range. Returns None if the result is empty.
    Output keys use camelCase so the frontend JSON serializer needs no transformation.
    """
    if not isinstance(raw, dict) or not raw:
        return None
    out: dict[str, Any] = {}

    font = raw.get("font_family")
    if isinstance(font, str) and font.strip() in _ALLOWED_FONTS:
        out["fontFamily"] = font.strip()

    size = raw.get("font_size_pt")
    try:
        s = float(size)  # type: ignore[arg-type]
        if 8.0 <= s <= 36.0:
            out["fontSizePt"] = s
    except (TypeError, ValueError):
        pass

    align = raw.get("alignment")
    if isinstance(align, str) and align.strip() in _ALLOWED_ALIGN:
        out["alignment"] = align.strip()

    bold = raw.get("bold")
    if isinstance(bold, bool):
        out["bold"] = bold

    italic = raw.get("italic")
    if isinstance(italic, bool):
        out["italic"] = italic

    spacing = raw.get("spacing_before_pt")
    try:
        sp = float(spacing)  # type: ignore[arg-type]
        if 0.0 <= sp <= 144.0:
            out["spacingBeforePt"] = sp
    except (TypeError, ValueError):
        pass

    return out if out else None


def extract_section_style_data(item: dict[str, Any]) -> dict[str, Any]:
    """Extract style metadata from set_document_sections payload for body_pm persistence.

    Writes style metadata only (not markdown). Returns {} if there are no styles.
    """
    result: dict[str, Any] = {"version": 1}

    section_style = normalize_block_style(item.get("section_style") or {})
    if section_style:
        result["section_style"] = section_style

    blocks = item.get("content_blocks")
    if isinstance(blocks, list) and blocks:
        block_styles: list[dict[str, Any] | None] = []
        has_any = False
        for block in blocks:
            if not isinstance(block, dict):
                block_styles.append(None)
                continue
            style = normalize_block_style(block.get("style") or {})
            block_styles.append(style)
            if style:
                has_any = True
        if has_any:
            result["block_styles"] = block_styles

    if len(result) == 1:  # only version, nothing useful
        return {}
    return result


def blocks_to_markdown(blocks: list[Any]) -> str:
    """Serialize `set_document_sections` tool blocks to readable markdown."""
    from .ai_output_sanitize import sanitize_section_markdown
    from .prepare_tools import looks_like_mermaid

    if not isinstance(blocks, list) or not blocks:
        return ""

    parts: list[str] = []
    for block in blocks:
        if not isinstance(block, dict):
            continue
        kind = str(block.get("type") or "paragraph").strip().lower()
        text = sanitize_section_markdown(str(block.get("text") or ""))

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
                    line = sanitize_section_markdown(str(item))
                    if line:
                        parts.append(f"- {line}")
            elif text:
                parts.append(f"- {text}")
            continue

        if kind in ("numbered_list", "ol"):
            items = block.get("items")
            if isinstance(items, list):
                for i, item in enumerate(items, start=1):
                    line = sanitize_section_markdown(str(item))
                    if line:
                        parts.append(f"{i}. {line}")
            continue

        if kind == "blockquote":
            if text:
                parts.append("> " + text.replace("\n", "\n> "))
            continue

        if kind in ("image", "diagram"):
            url = str(block.get("url") or "").strip()
            caption = str(block.get("caption") or "").strip()
            alt = str(block.get("alt") or "").strip()
            if not alt or looks_like_mermaid(alt):
                # `text` of a diagram block is often its Mermaid source: never use it as alt text.
                text_alt = str(block.get("text") or "").strip()
                alt = caption or ("" if looks_like_mermaid(text_alt) else text_alt) or (
                    "Diagrama" if kind == "diagram" else "Imagen"
                )
            if url:
                img_md = f"![{alt}]({url})"
                parts.append(f"{img_md}\n*{caption}*" if caption else img_md)
            continue

        if kind == "table":
            headers = block.get("headers") or []
            rows = block.get("rows") or []
            col_count = max(
                len(headers) if isinstance(headers, list) else 0,
                max((len(r) for r in rows if isinstance(r, list)), default=0),
            )
            if col_count > 0:
                def _cell(v: Any) -> str:
                    return str(v or "").replace("|", "\\|").strip()
                h_cells = [_cell(headers[i]) if i < len(headers) else "" for i in range(col_count)]
                parts.append("| " + " | ".join(h_cells) + " |")
                parts.append("| " + " | ".join("---" for _ in range(col_count)) + " |")
                for row in rows:
                    if not isinstance(row, list):
                        continue
                    r_cells = [_cell(row[i]) if i < len(row) else "" for i in range(col_count)]
                    parts.append("| " + " | ".join(r_cells) + " |")
            continue

        if text:
            parts.append(text)

    return "\n\n".join(p.strip() for p in parts if p.strip())


def section_payload_to_body(item: dict[str, Any]) -> str:
    """Acepta `content_blocks` (preferido) o `body_markdown` (legacy)."""
    from .ai_output_sanitize import sanitize_section_markdown

    blocks = item.get("content_blocks")
    if isinstance(blocks, list) and blocks:
        md = blocks_to_markdown(blocks)
        if md.strip():
            return sanitize_section_markdown(md)
    raw = item.get("body_markdown")
    if isinstance(raw, str):
        return sanitize_section_markdown(raw.strip())
    return ""
