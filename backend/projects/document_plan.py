"""Planner stage: one AI call that designs the whole document before anyone writes.

Writing each section in isolation produced repetition (the same background in every
section) and flat text. The plan fixes what each section must achieve, its sub-sections,
which evidence it uses, which tables/figures it needs and which parts only the human
author can provide. Writers receive their slice of the plan plus a summary of the rest.
"""

from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor

from .ai_provider import AIProviderError, chat_completion_streamed
from .models import Project
from .prepare_tools import search_scholar

MAX_PLAN_SECTIONS = 40
MAX_SOURCES = 12

PLANNER_SYSTEM = (
    "Eres el arquitecto editorial de un documento. Antes de que se redacte nada, diseñas un plan "
    "que garantice un documento útil, coherente y sin repeticiones.\n"
    "Responde SOLO con JSON válido (sin markdown) con esta forma:\n"
    "{\n"
    '  "thesis": "idea central que todo el documento sostiene, 1-2 frases",\n'
    '  "terminology": ["término: definición breve", ...],\n'
    '  "research_queries": ["consulta para buscar literatura académica real", ...],\n'
    '  "sections": [\n'
    "    {\n"
    '      "title": "título EXACTO de la sección tal como se te da",\n'
    '      "purpose": "qué debe lograr esta sección, 1 frase",\n'
    '      "key_points": ["afirmación concreta que la sección debe desarrollar", ...],\n'
    '      "subsections": ["título de sub-apartado", ...],\n'
    '      "evidence": ["dato, fuente o hecho del material del usuario que debe usar aquí", ...],\n'
    '      "visuals": [{"type": "table|figure|diagram", "title": "título", "content": "qué muestra"}],\n'
    '      "author_inputs": [{"label": "rótulo corto", "instruction": "qué debe aportar el autor"}],\n'
    '      "avoid": ["lo que NO debe repetir porque se trata en otra sección"]\n'
    "    }\n"
    "  ]\n"
    "}\n"
    "Reglas:\n"
    "- Incluye todas las secciones de cuerpo que se te indican, con su título exacto y en el mismo orden.\n"
    "- Reparte el material: cada dato o antecedente se desarrolla a fondo en UNA sección; las demás solo lo "
    "mencionan si es imprescindible.\n"
    "- key_points: 3 a 6 por sección, específicos (no «hablar de la importancia»).\n"
    "- subsections: 0 a 4 por sección, solo si ayudan a organizar.\n"
    "- visuals: solo donde aporten de verdad (una tabla comparativa, un diagrama de proceso, una figura "
    "ilustrativa). Entre 2 y 6 en todo el documento.\n"
    "- author_inputs: lo que la IA NO puede saber y el autor sí (datos de campo propios, población y muestra "
    "reales, fechas, resultados medidos, reflexión personal, aprobaciones). 0 a 2 por sección; no los pongas "
    "en secciones puramente conceptuales.\n"
    "- No inventes datos: evidence solo puede venir del brief o del material de referencia.\n"
    "- research_queries: 3 a 5 consultas en inglés, ESPECÍFICAS del tema (combina el objeto de estudio con el "
    "método o variable: p. ej. «drip irrigation soil moisture sensors tomato yield», no «irrigation»), para "
    "encontrar artículos académicos reales que respalden el documento."
)


def _parse_plan(raw: str, titles: list[str]) -> dict | None:
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", (raw or "").strip(), flags=re.IGNORECASE)
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(text[start : end + 1])
    except (ValueError, TypeError):
        return None
    if not isinstance(data, dict) or not isinstance(data.get("sections"), list):
        return None

    def strs(value, limit=8, size=400):
        return [str(v).strip()[:size] for v in (value or []) if isinstance(v, (str, int, float)) and str(v).strip()][:limit]

    by_key = {t.strip().lower(): t for t in titles}
    sections = []
    for row in data["sections"][:MAX_PLAN_SECTIONS]:
        if not isinstance(row, dict):
            continue
        title = by_key.get(str(row.get("title") or "").strip().lower())
        if not title:
            continue
        visuals = []
        for v in row.get("visuals") or []:
            if isinstance(v, dict) and str(v.get("title") or "").strip():
                kind = str(v.get("type") or "figure").lower()
                visuals.append(
                    {
                        "type": kind if kind in ("table", "figure", "diagram") else "figure",
                        "title": str(v["title"]).strip()[:200],
                        "content": str(v.get("content") or "").strip()[:400],
                    }
                )
        inputs = []
        for a in row.get("author_inputs") or []:
            if isinstance(a, dict) and str(a.get("instruction") or "").strip():
                inputs.append(
                    {
                        "label": str(a.get("label") or "Tu aporte").strip()[:80],
                        "instruction": str(a["instruction"]).strip()[:400],
                    }
                )
        sections.append(
            {
                "title": title,
                "purpose": str(row.get("purpose") or "").strip()[:400],
                "key_points": strs(row.get("key_points"), 6),
                "subsections": strs(row.get("subsections"), 4, 160),
                "evidence": strs(row.get("evidence"), 6),
                "visuals": visuals[:3],
                "author_inputs": inputs[:2],
                "avoid": strs(row.get("avoid"), 5),
            }
        )
    if not sections:
        return None
    return {
        "thesis": str(data.get("thesis") or "").strip()[:600],
        "terminology": strs(data.get("terminology"), 10, 300),
        "research_queries": strs(data.get("research_queries"), 5, 160),
        "sections": sections,
    }


_PARTICLES = {"de", "del", "la", "las", "los", "van", "von", "da", "dos", "du", "le", "di", "y"}


def _apa_author(name: str) -> str:
    """«Francis E. Ohmes» → «Ohmes, F. E.»; already-inverted «Ohmes, F.» is kept."""
    name = re.sub(r"\s+", " ", name or "").strip(" .,&")
    if not name or name.lower() in ("et al", "et al."):
        return ""
    if "," in name:
        return name if name.endswith(".") else name + "."
    parts = name.split(" ")
    if len(parts) == 1:
        return parts[0]
    # Keep surname particles with the family name («Van Der Berg», «de la Cruz»).
    i = len(parts) - 1
    while i > 1 and parts[i - 1].lower() in _PARTICLES:
        i -= 1
    family, given = " ".join(parts[i:]), parts[:i]
    initials = " ".join(f"{g[0].upper()}." for g in given if g and g[0].isalpha())
    return f"{family}, {initials}".strip(", ")


def format_apa_reference(source: dict) -> str:
    """APA 7 entry from a research result: «Apellido, I., & Apellido, I. (año). Título. Revista. https://doi.org/…»."""
    authors_raw = (source.get("authors") or "").strip()
    if re.search(r",\s*[A-ZÁÉÍÓÚÑ]\.", authors_raw):
        # Already APA-style («Kasaka, S., Mteva, M., & Njau, K.»): keep it.
        return _assemble_apa(authors_raw.rstrip(" ."), source)
    raw = re.split(r",\s*&\s*|\s*&\s*|;\s*", authors_raw)
    names: list[str] = []
    for chunk in raw:
        # «Ohmes, F.» stays together; «Francis E. Ohmes, Harry L. Manges» splits on commas between full names.
        if re.fullmatch(r"[^,]+,\s*(?:[A-ZÁÉÍÓÚÑ]\.\s*)+", chunk.strip()):
            names.append(chunk)
        else:
            names += [c for c in chunk.split(",") if c.strip()]
    authors = [a for a in (_apa_author(n) for n in names) if a][:20]
    if len(authors) > 1:
        author_str = ", ".join(authors[:-1]) + ", & " + authors[-1]
    else:
        author_str = authors[0] if authors else ""
    return _assemble_apa(author_str, source)


def _sentence_case(title: str) -> str:
    """Databases often return ALL-CAPS titles; APA uses sentence case («Drip irrigation of vegetable crops»)."""
    letters = [c for c in title if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.8:
        lowered = title.lower()
        return lowered[:1].upper() + lowered[1:]
    return title


def _assemble_apa(author_str: str, source: dict) -> str:
    title = _sentence_case((source.get("title") or "").strip().rstrip("."))
    journal = (source.get("journal") or "").strip().rstrip(".")
    author_str = author_str if author_str.endswith(".") else author_str + "."
    parts = [f"{author_str} ({source.get('year') or 's. f.'}).", f"{title}."]
    if journal:
        parts.append(f"{journal}.")
    if source.get("doi"):
        parts.append(f"https://doi.org/{source['doi']}")
    return " ".join(p for p in parts if p.strip(" .")).strip()


def gather_sources(project: Project, plan: dict) -> list[dict]:
    """
    Research stage: run the planner's queries against Semantic Scholar / Crossref (real papers with
    DOI) so writers cite verified literature instead of inventing it. Stored in ``plan["sources"]``.
    """
    queries = plan.get("research_queries") or []
    if not queries:
        return []

    def search(q: str) -> list[dict]:
        try:
            return search_scholar(q, limit=4).get("results", [])
        except Exception:
            return []

    with ThreadPoolExecutor(max_workers=min(5, len(queries))) as pool:
        batches = list(pool.map(search, queries))
    seen: set[str] = set()
    sources: list[dict] = []
    for batch in batches:
        for r in batch:
            key = (r.get("doi") or r.get("title") or "").strip().lower()
            if not key or key in seen or not r.get("apa") or not r.get("year"):
                continue
            seen.add(key)
            src = {k: r.get(k, "") for k in ("title", "authors", "year", "doi", "journal")}
            src["apa"] = format_apa_reference(src)
            # Skip records with broken metadata («khalifa, & r.»): they can't be cited correctly.
            if not re.match(r"[A-ZÁÉÍÓÚÑ][\w'’-]+", src["apa"]) or re.search(r"\b[a-z]\.\s*\(", src["apa"]):
                continue
            sources.append(src)
    sources = sources[:MAX_SOURCES]
    plan["sources"] = sources
    Project.objects.filter(pk=project.pk).update(document_plan=plan)
    project.document_plan = plan
    return sources


def build_document_plan(*, project: Project, context_md: str, body_titles: list[str], extensive: bool) -> dict | None:
    """Ask the AI for the plan and store it on the project. Returns None (and keeps going) on failure."""
    if not body_titles:
        return None
    user = "\n".join(
        [
            "Diseña el plan del documento.",
            "Secciones de cuerpo a planificar (títulos exactos, en orden):",
            *[f"- {t}" for t in body_titles],
            "",
            "Profundidad: " + ("extensa (documento largo y detallado)." if extensive else "estándar."),
        ]
    )
    try:
        result = chat_completion_streamed(system=PLANNER_SYSTEM + "\n\n" + context_md, user=user)
    except AIProviderError:
        return None
    plan = _parse_plan(result.text, body_titles)
    if plan:
        Project.objects.filter(pk=project.pk).update(document_plan=plan)
        project.document_plan = plan
    return plan


def section_brief_from_plan(plan: dict | None, title: str) -> str:
    """Prompt block for one writer: its own plan slice plus what the other sections cover."""
    if not plan:
        return ""
    mine = next((s for s in plan.get("sections", []) if s["title"].strip().lower() == title.strip().lower()), None)
    if not mine:
        return ""
    lines = ["PLAN EDITORIAL (síguelo):"]
    if plan.get("thesis"):
        lines.append(f"Idea central del documento: {plan['thesis']}")
    if plan.get("terminology"):
        lines.append("Terminología a usar de forma consistente: " + "; ".join(plan["terminology"]))
    if mine.get("purpose"):
        lines.append(f"Propósito de este apartado: {mine['purpose']}")
    if mine.get("key_points"):
        lines.append("Puntos que DEBES desarrollar:")
        lines += [f"- {p}" for p in mine["key_points"]]
    if mine.get("subsections"):
        lines.append("Sub-apartados (usa ### con estos títulos, sin números): " + " | ".join(mine["subsections"]))
    if mine.get("evidence"):
        lines.append("Evidencia asignada a este apartado:")
        lines += [f"- {e}" for e in mine["evidence"]]
    for v in mine.get("visuals", []):
        if v["type"] == "table":
            lines.append(f"Incluye una TABLA «{v['title']}»: {v['content']}")
        elif v["type"] == "diagram":
            lines.append(f"Incluye un DIAGRAMA «{v['title']}»: {v['content']}")
        else:
            lines.append(f"Incluye una FIGURA «{v['title']}»: {v['content']}")
    for a in mine.get("author_inputs", []):
        lines.append(f"Deja un espacio para el autor «{a['label']}»: {a['instruction']}")
    if plan.get("sources"):
        lines.append(
            "FUENTES ACADÉMICAS VERIFICADAS (existen y tienen DOI). Cita como (Autor, año) SOLO las que traten "
            "directamente lo que afirmas; es mejor no citar que citar algo tangencial. No cites obras que no "
            "estén aquí o en el material del usuario:"
        )
        lines += [f"- {src['apa']}" for src in plan["sources"]]
    others = [s for s in plan.get("sections", []) if s is not mine and s.get("purpose")]
    if others or mine.get("avoid"):
        lines.append("NO desarrolles lo que corresponde a otros apartados:")
        lines += [f"- {s['title']}: {s['purpose']}" for s in others[:20]]
        lines += [f"- Evita: {a}" for a in mine.get("avoid", [])]
    return "\n".join(lines)
