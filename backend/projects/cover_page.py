"""Portada flexible por plantilla: perfiles, render sin placeholders y merge para IA."""

from __future__ import annotations

import json
import re
from datetime import datetime
from typing import Any

# Campos legacy (thesis_cover JSONField)
COVER_FIELD_IDS = (
    "title",
    "author1",
    "author2",
    "advisor",
    "university",
    "faculty",
    "program",
    "city",
    "year",
)

DEFAULT_INSTITUTION = {
    "university": "UNIVERSIDAD COOPERATIVA DE COLOMBIA",
    "faculty": "FACULTAD DE INGENIERIA DE SOFTWARE",
    "program": "INGENIERIA DE SOFTWARE",
    "city": "PASTO",
}


def _upper(text: str) -> str:
    return (text or "").strip().upper()


def normalize_section_key(title: str) -> str:
    import unicodedata

    folded = unicodedata.normalize("NFKD", (title or "").strip())
    ascii_only = "".join(c for c in folded if not unicodedata.combining(c))
    return ascii_only.upper()


# Perfiles de layout (pueden variar por plantilla / sección)
COVER_LAYOUTS: dict[str, dict[str, Any]] = {
    "thesis_ucc": {
        "id": "thesis_ucc",
        "label": "Portada de tesis (UCC / académica)",
        "description": "Título, autores, asesor e institución centrados. Sin texto de relleno.",
        "typography": {"fontFamily": "Times New Roman", "fontSizePt": 12},
        "aiInstructions": (
            "Portada de tesis: Times New Roman 12 pt, centrado. "
            "Solo rellena campos que puedas inferir del contexto (nombre del proyecto, requisitos, organización). "
            "Deja vacío lo desconocido; NUNCA uses «NOMBRE DEL ESTUDIANTE» ni placeholders. "
            "Título en MAYÚSCULAS; autores en MAYÚSCULAS; «Asesor: …» solo si hay dato; institución solo si aplica."
        ),
        "fields": [
            {"id": "title", "label": "Título del trabajo", "transform": "upper", "group": "main", "required": True},
            {"id": "author1", "label": "Estudiante 1", "transform": "upper", "group": "authors"},
            {"id": "author2", "label": "Estudiante 2", "transform": "upper", "group": "authors", "optional": True},
            {"id": "advisor", "label": "Asesor", "transform": "none", "group": "advisor", "hint": "Prefijo «Asesor:» opcional"},
            {"id": "university", "label": "Universidad", "transform": "upper", "group": "institution"},
            {"id": "faculty", "label": "Facultad", "transform": "upper", "group": "institution"},
            {"id": "program", "label": "Programa", "transform": "upper", "group": "institution"},
            {"id": "city", "label": "Ciudad", "transform": "upper", "group": "institution"},
            {"id": "year", "label": "Año", "transform": "none", "group": "institution"},
        ],
        "blocks": [
            {"kind": "field", "field": "title"},
            {"kind": "spacer"},
            {"kind": "field", "field": "author1"},
            {"kind": "field", "field": "author2"},
            {"kind": "spacer", "before": "advisor"},
            {"kind": "field", "field": "advisor"},
            {"kind": "spacer", "before": "institution"},
            {"kind": "field", "field": "university"},
            {"kind": "field", "field": "faculty"},
            {"kind": "field", "field": "program"},
            {"kind": "field", "field": "city"},
            {"kind": "field", "field": "year"},
        ],
    },
    "report_simple": {
        "id": "report_simple",
        "label": "Portada de informe",
        "description": "Título, subtítulo opcional, autor y fecha.",
        "typography": {"fontFamily": "Calibri", "fontSizePt": 12},
        "aiInstructions": (
            "Portada de informe: centrado, título principal, subtítulo opcional si el contexto lo indica, "
            "autor y fecha. Campos vacíos si no hay dato."
        ),
        "fields": [
            {"id": "title", "label": "Título", "transform": "upper", "group": "main", "required": True},
            {"id": "author1", "label": "Autor / equipo", "transform": "none", "group": "meta"},
            {"id": "year", "label": "Fecha o año", "transform": "none", "group": "meta"},
        ],
        "blocks": [
            {"kind": "field", "field": "title"},
            {"kind": "spacer"},
            {"kind": "field", "field": "author1"},
            {"kind": "field", "field": "year"},
        ],
    },
    "freeform": {
        "id": "freeform",
        "label": "Portada libre",
        "description": "La IA redacta la portada en markdown según la plantilla y el contexto.",
        "typography": {"fontFamily": "Times New Roman", "fontSizePt": 12},
        "aiInstructions": (
            "Redacta el cuerpo de la portada en markdown (párrafos separados por línea en blanco). "
            "Centrado visual, sin listas. Adapta estructura al tipo de documento. "
            "No inventes datos: omite líneas si no hay información."
        ),
        "fields": [],
        "blocks": [],
    },
}

# template_id -> section_title -> layout_id
SECTION_COVER_LAYOUT: dict[str, dict[str, str]] = {
    "thesis": {"PORTADA": "thesis_ucc"},
    "report": {"RESUMEN": "report_simple"},
    "proposal": {"RESUMEN": "report_simple"},
}


def resolve_cover_layout_id(template_id: str, section_title: str) -> str | None:
    by_tpl = SECTION_COVER_LAYOUT.get(template_id) or {}
    return by_tpl.get(normalize_section_key(section_title))


def cover_section_title_for_template(template_id: str) -> str | None:
    """Título de sección que aloja la portada (PORTADA, RESUMEN, …)."""
    mapping = SECTION_COVER_LAYOUT.get(template_id) or {}
    if not mapping:
        return None
    return next(iter(mapping.keys()))


def get_cover_layout(layout_id: str) -> dict[str, Any] | None:
    return COVER_LAYOUTS.get(layout_id)


def cover_layout_for_project_section(template_id: str, section_title: str) -> dict[str, Any] | None:
    lid = resolve_cover_layout_id(template_id, section_title)
    if not lid:
        return None
    return get_cover_layout(lid)


def cover_layout_api_payload(layout_id: str) -> dict[str, Any] | None:
    layout = get_cover_layout(layout_id)
    if not layout:
        return None
    return {
        "id": layout["id"],
        "label": layout["label"],
        "description": layout.get("description", ""),
        "typography": layout.get("typography"),
        "fields": layout.get("fields", []),
        "aiInstructions": layout.get("aiInstructions", ""),
        "mode": "freeform" if layout_id == "freeform" else "structured",
    }


def _field_value(cover: dict, field_id: str, transform: str) -> str:
    raw = (cover.get(field_id) or "").strip()
    if not raw:
        return ""
    if transform == "upper":
        return _upper(raw)
    if field_id == "advisor" and raw and not re.match(r"^asesor\s*:", raw, re.IGNORECASE):
        return f"Asesor: {raw}"
    return raw


def _render_blocks(layout: dict, cover: dict) -> str:
    parts: list[str] = []
    fields_seen: set[str] = set()

    for block in layout.get("blocks") or []:
        kind = block.get("kind")
        if kind == "spacer":
            if parts and parts[-1] != "":
                parts.append("")
            continue
        if kind != "field":
            continue
        fid = block.get("field")
        if not fid or fid in fields_seen:
            continue
        spec = next((f for f in layout.get("fields", []) if f.get("id") == fid), {})
        transform = spec.get("transform") or "none"
        val = _field_value(cover, fid, transform)
        if not val:
            continue
        fields_seen.add(fid)
        if parts and parts[-1] != "":
            parts.append("")
        parts.append(val)

    while parts and parts[-1] == "":
        parts.pop()
    return "\n\n".join(parts)


def build_cover_seed(
    layout_id: str,
    project_name: str,
    *,
    user_name: str = "",
    user_org: str = "",
) -> dict[str, Any]:
    """Estado inicial: solo título (y año); resto vacío para que la IA o el usuario complete."""
    year = str(datetime.now().year)
    title = _upper(project_name or "")
    layout = get_cover_layout(layout_id) or COVER_LAYOUTS["thesis_ucc"]

    fields: dict[str, str] = {fid: "" for fid in COVER_FIELD_IDS}
    confidence: dict[str, float] = {fid: 0.0 for fid in COVER_FIELD_IDS}

    fields["title"] = title or ""
    fields["year"] = year
    confidence["title"] = 0.85 if title else 0.2
    confidence["year"] = 0.95

    if user_name.strip():
        fields["author1"] = _upper(user_name)
        confidence["author1"] = 0.65

    if layout_id == "thesis_ucc" and user_org.strip():
        fields["university"] = _upper(user_org)
        confidence["university"] = 0.55

    return {
        "layoutId": layout_id,
        "fields": fields,
        **{k: fields[k] for k in COVER_FIELD_IDS},
        "confidence": confidence,
    }


def render_cover_body(cover: dict[str, Any]) -> str:
    """Genera markdown de portada. Sin placeholders: solo líneas con contenido real."""
    if not isinstance(cover, dict):
        return ""

    body_md = (cover.get("bodyMarkdown") or cover.get("body_markdown") or "").strip()
    if body_md:
        return body_md

    layout_id = (cover.get("layoutId") or cover.get("layout_id") or "thesis_ucc").strip()
    layout = get_cover_layout(layout_id)
    if not layout:
        layout = COVER_LAYOUTS["thesis_ucc"]

    merged = dict(cover)
    nested = cover.get("fields")
    if isinstance(nested, dict):
        for k, v in nested.items():
            if isinstance(v, str):
                merged[k] = v

    if layout_id == "freeform":
        return ""

    return _render_blocks(layout, merged)


# Alias compat
def build_thesis_cover_seed(project_name: str) -> str:
    cover = build_cover_seed("thesis_ucc", project_name)
    return render_cover_body(cover)


def render_thesis_cover_body(cover: dict) -> str:
    return render_cover_body(cover)


def _sync_cover_fields(cover: dict) -> None:
    nested = cover.get("fields")
    if not isinstance(nested, dict):
        nested = {}
        cover["fields"] = nested
    for fid in COVER_FIELD_IDS:
        nested[fid] = cover.get(fid, "")


def merge_cover_from_ai(current: dict, args: dict, *, layout_id: str) -> tuple[dict, bool]:
    """Merge tool/IA args into cover dict; respeta confidence >= 1.0. Retorna (cover, changed)."""
    updated = dict(current) if isinstance(current, dict) else {}
    _sync_cover_fields(updated)
    if not updated.get("layoutId"):
        updated["layoutId"] = layout_id

    if isinstance(args.get("bodyMarkdown"), str) and args["bodyMarkdown"].strip():
        updated["bodyMarkdown"] = args["bodyMarkdown"].strip()
        updated["layoutId"] = args.get("layoutId") or updated.get("layoutId") or "freeform"
        return updated, True

    if isinstance(args.get("body_markdown"), str) and args["body_markdown"].strip():
        updated["bodyMarkdown"] = args["body_markdown"].strip()
        updated["layoutId"] = "freeform"
        return updated, True

    current_conf = updated.get("confidence") if isinstance(updated.get("confidence"), dict) else {}
    incoming_conf = args.get("confidence") if isinstance(args.get("confidence"), dict) else {}
    new_conf = dict(current_conf)
    changed = False

    layout = get_cover_layout(layout_id) or {}
    allowed = {f["id"] for f in layout.get("fields", [])} | set(COVER_FIELD_IDS)

    for field in allowed:
        if field not in args:
            continue
        value = args[field]
        if not isinstance(value, str):
            continue
        existing_c = float(current_conf.get(field, 0.0))
        if existing_c >= 1.0:
            continue
        new_val = value.strip()
        if (updated.get(field) or "").strip() != new_val:
            updated[field] = new_val
            changed = True
        if field in incoming_conf:
            try:
                c = float(incoming_conf[field])
                capped = max(0.0, min(0.99, c))
                if new_conf.get(field) != capped:
                    new_conf[field] = capped
                    changed = True
            except (TypeError, ValueError):
                pass

    if changed:
        _sync_cover_fields(updated)
    updated["confidence"] = new_conf
    return updated, changed


def merge_cover_from_request(current: dict, incoming: dict) -> dict | None:
    if not isinstance(incoming, dict):
        return None
    layout_id = (incoming.get("layoutId") or current.get("layoutId") or "thesis_ucc").strip()
    updated = dict(current) if isinstance(current, dict) else {}
    updated["layoutId"] = layout_id

    if "bodyMarkdown" in incoming:
        md = incoming.get("bodyMarkdown")
        updated["bodyMarkdown"] = md.strip() if isinstance(md, str) else ""
        return updated

    incoming_conf = incoming.get("confidence") or {}
    current_conf = updated.get("confidence") if isinstance(updated.get("confidence"), dict) else {}
    new_conf = dict(current_conf)

    for field in COVER_FIELD_IDS:
        if field not in incoming:
            continue
        value = incoming[field]
        if not isinstance(value, str):
            continue
        updated[field] = value
        if field in incoming_conf:
            try:
                c = float(incoming_conf[field])
                new_conf[field] = max(0.0, min(1.0, c))
            except (TypeError, ValueError):
                pass

    nested = incoming.get("fields")
    if isinstance(nested, dict):
        for field in COVER_FIELD_IDS:
            if field in nested and isinstance(nested[field], str):
                updated[field] = nested[field]

    updated["fields"] = {fid: updated.get(fid, "") for fid in COVER_FIELD_IDS}
    updated["confidence"] = new_conf
    return updated


def cover_tool_properties(layout_id: str) -> dict[str, Any]:
    layout = get_cover_layout(layout_id) or COVER_LAYOUTS["thesis_ucc"]
    props: dict[str, Any] = {
        "layoutId": {
            "type": "string",
            "description": f"Layout de portada (usar '{layout_id}' salvo que el contexto pida freeform).",
        },
        "bodyMarkdown": {
            "type": "string",
            "description": "Alternativa: cuerpo completo en markdown (párrafos con línea en blanco). Omite campos sueltos si usas esto.",
        },
        "confidence": {
            "type": "object",
            "description": "Confianza 0-1 por campo enviado.",
            "additionalProperties": {"type": "number", "minimum": 0, "maximum": 1},
        },
    }
    for f in layout.get("fields", []):
        fid = f.get("id")
        if fid:
            props[fid] = {"type": "string", "description": f.get("label", fid)}
    return props


def build_cover_suggest_prompt(
    *,
    layout_id: str,
    project_name: str,
    template_id: str,
    requirements_text: str,
    user_name: str,
    user_org: str,
    current_cover: dict,
) -> tuple[str, str]:
    layout = get_cover_layout(layout_id) or COVER_LAYOUTS["thesis_ucc"]
    system = (
        "Eres un asistente que completa portadas de documentos académicos en español.\n"
        "Responde ÚNICAMENTE con un JSON válido (sin markdown fences).\n"
        f"Layout: {layout_id} — {layout.get('label', '')}\n"
        f"{layout.get('aiInstructions', '')}\n\n"
        "Estructura de respuesta:\n"
        "{\n"
        '  "layoutId": string,\n'
        '  "fields": { "title": "", "author1": "", ... },\n'
        '  "bodyMarkdown": null o string (solo si layout freeform o portada muy custom),\n'
        '  "confidence": { "title": 0.0-1.0, ... }\n'
        "}\n"
        "Reglas: no inventes nombres ni instituciones; cadena vacía si no hay dato; "
        "confidence alta solo con evidencia en el contexto."
    )
    user = json.dumps(
        {
            "projectName": project_name,
            "templateId": template_id,
            "requirements": requirements_text[:12000],
            "userName": user_name,
            "userOrganization": user_org,
            "currentCover": current_cover,
            "fieldLabels": [f.get("label") for f in layout.get("fields", [])],
        },
        ensure_ascii=False,
    )
    return system, user


def parse_cover_suggest_json(raw: str) -> dict[str, Any] | None:
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start < 0 or end <= start:
            return None
        try:
            data = json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            return None
    return data if isinstance(data, dict) else None
