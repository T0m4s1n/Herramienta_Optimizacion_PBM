"""
Tool schemas and dispatch handlers for the editor AI chat agent.

Each handler returns (result_text, label, project_patch):
  result_text  — content placed in the tool-result message for the LLM
  label        — short user-visible summary shown in the chip
  project_patch — dict of frontend-relevant field → new value
"""

import json
import uuid as _uuid
from typing import Any

from .chat_image_utils import parse_markdown_images
from .document_formats import FORMATS
from .models import Project, ProjectSection


# ──────────────────────────────────────────────────────────────
# OpenAI-compatible tool schemas
# ──────────────────────────────────────────────────────────────

CHAT_TOOLS: list[dict] = [
    {
        "type": "function",
        "function": {
            "name": "apply_document_format",
            "description": (
                "Cambia el formato académico del documento (APA 7, IEEE, MLA 9, Chicago, Vancouver). "
                "Úsalo cuando el usuario pida aplicar un formato específico."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "format_id": {
                        "type": "string",
                        "enum": ["apa7", "ieee", "mla9", "chicago_author_date", "vancouver"],
                        "description": "Identificador del formato académico.",
                    }
                },
                "required": ["format_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "apply_style_profile",
            "description": (
                "Aplica un perfil de estilo tipográfico: fuente, tamaño, interlineado, márgenes. "
                "Úsalo cuando el usuario mencione 'Times New Roman', 'interlineado 1.5', 'márgenes 2.5cm', etc."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "font_family": {
                        "type": "string",
                        "description": "Nombre de la fuente, p.ej. 'Times New Roman', 'Arial', 'Calibri'.",
                    },
                    "font_size_pt": {
                        "type": "number",
                        "description": "Tamaño de fuente en puntos, p.ej. 12.",
                    },
                    "line_spacing": {
                        "type": "number",
                        "description": "Interlineado como multiplicador, p.ej. 1.5, 2.0.",
                    },
                    "margin_cm": {
                        "type": "number",
                        "description": "Margen uniforme en centímetros, p.ej. 2.5.",
                    },
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "rewrite_section",
            "description": (
                "Reescribe el contenido de una sección del documento. "
                "Úsalo cuando el usuario pida mejorar, expandir, resumir o reformular una sección concreta."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "section_id": {
                        "type": "string",
                        "description": "UUID de la sección (preferir sobre section_index cuando esté disponible).",
                    },
                    "section_index": {
                        "type": "integer",
                        "description": "Índice 0-based de la sección (alternativa cuando no se conoce el UUID).",
                    },
                    "new_content": {
                        "type": "string",
                        "description": (
                            "Solo el cuerpo final del apartado en Markdown (sin «Titulo sugerido», "
                            "sin «Contenido:», sin narrar el proceso ni pedir «Aplicar cambios»). "
                            "Imágenes: ![alt](url) con la URL de find_web_image o create_diagram."
                        ),
                    },
                },
                "required": ["new_content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_citation",
            "description": (
                "Agrega una referencia bibliográfica a la biblioteca de citas del documento. "
                "Úsalo cuando el usuario pida agregar una cita o fuente."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "apa": {
                        "type": "string",
                        "description": "Cita formateada en APA 7 (texto completo de la referencia).",
                    },
                    "title": {
                        "type": "string",
                        "description": "Título de la obra (opcional, para metadatos).",
                    },
                    "authors": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Lista de autores (opcional).",
                    },
                    "year": {
                        "type": "integer",
                        "description": "Año de publicación (opcional).",
                    },
                },
                "required": ["apa"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_document_outline",
            "description": (
                "Devuelve el índice del documento: lista de secciones con id, título y conteo de palabras. "
                "Úsalo antes de modificar secciones para obtener sus UUIDs y conocer la estructura."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_thesis_cover",
            "description": (
                "Actualiza la portada del documento (campos o bodyMarkdown). "
                "Solo envía datos inferidos; vacío si no hay información. Sin placeholders."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "titulo": {"type": "string", "description": "Título de la tesis."},
                    "autor": {"type": "string", "description": "Nombre completo del autor."},
                    "institucion": {"type": "string", "description": "Nombre de la institución educativa."},
                    "carrera": {"type": "string", "description": "Nombre de la carrera o programa."},
                    "tutor": {"type": "string", "description": "Nombre del tutor o director."},
                    "ciudad": {"type": "string", "description": "Ciudad de presentación."},
                    "anio": {"type": "string", "description": "Año de presentación."},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "find_web_image",
            "description": (
                "Busca una imagen en Wikimedia Commons (licencia libre), la guarda como asset del proyecto "
                "y opcionalmente la inserta en una sección. Devuelve la URL para markdown ![alt](url). "
                "Úsala cuando una ilustración aporte valor al contenido."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Términos de búsqueda (específicos, en inglés o español).",
                    },
                    "alt": {
                        "type": "string",
                        "description": "Texto alternativo breve para accesibilidad.",
                    },
                    "section_id": {
                        "type": "string",
                        "description": "UUID de la sección donde insertar la imagen (opcional).",
                    },
                    "section_index": {
                        "type": "integer",
                        "description": "Índice 0-based de la sección (alternativa a section_id).",
                    },
                    "section_title": {
                        "type": "string",
                        "description": "Título del apartado (p. ej. «Justificación») si no tienes el UUID.",
                    },
                    "caption": {
                        "type": "string",
                        "description": "Pie de figura opcional (se añade debajo de la imagen).",
                    },
                },
                "required": ["query", "alt"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_diagram",
            "description": (
                "Renderiza un diagrama Mermaid como SVG (vía Kroki), lo guarda como asset y "
                "opcionalmente lo inserta en una sección. Para flujos, arquitecturas o secuencias."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "mermaid_source": {
                        "type": "string",
                        "description": "Código Mermaid válido (flowchart, sequenceDiagram, etc.).",
                    },
                    "caption": {
                        "type": "string",
                        "description": "Pie de figura descriptivo.",
                    },
                    "section_id": {
                        "type": "string",
                        "description": "UUID de la sección destino (opcional).",
                    },
                    "section_index": {
                        "type": "integer",
                        "description": "Índice 0-based de la sección (alternativa).",
                    },
                },
                "required": ["mermaid_source", "caption"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_project_name",
            "description": "Cambia el nombre o título del proyecto/documento.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "Nuevo nombre del proyecto.",
                    }
                },
                "required": ["name"],
            },
        },
    },
]


# ──────────────────────────────────────────────────────────────
# Dispatcher
# ──────────────────────────────────────────────────────────────

def dispatch_chat_tool(project: Project, fn_name: str, fn_args: dict) -> tuple[str, str, dict]:
    """Route to the appropriate handler. Never raises — returns (text, label, patch)."""
    handlers = {
        "apply_document_format": _apply_document_format,
        "apply_style_profile": _apply_style_profile,
        "rewrite_section": _rewrite_section,
        "add_citation": _add_citation,
        "get_document_outline": _get_document_outline,
        "update_thesis_cover": _update_thesis_cover,
        "set_project_name": _set_project_name,
        "find_web_image": _find_web_image,
        "create_diagram": _create_diagram,
    }
    handler = handlers.get(fn_name)
    if handler is None:
        return f"Herramienta '{fn_name}' no reconocida.", "Herramienta desconocida", {}
    try:
        return handler(project, fn_args)
    except Exception as exc:
        return f"Error al ejecutar '{fn_name}': {exc}", f"Error en {fn_name}", {}


# ──────────────────────────────────────────────────────────────
# Handlers
# ──────────────────────────────────────────────────────────────

def _apply_document_format(project: Project, args: dict) -> tuple[str, str, dict]:
    format_id = (args.get("format_id") or "").strip()
    if format_id not in FORMATS:
        valid = ", ".join(FORMATS.keys())
        return f"Formato '{format_id}' no válido. Opciones: {valid}.", "Formato no válido", {}
    label = FORMATS[format_id].get("label", format_id)
    return (
        f"Propuesta: formato académico {label}. El usuario debe aprobar en el chat.",
        f"Formato {label} (pendiente)",
        {"documentFormat": format_id},
    )


def _apply_style_profile(project: Project, args: dict) -> tuple[str, str, dict]:
    overrides: dict[str, Any] = {}
    parts: list[str] = []

    font_family = (args.get("font_family") or "").strip()
    if font_family:
        overrides.setdefault("body", {})["fontFamily"] = font_family
        parts.append(font_family)

    font_size = args.get("font_size_pt")
    if font_size is not None:
        overrides.setdefault("body", {})["fontSize"] = float(font_size)
        parts.append(f"{font_size}pt")

    line_spacing = args.get("line_spacing")
    if line_spacing is not None:
        overrides.setdefault("body", {})["lineSpacing"] = float(line_spacing)
        parts.append(f"interlineado ×{line_spacing}")

    margin_cm = args.get("margin_cm")
    if margin_cm is not None:
        overrides["page"] = {"marginCm": float(margin_cm)}
        parts.append(f"márgenes {margin_cm}cm")

    if not overrides:
        return "No se especificó ningún parámetro de estilo.", "Sin cambios de estilo", {}

    current: dict = dict(project.document_format_overrides or {})
    for key, val in overrides.items():
        if isinstance(val, dict) and isinstance(current.get(key), dict):
            current[key] = {**current[key], **val}
        else:
            current[key] = val

    summary = ", ".join(parts)
    return (
        f"Propuesta de estilo: {summary}. Pendiente de aprobación del usuario.",
        f"Tipografía: {summary} (pendiente)",
        {"documentFormatOverrides": current},
    )


def _resolve_section(project: Project, args: dict) -> ProjectSection | None:
    section_id = (args.get("section_id") or "").strip()
    section_index = args.get("section_index")
    section_title = (args.get("section_title") or "").strip()

    section: ProjectSection | None = None
    if section_id:
        section = ProjectSection.objects.filter(project=project, id=section_id).first()
    if section is None and section_index is not None:
        secs = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
        idx = int(section_index)
        if 0 <= idx < len(secs):
            section = secs[idx]
    if section is None and section_title:
        key = section_title.strip().lower()
        for s in ProjectSection.objects.filter(project=project).order_by("position", "id"):
            if (s.title or "").strip().lower() == key:
                return s
    return section


def _image_insert_payload(
    section: ProjectSection,
    *,
    url: str,
    alt: str,
    caption: str = "",
    asset_id: str = "",
) -> dict:
    return {
        "imageInsert": {
            "sectionId": str(section.id),
            "url": url,
            "alt": alt,
            "caption": caption,
            "assetId": asset_id,
        }
    }


def _append_image_markdown_to_section(
    section: ProjectSection,
    *,
    url: str,
    alt: str,
    caption: str = "",
) -> str:
    alt_clean = (alt or "imagen").strip()[:300]
    img_md = f"![{alt_clean}]({url})"
    cap = (caption or "").strip()
    block = f"{img_md}\n\n*{cap}*" if cap else img_md
    body = (section.body or "").strip()
    return f"{body}\n\n{block}".strip() if body else block


def _find_web_image(project: Project, args: dict) -> tuple[str, str, dict]:
    from .prepare_tools import find_web_image

    query = (args.get("query") or "").strip()
    alt = (args.get("alt") or "imagen").strip()
    if not query:
        return "La búsqueda de imagen requiere un query.", "Sin cambios", {}

    result = find_web_image(project=project, query=query, alt=alt)
    if result.get("error"):
        return str(result["error"]), "No se encontró imagen", {}

    url = str(result.get("url") or "").strip()
    if not url:
        return "No se obtuvo URL del asset.", "Error de imagen", {}

    section = _resolve_section(project, args)
    if section is None:
        return (
            "Indica section_id (UUID) del apartado donde va la imagen. Usa get_document_outline.",
            "Apartado no indicado",
            {},
        )

    caption = str(args.get("caption") or "").strip()
    patch = _image_insert_payload(
        section,
        url=url,
        alt=alt,
        caption=caption,
        asset_id=str(result.get("asset_id") or ""),
    )
    label = f"Imagen en «{section.title}»"
    return (
        f"Imagen registrada ({result.get('attribution', '')}). URL: {url}. Se insertará en «{section.title}».",
        label,
        patch,
    )


def _create_diagram(project: Project, args: dict) -> tuple[str, str, dict]:
    from .prepare_tools import create_diagram

    mermaid = (args.get("mermaid_source") or "").strip()
    caption = (args.get("caption") or "Diagrama").strip()
    if not mermaid:
        return "El código Mermaid no puede estar vacío.", "Sin cambios", {}

    result = create_diagram(project=project, mermaid_source=mermaid, caption=caption)
    if result.get("error"):
        return str(result["error"]), "Diagrama no generado", {}

    url = str(result.get("url") or "").strip()
    if not url:
        return "No se obtuvo URL del diagrama.", "Error de diagrama", {}

    section = _resolve_section(project, args)
    if section is None:
        return "Indica section_id del apartado destino.", "Apartado no indicado", {}

    patch = _image_insert_payload(
        section,
        url=url,
        alt=caption,
        caption=caption,
        asset_id=str(result.get("asset_id") or ""),
    )
    return (
        f"Diagrama renderizado. URL: {url}. Se insertará en «{section.title}».",
        f"Diagrama en «{section.title}»",
        patch,
    )


def _rewrite_section(project: Project, args: dict) -> tuple[str, str, dict]:
    from .ai_output_sanitize import sanitize_section_markdown

    new_content = sanitize_section_markdown((args.get("new_content") or "").strip())
    if not new_content:
        return "El nuevo contenido está vacío.", "Sin cambios", {}

    section = _resolve_section(project, args)
    if section is None:
        secs = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
        section = secs[0] if secs else None
    if section is None:
        return "No se encontraron secciones en el proyecto.", "Sección no encontrada", {}

    image_inserts: list[dict] = []
    for img in parse_markdown_images(new_content):
        image_inserts.append(
            {
                "sectionId": str(section.id),
                "url": img["url"],
                "alt": img["alt"],
                "caption": "",
                "assetId": "",
            }
        )

    word_count = len(new_content.split())
    preview = new_content[:100] + ("…" if len(new_content) > 100 else "")
    label = f"'{section.title}' reescrita ({word_count} palabras)"
    out_patch: dict = {
        "rewrittenSection": {
            "id": str(section.id),
            "title": section.title,
            "body": new_content,
            "bodyPreview": preview,
        },
        "remountFromMarkdown": True,
    }
    if image_inserts:
        out_patch["imageInserts"] = image_inserts
    return (
        f"Propuesta: reescribir «{section.title}» ({word_count} palabras). Pendiente de aprobación.",
        f"{label} (pendiente)",
        out_patch,
    )


def _add_citation(project: Project, args: dict) -> tuple[str, str, dict]:
    apa = (args.get("apa") or "").strip()
    if not apa:
        return "La cita APA no puede estar vacía.", "Sin cambios", {}

    citation: dict = {
        "id": str(_uuid.uuid4()),
        "apa": apa,
    }
    title = (args.get("title") or "").strip()
    if title:
        citation["title"] = title
    authors = args.get("authors") or []
    if authors:
        citation["authors"] = authors
    year = args.get("year")
    if year is not None:
        citation["year"] = year

    current = list(project.saved_citations or [])
    current.append(citation)

    short = apa[:55] + ("…" if len(apa) > 55 else "")
    return (
        f"Propuesta: agregar cita a la biblioteca ({short}). Pendiente de aprobación.",
        f"Cita: {short} (pendiente)",
        {"savedCitations": current},
    )


def _get_document_outline(project: Project, args: dict) -> tuple[str, str, dict]:
    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    outline = [
        {
            "index": i,
            "id": str(s.id),
            "title": s.title,
            "wordCount": len((s.body or "").split()),
        }
        for i, s in enumerate(sections)
    ]
    return json.dumps({"sections": outline}, ensure_ascii=False), "Estructura del documento", {}


def _update_thesis_cover(project: Project, args: dict) -> tuple[str, str, dict]:
    from .cover_page import (
        cover_section_title_for_template,
        merge_cover_from_ai,
        render_cover_body,
        resolve_cover_layout_id,
    )
    from .models import ProjectSection

    layout_id = resolve_cover_layout_id(project.template, "PORTADA") or resolve_cover_layout_id(
        project.template, "RESUMEN"
    )
    if not layout_id:
        return "Esta plantilla no tiene portada configurable.", "Sin portada", {}

    normalized_args = dict(args)
    _FIELD_ALIASES = {
        "title": ("titulo", "title"),
        "author1": ("autor", "author1"),
        "author2": ("author2",),
        "advisor": ("tutor", "advisor"),
        "university": ("institucion", "university"),
        "program": ("carrera", "program"),
        "faculty": ("faculty",),
        "city": ("ciudad", "city"),
        "year": ("anio", "year"),
    }
    for canonical, aliases in _FIELD_ALIASES.items():
        for key in aliases:
            if key in normalized_args and normalized_args.get(key):
                normalized_args[canonical] = normalized_args[key]
                break

    current: dict = dict(project.thesis_cover or {})
    updated_cover, _changed = merge_cover_from_ai(current, normalized_args, layout_id=layout_id)
    portada_body = render_cover_body(updated_cover)

    cover_section = cover_section_title_for_template(project.template) or "PORTADA"
    label = "Portada (pendiente)"
    patch_sections = [
        {
            "id": str(s.id),
            "title": s.title,
            "body": portada_body if s.title.strip().upper() == cover_section else (s.body or ""),
        }
        for s in ProjectSection.objects.filter(project=project).order_by("position", "id")
    ]
    return (
        "Propuesta de portada preparada. Pendiente de aprobación del usuario.",
        label,
        {"thesisCover": updated_cover, "sections": patch_sections},
    )


def _set_project_name(project: Project, args: dict) -> tuple[str, str, dict]:
    name = (args.get("name") or "").strip()
    if not name:
        return "El nombre no puede estar vacío.", "Sin cambios", {}
    return (
        f"Propuesta: renombrar proyecto a «{name}». Pendiente de aprobación.",
        f"Renombrado: '{name}' (pendiente)",
        {"name": name},
    )


# ──────────────────────────────────────────────────────────────
# Arg preview helper
# ──────────────────────────────────────────────────────────────

def tool_args_preview(fn_name: str, fn_args: dict) -> str:
    """Returns a short human-readable preview of the tool call arguments."""
    if fn_name == "apply_document_format":
        fid = fn_args.get("format_id", "")
        return FORMATS.get(fid, {}).get("label", fid)
    if fn_name == "apply_style_profile":
        parts = []
        if fn_args.get("font_family"):
            parts.append(str(fn_args["font_family"]))
        if fn_args.get("line_spacing"):
            parts.append(f"×{fn_args['line_spacing']}")
        if fn_args.get("font_size_pt"):
            parts.append(f"{fn_args['font_size_pt']}pt")
        return ", ".join(parts) or "estilo"
    if fn_name == "rewrite_section":
        if fn_args.get("section_id"):
            return f"sección {str(fn_args['section_id'])[:8]}…"
        idx = fn_args.get("section_index")
        return f"sección #{idx}" if idx is not None else "sección"
    if fn_name == "add_citation":
        apa = fn_args.get("apa") or ""
        return apa[:45] + ("…" if len(apa) > 45 else "")
    if fn_name == "get_document_outline":
        return "leyendo estructura"
    if fn_name == "update_thesis_cover":
        fields = [f for f in ("titulo", "autor", "institucion") if fn_args.get(f)]
        return ", ".join(fields) or "portada"
    if fn_name == "set_project_name":
        return str(fn_args.get("name", ""))[:35]
    if fn_name == "find_web_image":
        q = fn_args.get("query") or ""
        return q[:40] + ("…" if len(q) > 40 else "")
    if fn_name == "create_diagram":
        return (fn_args.get("caption") or "diagrama")[:40]
    return ""
