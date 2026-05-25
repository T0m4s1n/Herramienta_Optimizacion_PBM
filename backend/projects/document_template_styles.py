"""Perfiles de estilo por plantilla y sección (portada de tesis, etc.).

Los estilos se exponen en ``GET /api/templates`` y se aplican al crear un proyecto
(cuerpo inicial de PORTADA) y en las instrucciones de la IA al preparar el borrador.
La aplicación visual en SuperDoc ocurre en el frontend vía Document API.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime
from typing import Any

# 1 pt = 20 twips (OOXML)
TWIPS_PER_PT = 20


def _pt_to_twips(pt: float) -> int:
    return max(0, int(round(pt * TWIPS_PER_PT)))


def normalize_section_key(title: str) -> str:
    folded = unicodedata.normalize("NFKD", (title or "").strip())
    ascii_only = "".join(c for c in folded if not unicodedata.combining(c))
    return ascii_only.upper()


def _upper(text: str) -> str:
    return (text or "").strip().upper()


# Índice de párrafo (0-based, solo cuerpo bajo ## PORTADA, sin el encabezado de sección)
# coincide con las líneas sembradas en ``build_thesis_cover_seed``.
THESIS_COVER_PARAGRAPH_STYLES: list[dict[str, Any]] = [
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
    {"alignment": "center", "spacing_before_pt": 120},
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
    {"alignment": "center", "spacing_before_pt": 96},
    {"alignment": "center", "text_transform": "none", "spacing_before_pt": 0},
    {"alignment": "center", "spacing_before_pt": 120},
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
    {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
]

THESIS_COVER_AI_INSTRUCTIONS = (
    "Portada de tesis (formato UCC Pasto): Times New Roman 12 pt, todo centrado. "
    "Título del trabajo en MAYÚSCULAS (usa el nombre del proyecto). "
    "Dos líneas para nombres de estudiantes en MAYÚSCULAS. "
    "Línea «Asesor: Nombre Apellido» en mayúsculas/minúsculas normales. "
    "Bloque institucional en MAYÚSCULAS: universidad, facultad, programa, ciudad, año. "
    "Usa párrafos separados (no listas). Deja líneas en blanco entre bloques como en la plantilla."
)

SECTION_STYLE_PROFILES: dict[str, dict[str, dict[str, Any]]] = {
    "thesis": {
        "PORTADA": {
            "layout": "thesis_cover",
            "typography": {
                "fontFamily": "Times New Roman",
                "fontSizePt": 12,
            },
            "paragraphStyles": THESIS_COVER_PARAGRAPH_STYLES,
            "aiInstructions": THESIS_COVER_AI_INSTRUCTIONS,
            "seed": True,
        },
    },
    "report": {
        "RESUMEN": {
            "layout": "report_cover",
            "typography": {"fontFamily": "Calibri", "fontSizePt": 12},
            "paragraphStyles": [
                {"alignment": "center", "text_transform": "uppercase", "spacing_before_pt": 0},
                {"alignment": "center", "spacing_before_pt": 72},
                {"alignment": "center", "text_transform": "none", "spacing_before_pt": 0},
                {"alignment": "center", "text_transform": "none", "spacing_before_pt": 0},
            ],
            "aiInstructions": (
                "Portada de informe: título centrado, autor y fecha. Solo datos del contexto; sin placeholders."
            ),
            "seed": True,
        },
    },
}

DOCUMENT_DEFAULTS: dict[str, dict[str, Any]] = {
    "thesis": {
        "fontFamily": "Times New Roman",
        "fontSizePt": 12,
    },
}


def build_thesis_cover_seed(project_name: str) -> str:
    from .cover_page import build_cover_seed, render_cover_body

    cover = build_cover_seed("thesis_ucc", project_name)
    return render_cover_body(cover)


def render_thesis_cover_body(cover: dict) -> str:
    from .cover_page import render_cover_body

    return render_cover_body(cover)


def get_section_style_profile(template_id: str, section_title: str) -> dict[str, Any] | None:
    by_template = SECTION_STYLE_PROFILES.get(template_id) or {}
    return by_template.get(normalize_section_key(section_title))


def seed_section_body(*, template_id: str, section_title: str, project_name: str) -> str:
    profile = get_section_style_profile(template_id, section_title)
    if not profile or not profile.get("seed"):
        return ""
    if profile.get("layout") in ("thesis_cover", "report_cover"):
        from .cover_page import build_cover_seed, render_cover_body, resolve_cover_layout_id

        layout_id = resolve_cover_layout_id(template_id, section_title) or "thesis_ucc"
        return render_cover_body(build_cover_seed(layout_id, project_name))
    return ""


def get_template_style_bundle(template_id: str) -> dict[str, Any] | None:
    """Metadatos serializables para API y frontend."""
    defaults = DOCUMENT_DEFAULTS.get(template_id)
    by_title = SECTION_STYLE_PROFILES.get(template_id)
    if not defaults and not by_title:
        return None

    styled_sections: list[dict[str, Any]] = []
    if by_title:
        from .cover_page import cover_layout_api_payload, resolve_cover_layout_id

        for key, profile in by_title.items():
            layout_id = resolve_cover_layout_id(template_id, key)
            cover_layout = cover_layout_api_payload(layout_id) if layout_id else None
            styled_sections.append(
                {
                    "sectionTitle": key,
                    "layout": profile.get("layout"),
                    "coverLayoutId": layout_id,
                    "coverLayout": cover_layout,
                    "typography": profile.get("typography"),
                    "paragraphStyles": profile.get("paragraphStyles"),
                    "aiInstructions": profile.get("aiInstructions"),
                    "seedOnCreate": bool(profile.get("seed")),
                }
            )

    return {
        "documentDefaults": defaults or {},
        "styledSections": styled_sections,
    }


def ai_style_hints_for_section(template_id: str, section_title: str) -> str:
    profile = get_section_style_profile(template_id, section_title)
    if not profile:
        return ""
    return str(profile.get("aiInstructions") or "").strip()


def paragraph_style_for_index(
    template_id: str, section_title: str, paragraph_index: int
) -> dict[str, Any] | None:
    profile = get_section_style_profile(template_id, section_title)
    if not profile:
        return None
    styles = profile.get("paragraphStyles")
    if not isinstance(styles, list) or paragraph_index < 0 or paragraph_index >= len(styles):
        typo = profile.get("typography") if isinstance(profile.get("typography"), dict) else {}
        alignment = "center" if profile.get("layout") == "thesis_cover" else "left"
        return {
            "alignment": alignment,
            "fontFamily": typo.get("fontFamily"),
            "fontSizePt": typo.get("fontSizePt"),
        }
    row = styles[paragraph_index]
    if not isinstance(row, dict):
        return None
    typo = profile.get("typography") if isinstance(profile.get("typography"), dict) else {}
    merged = {
        "alignment": row.get("alignment", "left"),
        "textTransform": row.get("text_transform") or row.get("textTransform"),
        "spacingBeforePt": row.get("spacing_before_pt") if "spacing_before_pt" in row else row.get("spacingBeforePt"),
        "fontFamily": typo.get("fontFamily"),
        "fontSizePt": typo.get("fontSizePt"),
    }
    if merged.get("spacingBeforePt") is not None:
        merged["spacingBeforeTwips"] = _pt_to_twips(float(merged["spacingBeforePt"]))
    return merged


def apply_text_transform(text: str, transform: str | None) -> str:
    if transform == "uppercase":
        return _upper(text)
    return text
