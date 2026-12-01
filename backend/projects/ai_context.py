"""Per-project AI context markdown.

Every prompt that writes or edits a project needs the same background: what kind of
document it is (template guide), the brief, the academic format, the planned structure
and an overview of the attached files. Instead of re-assembling and re-sending that in a
different shape per request, it is rendered once into ``Project.ai_context_md`` and only
rebuilt when one of its inputs changes (tracked by ``Project.ai_context_hash``).

Callers put it at the start of the system prompt, so every request of a project shares
an identical prefix: providers with prompt caching (DeepSeek, OpenAI…) bill those
repeated tokens at a fraction of the price.
"""

from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path

from .document_formats import FORMATS
from .models import Project, ProjectRequirements, ProjectSection, UserDocumentTemplate
from .reference_material import get_attachment_text, project_attachments
from .template_refs import parse_user_template_uuid

TEMPLATE_GUIDES_DIR = Path(__file__).resolve().parent / "ai_context_templates"
ATTACHMENT_PREVIEW_CHARS = 700

_BRIEF_LABELS = (
    ("objetivo", "Objetivo"),
    ("audiencia", "Audiencia"),
    ("tono", "Tono y estilo"),
    ("contexto", "Contexto"),
    ("historias", "Antecedentes"),
    ("ideas", "Ideas clave"),
    ("documentos", "Fuentes y referencias"),
)


@lru_cache(maxsize=16)
def template_guide(template_id: str) -> str:
    """Static writing guide for a built-in template (``ai_context_templates/<id>.md``)."""
    path = TEMPLATE_GUIDES_DIR / f"{template_id}.md"
    if not path.is_file():
        path = TEMPLATE_GUIDES_DIR / "blank.md"
    try:
        return path.read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def _user_template(project: Project) -> UserDocumentTemplate | None:
    ut_uuid = parse_user_template_uuid(project.template or "")
    if ut_uuid is None:
        return None
    return UserDocumentTemplate.objects.filter(id=ut_uuid, owner_id=project.owner_id).first()


def _planned_structure(project: Project, planned: list[dict] | None) -> list[tuple[str, int | None]]:
    """(title, min paragraphs) in document order. ``planned`` comes from the client's prepare options."""
    by_title = {}
    for row in planned or []:
        if isinstance(row, dict) and str(row.get("title") or "").strip():
            try:
                by_title[str(row["title"]).strip().lower()] = int(row.get("minParagraphs") or 0) or None
            except (TypeError, ValueError):
                continue
    titles = list(
        ProjectSection.objects.filter(project=project).order_by("position", "id").values_list("title", flat=True)
    )
    return [(t, by_title.get(t.strip().lower())) for t in titles if t and t.strip()]


def _collect_inputs(project: Project, planned: list[dict] | None) -> dict:
    req = ProjectRequirements.objects.filter(project=project).first()
    ut = _user_template(project)
    attachments = []
    for a in project_attachments(project):
        text = get_attachment_text(a)
        attachments.append({"id": str(a.id), "name": a.filename, "preview": text[:ATTACHMENT_PREVIEW_CHARS], "chars": len(text)})
    fmt = FORMATS.get(project.document_format or "apa7", {})
    return {
        "name": project.name or "",
        "template": project.template or "blank",
        "templateGuide": "" if ut else template_guide(project.template or "blank"),
        "userTemplate": {"name": ut.name, "guide": (ut.structure_hint or "").strip()} if ut else None,
        "format": fmt.get("label", project.document_format or "apa7"),
        "brief": {key: (getattr(req, key, "") or "").strip() for key, _ in _BRIEF_LABELS} if req else {},
        "structure": _planned_structure(project, planned),
        "attachments": attachments,
    }


def render_context_md(inputs: dict) -> str:
    lines = [f"# Contexto del proyecto: {inputs['name'] or 'Sin nombre'}", ""]

    ut = inputs.get("userTemplate")
    if ut:
        lines.append(f"## Tipo de documento: plantilla propia «{ut['name']}»")
        lines.append(ut["guide"] or "Sin guía adicional; sigue el brief y los títulos de las secciones.")
    elif inputs.get("templateGuide"):
        lines.append(inputs["templateGuide"])
    lines += ["", f"**Norma de citas y formato:** {inputs['format']}", ""]

    brief = {k: v for k, v in (inputs.get("brief") or {}).items() if v}
    lines.append("## Brief del usuario")
    if brief:
        for key, label in _BRIEF_LABELS:
            if brief.get(key):
                lines += [f"**{label}:**", brief[key], ""]
    else:
        lines += ["Sin brief: deduce el enfoque a partir del nombre del proyecto y de la estructura.", ""]

    structure = inputs.get("structure") or []
    if structure:
        lines.append("## Estructura del documento")
        for i, (title, min_p) in enumerate(structure, 1):
            lines.append(f"{i}. {title}" + (f" (mín. {min_p} {'párrafo' if min_p == 1 else 'párrafos'})" if min_p else ""))
        lines.append("")

    atts = inputs.get("attachments") or []
    if atts:
        lines.append("## Archivos de referencia del usuario")
        lines.append("Inicio de cada archivo; los fragmentos relevantes para cada tarea se adjuntan aparte.")
        for a in atts:
            if a["chars"]:
                preview = a["preview"] + ("…" if a["chars"] > len(a["preview"]) else "")
                lines += [f"- **{a['name']}**: {preview}"]
            else:
                lines.append(f"- **{a['name']}**: (no se pudo leer el texto)")
        lines.append("")
    return "\n".join(lines).strip()


def _latest_planned_sections(project: Project) -> list[dict]:
    from .models import PrepareJob

    job = PrepareJob.objects.filter(project=project).order_by("-updated_at").only("options").first()
    options = job.options if job and isinstance(job.options, dict) else {}
    planned = options.get("plannedSections")
    return planned if isinstance(planned, list) else []


def get_project_ai_context(project: Project, planned: list[dict] | None = None) -> str:
    """Cached context markdown; rebuilt and stored only when its inputs changed.

    ``planned`` defaults to the planned sections of the latest prepare job, so every caller
    (prepare worker, editor chat) renders the same text and shares the cached version.
    """
    if planned is None:
        planned = _latest_planned_sections(project)
    inputs = _collect_inputs(project, planned)
    digest = hashlib.sha256(json.dumps(inputs, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()
    if project.ai_context_hash == digest and project.ai_context_md:
        return project.ai_context_md
    md = render_context_md(inputs)
    Project.objects.filter(pk=project.pk).update(ai_context_md=md, ai_context_hash=digest)
    project.ai_context_md, project.ai_context_hash = md, digest
    return md
