"""Especificaciones completas de formatos académicos (tipografía, headings, citas, portada).

Consumido por:
- prepare_jobs.py  → inyección en system prompt y validación de set_document_style_profile
- views.py         → default por plantilla al crear proyecto
- ai_views.py      → endpoint GET /api/formats
"""
from __future__ import annotations

import copy
from typing import Any

# ---------------------------------------------------------------------------
# Specs por formato
# ---------------------------------------------------------------------------

APA7: dict[str, Any] = {
    "id": "apa7",
    "label": "APA 7",
    "page": {
        "margin_cm": {"top": 2.54, "bottom": 2.54, "left": 2.54, "right": 2.54},
        "page_number_position": "top-right",
    },
    "body": {
        "font_family_whitelist": ["Times New Roman", "Calibri", "Arial", "Georgia"],
        "font_family_default": "Times New Roman",
        "font_size_pt": 12,
        "line_height": 2.0,
        "alignment": "left",
        "first_line_indent_cm": 1.27,
        "space_after_pt": 0,
    },
    "headings": [
        {"level": 1, "font_size_pt": 12, "bold": True, "italic": False, "alignment": "center"},
        {"level": 2, "font_size_pt": 12, "bold": True, "italic": False, "alignment": "left"},
        {"level": 3, "font_size_pt": 12, "bold": True, "italic": True,  "alignment": "left"},
        {"level": 4, "font_size_pt": 12, "bold": True, "italic": False, "alignment": "left", "indent": True, "trailing_period": True},
        {"level": 5, "font_size_pt": 12, "bold": True, "italic": True,  "alignment": "left", "indent": True, "trailing_period": True},
    ],
    "cover": {
        "layout": "centered",
        "title_position": "upper_half",
        "title_bold": True,
        "include_running_head": False,
    },
    "citations": {
        "in_text_pattern": "(Apellido, Año)",
        "in_text_etal_threshold": 3,
        "in_text_example": "(García, 2023) | (García et al., 2023, p. 45)",
        "reference_list_title": "Referencias",
        "reference_list_order": "alphabetic",
        "hanging_indent_cm": 1.27,
        "examples": {
            "book":    "Apellido, N. (Año). *Título*. Editorial.",
            "article": "Apellido, N. (Año). Título. *Revista*, Vol(Núm), pp–pp. https://doi.org/…",
            "web":     "Apellido, N. (Año, mes día). *Título*. Sitio. URL",
        },
    },
}

IEEE: dict[str, Any] = {
    "id": "ieee",
    "label": "IEEE",
    "page": {
        "margin_cm": {"top": 1.9, "bottom": 2.54, "left": 1.45, "right": 1.45},
        "page_number_position": "bottom-center",
    },
    "body": {
        "font_family_whitelist": ["Times New Roman"],
        "font_family_default": "Times New Roman",
        "font_size_pt": 10,
        "line_height": 1.0,
        "alignment": "justify",
        "first_line_indent_cm": 0.5,
        "space_after_pt": 0,
    },
    "headings": [
        {"level": 1, "font_size_pt": 10, "bold": True,  "italic": False, "alignment": "center", "all_caps": True,  "prefix_style": "roman_numeral"},
        {"level": 2, "font_size_pt": 10, "bold": False, "italic": True,  "alignment": "left",   "prefix_style": "letter"},
        {"level": 3, "font_size_pt": 10, "bold": False, "italic": True,  "alignment": "left",   "prefix_style": "number", "indent": True},
    ],
    "cover": {
        "layout": "centered",
        "title_font_size_pt": 24,
        "include_abstract": True,
    },
    "citations": {
        "in_text_pattern": "[N]",
        "in_text_etal_threshold": None,
        "in_text_example": "[1] | [1, 3] | [1]–[3]",
        "reference_list_title": "References",
        "reference_list_order": "first_cited",
        "hanging_indent_cm": 0,
        "numbered": True,
        "examples": {
            "article": '[1] N. Apellido, "Título," *Rev.*, vol. X, no. Y, pp. ZZ–WW, mes año.',
            "book":    "[1] N. Apellido, *Título*, X ed. Ciudad: Editorial, año.",
            "web":     '[1] N. Apellido. "Título." Sitio. URL (acceso mes día, año).',
        },
    },
}

MLA9: dict[str, Any] = {
    "id": "mla9",
    "label": "MLA 9",
    "page": {
        "margin_cm": {"top": 2.54, "bottom": 2.54, "left": 2.54, "right": 2.54},
        "page_number_position": "top-right",
    },
    "body": {
        "font_family_whitelist": ["Times New Roman"],
        "font_family_default": "Times New Roman",
        "font_size_pt": 12,
        "line_height": 2.0,
        "alignment": "left",
        "first_line_indent_cm": 1.27,
        "space_after_pt": 0,
    },
    "headings": [
        {"level": 1, "font_size_pt": 12, "bold": True,  "italic": False, "alignment": "center"},
        {"level": 2, "font_size_pt": 12, "bold": True,  "italic": False, "alignment": "left"},
        {"level": 3, "font_size_pt": 12, "bold": False, "italic": True,  "alignment": "left"},
    ],
    "cover": {
        "layout": "no_separate_page",
        "first_page_header": True,
        "title_centered": True,
        "title_bold": False,
    },
    "citations": {
        "in_text_pattern": "(Apellido página)",
        "in_text_etal_threshold": None,
        "in_text_example": "(García 45)",
        "reference_list_title": "Works Cited",
        "reference_list_order": "alphabetic",
        "hanging_indent_cm": 1.27,
        "examples": {
            "book":    "Apellido, Nombre. *Título*. Editorial, Año.",
            "article": 'Apellido, Nombre. "Título." *Revista*, vol. X, no. Y, Año, pp. XX–YY.',
        },
    },
}

CHICAGO_AD: dict[str, Any] = {
    "id": "chicago_author_date",
    "label": "Chicago Author-Date",
    "page": {
        "margin_cm": {"top": 2.54, "bottom": 2.54, "left": 2.54, "right": 2.54},
        "page_number_position": "top-right",
    },
    "body": {
        "font_family_whitelist": ["Times New Roman"],
        "font_family_default": "Times New Roman",
        "font_size_pt": 12,
        "line_height": 2.0,
        "alignment": "left",
        "first_line_indent_cm": 1.27,
        "space_after_pt": 0,
    },
    "headings": [
        {"level": 1, "font_size_pt": 12, "bold": True,  "italic": False, "alignment": "center"},
        {"level": 2, "font_size_pt": 12, "bold": True,  "italic": False, "alignment": "left"},
        {"level": 3, "font_size_pt": 12, "bold": False, "italic": True,  "alignment": "left"},
    ],
    "cover": {
        "layout": "centered",
        "title_position": "upper_third",
        "title_bold": False,
    },
    "citations": {
        "in_text_pattern": "(Apellido Año, página)",
        "in_text_etal_threshold": 4,
        "in_text_example": "(Smith 2020, 45)",
        "reference_list_title": "Bibliografía",
        "reference_list_order": "alphabetic",
        "hanging_indent_cm": 1.27,
        "examples": {
            "book": "Apellido, Nombre. Año. *Título*. Ciudad: Editorial.",
        },
    },
}

VANCOUVER: dict[str, Any] = {
    "id": "vancouver",
    "label": "Vancouver",
    "page": {
        "margin_cm": {"top": 2.54, "bottom": 2.54, "left": 2.54, "right": 2.54},
        "page_number_position": "bottom-center",
    },
    "body": {
        "font_family_whitelist": ["Times New Roman", "Arial"],
        "font_family_default": "Times New Roman",
        "font_size_pt": 12,
        "line_height": 1.5,
        "alignment": "justify",
        "first_line_indent_cm": 0,
        "space_after_pt": 6,
    },
    "headings": [
        {"level": 1, "font_size_pt": 12, "bold": True,  "italic": False, "alignment": "left"},
        {"level": 2, "font_size_pt": 12, "bold": True,  "italic": True,  "alignment": "left"},
    ],
    "cover": {"layout": "standard"},
    "citations": {
        "in_text_pattern": "(N) o superíndice",
        "in_text_etal_threshold": None,
        "in_text_example": "(1) o ¹",
        "reference_list_title": "Referencias",
        "reference_list_order": "first_cited",
        "hanging_indent_cm": 0,
        "numbered": True,
        "examples": {
            "article": "1. Apellido NN. Título. Revista abreviada. Año;Vol(Núm):pp–pp.",
        },
    },
}

# ---------------------------------------------------------------------------
# Índices
# ---------------------------------------------------------------------------

FORMATS: dict[str, dict[str, Any]] = {
    "apa7": APA7,
    "ieee": IEEE,
    "mla9": MLA9,
    "chicago_author_date": CHICAGO_AD,
    "vancouver": VANCOUVER,
}

FORMAT_CHOICES: list[tuple[str, str]] = [
    ("apa7",                "APA 7"),
    ("ieee",                "IEEE"),
    ("mla9",                "MLA 9"),
    ("chicago_author_date", "Chicago Author-Date"),
    ("vancouver",           "Vancouver"),
]

FORMAT_DEFAULTS_BY_TEMPLATE: dict[str, str] = {
    "thesis":   "apa7",
    "report":   "apa7",
    "proposal": "ieee",
    "memo":     "ieee",
    "carta":    "apa7",
    "wiki":     "mla9",
    "blank":    "apa7",
}

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def get_page_numbers_config(
    format_id: str,
    *,
    author_last_name: str = "",
) -> dict[str, Any]:
    """Numeración por formato académico (campo PAGE en export .docx)."""
    spec = FORMATS.get(format_id) or FORMATS["apa7"]
    page = spec.get("page") or {}
    position = page.get("page_number_position") or "top-right"
    prefix = ""
    skip_first = False
    if format_id == "mla9" and author_last_name.strip():
        prefix = f"{author_last_name.strip()} "
    if format_id == "chicago_author_date":
        skip_first = True

    return {
        "enabled": True,
        "position": position,
        "format": "1",
        "start_at": 1,
        "skip_first_page": skip_first,
        "prefix": prefix,
        "suffix": "",
        "font_family": spec.get("body", {}).get("font_family_default", "Times New Roman"),
        "font_size_pt": spec.get("body", {}).get("font_size_pt", 12),
    }


def get_format_spec(format_id: str, overrides: dict | None = None) -> dict[str, Any]:
    """Devuelve la spec del formato con overrides mergeados (deep-merge no destructivo)."""
    base = copy.deepcopy(FORMATS.get(format_id) or FORMATS["apa7"])
    if overrides:
        _deep_merge(base, overrides)
    if "page_numbers" not in base:
        base["page_numbers"] = get_page_numbers_config(format_id)
    return base


def _deep_merge(base: dict, patch: dict) -> None:
    for key, value in patch.items():
        if key in base and isinstance(base[key], dict) and isinstance(value, dict):
            _deep_merge(base[key], value)
        else:
            base[key] = value


def build_format_prompt_section(format_id: str, overrides: dict | None = None) -> str:
    """Genera el bloque de instrucciones de formato para inyectar en el system prompt."""
    spec = get_format_spec(format_id, overrides)
    label = spec.get("label", format_id)
    body = spec.get("body", {})
    headings: list[dict] = spec.get("headings", [])
    cit: dict = spec.get("citations", {})

    font = body.get("font_family_default", "Times New Roman")
    size = body.get("font_size_pt", 12)
    lh = body.get("line_height", 1.5)
    align = body.get("alignment", "left")
    whitelist = ", ".join(body.get("font_family_whitelist") or [font])

    def _hdesc(h: dict) -> str:
        parts: list[str] = []
        if h.get("all_caps"):
            parts.append("MAYÚSCULAS")
        if h.get("bold"):
            parts.append("negrita")
        if h.get("italic"):
            parts.append("cursiva")
        style = " ".join(parts) or "normal"
        ps = h.get("prefix_style", "")
        ps_str = f" (prefijo: {ps})" if ps else ""
        tp = " (termina en punto)" if h.get("trailing_period") else ""
        ind = " [sangrado]" if h.get("indent") else ""
        return f"Nivel {h['level']}: {h.get('alignment','left')}, {style}{ps_str}{ind}{tp}"

    hdesc = "; ".join(_hdesc(h) for h in headings) if headings else "jerarquía estándar"

    in_text = cit.get("in_text_pattern", "")
    in_text_ex = cit.get("in_text_example", "")
    etal = cit.get("in_text_etal_threshold")
    etal_str = f"; et al. desde {etal} autores" if etal else ""
    ref_title = cit.get("reference_list_title", "Referencias")
    ref_order_map = {"alphabetic": "alfabético por apellido", "first_cited": "orden de aparición"}
    ref_order = ref_order_map.get(cit.get("reference_list_order", "alphabetic"), "alfabético")

    return (
        f"FORMATO ACADÉMICO OBLIGATORIO: {label}\n"
        f"- Tipografía: {font} {size}pt (whitelist: {whitelist}); interlineado {lh}; alineación {align}.\n"
        f"- Headings: {hdesc}.\n"
        f"- Citas in-text: patrón '{in_text}' (ej.: {in_text_ex}){etal_str}.\n"
        f"- Lista de referencias: título '{ref_title}', orden {ref_order}, sangría francesa.\n"
        f"- Coherencia total: NO combines con otro formato en ninguna sección."
    )
