"""
Filtra meta-razonamiento y narración de proceso que algunos modelos mezclan en texto visible.

Aplica a: respuestas del agente de chat, cuerpos de sección (rewrite_section / prepare).
"""

from __future__ import annotations

import re

_THINK_TAG_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_BRACKET_BLOCK_RE = re.compile(r"\[(?:[^\[\]]|\n){40,}\]", re.DOTALL)

# Líneas de narración de proceso (español + inglés frecuente en modelos con reasoning).
_META_LINE_RE = re.compile(
    r"^\s*(?:"
    r"ahora\s+(?:preparo|procedo|redacto|ejecuto|busco|intento)|"
    r"antes\s+de\s+redactar|"
    r"listo\.|"
    r"he\s+(?:preparado|identificado|reescrito)|"
    r"la\s+propuesta\s+para|"
    r"quedó\s+preparad|"
    r"pendiente\s+de\s+(?:tu\s+)?aprobación|"
    r"pulsa\s+[«\"']?aplicar\s+cambios|"
    r"para\s+aplicarl?a|"
    r"sin\s+aplicar\s+aún|"
    r"cambios\s+pendientes|"
    r"resumen\s+de\s+(?:la\s+)?(?:propuesta|cambios)|"
    r"te\s+entrego|"
    r"a\s+continuación|"
    r"según\s+el\s+formato\s+solicitado|"
    r"necesito\s+obtener|"
    r"identificador\s+exacto|"
    r"uuid\s*[:=]|"
    r"ejecuto\s+la\s+(?:herramienta|propuesta)|"
    r"prepare\s+la\s+propuesta|"
    r"propuesta\s+de\s+reescritura|"
    r"he\s+identificado\s+la\s+sección|"
    r"usando\s+la\s+herramienta|"
    r"herramienta\s+correspondiente|"
    r"set_document_sections|"
    r"set_cover_page_fields|"
    r"cambios\s+preparados|"
    r"generando\s+borrador|"
    r"modo\s+texto|"
    r"we\s+need\s+to\s+output|"
    r"we\s+are\s+asked|"
    r"the\s+original\s+selected|"
    r"output\s+only|"
    r"without\s+explanations|"
    r"título\s+sugerido\s*:|"
    r"titulo\s+sugerido\s*:|"
    r"contenido\s*:\s*$|"
    r"aspecto\s*\||"
    r"detalle\s*\||"
    r"palabras\s+actuales|"
    r"palabras\s+propuestas|"
    r"acción\s+requerida|"
    r"mejoras\s+incorporadas|"
    r"estructura\s+de\s+la\s+nueva|"
    r"lo\s+que\s+incluye\s+la\s+nueva|"
    r"versión\s+anterior|"
    r"versión\s+propuesta|"
    r"📋|⚠️|👉|✅|✓\s+[^;]{0,80};\s*"
    r")",
    re.IGNORECASE,
)

_CHANGE_SUMMARY_TABLE_RE = re.compile(
    r"^\s*\|?\s*(?:aspecto|sección|acción|palabras)\s*\|",
    re.IGNORECASE | re.MULTILINE,
)

_META_MARKERS_SUBSTR = (
    "we need to output",
    "we are asked",
    "the original selected",
    "pendiente de aprobación",
    "aplicar cambios",
    "cambios pendientes",
    "titulo sugerido",
    "título sugerido",
    "rewrite_section",
    "find_web_image",
    "razonando",
    "set_document_sections",
    "herramienta correspondiente",
    "he identificado la sección",
    "propuesta de reescritura",
    "cambios preparados",
)


def _strip_fences(text: str) -> str:
    t = text.strip()
    if t.startswith("```"):
        t = re.sub(r"^```\w*\n?", "", t)
        t = re.sub(r"\n?```$", "", t).strip()
    return t


def _extract_after_contenido_label(text: str) -> str:
    """Si el modelo etiquetó «Contenido:», conserva solo lo que sigue."""
    m = re.search(r"(?im)^\s*contenido\s*:\s*\n", text)
    if m:
        return text[m.end() :].strip()
    return text


def _drop_meta_lines(text: str) -> str:
    kept: list[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            if kept and kept[-1] != "":
                kept.append("")
            continue
        if _META_LINE_RE.match(stripped):
            continue
        low = stripped.lower()
        if any(m in low for m in _META_MARKERS_SUBSTR) and len(stripped) < 240:
            continue
        if _CHANGE_SUMMARY_TABLE_RE.match(stripped):
            continue
        if re.match(r"^[\s|:\-]+$", stripped) and "|" in stripped:
            continue
        kept.append(line)
    out = "\n".join(kept).strip()
    return re.sub(r"\n{3,}", "\n\n", out)


def _drop_change_summary_blocks(text: str) -> str:
    """Quita bloques tipo tabla «Aspecto | Detalle» de resúmenes de IA."""
    lines = text.splitlines()
    out: list[str] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if _CHANGE_SUMMARY_TABLE_RE.match(line.strip()):
            while i < len(lines) and (
                "|" in lines[i] or _CHANGE_SUMMARY_TABLE_RE.match(lines[i].strip()) or not lines[i].strip()
            ):
                i += 1
            continue
        out.append(line)
        i += 1
    return "\n".join(out).strip()


def sanitize_section_markdown(raw: str) -> str:
    """Cuerpo de apartado: solo texto publicable, sin narración ni resúmenes de cambio."""
    if not raw or not str(raw).strip():
        return ""
    text = _THINK_TAG_RE.sub("", str(raw))
    text = _BRACKET_BLOCK_RE.sub("", text)
    text = _strip_fences(text)
    text = _extract_after_contenido_label(text)
    text = _drop_change_summary_blocks(text)
    text = _drop_meta_lines(text)
    return text.strip()


def sanitize_agent_chat_response(raw: str) -> str:
    """Mensaje visible al usuario en el chat del editor."""
    if not raw or not str(raw).strip():
        return ""
    text = sanitize_section_markdown(raw)
    # Párrafos cortos que solo repiten «aplicar cambios».
    parts = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    filtered = []
    for part in parts:
        low = part.lower()
        if len(part) < 280 and (
            "pendiente de aprobación" in low
            or ("aplicar cambios" in low and "palabras" not in low and len(part) < 120)
        ):
            continue
        filtered.append(part)
    return "\n\n".join(filtered).strip()


def looks_like_process_narration(text: str) -> bool:
    """True si el texto parece narración de proceso, no respuesta útil al usuario."""
    if not text or not text.strip():
        return True
    low = text.lower()
    if re.search(
        r"ahora\s+preparo|he\s+preparado|quedó\s+preparad|ejecuto\s+la\s+herramienta|"
        r"antes\s+de\s+redactar|necesito\s+obtener\s+el\s+uuid",
        low,
    ):
        return True
    hits = sum(1 for m in _META_MARKERS_SUBSTR if m in low)
    if hits >= 2:
        return True
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if not lines:
        return True
    meta_lines = sum(1 for ln in lines if _META_LINE_RE.match(ln))
    return meta_lines >= max(2, len(lines) // 2)


def sanitize_prepare_section_bodies(bodies: list[str]) -> list[str]:
    """Limpia cada cuerpo antes de persistir en ProjectSection (job prepare)."""
    return [sanitize_section_markdown(b) for b in bodies]


def clean_prepare_draft_markdown(raw: str) -> str:
    """Borrador markdown del job prepare (streaming fallback)."""
    text = _THINK_TAG_RE.sub("", raw)
    text = _BRACKET_BLOCK_RE.sub("", text)

    heading = re.search(r"^#{1,6}\s", text, re.MULTILINE)
    if heading and heading.start() > 0:
        preamble = text[: heading.start()]
        if not re.search(r"[A-ZÁÉÍÓÚa-záéíóú]{10,}", preamble.replace("\n", " ")):
            text = text[heading.start() :]
        else:
            non_bracket = _BRACKET_BLOCK_RE.sub("", preamble).strip()
            if not non_bracket:
                text = text[heading.start() :]

    text = sanitize_section_markdown(text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()
