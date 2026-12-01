"""Word-structure stage (deterministic, no AI): turns drafted sections into a real document.

- Numbered headings: section titles «1. INTRODUCCIÓN», sub-headings «1.1 …», «1.1.1 …».
- Figures and tables: writer markers become APA captions («**Figura 3**» + *título*), numbered
  across the whole document; image attributions become «*Nota.* …».
- Author inputs: ``[[APORTE: rótulo | instrucción]]`` becomes a visible «✍️ Tu aporte» block that the
  editor lists as pending work for the human author.
- Table of contents with sub-sections, plus lists of figures and tables.

Everything is idempotent: running it again (retry) renumbers instead of duplicating.

Markdown constraints of the editor (SuperDoc importer): bodies must not contain ``##`` (it splits
sections on it), captions have no native node, blockquotes become the «Quote» style.
"""

from __future__ import annotations

import re
import unicodedata

from .models import Project, ProjectSection

AUTHOR_INPUT_PREFIX = "✍️ **Tu aporte"

_NUM_PREFIX = re.compile(r"^\s*\d+(?:\.\d+)*\.?\s+")
_CAPTION_MARKER = re.compile(r"^\[\[CAP:(FIG|TAB):(.+?)\]\]$", re.S)
_CAPTION_LABEL = re.compile(r"^\*\*(Figura|Tabla) \d+\*\*$")
_LIST_LIKE = re.compile(r"^(\d+)\. ")
_APORTE = re.compile(r"\[\[APORTE:\s*([^|\]]+?)\s*(?:\|\s*([^\]]+?))?\s*\]\]")

# Template titles were stored without accents; restore them when numbering.
_ACCENTED_TITLES = {
    "INTRODUCCION": "INTRODUCCIÓN",
    "PLANTEAMIENTO DE PROBLEMA": "PLANTEAMIENTO DEL PROBLEMA",
    "JUSTIFICACION": "JUSTIFICACIÓN",
    "METODOLOGIA": "METODOLOGÍA",
    "BIBLIOGRAFIA": "BIBLIOGRAFÍA",
    "TABLA DE CONTENIDO": "TABLA DE CONTENIDO",
}


def _key(title: str) -> str:
    text = unicodedata.normalize("NFD", (title or "").strip().upper())
    return "".join(c for c in text if not unicodedata.combining(c))


def base_title(title: str) -> str:
    """Section title without its «1. » numbering."""
    return _NUM_PREFIX.sub("", title or "").strip()


# --------------------------------------------------------------------------- #
# Writer markers → placeholders understood by the media substitution          #
# --------------------------------------------------------------------------- #

_FIGURA = re.compile(r"\[FIGURA:\s*([^|\]]+?)\s*\|\s*([^\]]+?)\s*\]")
_DIAGRAMA = re.compile(r"\[DIAGRAMA:\s*([^\]]+?)\s*\]")
_TABLA = re.compile(r"\[TABLA:\s*([^\]]+?)\s*\]")


def expand_writer_markers(text: str) -> str:
    """
    ``[FIGURA: título | english search terms]`` → caption marker + ``[IMAGEN: …]`` (Wikimedia search),
    ``[DIAGRAMA: título]`` / ``[TABLA: título]`` → caption markers. Runs before media substitution.
    """
    text = _FIGURA.sub(lambda m: f"\n\n[[CAP:FIG:{m.group(1)}]]\n\n[IMAGEN: {m.group(2)}]\n\n", text or "")
    text = _DIAGRAMA.sub(lambda m: f"\n\n[[CAP:FIG:{m.group(1)}]]\n\n", text)
    text = _TABLA.sub(lambda m: f"\n\n[[CAP:TAB:{m.group(1)}]]\n\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


# --------------------------------------------------------------------------- #
# Section rules                                                                #
# --------------------------------------------------------------------------- #


def _is_brief(section: ProjectSection) -> bool:
    return (section.title or "").strip().lower() == "brief inicial" or "[WORDY_BRIEF_OK]" in (section.body or "")


def _is_unnumbered(section: ProjectSection) -> bool:
    key = _key(base_title(section.title))
    return (
        _is_brief(section)
        or key in ("PORTADA", "RESUMEN")
        or "TABLA DE CONTENIDO" in key
        or key == "INDICE"
        or "BIBLIOGRAF" in key
        or key in ("REFERENCIAS", "REFERENCES")
        or key.startswith("ANEXO")
    )


def _display_title(title: str) -> str:
    base = base_title(title)
    return _ACCENTED_TITLES.get(_key(base), base)


# --------------------------------------------------------------------------- #
# Body transforms                                                              #
# --------------------------------------------------------------------------- #


def _number_subheadings(body: str, section_number: int) -> tuple[str, list[tuple[int, str]]]:
    """``### X`` → ``### n.k X``; ``#### Y`` → ``#### n.k.j Y``. Returns (body, [(level, numbered title)])."""
    k = j = 0
    toc: list[tuple[int, str]] = []
    out = []
    for line in body.split("\n"):
        m = re.match(r"^(#{2,4})\s+(.+?)\s*#*\s*$", line)
        if not m:
            out.append(line)
            continue
        level = max(3, len(m.group(1)))  # a stray «##» would split the section in the editor
        text = _NUM_PREFIX.sub("", m.group(2)).strip()
        if level == 3:
            k, j = k + 1, 0
            num = f"{section_number}.{k}"
        else:
            j += 1
            num = f"{section_number}.{max(k, 1)}.{j}"
        out.append(f"{'#' * level} {num} {text}")
        toc.append((level, f"{num} {text}"))
    return "\n".join(out), toc


def _author_input_block(m: re.Match) -> str:
    label, instruction = m.group(1).strip(), (m.group(2) or "").strip()
    if not instruction:
        label, instruction = "Tu aporte", label
    return f"\n\n> {AUTHOR_INPUT_PREFIX} — {label}:** {instruction}\n\n"


def _captions(body: str, counters: dict[str, int], index: list[tuple[str, int, str]]) -> str:
    """Number figure/table captions; drop captions whose image/table never materialized."""
    blocks = [b for b in re.split(r"\n\s*\n", body) if b.strip()]
    out: list[str] = []
    i = 0
    while i < len(blocks):
        block = blocks[i].strip()
        nxt = blocks[i + 1].strip() if i + 1 < len(blocks) else ""
        marker = _CAPTION_MARKER.match(block)
        label = _CAPTION_LABEL.match(block)
        if marker or label:
            if marker:
                kind = "Figura" if marker.group(1) == "FIG" else "Tabla"
                title = marker.group(2).strip()
                target = nxt
                skip = 1
            else:  # already structured on a previous run: «**Figura N**» + «*título*» + target
                kind = label.group(1)
                title = nxt.strip("* ").strip()
                target = blocks[i + 2].strip() if i + 2 < len(blocks) else ""
                skip = 2
            ok = target.startswith("![") if kind == "Figura" else target.startswith("|")
            if ok:
                counters[kind] += 1
                n = counters[kind]
                index.append((kind, n, title))
                out += [f"**{kind} {n}**", f"*{title}*"]
            i += skip
            continue
        # Image attribution right after an image → APA note.
        if out and out[-1].startswith("![") and re.fullmatch(r"\*[^*].*[^*]\*", block) and "Nota." not in block:
            block = f"*Nota.* {block.strip('*').strip()}"
        out.append(block)
        i += 1
    return "\n\n".join(out)


def _toc_body(entries: list[tuple[int, str]], index: list[tuple[str, int, str]]) -> str:
    indent = {1: "", 3: " ", 4: "  "}
    # «1. TÍTULO» at the start of a line would be imported as an ordered list (and renumbered).
    lines = [indent.get(level, "") + _LIST_LIKE.sub(r"\1\\. ", text) for level, text in entries]
    figures = [f"Figura {n}. {t}" for kind, n, t in index if kind == "Figura"]
    tables = [f"Tabla {n}. {t}" for kind, n, t in index if kind == "Tabla"]
    if figures:
        lines += ["**Índice de figuras**", *figures]
    if tables:
        lines += ["**Índice de tablas**", *tables]
    return "\n\n".join(lines)


def structure_document(project: Project) -> dict:
    """Apply numbering, captions, author-input blocks and the TOC to every section. Returns a summary."""
    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    counters = {"Figura": 0, "Tabla": 0}
    index: list[tuple[str, int, str]] = []
    toc_entries: list[tuple[int, str]] = []
    author_inputs = 0
    number = 0
    changed: list[ProjectSection] = []

    for s in sections:
        if _is_brief(s):
            continue
        original = (s.title, s.body)
        body = s.body or ""
        body = _APORTE.sub(_author_input_block, body)
        if _is_unnumbered(s):
            s.title = _display_title(s.title)
            if "BIBLIOGRAF" in _key(s.title) or _key(s.title) in ("REFERENCIAS", "REFERENCES"):
                toc_entries.append((1, s.title))
        else:
            number += 1
            s.title = f"{number}. {_display_title(s.title)}"
            toc_entries.append((1, s.title))
            body, subs = _number_subheadings(body, number)
            toc_entries += subs
            body = _captions(body, counters, index)
        body = re.sub(r"\[\[CAP:(?:FIG|TAB):[^\]]*\]\]", "", body)
        body = re.sub(r"\n{3,}", "\n\n", body).strip()
        author_inputs += body.count(AUTHOR_INPUT_PREFIX)
        s.body = body
        if (s.title, s.body) != original:
            changed.append(s)

    toc = next((s for s in sections if "TABLA DE CONTENIDO" in _key(s.title) or _key(s.title) == "INDICE"), None)
    if toc is not None:
        body = _toc_body(toc_entries, index)
        if toc.body != body:
            toc.body = body
            if toc not in changed:
                changed.append(toc)

    if changed:
        ProjectSection.objects.bulk_update(changed, ["title", "body"])
    return {"figures": counters["Figura"], "tables": counters["Tabla"], "authorInputs": author_inputs, "numbered": number}
