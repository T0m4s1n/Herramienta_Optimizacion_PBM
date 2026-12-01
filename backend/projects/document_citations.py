"""Bibliography stage: only cited works, checked against academic databases.

The previous bibliography was a free list the model produced from the topic: it included
works never cited in the text and nothing was checked. Now:

1. In-text citations are extracted from every drafted section («(Fonseca et al., 2005)»,
   «Fonseca et al. (2005)», «(Ministerio del Medio Ambiente, 1998; Decreto 1713, 2002)»).
2. The model writes reference entries ONLY for those works, using the user's material for exact data.
3. Each entry not coming from the user's own files is looked up in Semantic Scholar / Crossref;
   a DOI is added when found. Entries that can't be confirmed are listed in a «✍️ Tu aporte»
   block so the author reviews them instead of trusting them blindly.
"""

from __future__ import annotations

import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor

from .document_structure import AUTHOR_INPUT_PREFIX
from .models import Project, ProjectSection
from .prepare_tools import search_scholar

_YEAR = r"(?:1[89]\d{2}|20\d{2})[a-z]?"
_PAREN = re.compile(r"\(([^()]{2,240}?)\)")
_NARRATIVE = re.compile(
    r"([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñü'’\-]+(?:\s+(?:y|&|et al\.|[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñü'’\-]+)){0,5})\s+\((" + _YEAR + r")\)"
)
_STOP = {"ver", "cf", "vease", "p", "pp", "como", "en", "citado", "por"}
_LEADING = {
    "segun", "ver", "vease", "cf", "como", "para", "de", "del", "en", "por", "asi", "ademas", "tal", "desde",
    "conforme", "sigue", "siguiendo", "tambien", "incluso", "mientras", "aunque", "y", "e", "la", "el", "los", "las",
}


def _fold(text: str) -> str:
    text = unicodedata.normalize("NFD", (text or "").lower())
    return "".join(c for c in text if not unicodedata.combining(c))


def extract_citations(text: str) -> list[str]:
    """Unique «Autor(es), año» strings in order of appearance."""
    found: list[str] = []
    seen: set[tuple[str, str]] = set()

    def add(author: str, year: str):
        author = re.sub(r",?\s*pp?\.\s*\d+.*$", "", author.strip(" ,;:")).strip(" ,;:")
        # Leading connectors captured by the narrative pattern («Según Fonseca et al. (2005)»).
        words = author.split()
        while words and _fold(words[0]).strip(".") in _LEADING:
            words.pop(0)
        author = " ".join(words).rstrip(".")
        if author.endswith("et al"):
            author += "."
        # Authors start with a capital letter: «(de 2004)» is not a citation.
        if not author or not author[0].isupper() or not re.search(r"[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}", author):
            return
        first = _fold(re.split(r"[\s,]", author)[0])
        if first in _STOP:
            return
        key = (first, year[:4])
        if key not in seen:
            seen.add(key)
            found.append(f"{author}, {year}")

    for m in _PAREN.finditer(text or ""):
        for part in m.group(1).split(";"):
            ym = re.search(rf"\b({_YEAR})\b", part)
            if ym:
                add(part[: ym.start()], ym.group(1))
    for m in _NARRATIVE.finditer(text or ""):
        add(m.group(1), m.group(2))
    return found


_ENTRY_YEAR = re.compile(r"\((?:" + _YEAR + r"|s\.\s?f\.)[^)]*\)")


def split_entries(body: str) -> list[str]:
    """Reference entries only: a paragraph with an «(año)» / «(s. f.)» — never explanations or notes."""
    out = []
    for block in re.split(r"\n\s*\n", body or ""):
        b = re.sub(r"^[-*]\s+", "", block.strip())
        if b and not b.startswith(">") and len(b) > 20 and _ENTRY_YEAR.search(b):
            out.append(b)
    return out


def _title_tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]{4,}", _fold(text))}


def verify_entry(entry: str) -> tuple[bool, str]:
    """Look the entry up; return (verified, entry with DOI added when found)."""
    year = re.search(rf"\(({_YEAR})", entry)
    try:
        results = search_scholar(entry[:220], limit=3).get("results", [])
    except Exception:
        return False, entry
    tokens = _title_tokens(entry)
    for r in results:
        title_tokens = _title_tokens(r.get("title", ""))
        if len(title_tokens) < 2:
            continue
        # Most of the found title must appear in the entry (a short unrelated title can't match by chance).
        overlap = len(title_tokens & tokens) / len(title_tokens)
        if overlap >= 0.7 and (not year or str(r.get("year", "")) == year.group(1)[:4]):
            if r.get("doi") and "doi.org" not in entry:
                entry = f"{entry.rstrip()} https://doi.org/{r['doi']}"
            return True, entry
    return False, entry


def _from_user_material(entry: str, material: str) -> bool:
    """The user's own sources (theses, internal reports…) are not in Crossref; don't flag them."""
    surname = re.match(r"\s*([A-Za-zÁÉÍÓÚÑáéíóúñ'’\-]{3,})", entry)
    return bool(surname and material and _fold(surname.group(1)) in _fold(material))


NO_SOURCES_TASK = (
    f"> {AUTHOR_INPUT_PREFIX} — Referencias:** el texto todavía no cita fuentes. Agrega aquí, en formato de "
    "la norma, las obras que consultaste y cítalas en el texto como (Autor, año)."
)


def _match_verified(citation: str, sources: list[dict]) -> dict | None:
    """«Doe et al., 2020» ↔ a verified source by first surname + year."""
    m = re.match(r"\s*([^\s,]+).*?(" + _YEAR + r")\s*$", citation)
    if not m:
        return None
    surname, year = _fold(m.group(1)), m.group(2)[:4]
    for s in sources:
        if str(s.get("year", ""))[:4] == year and surname in _fold(s.get("authors", "") + " " + s.get("apa", "")[:80]):
            return s
    return None


def build_bibliography(
    *,
    project: Project,
    write,
    system: str,
    reference: str,
    user_material: str,
    verify: bool = True,
    verified_sources: list[dict] | None = None,
) -> dict:
    """
    Rewrite the bibliography section. ``write(system, user) -> str`` calls the model (injected so the
    pipeline controls retries/cancellation). Returns a summary for progress reporting.
    """
    from .section_compose import clean_section_body, is_bibliography_section, merge_citations, parse_bibliography

    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    bibliography = next((s for s in sections if is_bibliography_section(s.title)), None)
    if bibliography is None:
        return {"cited": 0, "entries": 0, "unverified": 0}

    text = "\n\n".join(s.body or "" for s in sections if s is not bibliography)
    cited = extract_citations(text)
    if not cited:
        ProjectSection.objects.filter(id=bibliography.id).update(body=NO_SOURCES_TASK)
        return {"cited": 0, "entries": 0, "unverified": 0}

    # Fast path: works found by the research stage already have a verified APA entry (with DOI).
    matched = {c: _match_verified(c, verified_sources or []) for c in cited}
    ready = [s["apa"] for s in {id(v): v for v in matched.values() if v}.values()]
    pending = [c for c, v in matched.items() if not v]
    if not pending:
        entries = sorted(ready, key=_fold)
        ProjectSection.objects.filter(id=bibliography.id).update(body="\n\n".join(entries))
        proj = Project.objects.get(pk=project.pk)
        Project.objects.filter(pk=project.pk).update(
            saved_citations=merge_citations(proj.saved_citations, parse_bibliography("\n\n".join(entries)))
        )
        return {"cited": len(cited), "entries": len(entries), "unverified": 0}
    cited = pending

    prompt = "\n".join(
        [
            "Redacta ÚNICAMENTE la lista de referencias según la norma indicada en el contexto.",
            "Una referencia por párrafo, en orden alfabético, sin encabezados ni explicaciones.",
            "Incluye SOLO estas obras, que son las citadas en el texto:",
            *[f"- {c}" for c in cited],
            *(
                ["", "Referencias verificadas disponibles (copia su formato exacto si coinciden con una cita):"]
                + [f"- {s['apa']}" for s in (verified_sources or [])]
                if verified_sources
                else []
            ),
            "Toma los datos exactos (autores completos, título, institución, editorial) del material del usuario "
            "cuando la obra esté ahí. Si no conoces un dato con certeza, omítelo: no lo inventes.",
            "",
            reference,
        ]
    )
    body = clean_section_body(write(system, prompt), bibliography.title)
    entries = split_entries(body)
    if not entries:
        ProjectSection.objects.filter(id=bibliography.id).update(body=NO_SOURCES_TASK)
        return {"cited": len(cited), "entries": 0, "unverified": 0}
    known = {_fold(s["apa"])[:60] for s in (verified_sources or [])}

    unverified: list[str] = []
    if verify:
        to_check = [
            (i, e)
            for i, e in enumerate(entries)
            if not _from_user_material(e, user_material) and _fold(e)[:60] not in known
        ]
        with ThreadPoolExecutor(max_workers=6) as pool:
            for (i, _), (ok, updated) in zip(to_check, pool.map(lambda pair: verify_entry(pair[1]), to_check)):
                entries[i] = updated
                if not ok:
                    unverified.append(re.split(r"\.\s", updated, maxsplit=1)[0][:90])

    entries = sorted({*entries, *ready}, key=_fold)
    final = "\n\n".join(entries)
    if unverified:
        names = "; ".join(f"«{u}»" for u in unverified)
        final += (
            f"\n\n> {AUTHOR_INPUT_PREFIX} — Verifica estas referencias:** no pudimos confirmarlas en bases "
            f"académicas (Semantic Scholar / Crossref): {names}. Revisa sus datos o reemplázalas por fuentes "
            "que hayas consultado."
        )
    ProjectSection.objects.filter(id=bibliography.id).update(body=final)
    proj = Project.objects.get(pk=project.pk)
    Project.objects.filter(pk=project.pk).update(
        saved_citations=merge_citations(proj.saved_citations, parse_bibliography("\n\n".join(entries)))
    )
    return {"cited": len(cited), "entries": len(entries), "unverified": len(unverified)}
