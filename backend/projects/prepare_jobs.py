import json
import re
import threading
import time
import uuid

from django.db import close_old_connections, transaction
from django.utils import timezone

from backend.ai_config import get_ai_config

from .ai_provider import AIProviderError, chat_completion_reasoning_with_tools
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
                                                "table",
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
                                        "headers": {
                                            "type": "array",
                                            "items": {"type": "string"},
                                            "description": "Encabezados de columna para tipo table.",
                                        },
                                        "rows": {
                                            "type": "array",
                                            "items": {
                                                "type": "array",
                                                "items": {"type": "string"},
                                            },
                                            "description": "Filas de datos para tipo table. Cada elemento es array de celdas.",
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

_FAST_PREPARE_TOOLS = [
    SET_STYLE_PROFILE_TOOL,
    SET_DOCUMENT_SECTIONS_TOOL,
]


def prepare_tools_for_project(template_id: str, *, extensive: bool = False) -> list[dict]:
    base = _BASE_PREPARE_TOOLS if extensive else _FAST_PREPARE_TOOLS
    tools = list(base)
    cover_tool = _set_cover_page_tool_for_template(template_id)
    if cover_tool:
        tools.insert(1, cover_tool)
    return tools


def _draft_is_substantive(draft: str, section_count: int) -> bool:
    """True si el borrador parece listo (evita bucle lento de tools)."""
    cleaned = _clean_draft(draft if isinstance(draft, str) else "")
    n = max(1, int(section_count))
    min_chars = max(160, n * 30)
    if len(cleaned) < min_chars:
        return False
    if re.search(r"^##\s+\S", cleaned, re.MULTILINE):
        return len(cleaned) >= max(120, n * 20)
    return len(cleaned) >= max(320, n * 70)


def _clip_field(text: str, limit: int = 900) -> str:
    t = (text or "").strip()
    if len(t) <= limit:
        return t
    return t[: limit - 1] + "…"


def _compact_user_prompt_for_prepare(project: Project) -> str:
    """Prompt de prepare acotado para reducir tokens de entrada y latencia."""
    req = getattr(project, "requirements", None)
    section_titles = [
        section.title for section in project.sections.order_by("position", "id").all()
    ]
    parts = [
        f"Proyecto: {project.name}",
        f"Plantilla: {project.template}",
        "Genera TODO el documento en markdown: una línea `## <título>` por sección (títulos exactos abajo) y cuerpo debajo.",
        "2-4 párrafos por apartado de cuerpo; empieza en el primer `##`.",
        "Secciones en orden:",
        *[f"- {title}" for title in section_titles],
    ]
    if req is not None:
        parts.extend(
            [
                "Contexto:",
                f"objetivo: {_clip_field(getattr(req, 'objetivo', ''), 500)}",
                f"contexto: {_clip_field(getattr(req, 'contexto', ''), 700)}",
                f"ideas: {_clip_field(getattr(req, 'ideas', ''), 500)}",
                f"audiencia: {_clip_field(getattr(req, 'audiencia', ''), 300)}",
                f"tono: {_clip_field(getattr(req, 'tono', ''), 200)}",
            ]
        )
    return "\n".join(parts).strip()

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
# Reasoning effort (prepare)
# ---------------------------------------------------------------------------

_PREPARE_DISALLOWED_EFFORTS = frozenset({"low", "minimal", "none"})


def _effective_prepare_reasoning_effort(job_effort: str, cfg) -> str:
    """Nunca usar modo bajo en preparación de documento (párrafos cortos)."""
    effort = (job_effort or cfg.prepare_reasoning_effort or "high").strip().lower()
    if effort in _PREPARE_DISALLOWED_EFFORTS:
        return "medium"
    return effort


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
        "numbered_list|blockquote|table|image|diagram), `text` y opcionalmente `level`, `items`, "
        "`headers`+`rows` (para tabla), `style`.\n"
        "   - Para tablas: tipo `table` con `headers` (array de strings) y `rows` (array de arrays de strings).\n"
        "   - Para imágenes/diagramas: tipo `image` o `diagram` con `url` (de find_web_image/create_diagram), "
        "`alt` y `caption`.\n"
        "   - Incluye `section_style` por sección y `style` por bloque cuando el estilo difiere del global.\n"
        "   - PORTADA / portada: NO incluyas en set_document_sections; set_cover_page_fields la gestiona.\n"
        "   - Cuerpo thesis/report: justificado.\n\n"
        "RESTRICCIONES:\n"
        "- NO devuelvas el documento como markdown en el chat; solo en set_document_sections.\n"
        "- PROHIBIDO en content_blocks.text: narración («Ahora preparo», «Listo», «He identificado la sección», "
        "«usando la herramienta», tablas Aspecto|Detalle, «pendiente de aprobación», «Aplicar cambios»).\n"
        "- Solo texto publicable del apartado (párrafos académicos, listas, citas, imágenes). Sin meta ni instrucciones.\n"
        "- Deja el campo content del mensaje vacío o null; usa únicamente tool_calls.\n"
        "- No repitas el título del apartado en los bloques.\n"
        "- No inventes datos citables ni DOIs ficticios.\n"
        "- Máximo 12 llamadas a herramientas en total.\n"
        "- EXTENSIÓN: cada apartado de cuerpo (no portada) debe tener al menos 4 párrafos "
        "sustantivos o equivalente en listas/citas; desarrolla con detalle académico, no resúmenes de una línea.\n"
        "- PROHIBICIÓN ABSOLUTA: NUNCA escribas código fuente de diagramas (Mermaid, "
        "GraphViz, PlantUML, ASCII art) como texto del documento. Si una sección necesita "
        "un diagrama, LLAMA `create_diagram` con el código Mermaid válido. "
        "El usuario NO debe ver las palabras 'mermaid', 'graph TD', 'flowchart' en su documento.\n"
        "- PROHIBICIÓN ABSOLUTA: NUNCA escribas URLs de imágenes en content_blocks. "
        "Si necesitas una imagen, LLAMA `find_web_image` y usa el asset_id devuelto.\n"
        "- Para METODOLOGIA, PLANTEAMIENTO DEL PROBLEMA, MECANISMO DE ACCIÓN, FLUJO DE PROCESO, "
        "llama create_diagram SIEMPRE si hay una relación de flujo o proceso que describir.\n"
        f"{format_block}"
    )


def _system_prompt_for_prepare_stream_fallback(*, extensive: bool = False) -> str:
    depth = (
        "3-5 párrafos sustantivos por apartado de cuerpo."
        if extensive
        else "2-3 párrafos claros por apartado de cuerpo."
    )
    return (
        "Eres un redactor académico en español.\n"
        "Devuelve SOLO markdown: `## <título exacto>` + cuerpo por cada sección, mismo orden que el usuario.\n"
        f"{depth} Sin narrar el proceso ni meta-texto. Empieza en el primer `##`."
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

def _clean_draft(raw: str) -> str:
    from .ai_output_sanitize import clean_prepare_draft_markdown

    return clean_prepare_draft_markdown(raw)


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
    from .ai_output_sanitize import looks_like_process_narration, sanitize_section_markdown

    if not matches:
        bodies = [""] * n
        cleaned = sanitize_section_markdown(raw)
        if cleaned and not looks_like_process_narration(cleaned):
            bodies[0] = cleaned
        return bodies

    segment_bodies: list[str] = []
    for i, m in enumerate(matches):
        start_body = m.end()
        end_body = matches[i + 1].start() if i + 1 < len(matches) else len(t)
        segment_bodies.append(sanitize_section_markdown(t[start_body:end_body].strip()))

    preamble = sanitize_section_markdown(t[: matches[0].start()].strip())
    bodies: list[str] = [""] * n

    if preamble and not looks_like_process_narration(preamble):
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


def _sanitize_mermaid_in_body(body: str, project) -> str:
    """Convert any raw Mermaid blocks remaining in a section body to rendered assets.

    Called as a safety net after both the draft path and tool-calling path,
    in case the AI wrote mermaid as text instead of calling create_diagram.
    On any failure the block is removed (empty string) — never leave raw code.
    """
    import re as _sre
    from .prepare_tools import create_diagram

    _KW = (
        r'(?:graph|flowchart|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?'
        r'|erDiagram|gantt|mindmap|pie|gitGraph)'
    )
    fenced = _sre.compile(
        r'`{3,}[ \t]*mermaid[ \t]*\n([\s\S]*?)`{3,}'
        r'|`{3,}[ \t]*\n(' + _KW + r'\b[\s\S]*?)`{3,}',
        _sre.IGNORECASE,
    )
    bare = _sre.compile(
        r'(?:(?:^|\n)[ \t]*mermaid[ \t]*\n)((' + _KW + r'\b)[^\n]*(?:\n(?![ \t]*\n|`{3}).*)*)',
        _sre.IGNORECASE | _sre.MULTILINE,
    )

    def _render(src: str) -> str:
        src = src.strip()
        if not src:
            return ""
        caption = src.split("\n")[0].strip()[:100] or "Diagrama"
        try:
            result = create_diagram(project=project, mermaid_source=src, caption=caption)
            url = result.get("url", "")
            return f"![{caption}]({url})" if url else ""
        except Exception:
            return ""

    def _sub_fenced(m):
        return _render(m.group(1) or m.group(2) or "")

    def _sub_bare(m):
        return _render(m.group(1) or "")

    result = fenced.sub(_sub_fenced, body)
    result = bare.sub(_sub_bare, result)
    return result


def _apply_draft_to_project(project: Project, draft: str):
    from .ai_output_sanitize import sanitize_prepare_section_bodies

    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    if not sections:
        return
    bodies = sanitize_prepare_section_bodies(
        split_markdown_draft_into_section_bodies(_clean_draft(draft), sections)
    )
    sanitized_bodies = [
        _sanitize_mermaid_in_body(body, project) if body else body
        for body in bodies
    ]
    for s, body in zip(sections, sanitized_bodies):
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
            body = _sanitize_mermaid_in_body(body, project)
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
# Prepare generation (blocking primero, stream como respaldo)
# ---------------------------------------------------------------------------


def _run_blocking_prepare(*, job_id, project: Project, cfg, extensive: bool) -> str:
    from .ai_provider import prepare_chat_completion

    _set_job_state(
        job_id=job_id,
        phase=PrepareJob.PHASE_DRAFT,
        progress=74,
        message="Generando borrador",
        reasoning_text="",
    )
    result = prepare_chat_completion(
        system=_system_prompt_for_prepare_stream_fallback(extensive=extensive),
        user=_compact_user_prompt_for_prepare(project),
    )
    return _clean_draft(result.text or "")


def _run_streaming_prepare_fallback(*, job_id, project: Project, cfg, reasoning_effort: str, extensive: bool = False) -> str:
    """Genera borrador por stream SIN thinking en la API (el razonamiento no va al documento)."""
    from .ai_provider import document_completion_stream

    del reasoning_effort  # no activar thinking en creación de documento

    content_chunks: list[str] = []
    last_progress_bump = time.monotonic()
    last_cancel_check = time.monotonic()
    cancelled = False

    _set_job_state(
        job_id=job_id,
        phase=PrepareJob.PHASE_DRAFT,
        progress=72,
        message="Generando borrador",
        reasoning_text="",
    )

    for chunk in document_completion_stream(
        system=_system_prompt_for_prepare_stream_fallback(extensive=extensive),
        user=_compact_user_prompt_for_prepare(project),
        model=cfg.prepare_model_name,
    ):
        if chunk.kind == "thinking":
            continue
        if chunk.delta:
            content_chunks.append(chunk.delta)

        now_mono = time.monotonic()
        if now_mono - last_cancel_check >= 2.0:
            last_cancel_check = now_mono
            if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
                cancelled = True
                break

        if now_mono - last_progress_bump >= 2.5:
            last_progress_bump = now_mono
            progress = min(94, 72 + len("".join(content_chunks)) // 500)
            _set_job_state(
                job_id=job_id,
                progress=progress,
                message="Generando borrador",
            )

    if cancelled:
        return ""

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
    tools: list[dict] | None = None,
    max_iterations: int = 12,
) -> bool:
    """Loop multi-turno con herramientas. Devuelve True si set_document_sections fue aplicado."""
    from .prepare_tools import add_citation, create_diagram, find_web_image

    extensive = reasoning_effort in ("high", "xhigh")
    active_tools = tools if tools is not None else prepare_tools_for_project(project.template, extensive=extensive)
    allowed_tool_names = {
        (t.get("function") or {}).get("name")
        for t in active_tools
        if isinstance(t, dict)
    }

    format_section = build_format_prompt_section(
        project.document_format or "apa7",
        project.document_format_overrides if isinstance(project.document_format_overrides, dict) else None,
    )
    messages: list[dict] = [
        {"role": "system", "content": _system_prompt_for_prepare_tools(format_section)},
        {"role": "user", "content": _user_prompt_for_prepare_tools(project, ordered_sections)},
    ]

    max_iter = max(1, min(int(max_iterations), 12))
    tool_ok = False

    for iteration in range(max_iter):
        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return False

        try:
            assistant_msg = chat_completion_reasoning_with_tools(
                messages=messages,
                tools=active_tools,
                tool_choice="auto",
                model=cfg.prepare_model_name,
                reasoning_effort=reasoning_effort,
                use_thinking=False,
            )
        except AIProviderError:
            raise

        # No reinyectar narración del asistente en el hilo (solo tool_calls cuenta).
        history_msg = dict(assistant_msg)
        if history_msg.get("tool_calls"):
            history_msg["content"] = None
        else:
            from .ai_output_sanitize import sanitize_agent_chat_response

            visible = sanitize_agent_chat_response((history_msg.get("content") or "").strip())
            history_msg["content"] = visible or None
        messages.append({"role": "assistant", **history_msg})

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
                if "find_web_image" not in allowed_tool_names:
                    result = {"skipped": True, "reason": "fast_prepare"}
                else:
                    query = str(args.get("query") or "")[:200]
                    alt = str(args.get("alt") or "imagen")[:200]
                    _set_job_state(job_id=job_id, message=f"Buscando imagen: {query[:50]}")
                    result = find_web_image(project=project, query=query, alt=alt)

            elif fn_name == "create_diagram":
                if "create_diagram" not in allowed_tool_names:
                    result = {"skipped": True, "reason": "fast_prepare"}
                else:
                    _set_job_state(job_id=job_id, message="Renderizando diagrama Mermaid...")
                    result = create_diagram(
                        project=project,
                        mermaid_source=str(args.get("mermaid_source") or ""),
                        caption=str(args.get("caption") or ""),
                    )

            elif fn_name == "add_citation":
                if "add_citation" not in allowed_tool_names:
                    result = {"skipped": True, "reason": "fast_prepare"}
                else:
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


def _default_style_profile_args(template_id: str) -> dict:
    """Perfil tipográfico por defecto sin llamada a la IA."""
    if template_id == Project.TEMPLATE_THESIS:
        return {
            "base_font_family": "Times New Roman",
            "base_font_size_pt": 12,
            "base_line_height": 1.5,
            "heading_font_family": "Times New Roman",
            "paragraph_spacing_pt": 6,
        }
    if template_id in (Project.TEMPLATE_MEMO, Project.TEMPLATE_CARTA):
        return {
            "base_font_family": "Calibri",
            "base_font_size_pt": 11,
            "base_line_height": 1.15,
            "heading_font_family": "Calibri",
        }
    return {
        "base_font_family": "Calibri",
        "base_font_size_pt": 11,
        "base_line_height": 1.5,
        "heading_font_family": "Calibri",
    }


def _is_brief_section_title(title: str) -> bool:
    return title.strip().lower() in ("brief inicial",) or "brief" in title.strip().lower()


def _should_clear_section_body_for_compose(title: str, template: str) -> bool:
    """Deja portada/brief intactos; el resto lo redacta el frontend en paralelo."""
    from .cover_page import cover_section_title_for_template

    if _is_brief_section_title(title):
        return False
    cover_title = cover_section_title_for_template(template)
    if cover_title and title.strip().upper() == cover_title.strip().upper():
        return False
    key = title.strip().upper()
    if "TABLA DE CONTENIDO" in key or key in ("INDICE", "ÍNDICE"):
        return False
    if "BIBLIOGRAF" in key or key in ("REFERENCIAS", "REFERENCES"):
        return False
    return True


def _run_light_prepare_setup(
    *,
    job_id,
    project: Project,
    ordered_sections: list[ProjectSection],
) -> None:
    """
    Prepare rápido: estilos + portada + vaciar cuerpos para que el frontend
    genere cada apartado en paralelo (sin borrador monolítico de IA).
    """
    from .cover_page import cover_section_title_for_template, render_cover_body

    _set_job_state(
        job_id=job_id,
        phase=PrepareJob.PHASE_SECTIONS,
        progress=72,
        message="Aplicando plantilla y portada",
    )

    _apply_style_profile(project.id, _default_style_profile_args(project.template))

    cover_title = cover_section_title_for_template(project.template)
    cover_body = ""
    if cover_title:
        thesis_cover = project.thesis_cover if isinstance(project.thesis_cover, dict) else {}
        if thesis_cover:
            cover_body = render_cover_body(thesis_cover)

    cleared: list[ProjectSection] = []
    for section in ordered_sections:
        if _should_clear_section_body_for_compose(section.title, project.template):
            section.body = ""
            cleared.append(section)
        elif cover_title and section.title.strip().upper() == cover_title.strip().upper() and cover_body:
            section.body = cover_body

    if cleared:
        ProjectSection.objects.bulk_update(cleared, ["body"])
    if cover_body and cover_title:
        ProjectSection.objects.filter(project=project, title__iexact=cover_title).update(body=cover_body)

    rows = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    content = "\n\n".join(s.body for s in rows if s.body)
    Project.objects.filter(pk=project.pk).update(
        content=content,
        status=Project.STATUS_DRAFT,
        editor_document_pm={},
    )

    _set_job_state(
        job_id=job_id,
        progress=96,
        message="Estructura lista; redactando secciones",
    )


def _generate_prepare_draft(
    *,
    job_id,
    project: Project,
    cfg,
    ordered_sections: list[ProjectSection],
    reasoning_effort: str,
    extensive: bool,
) -> None:
    """Modo normal: solo metadatos. Modo extenso: borrador + herramientas."""
    if not extensive:
        _run_light_prepare_setup(
            job_id=job_id,
            project=project,
            ordered_sections=ordered_sections,
        )
        return

    section_count = len(ordered_sections)
    draft_text = ""

    try:
        draft_text = _run_blocking_prepare(job_id=job_id, project=project, cfg=cfg, extensive=True)
    except AIProviderError:
        draft_text = _run_streaming_prepare_fallback(
            job_id=job_id,
            project=project,
            cfg=cfg,
            reasoning_effort=reasoning_effort,
            extensive=True,
        )

    if _draft_is_substantive(draft_text, section_count):
        with transaction.atomic():
            proj = Project.objects.select_for_update().get(id=project.id)
            _apply_draft_to_project(proj, draft_text)
        return

    if draft_text:
        with transaction.atomic():
            proj = Project.objects.select_for_update().get(id=project.id)
            _apply_draft_to_project(proj, draft_text)

    _set_job_state(
        job_id=job_id,
        phase=PrepareJob.PHASE_THINKING,
        progress=82,
        message="Completando con herramientas (modo extenso)",
    )
    tool_ok = False
    try:
        tool_ok = _run_tool_calling_loop(
            job_id=job_id,
            project=project,
            cfg=cfg,
            ordered_sections=ordered_sections,
            reasoning_effort=reasoning_effort,
            tools=prepare_tools_for_project(project.template, extensive=True),
            max_iterations=5,
        )
    except AIProviderError:
        tool_ok = False

    if tool_ok:
        return

    if not draft_text:
        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return
        raise AIProviderError("AI_PROVIDER_ERROR", "AI provider returned empty prepare output")


def run_prepare_job(job_id):
    close_old_connections()
    now = timezone.now()
    _set_job_state(job_id=job_id, status=PrepareJob.STATUS_RUNNING, phase=PrepareJob.PHASE_RECEIVE, progress=0, message="Iniciando", started_at=now)

    try:
        job = PrepareJob.objects.select_related("project").get(id=job_id)
    except PrepareJob.DoesNotExist:
        return

    if job.status == PrepareJob.STATUS_CANCELLED:
        return

    try:
        _set_job_state(job_id=job_id, phase=PrepareJob.PHASE_DOCS, progress=40, message="Preparando contexto")

        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return

        _set_job_state(job_id=job_id, phase=PrepareJob.PHASE_SECTIONS, progress=55, message="Generando documento")

        j = PrepareJob.objects.filter(id=job_id).first()
        if j is None or j.status == PrepareJob.STATUS_CANCELLED:
            return

        cfg = get_ai_config()
        job = PrepareJob.objects.select_related("project").get(id=job_id)
        project = job.project
        ordered_sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
        if not ordered_sections:
            raise AIProviderError("AI_PROVIDER_ERROR", "Project has no sections")

        reasoning_effort = _effective_prepare_reasoning_effort(job.reasoning_effort or "", cfg)
        extensive = reasoning_effort in ("high", "xhigh")

        _generate_prepare_draft(
            job_id=job_id,
            project=project,
            cfg=cfg,
            ordered_sections=ordered_sections,
            reasoning_effort=reasoning_effort,
            extensive=extensive,
        )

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
