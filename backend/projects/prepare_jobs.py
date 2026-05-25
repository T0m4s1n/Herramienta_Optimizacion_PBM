import json
import re
import threading
import time
import uuid

from django.db import close_old_connections, transaction
from django.utils import timezone

from backend.ai_config import get_ai_config

from .ai_provider import (
    AIProviderError,
    AIProviderStreamChunk,
    chat_completion_reasoning_with_tools,
    reasoning_completion_stream,
)
from .document_blocks import extract_section_style_data, section_payload_to_body
from .document_formats import build_format_prompt_section
from .document_template_styles import ai_style_hints_for_section
from .models import PrepareJob, Project, ProjectSection

# ---------------------------------------------------------------------------
# Tool definitions
# ---------------------------------------------------------------------------

SET_DOCUMENT_SECTIONS_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "set_document_sections",
        "description": (
            "OBLIGATORIO cuando el borrador esté listo: guarda el contenido de cada apartado. "
            "Usa `content_blocks` (formato estructurado, NO markdown libre en el chat). "
            "No repitas el título del apartado; la plantilla ya lo muestra. "
            "Cada bloque puede incluir un campo `style` opcional con tipografía. "
            "Los bloques tipo `image` o `diagram` deben usar la `url` devuelta por "
            "`find_web_image` o `create_diagram` respectivamente."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "sections": {
                    "type": "array",
                    "description": "Un elemento por cada sección de la plantilla, mismo orden (índice 0 = primera).",
                    "items": {
                        "type": "object",
                        "properties": {
                            "section_index": {
                                "type": "integer",
                                "minimum": 0,
                                "description": "Índice base 0 según la lista ordenada de la plantilla.",
                            },
                            "section_style": {
                                "type": "object",
                                "description": "Estilo tipográfico por defecto para todos los bloques de esta sección.",
                                "properties": {
                                    "font_family": {"type": "string"},
                                    "font_size_pt": {"type": "number"},
                                    "alignment": {"type": "string", "enum": ["left", "center", "right", "justify"]},
                                    "bold": {"type": "boolean"},
                                    "italic": {"type": "boolean"},
                                    "spacing_before_pt": {"type": "number"},
                                },
                            },
                            "content_blocks": {
                                "type": "array",
                                "description": "Bloques de contenido en orden de lectura.",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "type": {
                                            "type": "string",
                                            "enum": [
                                                "paragraph",
                                                "styled_paragraph",
                                                "heading",
                                                "bullet_list",
                                                "numbered_list",
                                                "blockquote",
                                                "image",
                                                "diagram",
                                            ],
                                        },
                                        "text": {"type": "string"},
                                        "level": {
                                            "type": "integer",
                                            "minimum": 1,
                                            "maximum": 6,
                                            "description": "Solo para heading.",
                                        },
                                        "items": {
                                            "type": "array",
                                            "items": {"type": "string"},
                                            "description": "Viñetas o lista numerada.",
                                        },
                                        "url": {
                                            "type": "string",
                                            "description": "URL devuelta por find_web_image o create_diagram.",
                                        },
                                        "alt": {"type": "string", "description": "Texto alternativo de la imagen."},
                                        "caption": {"type": "string", "description": "Pie de imagen."},
                                        "style": {
                                            "type": "object",
                                            "description": "Estilo tipográfico específico de este bloque (anula section_style).",
                                            "properties": {
                                                "font_family": {"type": "string"},
                                                "font_size_pt": {"type": "number"},
                                                "alignment": {"type": "string", "enum": ["left", "center", "right", "justify"]},
                                                "bold": {"type": "boolean"},
                                                "italic": {"type": "boolean"},
                                                "spacing_before_pt": {"type": "number"},
                                            },
                                        },
                                    },
                                    "required": ["type"],
                                },
                            },
                            "body_markdown": {
                                "type": "string",
                                "description": "Legacy: solo si no usas content_blocks.",
                            },
                        },
                        "required": ["section_index"],
                    },
                }
            },
            "required": ["sections"],
        },
    },
}

SET_STYLE_PROFILE_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "set_document_style_profile",
        "description": (
            "Define el perfil tipográfico global del documento. "
            "Llamar UNA sola vez, antes de set_document_sections. "
            "El perfil determina los defaults de todo el documento; "
            "cada sección puede sobreescribir con section_style y cada bloque con style."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "base_font_family": {
                    "type": "string",
                    "enum": [
                        "Times New Roman", "Arial", "Calibri", "Cambria",
                        "Georgia", "Verdana", "Helvetica", "Courier New",
                    ],
                    "description": "Fuente base para párrafos del cuerpo.",
                },
                "base_font_size_pt": {
                    "type": "number",
                    "minimum": 8,
                    "maximum": 36,
                    "description": "Tamaño de fuente base en puntos.",
                },
                "base_line_height": {
                    "type": "number",
                    "minimum": 1.0,
                    "maximum": 3.0,
                    "description": "Interlineado (1.5 = 1.5 líneas).",
                },
                "heading_font_family": {
                    "type": "string",
                    "enum": [
                        "Times New Roman", "Arial", "Calibri", "Cambria",
                        "Georgia", "Verdana", "Helvetica", "Courier New",
                    ],
                    "description": "Fuente para encabezados (puede coincidir con base).",
                },
                "paragraph_spacing_pt": {
                    "type": "number",
                    "minimum": 0,
                    "maximum": 72,
                    "description": "Espacio adicional después de cada párrafo en puntos.",
                },
            },
            "required": ["base_font_family", "base_font_size_pt"],
        },
    },
}

FIND_WEB_IMAGE_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "find_web_image",
        "description": (
            "Busca una imagen ilustrativa en Wikimedia Commons (licencias libres CC), "
            "la descarga y la registra como asset del proyecto. "
            "Devuelve la URL estable para usar en un bloque `image` dentro de set_document_sections. "
            "Usar solo cuando la imagen aportaría valor real a la sección (no decorativo)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Términos de búsqueda (inglés o español). Sé específico.",
                },
                "section_index": {
                    "type": "integer",
                    "description": "Índice de la sección donde se usará la imagen.",
                },
                "alt": {
                    "type": "string",
                    "description": "Descripción breve del contenido de la imagen para accesibilidad.",
                },
            },
            "required": ["query", "section_index", "alt"],
        },
    },
}

CREATE_DIAGRAM_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "create_diagram",
        "description": (
            "Renderiza un diagrama Mermaid como SVG vía Kroki y lo registra como asset. "
            "Devuelve la URL estable para usar en un bloque `diagram` dentro de set_document_sections. "
            "Usar para flujos, arquitecturas, secuencias o relaciones que sean más claros como diagrama."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "mermaid_source": {
                    "type": "string",
                    "description": "Código Mermaid válido (flowchart, sequenceDiagram, classDiagram, etc.).",
                },
                "section_index": {
                    "type": "integer",
                    "description": "Índice de la sección donde se usará el diagrama.",
                },
                "caption": {
                    "type": "string",
                    "description": "Pie de imagen descriptivo (obligatorio).",
                },
            },
            "required": ["mermaid_source", "section_index", "caption"],
        },
    },
}

def _set_cover_page_tool_for_template(template_id: str) -> dict | None:
    from .cover_page import cover_tool_properties, resolve_cover_layout_id

    layout_id = resolve_cover_layout_id(template_id, "PORTADA") or resolve_cover_layout_id(template_id, "RESUMEN")
    if not layout_id:
        return None
    return {
        "type": "function",
        "function": {
            "name": "set_cover_page_fields",
            "description": (
                "Actualiza la portada del documento según el layout de la plantilla. "
                "Envía solo campos inferidos del contexto; cadena vacía si no hay dato. "
                "NUNCA uses placeholders («NOMBRE DEL ESTUDIANTE», etc.). "
                "Opcionalmente bodyMarkdown para portada libre. "
                "No sobreescribas campos con confidence = 1.0. Una sola llamada antes de set_document_sections."
            ),
            "parameters": {
                "type": "object",
                "properties": cover_tool_properties(layout_id),
            },
        },
    }

ADD_CITATION_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "add_citation",
        "description": (
            "Agrega una referencia bibliográfica al panel de referencias del proyecto. "
            "Usar para fuentes reales y verificables que refuercen el contenido del documento. "
            "NO inventar DOIs ni URLs; usar null si no se tiene uno real."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "apa": {
                    "type": "string",
                    "description": "Referencia bibliográfica completa en formato APA 7.",
                },
                "authors": {"type": "string", "description": "Autores en formato APA."},
                "title": {"type": "string", "description": "Título de la obra."},
                "year": {"type": "string", "description": "Año de publicación."},
                "url": {"type": "string", "description": "URL real (null si desconocida)."},
                "doi": {"type": "string", "description": "DOI real (null si no existe)."},
            },
            "required": ["apa"],
        },
    },
}

_BASE_PREPARE_TOOLS = [
    SET_STYLE_PROFILE_TOOL,
    FIND_WEB_IMAGE_TOOL,
    CREATE_DIAGRAM_TOOL,
    ADD_CITATION_TOOL,
    SET_DOCUMENT_SECTIONS_TOOL,
]


def prepare_tools_for_project(template_id: str) -> list[dict]:
    tools = list(_BASE_PREPARE_TOOLS)
    cover_tool = _set_cover_page_tool_for_template(template_id)
    if cover_tool:
        tools.insert(1, cover_tool)
    return tools

_THESIS_COVER_FIELDS = ("title", "author1", "author2", "advisor", "university", "faculty", "program", "city", "year")

# ---------------------------------------------------------------------------
# Job state helper
# ---------------------------------------------------------------------------


def _set_job_state(
    *,
    job_id,
    status: str | None = None,
    phase: str | None = None,
    progress: int | None = None,
    message: str | None = None,
    error_code: str | None = None,
    reasoning_text: str | None = None,
    started_at=None,
    finished_at=None,
):
    updates: dict = {}
    if status is not None:
        updates["status"] = status
    if phase is not None:
        updates["phase"] = phase
    if progress is not None:
        updates["progress"] = max(0, min(100, int(progress)))
    if message is not None:
        updates["message"] = message
    if error_code is not None:
        updates["error_code"] = error_code
    if reasoning_text is not None:
        updates["reasoning_text"] = reasoning_text
    if started_at is not None:
        updates["started_at"] = started_at
    if finished_at is not None:
        updates["finished_at"] = finished_at
    if updates:
        # auto_now=True solo se dispara en Model.save(); con QuerySet.update() hay que
        # tocar updated_at manualmente para que la vista SSE detecte el cambio y emita
        # el evento de progreso al cliente.
        updates["updated_at"] = timezone.now()
        PrepareJob.objects.filter(id=job_id).update(**updates)


# ---------------------------------------------------------------------------
# Prompts
# ---------------------------------------------------------------------------


def _system_prompt_for_prepare_tools(format_section: str = "") -> str:
    format_block = f"\n\n{format_section}" if format_section else ""
    return (
        "Eres un redactor académico/profesional en español.\n\n"
        "FLUJO OBLIGATORIO:\n"
        "1. Llama `set_document_style_profile` UNA VEZ con el perfil tipográfico coherente con la plantilla y tono:\n"
        "   - thesis/report académico → Times New Roman 12 pt, interlineado 1.5\n"
        "   - memo/carta formal corta → Calibri o Arial 11 pt, interlineado 1.15\n"
        "   - proposal → Cambria o Calibri 11-12 pt\n"
        "   - No mezcles más de 2 familias tipográficas.\n"
        "   - Usa solo fuentes dentro de la whitelist del formato académico.\n\n"
        "1b. Si la plantilla incluye portada (herramienta set_cover_page_fields): llámala UNA VEZ antes de set_document_sections.\n"
        "   - Solo envía campos inferidos; vacío si no hay dato; sin placeholders genéricos.\n"
        "   - NO sobreescribas campos con confidence = 1.0 (confirmados por el usuario).\n"
        "   - Puedes usar bodyMarkdown para una portada distinta si el contexto lo pide (layout freeform).\n\n"
        "2. Opcionalmente llama `find_web_image` y/o `create_diagram` y/o `add_citation` según el contenido:\n"
        "   - Usa `find_web_image` cuando una imagen real ilustraría mejor la sección.\n"
        "   - Usa `create_diagram` para flujos, arquitecturas, secuencias o relaciones complejas.\n"
        "   - Usa `add_citation` para fuentes reales y verificables (no inventes DOIs/URLs).\n\n"
        "3. Llama `set_document_sections` con `sections` (section_index 0, 1, 2… alineado a la plantilla).\n"
        "   - Usa `content_blocks`: array con `type` (paragraph|styled_paragraph|heading|bullet_list|"
        "numbered_list|blockquote|image|diagram), `text` y opcionalmente `level`, `items`, `style`.\n"
        "   - Para imágenes/diagramas: tipo `image` o `diagram` con `url` (de find_web_image/create_diagram), "
        "`alt` y `caption`.\n"
        "   - Incluye `section_style` por sección y `style` por bloque cuando el estilo difiere del global.\n"
        "   - PORTADA / portada: NO incluyas en set_document_sections; set_cover_page_fields la gestiona.\n"
        "   - Cuerpo thesis/report: justificado.\n\n"
        "RESTRICCIONES:\n"
        "- NO devuelvas el documento como markdown en el chat; solo en set_document_sections.\n"
        "- No repitas el título del apartado en los bloques.\n"
        "- No inventes datos citables ni DOIs ficticios.\n"
        "- Máximo 12 llamadas a herramientas en total."
        f"{format_block}"
    )


def _system_prompt_for_prepare_stream_fallback() -> str:
    return (
        "Eres un asistente que ayuda a preparar un proyecto de redacción.\n"
        "Devuelve un borrador inicial en markdown: un encabezado `##` por cada sección de la plantilla, "
        "en el mismo orden, con el mismo texto de título que se te indicó, seguido del cuerpo de ese apartado."
    )


def _user_prompt_for_prepare(project: Project) -> str:
    """Prompt legado para fallback por streaming (markdown con ## por sección)."""
    req = getattr(project, "requirements", None)
    attachments = []
    if req is not None:
        attachments = list(req.attachments.all())

    section_titles = [
        section.title for section in project.sections.order_by("position", "id").all()
    ]
    parts = [
        f"Proyecto: {project.name}",
        f"Template: {project.template}",
        "Genera el documento completo en markdown. Para cada sección usa exactamente una línea:",
        "`## <título de sección>` (mismo título que abajo), luego el cuerpo en markdown.",
        "Orden obligatorio de secciones:",
        *[f"- {title}" for title in section_titles],
        "Requisitos:",
        f"- objetivo: {getattr(req, 'objetivo', '')}",
        f"- contexto: {getattr(req, 'contexto', '')}",
        f"- historias: {getattr(req, 'historias', '')}",
        f"- documentos: {getattr(req, 'documentos', '')}",
        f"- ideas: {getattr(req, 'ideas', '')}",
        f"- audiencia: {getattr(req, 'audiencia', '')}",
        f"- tono: {getattr(req, 'tono', '')}",
    ]
    if attachments:
        parts.append("Adjuntos:")
        for a in attachments:
            parts.append(f"- {a.filename} ({a.mime_type}, {a.size_bytes} bytes)")
    return "\n".join(parts).strip()


def _user_prompt_for_prepare_tools(project: Project, ordered_sections: list[ProjectSection]) -> str:
    """Instrucciones para tool calling: índices explícitos alineados con la plantilla."""
    base = _user_prompt_for_prepare(project)
    idx_lines = ["", "Índices para `set_document_sections` (section_index → título exacto):"]

    from .cover_page import resolve_cover_layout_id

    cover_layout_id = resolve_cover_layout_id(project.template, "PORTADA") or resolve_cover_layout_id(
        project.template, "RESUMEN"
    )

    for i, s in enumerate(ordered_sections):
        sec_key = s.title.strip().upper()
        managed_cover = cover_layout_id and (
            sec_key == "PORTADA" or (project.template != Project.TEMPLATE_THESIS and sec_key == "RESUMEN")
        )
        if managed_cover:
            idx_lines.append(
                f"  {i}: {s.title}  [gestionado por set_cover_page_fields — omitir en set_document_sections]"
            )
            continue
        idx_lines.append(f"  {i}: {s.title}")
        hint = ai_style_hints_for_section(project.template, s.title)
        if hint:
            idx_lines.append(f"      [estilo] {hint}")

    if cover_layout_id:
        cover = project.thesis_cover if isinstance(project.thesis_cover, dict) else {}
        conf = cover.get("confidence") if isinstance(cover.get("confidence"), dict) else {}
        updatable = [f for f in _THESIS_COVER_FIELDS if float(conf.get(f, 0.0)) < 1.0]
        locked = [f for f in _THESIS_COVER_FIELDS if float(conf.get(f, 0.0)) >= 1.0]
        idx_lines.append("")
        idx_lines.append(f"PORTADA ACTUAL (layout {cover_layout_id}):")
        if cover.get("bodyMarkdown"):
            idx_lines.append(f"  bodyMarkdown: {str(cover.get('bodyMarkdown'))[:200]}…")
        for field in _THESIS_COVER_FIELDS:
            c = float(conf.get(field, 0.0))
            v = cover.get(field, "")
            lock_str = " [FIJO]" if c >= 1.0 else f" [confianza: {c:.1f}]"
            idx_lines.append(f"  {field}: {v!r}{lock_str}")
        if updatable:
            idx_lines.append(
                f"Llama `set_cover_page_fields` para actualizar: {', '.join(updatable)}. "
                "Infiere del contexto; vacío si no hay dato."
            )
        if locked:
            idx_lines.append(f"NO modificar (usuario confirmó): {', '.join(locked)}.")

    return base + "\n".join(idx_lines)


# ---------------------------------------------------------------------------
# Draft cleanup
# ---------------------------------------------------------------------------

_THINK_TAG_RE = re.compile(r"<think>.*?</think>", re.DOTALL)
_BRACKET_BLOCK_RE = re.compile(r"\[(?:[^\[\]]|\n){40,}\]", re.DOTALL)


def _clean_draft(raw: str) -> str:
    cleaned = _THINK_TAG_RE.sub("", raw)
    cleaned = _BRACKET_BLOCK_RE.sub("", cleaned)

    heading = re.search(r"^#{1,6}\s", cleaned, re.MULTILINE)
    if heading and heading.start() > 0:
        preamble = cleaned[: heading.start()]
        if not re.search(r"[A-ZÁÉÍÓÚa-záéíóú]{10,}", preamble.replace("\n", " ")):
            cleaned = cleaned[heading.start() :]
        else:
            non_bracket = _BRACKET_BLOCK_RE.sub("", preamble).strip()
            if not non_bracket:
                cleaned = cleaned[heading.start() :]

    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def split_markdown_draft_into_section_bodies(draft: str, sections: list[ProjectSection]) -> list[str]:
    """
    Parte un markdown con encabezados ## en cuerpos paralelos a `sections` (mismo orden).
    Si no hay ##, todo el texto va al primer apartado (compat. respuestas sin estructura).
    Si hay más bloques ## que secciones, el excedente se concatena al último apartado.
    """
    raw = draft if isinstance(draft, str) else ""
    t = raw.strip()
    n = len(sections)
    if n == 0:
        return []
    if not t:
        return [""] * n

    pat = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)
    matches = list(pat.finditer(t))
    if not matches:
        bodies = [""] * n
        bodies[0] = raw
        return bodies

    segment_bodies: list[str] = []
    for i, m in enumerate(matches):
        start_body = m.end()
        end_body = matches[i + 1].start() if i + 1 < len(matches) else len(t)
        segment_bodies.append(t[start_body:end_body].strip())

    preamble = t[: matches[0].start()].strip()
    bodies: list[str] = [""] * n

    if preamble:
        bodies[0] = preamble

    for i in range(n):
        if i >= len(segment_bodies):
            break
        chunk = segment_bodies[i]
        if bodies[i]:
            bodies[i] = (bodies[i] + "\n\n" + chunk).strip() if chunk else bodies[i]
        else:
            bodies[i] = chunk

    if len(segment_bodies) > n:
        extra = "\n\n".join(segment_bodies[n:])
        bodies[n - 1] = (bodies[n - 1] + "\n\n" + extra).strip() if bodies[n - 1] else extra

    return bodies


# ---------------------------------------------------------------------------
# Apply helpers
# ---------------------------------------------------------------------------


def _apply_draft_to_project(project: Project, draft: str):
    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    if not sections:
        return
    bodies = split_markdown_draft_into_section_bodies(draft, sections)
    for s, body in zip(sections, bodies):
        s.body = body
    ProjectSection.objects.bulk_update(sections, ["body"])
    project = Project.objects.get(pk=project.pk)
    project.content = "\n\n".join(s.body for s in sections if s.body)
    project.status = Project.STATUS_READY
    project.editor_document_pm = {}
    project.save(update_fields=["content", "status", "editor_document_pm", "updated_at"])


def _apply_set_document_tool_message(project: Project, message: dict, *, job_id=None) -> bool:
    """
    Aplica `set_document_sections` desde un mensaje de assistant con tool_calls.
    Persiste body (markdown) y body_pm (metadatos de estilo por sección).
    Devuelve True si se persistió al menos un cuerpo de sección.
    """
    raw_calls = message.get("tool_calls")
    if not isinstance(raw_calls, list) or not raw_calls:
        return False

    rows = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    if not rows:
        return False

    touched = False
    for tc in raw_calls:
        if not isinstance(tc, dict):
            continue
        fn = tc.get("function")
        if not isinstance(fn, dict) or fn.get("name") != "set_document_sections":
            continue
        args_raw = fn.get("arguments")
        if not isinstance(args_raw, str):
            continue
        try:
            args = json.loads(args_raw)
        except json.JSONDecodeError:
            continue
        arr = args.get("sections")
        if not isinstance(arr, list):
            continue
        for item in arr:
            if not isinstance(item, dict):
                continue
            idx = item.get("section_index")
            body = section_payload_to_body(item)
            style_data = extract_section_style_data(item)
            if not body:
                continue
            try:
                ii = int(idx)
            except (TypeError, ValueError):
                continue
            if 0 <= ii < len(rows):
                if job_id is not None:
                    PrepareJob.objects.filter(id=job_id).update(current_section_index=ii)
                rows[ii].body = body
                if style_data:
                    rows[ii].body_pm = style_data
                touched = True

    if not touched:
        return False

    ProjectSection.objects.bulk_update(rows, ["body", "body_pm"])
    project.content = "\n\n".join(s.body for s in rows if s.body)
    project.status = Project.STATUS_READY
    project.editor_document_pm = {}
    project.save(update_fields=["content", "status", "editor_document_pm", "updated_at"])
    return True


def _apply_cover_page_tool_call(project: Project, args: dict) -> bool:
    """Aplica set_cover_page_fields (o legacy set_thesis_cover_fields)."""
    from .cover_page import (
        cover_section_title_for_template,
        merge_cover_from_ai,
        render_cover_body,
        resolve_cover_layout_id,
    )

    current = project.thesis_cover if isinstance(project.thesis_cover, dict) else {}
    layout_id = (
        (args.get("layoutId") or args.get("layout_id") or current.get("layoutId") or "").strip()
        or resolve_cover_layout_id(project.template, "PORTADA")
        or resolve_cover_layout_id(project.template, "RESUMEN")
        or "thesis_ucc"
    )

    updated, changed = merge_cover_from_ai(current, args, layout_id=layout_id)
    if not changed:
        return False

    portada_body = render_cover_body(updated)
    Project.objects.filter(pk=project.pk).update(thesis_cover=updated)
    cover_section_title = cover_section_title_for_template(project.template)
    if cover_section_title:
        ProjectSection.objects.filter(project=project, title__iexact=cover_section_title).update(body=portada_body)
    project.thesis_cover = updated
    return True


_apply_thesis_cover_tool_call = _apply_cover_page_tool_call


def _apply_style_profile(project_id, args: dict) -> None:
    """Guarda el perfil tipográfico global elegido por la IA en Project.editor_style_profile."""
    from .document_blocks import _ALLOWED_FONTS

    profile: dict = {}

    base_font = args.get("base_font_family")
    if isinstance(base_font, str) and base_font in _ALLOWED_FONTS:
        profile["baseFontFamily"] = base_font

    try:
        s = float(args.get("base_font_size_pt"))  # type: ignore[arg-type]
        if 8.0 <= s <= 36.0:
            profile["baseFontSizePt"] = s
    except (TypeError, ValueError):
        pass

    try:
        lh = float(args.get("base_line_height"))  # type: ignore[arg-type]
        if 1.0 <= lh <= 3.0:
            profile["baseLineHeight"] = lh
    except (TypeError, ValueError):
        pass

    heading_font = args.get("heading_font_family")
    if isinstance(heading_font, str) and heading_font in _ALLOWED_FONTS:
        profile["headingFontFamily"] = heading_font

    try:
        sp = float(args.get("paragraph_spacing_pt"))  # type: ignore[arg-type]
        if 0.0 <= sp <= 72.0:
            profile["paragraphSpacingPt"] = sp
    except (TypeError, ValueError):
        pass

    if profile:
        Project.objects.filter(pk=project_id).update(editor_style_profile=profile)


# ---------------------------------------------------------------------------
# Streaming fallback
# ---------------------------------------------------------------------------


def _run_streaming_prepare_fallback(*, job_id, project: Project, cfg, reasoning_effort: str) -> str:
    """Genera texto vía stream (sin tools) y devuelve el borrador limpio."""
    content_chunks: list[str] = []
    thinking_chunks: list[str] = []
    last_progress_bump = time.monotonic()
    last_cancel_check = time.monotonic()
    cancelled = False
    in_thinking = True
    inline_bracket_buf = ""
    inside_bracket = False

    _set_job_state(
        job_id=job_id,
        phase=PrepareJob.PHASE_THINKING,
        progress=65,
        message="Generando borrador (modo texto)",
    )

    for chunk in reasoning_completion_stream(
        system=_system_prompt_for_prepare_stream_fallback(),
        user=_user_prompt_for_prepare(project),
        model=cfg.prepare_model_name,
        reasoning_effort=reasoning_effort,
    ):
        if chunk.kind == "thinking" and chunk.delta:
            thinking_chunks.append(chunk.delta)
        elif chunk.kind == "content" and chunk.delta:
            if in_thinking:
                in_thinking = False
                _set_job_state(
                    job_id=job_id,
                    phase=PrepareJob.PHASE_DRAFT,
                    progress=80,
                    message="Generando borrador",
                    reasoning_text="".join(thinking_chunks),
                )
            content_chunks.append(chunk.delta)

            for ch in chunk.delta:
                if ch == "[":
                    inside_bracket = True
                    inline_bracket_buf = ""
                elif ch == "]" and inside_bracket:
                    inside_bracket = False
                    if len(inline_bracket_buf) >= 40:
                        thinking_chunks.append(inline_bracket_buf)
                    inline_bracket_buf = ""
                elif inside_bracket:
                    inline_bracket_buf += ch

        now_mono = time.monotonic()
        if now_mono - last_cancel_check >= 2.0:
            last_cancel_check = now_mono
            if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
                cancelled = True
                break

        if now_mono - last_progress_bump >= 1.0:
            last_progress_bump = now_mono
            if in_thinking:
                full_thinking = "".join(thinking_chunks)
                progress = min(79, 65 + len(full_thinking) // 500)
                _set_job_state(
                    job_id=job_id,
                    progress=progress,
                    message="Razonando...",
                    reasoning_text=full_thinking,
                )
            else:
                full_thinking = "".join(thinking_chunks)
                progress = min(95, 80 + len("".join(content_chunks)) // 400)
                _set_job_state(
                    job_id=job_id,
                    progress=progress,
                    message="Generando borrador (streaming)",
                    reasoning_text=full_thinking if full_thinking else None,
                )

    if cancelled:
        return ""

    if thinking_chunks:
        _set_job_state(job_id=job_id, reasoning_text="".join(thinking_chunks))

    return _clean_draft("".join(content_chunks))


# ---------------------------------------------------------------------------
# Multi-turn tool loop
# ---------------------------------------------------------------------------


def _run_tool_calling_loop(
    *,
    job_id,
    project: Project,
    cfg,
    ordered_sections: list[ProjectSection],
    reasoning_effort: str,
) -> bool:
    """Loop multi-turno con las 5 herramientas. Devuelve True si set_document_sections fue aplicado."""
    from .prepare_tools import add_citation, create_diagram, find_web_image

    format_section = build_format_prompt_section(
        project.document_format or "apa7",
        project.document_format_overrides if isinstance(project.document_format_overrides, dict) else None,
    )
    messages: list[dict] = [
        {"role": "system", "content": _system_prompt_for_prepare_tools(format_section)},
        {"role": "user", "content": _user_prompt_for_prepare_tools(project, ordered_sections)},
    ]

    MAX_ITER = 12
    tool_ok = False

    for iteration in range(MAX_ITER):
        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return False

        try:
            assistant_msg = chat_completion_reasoning_with_tools(
                messages=messages,
                tools=prepare_tools_for_project(project.template),
                tool_choice="auto",
                model=cfg.prepare_model_name,
                reasoning_effort=reasoning_effort,
            )
        except AIProviderError:
            raise

        messages.append({"role": "assistant", **assistant_msg})

        tool_calls = assistant_msg.get("tool_calls")
        if not isinstance(tool_calls, list) or not tool_calls:
            break

        tool_results: list[dict] = []
        for tc in tool_calls:
            if not isinstance(tc, dict):
                continue
            tc_id = tc.get("id") or f"call_{uuid.uuid4().hex[:8]}"
            fn = tc.get("function") or {}
            fn_name = fn.get("name") or ""
            try:
                args: dict = json.loads(fn.get("arguments") or "{}")
            except json.JSONDecodeError:
                args = {}

            if fn_name == "set_document_sections":
                with transaction.atomic():
                    proj = Project.objects.select_for_update().get(id=project.id)
                    applied = _apply_set_document_tool_message(proj, assistant_msg, job_id=job_id)
                tool_ok = applied
                result: dict = {"ok": applied}

            elif fn_name == "set_document_style_profile":
                _apply_style_profile(project.id, args)
                result = {"ok": True}

            elif fn_name in ("set_cover_page_fields", "set_thesis_cover_fields"):
                with transaction.atomic():
                    proj = Project.objects.select_for_update().get(id=project.id)
                    ok = _apply_cover_page_tool_call(proj, args)
                result = {"ok": ok}
                if ok:
                    _set_job_state(job_id=job_id, message="Portada actualizada")

            elif fn_name == "find_web_image":
                query = str(args.get("query") or "")[:200]
                alt = str(args.get("alt") or "imagen")[:200]
                _set_job_state(job_id=job_id, message=f"Buscando imagen: {query[:50]}")
                result = find_web_image(project=project, query=query, alt=alt)

            elif fn_name == "create_diagram":
                _set_job_state(job_id=job_id, message="Renderizando diagrama Mermaid...")
                result = create_diagram(
                    project=project,
                    mermaid_source=str(args.get("mermaid_source") or ""),
                    caption=str(args.get("caption") or ""),
                )

            elif fn_name == "add_citation":
                result = add_citation(project=project, reference=args)
                if "citation_id" in result:
                    _set_job_state(job_id=job_id, message="Referencia bibliográfica agregada")

            else:
                result = {"error": f"Herramienta desconocida: {fn_name}"}

            tool_results.append({
                "role": "tool",
                "tool_call_id": tc_id,
                "content": json.dumps(result, ensure_ascii=False),
            })

        messages.extend(tool_results)

        if tool_ok:
            break

        progress_pct = min(93, 68 + iteration * 3)
        _set_job_state(job_id=job_id, progress=progress_pct, message=f"Procesando contenido (paso {iteration + 1})")

    return tool_ok


# ---------------------------------------------------------------------------
# Main job runner
# ---------------------------------------------------------------------------


def run_prepare_job(job_id):
    close_old_connections()
    now = timezone.now()
    _set_job_state(job_id=job_id, status=PrepareJob.STATUS_RUNNING, phase=PrepareJob.PHASE_RECEIVE, progress=0, message="Iniciando", started_at=now)
    time.sleep(0.05)

    try:
        job = PrepareJob.objects.select_related("project").get(id=job_id)
    except PrepareJob.DoesNotExist:
        return

    if job.status == PrepareJob.STATUS_CANCELLED:
        return

    try:
        _set_job_state(job_id=job_id, phase=PrepareJob.PHASE_DOCS, progress=35, message="Leyendo anexos")
        time.sleep(0.05)

        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return

        _set_job_state(job_id=job_id, phase=PrepareJob.PHASE_SECTIONS, progress=60, message="Definiendo estructura")
        time.sleep(0.05)

        j = PrepareJob.objects.filter(id=job_id).first()
        if j is None or j.status == PrepareJob.STATUS_CANCELLED:
            return

        cfg = get_ai_config()
        job = PrepareJob.objects.select_related("project").get(id=job_id)
        project = job.project
        ordered_sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
        if not ordered_sections:
            raise AIProviderError("AI_PROVIDER_ERROR", "Project has no sections")

        _set_job_state(
            job_id=job_id,
            phase=PrepareJob.PHASE_THINKING,
            progress=68,
            message="Generando contenido (tool calling)",
        )

        reasoning_effort = (job.reasoning_effort or cfg.prepare_reasoning_effort or "high").strip()
        tool_ok = False
        try:
            tool_ok = _run_tool_calling_loop(
                job_id=job_id,
                project=project,
                cfg=cfg,
                ordered_sections=ordered_sections,
                reasoning_effort=reasoning_effort,
            )
        except AIProviderError:
            tool_ok = False

        if not tool_ok:
            _set_job_state(
                job_id=job_id,
                phase=PrepareJob.PHASE_DRAFT,
                progress=72,
                message="Reintentando en modo texto (streaming)",
            )
            draft_text = _run_streaming_prepare_fallback(
                job_id=job_id, project=project, cfg=cfg, reasoning_effort=reasoning_effort
            )
            if not draft_text:
                if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
                    return
                raise AIProviderError("AI_PROVIDER_ERROR", "AI provider returned empty stream")

            with transaction.atomic():
                proj = Project.objects.select_for_update().get(id=project.id)
                _apply_draft_to_project(proj, draft_text)

        finished = timezone.now()
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_DONE, phase=PrepareJob.PHASE_DRAFT, progress=100, message="Listo para editar", finished_at=finished, error_code=None)
    except AIProviderError as e:
        finished = timezone.now()
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_FAILED, progress=80, message="Error en procesamiento", finished_at=finished, error_code=e.code)
    except Exception:
        finished = timezone.now()
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_FAILED, progress=80, message="Error en procesamiento", finished_at=finished, error_code="PROCESSING_FAILED")


def enqueue_prepare_job(job_id):
    t = threading.Thread(target=run_prepare_job, args=(job_id,), daemon=True)
    t.start()
