"""Requirements brief helpers: attachment text extraction and AI suggestions.

The brief (``ProjectRequirements``) has seven free-text fields. ``build_brief_prompt``
asks the model to propose values for some of them from the project name, the template,
a short user description, the fields already written and the uploaded attachments.
"""

from __future__ import annotations

import io
import json
import mimetypes
import re
import zipfile
from xml.etree import ElementTree

BRIEF_FIELDS: tuple[str, ...] = (
    "objetivo",
    "audiencia",
    "tono",
    "contexto",
    "historias",
    "ideas",
    "documentos",
)

FIELD_GUIDE = {
    "objetivo": "Qué resultado concreto debe lograr el documento. 1–2 frases.",
    "audiencia": "Quién lo leerá y qué sabe del tema. Una frase corta.",
    "tono": "Tono y estilo de redacción. 3–8 palabras (ej. 'formal y académico, en tercera persona').",
    "contexto": "Situación actual, por qué se escribe y alcance. 2–5 frases.",
    "historias": "Antecedentes, decisiones previas o restricciones heredadas. 1–4 frases.",
    "ideas": "Puntos clave, hipótesis o mensajes que no pueden faltar. Lista con guiones, 3–6 ítems.",
    "documentos": "Fuentes, normas o materiales a considerar. Lista con guiones.",
}

MAX_FIELD_CHARS = 1500
MAX_SOURCE_CHARS = 14000
MAX_PDF_PAGES = 40

ALLOWED_ATTACHMENT_MIMES = {
    "application/pdf",
    "text/plain",
    "text/markdown",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

_EXTENSION_MIMES = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".markdown": "text/markdown",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def resolve_attachment_mime(filename: str, declared: str) -> str:
    """Browsers often send '' or application/octet-stream (e.g. .md on Windows): fall back to the extension."""
    mime = (declared or "").split(";")[0].strip().lower()
    if mime in ALLOWED_ATTACHMENT_MIMES:
        return mime
    name = (filename or "").lower()
    for ext, ext_mime in _EXTENSION_MIMES.items():
        if name.endswith(ext):
            return ext_mime
    guessed, _ = mimetypes.guess_type(name)
    return (guessed or mime or "").lower()


# --------------------------------------------------------------------------- #
# Text extraction                                                              #
# --------------------------------------------------------------------------- #


def _decode_text(raw: bytes) -> str:
    for enc in ("utf-8", "utf-16", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def _extract_pdf(raw: bytes) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:  # pragma: no cover - dependency missing
        return ""
    try:
        reader = PdfReader(io.BytesIO(raw))
        parts = []
        for page in reader.pages[:MAX_PDF_PAGES]:
            try:
                parts.append(page.extract_text() or "")
            except Exception:
                continue
        return "\n".join(p for p in parts if p.strip())
    except Exception:
        return ""


_W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _extract_docx(raw: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            xml = zf.read("word/document.xml")
        root = ElementTree.fromstring(xml)
    except Exception:
        return ""
    paragraphs = []
    for p in root.iter(f"{_W_NS}p"):
        text = "".join(t.text or "" for t in p.iter(f"{_W_NS}t"))
        if text.strip():
            paragraphs.append(text)
    return "\n".join(paragraphs)


def extract_text(raw: bytes, mime_type: str) -> str:
    """Plain text from an attachment. Returns '' when the format can't be read (never raw bytes)."""
    if not raw:
        return ""
    mime = (mime_type or "").lower()
    if mime in {"text/plain", "text/markdown"} or mime.startswith("text/"):
        return _decode_text(raw)
    if mime == "application/pdf":
        return _extract_pdf(raw)
    if mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        return _extract_docx(raw)
    # Legacy .doc and anything else: no reliable pure-Python extractor.
    return ""


def normalize_whitespace(text: str) -> str:
    text = re.sub(r"[ \t ]+", " ", text or "")
    text = re.sub(r"\n\s*\n\s*\n+", "\n\n", text)
    return text.strip()


# --------------------------------------------------------------------------- #
# Prompt                                                                       #
# --------------------------------------------------------------------------- #

SYSTEM_PROMPT = (
    "Eres un asistente que ayuda a preparar el brief de un documento antes de redactarlo con IA. "
    "Respondes SIEMPRE en español y SOLO con un objeto JSON válido, sin texto adicional ni bloques de código.\n"
    "Reglas:\n"
    "- Devuelve exactamente las claves que se te piden, con valores de tipo string.\n"
    "- Basa el contenido en la información proporcionada (descripción, campos existentes y archivos).\n"
    "- No inventes datos concretos (cifras, fechas, nombres propios, instituciones, enlaces) que no aparezcan "
    "en la información. Si no hay base suficiente para un campo de contenido (contexto, historias, ideas, "
    "documentos), devuelve una cadena vacía.\n"
    "- Para objetivo, audiencia y tono puedes proponer valores razonables según el tipo de documento.\n"
    "- Sé concreto y útil; evita relleno y frases genéricas.\n"
    "- Mantén coherencia con los campos que el usuario ya escribió y no los repitas."
)


def build_brief_prompt(
    *,
    project_name: str,
    template_label: str,
    template_guide: str,
    sections: list[str],
    description: str,
    current: dict[str, str],
    fields: list[str],
    sources: list[tuple[str, str]],
) -> tuple[str, str]:
    lines = [f"Documento: «{project_name or 'Sin nombre'}»", f"Tipo de documento: {template_label}"]
    if template_guide:
        lines.append(f"Guía de la plantilla: {template_guide}")
    if sections:
        lines.append("Secciones previstas: " + "; ".join(sections[:30]))
    if description:
        lines += ["", "Descripción del usuario:", description]

    filled = {k: v for k, v in current.items() if k in BRIEF_FIELDS and v.strip() and k not in fields}
    if filled:
        lines += ["", "Campos que el usuario ya completó (no los cambies):"]
        lines += [f"- {k}: {v.strip()}" for k, v in filled.items()]

    if sources:
        lines += ["", "Contenido de los archivos adjuntos:"]
        for name, text in sources:
            lines += [f"--- {name} ---", text]

    lines += ["", "Completa estas claves:"]
    lines += [f'- "{f}": {FIELD_GUIDE[f]}' for f in fields]
    lines += ["", "Responde solo con el JSON."]
    return SYSTEM_PROMPT, "\n".join(lines)


def clip_sources(sources: list[tuple[str, str]], budget: int = MAX_SOURCE_CHARS) -> list[tuple[str, str]]:
    """Share the character budget between attachments so one large file doesn't crowd out the rest."""
    usable = [(n, normalize_whitespace(t)) for n, t in sources if t and t.strip()]
    if not usable:
        return []
    per_file = max(1500, budget // len(usable))
    out, used = [], 0
    for name, text in usable:
        room = min(per_file, budget - used)
        if room <= 0:
            break
        chunk = text[:room]
        if len(text) > room:
            chunk += "\n[…recortado]"
        out.append((name, chunk))
        used += len(chunk)
    return out


# --------------------------------------------------------------------------- #
# Response parsing                                                             #
# --------------------------------------------------------------------------- #


def parse_brief_json(raw: str, fields: list[str]) -> dict[str, str] | None:
    text = (raw or "").strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.IGNORECASE).strip()
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(text[start : end + 1])
    except (ValueError, TypeError):
        return None
    if not isinstance(data, dict):
        return None
    out: dict[str, str] = {}
    for f in fields:
        val = data.get(f)
        if isinstance(val, list):
            # Models often prefix items with their own bullet («- idea»): strip it or the field shows «- - idea».
            items = (re.sub(r"^(?:[-*•]\s+)+", "", str(x).strip()).strip() for x in val)
            val = "\n".join(f"- {item}" for item in items if item)
        if isinstance(val, str) and val.strip() and not _is_no_data_placeholder(val):
            out[f] = val.strip()[:MAX_FIELD_CHARS]
    return out


# Models often answer "no data" with a sentence instead of the empty string the prompt asks for.
# Shown as a filled field, it reads like content and hides that the user still has to write it.
_NO_DATA_RE = re.compile(
    r"^[-*•\s]*(?:"
    # Statements about the input itself («No se proporcionan antecedentes…»).
    r"no\s+se\s+(?:proporcion|indic|especific|mencion|incluy|detall|encontr|aport|describ)\w*"
    r"|no\s+(?:hay|existe[n]?|se\s+dispone\s+de|cuenta\s+con)\s+(?:suficiente\s+)?"
    r"(?:informaci[óo]n|datos|detalles|antecedentes|historias|documentos)"
    r"|sin\s+(?:informaci[óo]n|datos|detalles|historias|antecedentes|documentos)"
    r"|informaci[óo]n\s+no\s+(?:disponible|proporcionada)"
    r"|(?:n/?a|ninguno|ninguna|no\s+aplica)[.\s]*$"
    r")",
    re.IGNORECASE,
)


def _is_no_data_placeholder(value: str) -> bool:
    """True for short "nothing was provided" answers, which must stay empty for the user to fill."""
    text = value.strip()
    return len(text) <= 240 and bool(_NO_DATA_RE.match(text))
