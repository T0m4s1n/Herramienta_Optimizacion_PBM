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
                "Change the document academic format (APA 7, IEEE, MLA 9, Chicago, Vancouver). "
                "Use when the user asks to apply a specific format."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "format_id": {
                        "type": "string",
                        "enum": ["apa7", "ieee", "mla9", "chicago_author_date", "vancouver"],
                        "description": "Academic format identifier.",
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
                "Apply a typography style profile: font, size, line spacing, margins. "
                "Use when the user mentions 'Times New Roman', 'line spacing 1.5', 'margins 2.5cm', etc."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "font_family": {
                        "type": "string",
                        "description": "Font name, e.g. 'Times New Roman', 'Arial', 'Calibri'.",
                    },
                    "font_size_pt": {
                        "type": "number",
                        "description": "Font size in points, e.g. 12.",
                    },
                    "line_spacing": {
                        "type": "number",
                        "description": "Line spacing as a multiplier, e.g. 1.5, 2.0.",
                    },
                    "margin_cm": {
                        "type": "number",
                        "description": "Uniform margin in centimeters, e.g. 2.5.",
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
                "Rewrite a document section body, or add new content to it. "
                "Use when the user asks to improve, expand, summarize, or reformulate a specific section. "
                "To ADD a sub-section or paragraphs to an existing section, set mode='append' and send only "
                "the new content: never claim a proposal is ready without calling this tool."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "section_id": {
                        "type": "string",
                        "description": "Section UUID (prefer over section_index when available).",
                    },
                    "section_index": {
                        "type": "integer",
                        "description": "0-based section index (alternative when UUID is unknown).",
                    },
                    "new_content": {
                        "type": "string",
                        "description": (
                            "Final section body only in Markdown (no «Suggested title», "
                            "no «Contenido:», no process narration or «Aplicar al documento» prompts). "
                            "Images: ![alt](url) with the URL from find_web_image or create_diagram."
                        ),
                    },
                    "mode": {
                        "type": "string",
                        "enum": ["replace", "append"],
                        "description": (
                            "'replace' (default): new_content is the whole new body. "
                            "'append': new_content is added at the end of the current body."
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
                "Add a bibliographic reference to the document citation library. "
                "Use when the user asks to add a citation or source."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "apa": {
                        "type": "string",
                        "description": "APA 7 formatted citation (full reference text).",
                    },
                    "title": {
                        "type": "string",
                        "description": "Work title (optional, for metadata).",
                    },
                    "authors": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Author list (optional).",
                    },
                    "year": {
                        "type": "integer",
                        "description": "Publication year (optional).",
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
                "Return the document outline: sections with id, title, and word count. "
                "Use before editing sections to get UUIDs and understand structure."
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
                "Update the document cover (fields or bodyMarkdown). "
                "Send only inferred data; empty when unknown. No placeholders."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "titulo": {"type": "string", "description": "Thesis title."},
                    "autor": {"type": "string", "description": "Author full name."},
                    "institucion": {"type": "string", "description": "Educational institution name."},
                    "carrera": {"type": "string", "description": "Degree program name."},
                    "tutor": {"type": "string", "description": "Advisor or director name."},
                    "ciudad": {"type": "string", "description": "Presentation city."},
                    "anio": {"type": "string", "description": "Presentation year."},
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
                "Search Wikimedia Commons (free license), save as a project asset, "
                "and optionally insert into a section. Returns the URL for markdown ![alt](url). "
                "Use when an illustration adds real value to the content."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Search terms (specific; English or Spanish).",
                    },
                    "alt": {
                        "type": "string",
                        "description": "Brief alt text for accessibility.",
                    },
                    "section_id": {
                        "type": "string",
                        "description": "Section UUID where to insert the image (optional).",
                    },
                    "section_index": {
                        "type": "integer",
                        "description": "0-based section index (alternative to section_id).",
                    },
                    "section_title": {
                        "type": "string",
                        "description": "Section title (e.g. «Justificación») if UUID is unknown.",
                    },
                    "caption": {
                        "type": "string",
                        "description": "Optional figure caption (shown below the image).",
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
                "Render a Mermaid diagram as SVG (via Kroki), save as an asset, "
                "and optionally insert into a section. For flows, architectures, or sequences."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "mermaid_source": {
                        "type": "string",
                        "description": "Valid Mermaid code (flowchart, sequenceDiagram, etc.).",
                    },
                    "caption": {
                        "type": "string",
                        "description": "Descriptive figure caption.",
                    },
                    "section_id": {
                        "type": "string",
                        "description": "Target section UUID (optional).",
                    },
                    "section_index": {
                        "type": "integer",
                        "description": "0-based section index (alternative).",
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
            "description": "Change the project/document name or title.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "New project name.",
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
        return f"Tool '{fn_name}' not recognized.", "Herramienta no reconocida", {}
    try:
        return handler(project, fn_args)
    except Exception as exc:
        return f"Error running '{fn_name}': {exc}", f"Error en {fn_name}", {}


# ──────────────────────────────────────────────────────────────
# Handlers
# ──────────────────────────────────────────────────────────────

def _apply_document_format(project: Project, args: dict) -> tuple[str, str, dict]:
    format_id = (args.get("format_id") or "").strip()
    if format_id not in FORMATS:
        valid = ", ".join(FORMATS.keys())
        return f"Format '{format_id}' is invalid. Options: {valid}.", "Formato no válido", {}
    label = FORMATS[format_id].get("label", format_id)
    return (
        f"Proposal: academic format {label}. The user must approve in chat.",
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
        parts.append(f"márgenes {margin_cm} cm")

    if not overrides:
        return "No style parameters were specified.", "Sin cambios de estilo", {}

    current: dict = dict(project.document_format_overrides or {})
    for key, val in overrides.items():
        if isinstance(val, dict) and isinstance(current.get(key), dict):
            current[key] = {**current[key], **val}
        else:
            current[key] = val

    summary = ", ".join(parts)
    return (
        f"Style proposal: {summary}. Pending user approval.",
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
    alt_clean = (alt or "image").strip()[:300]
    img_md = f"![{alt_clean}]({url})"
    cap = (caption or "").strip()
    block = f"{img_md}\n\n*{cap}*" if cap else img_md
    body = (section.body or "").strip()
    return f"{body}\n\n{block}".strip() if body else block


def _find_web_image(project: Project, args: dict) -> tuple[str, str, dict]:
    from .prepare_tools import find_web_image

    query = (args.get("query") or "").strip()
    alt = (args.get("alt") or "image").strip()
    if not query:
        return "Image search requires a query.", "Sin cambios", {}

    result = find_web_image(project=project, query=query, alt=alt)
    if result.get("error"):
        return str(result["error"]), "Image not found", {}

    url = str(result.get("url") or "").strip()
    if not url:
        return "No asset URL returned.", "Error con la imagen", {}

    section = _resolve_section(project, args)
    if section is None:
        return (
            "Provide section_id (UUID) for the target section. Use get_document_outline.",
            "Sección no indicada",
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
        f"Image saved ({result.get('attribution', '')}). URL: {url}. Will insert into «{section.title}».",
        label,
        patch,
    )


def _create_diagram(project: Project, args: dict) -> tuple[str, str, dict]:
    from .prepare_tools import create_diagram, diagram_caption_from_source

    mermaid = (args.get("mermaid_source") or "").strip()
    caption = (args.get("caption") or "").strip() or diagram_caption_from_source(mermaid)
    if not mermaid:
        return "Mermaid code cannot be empty.", "Sin cambios", {}

    result = create_diagram(project=project, mermaid_source=mermaid, caption=caption)
    if result.get("error"):
        return str(result["error"]), "Diagrama no generado", {}

    url = str(result.get("url") or "").strip()
    if not url:
        return "No diagram URL returned.", "Error con el diagrama", {}

    section = _resolve_section(project, args)
    if section is None:
        return "Provide section_id for the target section.", "Sección no indicada", {}

    patch = _image_insert_payload(
        section,
        url=url,
        alt=caption,
        caption=caption,
        asset_id=str(result.get("asset_id") or ""),
    )
    return (
        f"Diagram rendered. URL: {url}. Will insert into «{section.title}».",
        f"Diagrama en «{section.title}»",
        patch,
    )


def _rewrite_section(project: Project, args: dict) -> tuple[str, str, dict]:
    from .ai_output_sanitize import sanitize_section_markdown

    new_content = sanitize_section_markdown((args.get("new_content") or "").strip())
    if not new_content:
        return "New content is empty.", "Sin cambios", {}

    section = _resolve_section(project, args)
    if section is None:
        secs = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
        section = secs[0] if secs else None
    if section is None:
        return "No sections found in the project.", "Sección no encontrada", {}

    # Adding content (e.g. a new sub-section) used to require re-sending the whole body, so the agent
    # often skipped the tool and just claimed «the proposal is ready».
    if (args.get("mode") or "").strip().lower() == "append":
        current = (section.body or "").rstrip()
        new_content = f"{current}\n\n{new_content}" if current else new_content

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
    label = f"«{section.title}» reescrita ({word_count} palabras)"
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
        f"Proposal: rewrite «{section.title}» ({word_count} words). Pending approval.",
        f"{label} (pendiente)",
        out_patch,
    )


def _add_citation(project: Project, args: dict) -> tuple[str, str, dict]:
    apa = (args.get("apa") or "").strip()
    if not apa:
        return "APA citation cannot be empty.", "Sin cambios", {}

    citation: dict = {
        "id": str(_uuid.uuid4()),
        "apa": apa,
        # Without it the library normalizes the row to "user" and labels it "Manual".
        "source": "ai",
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
        f"Proposal: add citation to library ({short}). Pending approval.",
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
        return "This template has no configurable cover.", "Sin portada", {}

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
        "Cover proposal ready. Pending user approval.",
        label,
        {"thesisCover": updated_cover, "sections": patch_sections},
    )


def _set_project_name(project: Project, args: dict) -> tuple[str, str, dict]:
    name = (args.get("name") or "").strip()
    if not name:
        return "Name cannot be empty.", "Sin cambios", {}
    return (
        f"Proposal: rename project to «{name}». Pending approval.",
        f"Renombrar: «{name}» (pendiente)",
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
        return ", ".join(parts) or "style"
    if fn_name == "rewrite_section":
        if fn_args.get("section_id"):
            return f"section {str(fn_args['section_id'])[:8]}…"
        idx = fn_args.get("section_index")
        return f"section #{idx}" if idx is not None else "section"
    if fn_name == "add_citation":
        apa = fn_args.get("apa") or ""
        return apa[:45] + ("…" if len(apa) > 45 else "")
    if fn_name == "get_document_outline":
        return "reading outline"
    if fn_name == "update_thesis_cover":
        fields = [f for f in ("titulo", "autor", "institucion") if fn_args.get(f)]
        return ", ".join(fields) or "cover"
    if fn_name == "set_project_name":
        return str(fn_args.get("name", ""))[:35]
    if fn_name == "find_web_image":
        q = fn_args.get("query") or ""
        return q[:40] + ("…" if len(q) > 40 else "")
    if fn_name == "create_diagram":
        return (fn_args.get("caption") or "diagram")[:40]
    return ""
