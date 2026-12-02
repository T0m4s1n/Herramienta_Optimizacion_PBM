import json
import logging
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
from .reference_material import build_reference_block
from .section_compose import JobCancelled

logger = logging.getLogger(__name__)

# Character budgets for the user's reference material in prepare prompts.
PREPARE_REFERENCE_BUDGET = 20000
COMPACT_REFERENCE_BUDGET = 12000

# ---------------------------------------------------------------------------
# Tool definitions
# ---------------------------------------------------------------------------

SET_DOCUMENT_SECTIONS_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "set_document_sections",
        "description": (
            "REQUIRED when the draft is ready: save each section body. "
            "Use `content_blocks` (structured format, NOT free markdown in chat). "
            "Do not repeat the section title; the template already shows it. "
            "Each block may include an optional `style` typography field. "
            "`image` or `diagram` blocks must use the `url` returned by "
            "`find_web_image` or `create_diagram` respectively."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "sections": {
                    "type": "array",
                    "description": "One item per template section, same order (index 0 = first).",
                    "items": {
                        "type": "object",
                        "properties": {
                            "section_index": {
                                "type": "integer",
                                "minimum": 0,
                                "description": "0-based index per the template ordered list.",
                            },
                            "section_style": {
                                "type": "object",
                                "description": "Default typography for all blocks in this section.",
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
                                "description": "Content blocks in reading order.",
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
                                            "description": "For heading only.",
                                        },
                                        "items": {
                                            "type": "array",
                                            "items": {"type": "string"},
                                            "description": "Bullet or numbered list items.",
                                        },
                                        "headers": {
                                            "type": "array",
                                            "items": {"type": "string"},
                                            "description": "Column headers for table type.",
                                        },
                                        "rows": {
                                            "type": "array",
                                            "items": {
                                                "type": "array",
                                                "items": {"type": "string"},
                                            },
                                            "description": "Data rows for table type. Each item is a cell array.",
                                        },
                                        "url": {
                                            "type": "string",
                                            "description": "URL returned by find_web_image or create_diagram.",
                                        },
                                        "alt": {"type": "string", "description": "Image alt text."},
                                        "caption": {"type": "string", "description": "Image caption."},
                                        "style": {
                                            "type": "object",
                                            "description": "Block-specific typography (overrides section_style).",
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
                                "description": "Legacy: only if not using content_blocks.",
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
            "Set the document global typography profile. "
            "Call ONCE, before set_document_sections. "
            "The profile sets defaults for the whole document; "
            "each section may override with section_style and each block with style."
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
                    "description": "Base font for body paragraphs.",
                },
                "base_font_size_pt": {
                    "type": "number",
                    "minimum": 8,
                    "maximum": 36,
                    "description": "Base font size in points.",
                },
                "base_line_height": {
                    "type": "number",
                    "minimum": 1.0,
                    "maximum": 3.0,
                    "description": "Line spacing (1.5 = 1.5 lines).",
                },
                "heading_font_family": {
                    "type": "string",
                    "enum": [
                        "Times New Roman", "Arial", "Calibri", "Cambria",
                        "Georgia", "Verdana", "Helvetica", "Courier New",
                    ],
                    "description": "Heading font (may match base).",
                },
                "paragraph_spacing_pt": {
                    "type": "number",
                    "minimum": 0,
                    "maximum": 72,
                    "description": "Extra space after each paragraph in points.",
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
            "Search Wikimedia Commons for an illustrative image (free CC licenses), "
            "download it, and register as a project asset. "
            "Returns the stable URL for an `image` block in set_document_sections. "
            "Use only when the image would add real value (not decorative)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Search terms (English or Spanish). Be specific.",
                },
                "section_index": {
                    "type": "integer",
                    "description": "Section index where the image will be used.",
                },
                "alt": {
                    "type": "string",
                    "description": "Brief image content description for accessibility.",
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
            "Render a Mermaid diagram as SVG via Kroki and register as an asset. "
            "Returns the stable URL for a `diagram` block in set_document_sections. "
            "Use for flows, architectures, sequences, or relationships clearer as a diagram."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "mermaid_source": {
                    "type": "string",
                    "description": "Valid Mermaid code (flowchart, sequenceDiagram, classDiagram, etc.).",
                },
                "section_index": {
                    "type": "integer",
                    "description": "Section index where the diagram will be used.",
                },
                "caption": {
                    "type": "string",
                    "description": "Descriptive figure caption (required).",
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
                "Update the document cover per the template layout. "
                "Send only fields inferred from context; empty string if unknown. "
                "NEVER use placeholders («STUDENT NAME», etc.). "
                "Optional bodyMarkdown for freeform cover. "
                "Do not overwrite fields with confidence = 1.0. Call once before set_document_sections."
            ),
            "parameters": {
                "type": "object",
                "properties": cover_tool_properties(layout_id),
            },
        },
    }

SEARCH_SCHOLAR_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "search_scholar",
        "description": (
            "Search Google Scholar / Semantic Scholar for real, existing academic papers. "
            "MUST be called before add_citation. "
            "Only use papers returned by this tool — never invent references. "
            "If the search returns no results, write the section without in-text citations."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": (
                        "Academic search query in English (2-8 keywords). "
                        "E.g. 'machine learning healthcare diagnosis 2020' or "
                        "'deep learning natural language processing'."
                    ),
                },
                "limit": {
                    "type": "integer",
                    "minimum": 1,
                    "maximum": 8,
                    "description": "Number of results to retrieve (default 6, max 8).",
                },
            },
            "required": ["query"],
        },
    },
}

ADD_CITATION_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "add_citation",
        "description": (
            "Add a bibliographic reference found via search_scholar to the reference panel. "
            "ONLY use with papers returned by search_scholar — copy the 'apa' field exactly. "
            "ONLY call this if you will actually cite the paper in-text with (Author, Year). "
            "Do NOT call this for papers you will not reference in the document text."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "apa": {
                    "type": "string",
                    "description": "APA citation copied verbatim from search_scholar results.",
                },
                "authors": {"type": "string", "description": "Authors string from search_scholar."},
                "title": {"type": "string", "description": "Title from search_scholar."},
                "year": {"type": "string", "description": "Publication year from search_scholar."},
                "doi": {"type": "string", "description": "DOI from search_scholar (empty string if none)."},
                "url": {"type": "string", "description": "URL from search_scholar (empty string if none)."},
                "scholar_id": {"type": "string", "description": "scholar_id from search_scholar result."},
            },
            "required": ["apa", "authors", "title", "year"],
        },
    },
}

_BASE_PREPARE_TOOLS = [
    SET_STYLE_PROFILE_TOOL,
    SEARCH_SCHOLAR_TOOL,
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
    """True if the draft looks ready (avoids slow tool loop)."""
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
    """Compact prepare prompt to reduce input tokens and latency."""
    req = getattr(project, "requirements", None)
    section_titles = [
        section.title for section in project.sections.order_by("position", "id").all()
    ]
    parts = [
        f"Project: {project.name}",
        f"Template: {project.template}",
        "Generate the ENTIRE document in markdown: one `## <title>` line per section (exact titles below) and body below.",
        "Write all section body content in Spanish. 2-4 paragraphs per body section; start at the first `##`.",
        "Sections in order:",
        *[f"- {title}" for title in section_titles],
    ]
    if req is not None:
        parts.extend(
            [
                "Context:",
                f"objetivo: {_clip_field(getattr(req, 'objetivo', ''), 500)}",
                f"contexto: {_clip_field(getattr(req, 'contexto', ''), 700)}",
                f"ideas: {_clip_field(getattr(req, 'ideas', ''), 500)}",
                f"audiencia: {_clip_field(getattr(req, 'audiencia', ''), 300)}",
                f"tono: {_clip_field(getattr(req, 'tono', ''), 200)}",
            ]
        )
    reference = build_reference_block(project, _reference_query(project, section_titles), COMPACT_REFERENCE_BUDGET)
    if reference:
        parts.extend(["", reference])
    return "\n".join(parts).strip()


def _reference_query(project: Project, section_titles: list[str]) -> str:
    """Words used to pick the most relevant excerpts of large attachments for the whole document."""
    req = getattr(project, "requirements", None)
    brief = ""
    if req is not None:
        brief = " ".join(
            str(getattr(req, f, "") or "") for f in ("objetivo", "contexto", "ideas", "historias", "documentos")
        )
    return " ".join([project.name or "", brief, *section_titles])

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
        # auto_now=True only fires on Model.save(); with QuerySet.update() we must
        # set updated_at manually so the SSE view detects the change and emits
        # progress to the client.
        updates["updated_at"] = timezone.now()
        PrepareJob.objects.filter(id=job_id).update(**updates)


# ---------------------------------------------------------------------------
# Reasoning effort (prepare)
# ---------------------------------------------------------------------------

_PREPARE_DISALLOWED_EFFORTS = frozenset({"low", "minimal", "none"})


def _effective_prepare_reasoning_effort(job_effort: str, cfg) -> str:
    """Never use low reasoning effort for document prepare (short paragraphs)."""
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
        "You are an academic/professional writer. Write all document content in Spanish.\n\n"
        "MANDATORY FLOW:\n"
        "1. Call `set_document_style_profile` ONCE with typography aligned to template and tone:\n"
        "   - thesis/academic report → Times New Roman 12 pt, line spacing 1.5\n"
        "   - short formal memo/letter → Calibri or Arial 11 pt, line spacing 1.15\n"
        "   - proposal → Cambria or Calibri 11-12 pt\n"
        "   - Do not mix more than 2 font families.\n"
        "   - Use only fonts in the academic format whitelist.\n\n"
        "1b. If the template includes a cover (set_cover_page_fields): call it ONCE before set_document_sections.\n"
        "   - Send only inferred fields; empty when unknown; no generic placeholders.\n"
        "   - Do NOT overwrite fields with confidence = 1.0 (user-confirmed).\n"
        "   - You may use bodyMarkdown for a custom cover when context requires (freeform layout).\n\n"
        "2. Optionally call `search_scholar`, `find_web_image`, `create_diagram`, and/or `add_citation`:\n"
        "   - Use `find_web_image` when a real image would illustrate the section better.\n"
        "   - Use `create_diagram` for flows, architectures, sequences, or complex relationships.\n"
        "   - CITATIONS — STRICT RULES (violating any of these is forbidden):\n"
        "     a. Call `search_scholar` FIRST to find real papers (query in English, 4-8 keywords).\n"
        "     b. Call `add_citation` ONLY for papers that appeared in search_scholar results.\n"
        "        Copy the 'apa' field VERBATIM from the search result. Do not modify it.\n"
        "     c. EVERY in-text citation (Author, Year) in the document MUST match an add_citation call.\n"
        "     d. EVERY add_citation call MUST appear as an in-text citation in the document.\n"
        "     e. The number of add_citation calls == number of in-text citations (bijection, no extras).\n"
        "     f. If search_scholar returns no results → write the section WITHOUT any in-text citations.\n"
        "     g. NEVER invent authors, titles, years, DOIs, or journals. Only cite what search found.\n\n"
        "3. Call `set_document_sections` with `sections` (section_index 0, 1, 2… aligned to the template).\n"
        "   - Use `content_blocks`: array with `type` (paragraph|styled_paragraph|heading|bullet_list|"
        "numbered_list|blockquote|table|image|diagram), `text`, and optionally `level`, `items`, "
        "`headers`+`rows` (for tables), `style`.\n"
        "   - For tables: type `table` with `headers` (string array) and `rows` (array of cell arrays).\n"
        "   - For images/diagrams: type `image` or `diagram` with `url` (from find_web_image/create_diagram), "
        "`alt`, and `caption`.\n"
        "   - Include `section_style` per section and `style` per block when style differs from global.\n"
        "   - COVER / portada: do NOT include in set_document_sections; set_cover_page_fields handles it.\n"
        "   - Thesis/report body: justified alignment.\n\n"
        "CONSTRAINTS:\n"
        "- Do NOT return the document as markdown in chat; only via set_document_sections.\n"
        "- FORBIDDEN in content_blocks.text: process narration (e.g. «Ahora preparo», «Listo», "
        "«He identificado la sección», tool narration, Aspecto|Detalle tables, approval prompts).\n"
        "- Only publishable section text (academic paragraphs, lists, citations, images). No meta or instructions.\n"
        "- Leave message content empty or null; use tool_calls only.\n"
        "- Do not repeat the section title in blocks.\n"
        "- Do not invent citable data or fake DOIs. Only cite papers found via search_scholar.\n"
        "- Maximum 18 tool calls total (search_scholar + add_citation pairs count toward this limit).\n"
        "- LENGTH: each body section (not cover) needs at least 4 substantive paragraphs "
        "or equivalent in lists/citations; develop academically, not one-line summaries.\n"
        "- ABSOLUTE BAN: NEVER write diagram source code (Mermaid, GraphViz, PlantUML, ASCII art) "
        "as document text. If a section needs a diagram, CALL `create_diagram` with valid Mermaid. "
        "The user must NOT see 'mermaid', 'graph TD', 'flowchart' in the document.\n"
        "- ABSOLUTE BAN: NEVER write image URLs in content_blocks. "
        "If you need an image, CALL `find_web_image` and use the returned asset_id.\n"
        "- For METODOLOGIA, PLANTEAMIENTO DEL PROBLEMA, MECANISMO DE ACCIÓN, FLUJO DE PROCESO, "
        "always call create_diagram when describing a flow or process relationship.\n"
        f"{format_block}"
    )


def _system_prompt_for_prepare_stream_fallback(*, extensive: bool = False) -> str:
    depth = (
        "3-5 substantive paragraphs per body section."
        if extensive
        else "2-3 clear paragraphs per body section."
    )
    return (
        "You are an academic writer. Write all section body content in Spanish.\n"
        "Return ONLY markdown: `## <exact title>` + body per section, same order as below.\n"
        f"{depth} No process narration or meta-text. Start at the first `##`."
    )


def _user_prompt_for_prepare(project: Project) -> str:
    """Legacy prompt for streaming fallback (markdown with ## per section)."""
    req = getattr(project, "requirements", None)
    attachments = []
    if req is not None:
        attachments = list(req.attachments.all())

    section_titles = [
        section.title for section in project.sections.order_by("position", "id").all()
    ]
    parts = [
        f"Project: {project.name}",
        f"Template: {project.template}",
        "Generate the full document in markdown. Write all section body content in Spanish.",
        "For each section use exactly one line:",
        "`## <section title>` (same title as below), then the body in markdown.",
        "Mandatory section order:",
        *[f"- {title}" for title in section_titles],
        "Requirements:",
        f"- objetivo: {getattr(req, 'objetivo', '')}",
        f"- contexto: {getattr(req, 'contexto', '')}",
        f"- historias: {getattr(req, 'historias', '')}",
        f"- documentos: {getattr(req, 'documentos', '')}",
        f"- ideas: {getattr(req, 'ideas', '')}",
        f"- audiencia: {getattr(req, 'audiencia', '')}",
        f"- tono: {getattr(req, 'tono', '')}",
    ]
    if attachments:
        parts.append("Attachments:")
        for a in attachments:
            parts.append(f"- {a.filename} ({a.mime_type}, {a.size_bytes} bytes)")
        reference = build_reference_block(project, _reference_query(project, section_titles), PREPARE_REFERENCE_BUDGET)
        if reference:
            parts.extend(["", reference])
    return "\n".join(parts).strip()


def _user_prompt_for_prepare_tools(project: Project, ordered_sections: list[ProjectSection]) -> str:
    """Tool-calling instructions: explicit indices aligned to the template."""
    base = _user_prompt_for_prepare(project)
    idx_lines = ["", "Indices for `set_document_sections` (section_index → exact title):"]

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
                f"  {i}: {s.title}  [managed by set_cover_page_fields — omit in set_document_sections]"
            )
            continue
        idx_lines.append(f"  {i}: {s.title}")
        hint = ai_style_hints_for_section(project.template, s.title)
        if hint:
            idx_lines.append(f"      [style] {hint}")

    if cover_layout_id:
        cover = project.thesis_cover if isinstance(project.thesis_cover, dict) else {}
        conf = cover.get("confidence") if isinstance(cover.get("confidence"), dict) else {}
        updatable = [f for f in _THESIS_COVER_FIELDS if float(conf.get(f, 0.0)) < 1.0]
        locked = [f for f in _THESIS_COVER_FIELDS if float(conf.get(f, 0.0)) >= 1.0]
        idx_lines.append("")
        idx_lines.append(f"CURRENT COVER (layout {cover_layout_id}):")
        if cover.get("bodyMarkdown"):
            idx_lines.append(f"  bodyMarkdown: {str(cover.get('bodyMarkdown'))[:200]}…")
        for field in _THESIS_COVER_FIELDS:
            c = float(conf.get(field, 0.0))
            v = cover.get(field, "")
            lock_str = " [LOCKED]" if c >= 1.0 else f" [confidence: {c:.1f}]"
            idx_lines.append(f"  {field}: {v!r}{lock_str}")
        if updatable:
            idx_lines.append(
                f"Call `set_cover_page_fields` to update: {', '.join(updatable)}. "
                "Infer from context; empty if unknown."
            )
        if locked:
            idx_lines.append(f"Do NOT modify (user confirmed): {', '.join(locked)}.")

    return base + "\n".join(idx_lines)


# ---------------------------------------------------------------------------
# Draft cleanup
# ---------------------------------------------------------------------------

def _clean_draft(raw: str) -> str:
    from .ai_output_sanitize import clean_prepare_draft_markdown

    return clean_prepare_draft_markdown(raw)


def split_markdown_draft_into_section_bodies(draft: str, sections: list[ProjectSection]) -> list[str]:
    """
    Split markdown with ## headings into bodies parallel to `sections` (same order).
    If no ##, all text goes to the first section (compat. unstructured responses).
    If there are more ## blocks than sections, excess is appended to the last section.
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
    from .prepare_tools import create_diagram, diagram_caption_from_source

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
        # Not the first line: that is the Mermaid header («flowchart TD»), meaningless as alt text.
        caption = diagram_caption_from_source(src)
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
    from .section_compose import is_brief_section

    # The brief is the user's input, never a target for the draft (it would be overwritten).
    sections = [
        s
        for s in ProjectSection.objects.filter(project=project).order_by("position", "id")
        if not is_brief_section(s)
    ]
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
    Apply `set_document_sections` from an assistant message with tool_calls.
    Persists body (markdown) and body_pm (per-section style metadata).
    Returns True if at least one section body was saved.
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
    """Apply set_cover_page_fields (or legacy set_thesis_cover_fields)."""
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
    """Save the global typography profile chosen by AI on Project.editor_style_profile."""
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
        message="Generating draft",
        reasoning_text="",
    )
    result = prepare_chat_completion(
        system=_system_prompt_for_prepare_stream_fallback(extensive=extensive),
        user=_compact_user_prompt_for_prepare(project),
    )
    return _clean_draft(result.text or "")


def _run_streaming_prepare_fallback(*, job_id, project: Project, cfg, reasoning_effort: str, extensive: bool = False) -> str:
    """Generate draft via stream WITHOUT API thinking (reasoning does not go to the document)."""
    from .ai_provider import document_completion_stream

    del reasoning_effort  # do not enable thinking for document creation

    content_chunks: list[str] = []
    last_progress_bump = time.monotonic()
    last_cancel_check = time.monotonic()
    cancelled = False

    _set_job_state(
        job_id=job_id,
        phase=PrepareJob.PHASE_DRAFT,
        progress=72,
        message="Generating draft",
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
                message="Generating draft",
            )

    if cancelled:
        return ""

    return _clean_draft("".join(content_chunks))


# ---------------------------------------------------------------------------
# Citation pruning — remove saved_citations not actually cited in text
# ---------------------------------------------------------------------------


def _extract_citation_key(authors: str, year: str) -> str | None:
    """Extract 'FirstAuthorLastName, YEAR' key from APA authors string."""
    if not authors or not year:
        return None
    # APA authors: "Smith, J. A., & Jones, B." → first last name is "Smith"
    first = authors.split(",")[0].strip()
    if not first:
        return None
    # Remove initials noise: keep only alphabetic + spaces
    last_name = first.split()[-1] if " " in first else first
    last_name = "".join(c for c in last_name if c.isalpha() or c in "-'")
    if len(last_name) < 2:
        return None
    return f"{last_name.lower()}_{year.strip()}"


def _section_bodies_text(project: Project) -> str:
    """Return all section bodies concatenated as lowercase text for citation lookup."""
    from .models import ProjectSection

    bodies = list(
        ProjectSection.objects.filter(project=project)
        .order_by("position", "id")
        .values_list("body", flat=True)
    )
    return " ".join(b or "" for b in bodies).lower()


def prune_uncited_references(project: Project) -> int:
    """Remove from saved_citations any entry not referenced in the document text.

    An entry is considered "cited" if its first-author last name AND year both
    appear within 80 characters of each other in the combined section bodies.
    Returns the number of entries removed.
    """
    fresh = Project.objects.only("saved_citations").get(pk=project.pk)
    citations: list[dict] = list(fresh.saved_citations) if isinstance(fresh.saved_citations, list) else []
    if not citations:
        return 0

    full_text = _section_bodies_text(project)
    if not full_text.strip():
        return 0

    kept: list[dict] = []
    removed = 0

    for c in citations:
        if not isinstance(c, dict):
            continue
        authors = str(c.get("authors") or "")
        year = str(c.get("year") or "")
        key = _extract_citation_key(authors, year)

        if key is None:
            # Can't verify → keep it to be safe
            kept.append(c)
            continue

        last_name, yr = key.rsplit("_", 1)
        # Search for last_name and year within 80-char window
        cited = False
        idx = 0
        while True:
            pos = full_text.find(last_name, idx)
            if pos == -1:
                break
            window = full_text[max(0, pos - 10): pos + 90]
            if yr in window:
                cited = True
                break
            idx = pos + 1

        if cited:
            kept.append(c)
        else:
            removed += 1

    if removed > 0:
        Project.objects.filter(pk=project.pk).update(saved_citations=kept)

    return removed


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
    """Multi-turn tool loop. Returns True if set_document_sections was applied."""
    from .prepare_tools import add_citation, create_diagram, find_web_image, search_scholar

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

    max_iter = max(1, min(int(max_iterations), 20))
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

        # Do not re-inject assistant narration into the thread (only tool_calls matter).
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
                    _set_job_state(job_id=job_id, message="Cover page updated")

            elif fn_name == "search_scholar":
                if "search_scholar" not in allowed_tool_names:
                    result = {"skipped": True, "reason": "fast_prepare"}
                else:
                    q = str(args.get("query") or "")[:300]
                    lim = int(args.get("limit") or 6)
                    _set_job_state(job_id=job_id, message=f"Searching academic references: {q[:60]}")
                    result = search_scholar(query=q, limit=lim)

            elif fn_name == "find_web_image":
                if "find_web_image" not in allowed_tool_names:
                    result = {"skipped": True, "reason": "fast_prepare"}
                else:
                    query = str(args.get("query") or "")[:200]
                    alt = str(args.get("alt") or "image")[:200]
                    _set_job_state(job_id=job_id, message=f"Searching for image: {query[:50]}")
                    result = find_web_image(project=project, query=query, alt=alt)

            elif fn_name == "create_diagram":
                if "create_diagram" not in allowed_tool_names:
                    result = {"skipped": True, "reason": "fast_prepare"}
                else:
                    _set_job_state(job_id=job_id, message="Rendering Mermaid diagram...")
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
                        _set_job_state(job_id=job_id, message="Bibliographic reference added")

            else:
                result = {"error": f"Unknown tool: {fn_name}"}

            tool_results.append({
                "role": "tool",
                "tool_call_id": tc_id,
                "content": json.dumps(result, ensure_ascii=False),
            })

        messages.extend(tool_results)

        if tool_ok:
            # Prune saved_citations that were not actually cited in the text.
            try:
                prune_uncited_references(project)
            except Exception:
                pass  # non-critical: never fail the job over pruning errors
            break

        progress_pct = min(93, 68 + iteration * 3)
        _set_job_state(job_id=job_id, progress=progress_pct, message=f"Processing content (step {iteration + 1})")

    return tool_ok


# ---------------------------------------------------------------------------
# Main job runner
# ---------------------------------------------------------------------------


def _default_style_profile_args(template_id: str) -> dict:
    """Default typography profile without an AI call."""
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
    """Leave cover/brief intact; frontend drafts the rest in parallel."""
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
    Fast prepare: styles + cover + clear placeholder bodies so ``compose_sections``
    drafts each section in parallel (no monolithic AI draft).

    Sections that already have real content (a previous attempt drafted them) are kept,
    so a retry resumes instead of starting over.
    """
    from .cover_page import cover_section_title_for_template, render_cover_body
    from .section_compose import count_words

    _set_job_state(
        job_id=job_id,
        phase=PrepareJob.PHASE_SECTIONS,
        progress=10,
        message="Aplicando plantilla y portada…",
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
            if count_words(section.body or "") >= 16:
                continue  # already drafted (e.g. retry after a partial failure): keep it
            section.body = ""
            cleared.append(section)
        elif cover_title and section.title.strip().upper() == cover_title.strip().upper() and cover_body:
            section.body = cover_body

    if cleared:
        ProjectSection.objects.bulk_update(cleared, ["body"])
    if cover_body and cover_title:
        ProjectSection.objects.filter(project=project, title__iexact=cover_title).update(body=cover_body)

    _set_job_state(
        job_id=job_id,
        progress=15,
        message="Estructura lista; redactando secciones…",
    )


def _finalize_project_after_prepare(project: Project) -> None:
    """Only once every section is drafted: rebuild content and hand the project to the editor."""
    rows = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    content = "\n\n".join(s.body for s in rows if s.body)
    Project.objects.filter(pk=project.pk).update(
        content=content,
        status=Project.STATUS_DRAFT,
        # The editor rebuilds its ProseMirror document from the freshly drafted sections.
        editor_document_pm={},
        updated_at=timezone.now(),
    )


def _generate_prepare_draft(
    *,
    job_id,
    project: Project,
    cfg,
    ordered_sections: list[ProjectSection],
    reasoning_effort: str,
    extensive: bool,
    planned: list[dict] | None = None,
) -> None:
    """
    Normal mode: styles/cover, then every section drafted in parallel on the server.
    Extensive mode: monolithic draft + tools, then the sections still too short are drafted one by one.
    """
    from .section_compose import compose_sections

    if not extensive:
        _run_light_prepare_setup(
            job_id=job_id,
            project=project,
            ordered_sections=ordered_sections,
        )
        compose_sections(job_id=job_id, project=project, planned=planned or [], extensive=False)
        return

    _generate_extensive_draft(
        job_id=job_id,
        project=project,
        cfg=cfg,
        ordered_sections=ordered_sections,
        reasoning_effort=reasoning_effort,
    )
    compose_sections(
        job_id=job_id, project=project, planned=planned or [], extensive=True, progress_range=(85, 97)
    )


def _generate_extensive_draft(
    *,
    job_id,
    project: Project,
    cfg,
    ordered_sections: list[ProjectSection],
    reasoning_effort: str,
) -> None:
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
        message="Completing with tools (extensive mode)",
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
            max_iterations=10,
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
    _set_job_state(job_id=job_id, status=PrepareJob.STATUS_RUNNING, phase=PrepareJob.PHASE_RECEIVE, progress=0, message="Iniciando…", started_at=now)

    try:
        job = PrepareJob.objects.select_related("project").get(id=job_id)
    except PrepareJob.DoesNotExist:
        return

    if job.status == PrepareJob.STATUS_CANCELLED:
        return

    try:
        _set_job_state(job_id=job_id, phase=PrepareJob.PHASE_DOCS, progress=3, message="Preparando el contexto…")

        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return

        _set_job_state(job_id=job_id, phase=PrepareJob.PHASE_SECTIONS, progress=6, message="Generando el documento…")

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
        options = job.options if isinstance(job.options, dict) else {}
        planned = options.get("plannedSections") if isinstance(options.get("plannedSections"), list) else []

        _generate_prepare_draft(
            job_id=job_id,
            project=project,
            cfg=cfg,
            ordered_sections=ordered_sections,
            reasoning_effort=reasoning_effort,
            extensive=extensive,
            planned=planned,
        )

        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return
        _finalize_project_after_prepare(project)
        finished = timezone.now()
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_DONE, phase=PrepareJob.PHASE_DRAFT, progress=100, message="Documento listo para editar", finished_at=finished, error_code=None)
    except JobCancelled:
        return  # status already set to cancelled by the cancel endpoint
    except AIProviderError as e:
        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return
        finished = timezone.now()
        message = (
            "Algunas secciones no se pudieron redactar. Reintenta: se conservan las que ya están listas."
            if e.code == "SECTIONS_FAILED"
            else "La IA no respondió correctamente. Reintenta en unos segundos."
        )
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_FAILED, message=message, finished_at=finished, error_code=e.code)
    except Exception:
        # The worker runs in a background thread: without this, failures were invisible in the logs.
        logger.exception("prepare job %s failed", job_id)
        finished = timezone.now()
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_FAILED, message="Ocurrió un error al preparar el documento. Reintenta.", finished_at=finished, error_code="PROCESSING_FAILED")
    finally:
        close_old_connections()


def enqueue_prepare_job(job_id):
    t = threading.Thread(target=run_prepare_job, args=(job_id,), daemon=True)
    t.start()
