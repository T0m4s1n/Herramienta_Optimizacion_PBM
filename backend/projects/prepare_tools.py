"""Helper tools run during the multi-turn PrepareJob.

Each function receives the project and tool_call arguments and returns a dict
serialized as the `role:"tool"` message content back to the model.
"""
from __future__ import annotations

import json
import os
import re
import uuid
from urllib.error import HTTPError, URLError
from urllib.parse import quote_plus
from urllib.request import Request, urlopen

from django.core.files.base import ContentFile
from django.utils import timezone

from .asset_urls import build_asset_raw_url
from .models import Project, ProjectAsset

_WIKIMEDIA_API = "https://commons.wikimedia.org/w/api.php"
_SEMANTIC_SCHOLAR_API = "https://api.semanticscholar.org/graph/v1/paper/search"
_CROSSREF_API = "https://api.crossref.org/works"
_KROKI_URL = "https://kroki.io"
_MAX_BYTES = 10 * 1024 * 1024  # 10 MB
_MIN_WIDTH_PX = 400
_ALLOWED_WIKI_MIME = frozenset(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"])
_MIME_EXT = {"image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp", "image/gif": "gif"}
_UA = "WordyApp/1.0 (academic writing tool)"

_LICENSE_ALLOW_KEYWORDS = ("cc", "pd", "public domain")


def _license_is_allowed(license_str: str) -> bool:
    """Return True if the license is CC, PD, Public Domain, or unknown (fail-open)."""
    if not license_str:
        return True  # fail-open: unknown license accepted
    lower = license_str.lower()
    return any(kw in lower for kw in _LICENSE_ALLOW_KEYWORDS)


def _pick_wikimedia_image(pages: dict) -> tuple[str, str, str] | None:
    for page in pages.values():
        info_list = page.get("imageinfo") or []
        if not info_list:
            continue
        info = info_list[0]
        mime = (info.get("mime") or "").lower()
        if mime not in _ALLOWED_WIKI_MIME:
            continue
        if (info.get("size") or 0) > _MAX_BYTES:
            continue
        width = info.get("width") or 0
        if width < _MIN_WIDTH_PX:
            continue
        extmeta = info.get("extmetadata") or {}
        license_str = (extmeta.get("LicenseShortName") or {}).get("value", "")
        if not _license_is_allowed(license_str):
            continue
        image_url = info.get("url")
        if not image_url:
            continue
        artist = (extmeta.get("Artist") or {}).get("value", "").strip()
        title = page.get("title", "image")
        attribution = f"{title} ({artist})" if artist else title
        if license_str:
            attribution = f"{attribution} ({license_str})"
        return image_url, mime, attribution
    return None


def _wikimedia_search(query: str) -> tuple[str, str, str] | None:
    q = query.strip()
    if not q:
        return None
    variants = [
        q,
        f"File:{q}",
        f"{q} photograph",
        f"{q} console",
    ]
    seen: set[str] = set()
    for variant in variants:
        key = variant.lower()
        if key in seen:
            continue
        seen.add(key)
        params = (
            f"action=query&generator=search&gsrsearch={quote_plus(variant)}"
            f"&gsrnamespace=6&prop=imageinfo&iiprop=url|mime|size|extmetadata&gsrlimit=20&format=json"
        )
        api_url = f"{_WIKIMEDIA_API}?{params}"
        req = Request(api_url, headers={"User-Agent": _UA})
        try:
            with urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
        except (HTTPError, URLError, json.JSONDecodeError, OSError):
            continue
        pages = (data.get("query") or {}).get("pages") or {}
        picked = _pick_wikimedia_image(pages)
        if picked:
            return picked
    return None


def find_web_image(project: Project, query: str, alt: str, request=None) -> dict:
    """Search Wikimedia Commons, download the image, and create a ProjectAsset.

    Returns {asset_id, url, attribution} on success, or {error} on failure.
    The URL is the stable backend proxy (/api/projects/.../assets/.../raw).
    """
    if not query.strip():
        return {"error": "empty query"}

    picked = _wikimedia_search(query)
    if not picked:
        return {"error": "No suitable image found on Wikimedia Commons for that search"}
    image_url, image_mime, image_attribution = picked

    try:
        img_req = Request(image_url, headers={"User-Agent": _UA})
        with urlopen(img_req, timeout=12) as resp:
            image_bytes = resp.read()
    except (HTTPError, URLError, OSError):
        return {"error": "Could not download the image from Wikimedia"}

    if len(image_bytes) > _MAX_BYTES:
        return {"error": "Image too large (>10 MB)"}

    ext = _MIME_EXT.get(image_mime, "jpg")
    filename = f"wikimedia_{uuid.uuid4().hex[:8]}.{ext}"
    attribution = image_attribution
    full_alt = f"{alt} ({attribution})"[:300]

    asset = ProjectAsset(
        project=project,
        kind=ProjectAsset.KIND_IMAGE,
        original_filename=filename,
        mime_type=image_mime,
        size_bytes=len(image_bytes),
        alt_text=full_alt,
    )
    asset.file.save(filename, ContentFile(image_bytes), save=False)
    asset.save()

    proxy_url = build_asset_raw_url(project.id, asset.id, request=request)
    return {"asset_id": str(asset.id), "url": proxy_url, "attribution": attribution}


_MERMAID_SQUARE = re.compile(r"(\b[\w-]+)\[(?![\"\[(/\\])([^\]\n]+?)\]")
_MERMAID_DIAMOND = re.compile(r"(\b[\w-]+)\{(?![\"{])([^}\n]+?)\}")
_MERMAID_EDGE = re.compile(r"\|(?!\")([^|\n]+?)\|")


def sanitize_mermaid(source: str) -> str:
    """
    Quote node/edge labels so Spanish text with parentheses, colons, commas or accents doesn't break
    the Mermaid parser (the most common reason AI diagrams failed to render and silently vanished).
    """
    def q(text: str) -> str:
        return '"' + text.strip().replace('"', "'") + '"'

    out = _MERMAID_SQUARE.sub(lambda m: f"{m.group(1)}[{q(m.group(2))}]", source or "")
    out = _MERMAID_DIAMOND.sub(lambda m: f"{m.group(1)}{{{q(m.group(2))}}}", out)
    out = _MERMAID_EDGE.sub(lambda m: f"|{q(m.group(1))}|", out)
    return out.strip()


_MERMAID_KEYWORD = re.compile(
    r"^\s*(?:graph|flowchart|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|mindmap|pie|gitGraph)\b",
    re.IGNORECASE,
)
_MERMAID_LABEL = re.compile(r"[\[({]+(?:\"([^\"\n]{2,60})\"|([^\])}\"\n|]{2,60}))[\])}]+")


def looks_like_mermaid(text: str) -> bool:
    """True when the text is Mermaid source (it starts with a diagram keyword such as «flowchart TD»)."""
    return bool(_MERMAID_KEYWORD.match(text or ""))


def diagram_caption_from_source(source: str) -> str:
    """
    Readable caption for a diagram that came without one: its first node labels
    («Diagrama: Inicio, Registro, Validación»), never the Mermaid header («flowchart TD»).
    """
    labels: list[str] = []
    for m in _MERMAID_LABEL.finditer(source or ""):
        label = (m.group(1) or m.group(2) or "").strip().strip("'").strip()
        if label and label not in labels:
            labels.append(label)
        if len(labels) == 3:
            break
    return f"Diagrama: {', '.join(labels)}"[:100] if labels else "Diagrama"


def _render_kroki(source: str) -> bytes:
    req = Request(
        f"{_KROKI_URL}/mermaid/svg",
        data=source.encode("utf-8"),
        # Kroki (behind Cloudflare) answers 403 to the default Python-urllib agent.
        headers={"Content-Type": "text/plain; charset=utf-8", "User-Agent": _UA},
        method="POST",
    )
    with urlopen(req, timeout=20) as resp:
        return resp.read()


def create_diagram(project: Project, mermaid_source: str, caption: str, request=None) -> dict:
    """Render Mermaid source to SVG via Kroki and persist as ProjectAsset.

    Returns {asset_id, url} on success, or {error} on failure.
    """
    if not mermaid_source.strip():
        return {"error": "empty mermaid_source"}

    try:
        svg_bytes = _render_kroki(mermaid_source)
    except HTTPError:
        # Usually a syntax error in AI-written labels: retry once with quoted labels.
        try:
            svg_bytes = _render_kroki(sanitize_mermaid(mermaid_source))
        except (HTTPError, URLError, OSError) as e:
            return {"error": f"Could not render diagram with Kroki: {e}"}
    except (URLError, OSError) as e:
        return {"error": f"Could not render diagram with Kroki: {e}"}

    if len(svg_bytes) > _MAX_BYTES:
        return {"error": "Diagram SVG too large (>10 MB)"}

    if not svg_bytes.strip().startswith(b"<"):
        return {"error": "Kroki returned a non-SVG response"}

    filename = f"diagram_{uuid.uuid4().hex[:8]}.svg"
    alt_text = ((caption or "").strip() or diagram_caption_from_source(mermaid_source))[:300]

    asset = ProjectAsset(
        project=project,
        kind=ProjectAsset.KIND_IMAGE,
        original_filename=filename,
        mime_type="image/svg+xml",
        size_bytes=len(svg_bytes),
        alt_text=alt_text,
    )
    asset.file.save(filename, ContentFile(svg_bytes), save=False)
    asset.save()

    proxy_url = build_asset_raw_url(project.id, asset.id, request=request)
    return {"asset_id": str(asset.id), "url": proxy_url}


def add_citation(project: Project, reference: dict) -> dict:
    """Add a bibliographic citation to Project.saved_citations.

    Returns {citation_id} on success. Ignores duplicates (same normalized APA).
    The reference should have been found via search_scholar; scholar_id is stored
    as proof of origin to distinguish verified from invented entries.
    """
    apa = (reference.get("apa") or "").strip()
    if len(apa) < 3:
        return {"error": "Field 'apa' is empty or too short"}

    fresh = Project.objects.only("saved_citations").get(pk=project.pk)
    existing: list[dict] = list(fresh.saved_citations) if isinstance(fresh.saved_citations, list) else []

    apa_lower = apa.lower()
    for c in existing:
        if isinstance(c, dict) and c.get("apa", "").strip().lower() == apa_lower:
            return {"citation_id": c.get("id", ""), "duplicate": True}

    if len(existing) >= 160:
        return {"error": "Limit of 160 citations reached"}

    cite_id = str(uuid.uuid4())
    new_entry: dict = {
        "id": cite_id,
        "apa": apa[:3800],
        "authors": str(reference.get("authors") or "")[:400],
        "title": str(reference.get("title") or "")[:600],
        "year": str(reference.get("year") or "")[:32],
        "url": str(reference.get("url") or "")[:2048],
        "doi": str(reference.get("doi") or "")[:256],
        "scholar_id": str(reference.get("scholar_id") or "")[:128],
        "notes": str(reference.get("notes") or "")[:600],
        "source": "ai",
        "savedAt": timezone.now().replace(microsecond=0).isoformat(),
    }
    Project.objects.filter(pk=project.pk).update(saved_citations=existing + [new_entry])
    return {"citation_id": cite_id}


# ---------------------------------------------------------------------------
# Scholar search — Semantic Scholar API (fallback: CrossRef)
# ---------------------------------------------------------------------------

_S2_FIELDS = "title,authors,year,externalIds,journal,venue,publicationTypes"
_S2_TIMEOUT = 10
_CR_TIMEOUT = 10
_OA_TIMEOUT = 10
_OPENALEX_API = "https://api.openalex.org/works"


def _format_apa_authors(raw_authors: list[dict]) -> str:
    """Convert author objects to an author string. APA 7 lists up to 20 authors (no «et al.» in the
    reference list): a trailing «… Name et al.» was later parsed as an author called «al»."""
    names = [a.get("name", "").strip() for a in raw_authors if a.get("name")][:20]
    if not names:
        return ""
    if len(names) == 1:
        return names[0]
    return ", ".join(names[:-1]) + ", & " + names[-1]


def _build_apa_from_s2(paper: dict) -> str:
    """Build a simplified APA 7 citation string from a Semantic Scholar paper dict."""
    authors = _format_apa_authors(paper.get("authors") or [])
    year = paper.get("year")
    title = (paper.get("title") or "").strip()
    journal_obj = paper.get("journal") or {}
    journal = (journal_obj.get("name") or paper.get("venue") or "").strip()
    doi = (paper.get("externalIds") or {}).get("DOI", "")

    parts: list[str] = []
    if authors:
        parts.append(authors)
    parts.append(f"({year})" if year else "(s.f.)")
    if title:
        parts.append(f"{title}.")
    if journal:
        parts.append(f"{journal}.")
    if doi:
        parts.append(f"https://doi.org/{doi}")
    return " ".join(parts)


def _search_semantic_scholar(query: str, limit: int) -> list[dict]:
    params = f"query={quote_plus(query)}&limit={limit}&fields={_S2_FIELDS}"
    headers = {"User-Agent": _UA}
    # Without a key, Semantic Scholar shares a tiny anonymous quota and answers 429 almost always.
    api_key = os.getenv("SEMANTIC_SCHOLAR_API_KEY", "").strip()
    if api_key:
        headers["x-api-key"] = api_key
    req = Request(f"{_SEMANTIC_SCHOLAR_API}?{params}", headers=headers)
    with urlopen(req, timeout=_S2_TIMEOUT) as resp:
        data = json.loads(resp.read().decode("utf-8", errors="replace"))

    results = []
    for p in data.get("data") or []:
        if not p.get("title") or not p.get("year"):
            continue
        doi = (p.get("externalIds") or {}).get("DOI", "")
        journal_obj = p.get("journal") or {}
        journal = (journal_obj.get("name") or p.get("venue") or "").strip()
        authors_str = _format_apa_authors(p.get("authors") or [])
        results.append({
            "scholar_id": str(p.get("paperId") or ""),
            "title": (p.get("title") or "").strip()[:600],
            "authors": authors_str[:400],
            "year": str(p.get("year") or ""),
            "doi": doi[:256],
            "url": (f"https://doi.org/{doi}" if doi else ""),
            "journal": journal[:300],
            "apa": _build_apa_from_s2(p),
        })
    return results


def _search_openalex(query: str, limit: int) -> list[dict]:
    """OpenAlex: free, no API key, relevance-ranked scholarly search (journal articles/reviews with DOI)."""
    params = (
        f"search={quote_plus(query)}&per-page={limit}"
        "&filter=has_doi:true,type:article|review"
        "&select=doi,display_name,publication_year,authorships,primary_location"
    )
    req = Request(f"{_OPENALEX_API}?{params}", headers={"User-Agent": _UA})
    with urlopen(req, timeout=_OA_TIMEOUT) as resp:
        data = json.loads(resp.read().decode("utf-8", errors="replace"))

    results = []
    for w in data.get("results") or []:
        title = re.sub(r"<[^>]+>", "", w.get("display_name") or "").strip()
        year = w.get("publication_year")
        if not title or not year:
            continue
        doi = re.sub(r"^https?://(dx\.)?doi\.org/", "", (w.get("doi") or "").strip(), flags=re.I)
        authors = [
            {"name": ((a.get("author") or {}).get("display_name") or "").strip()}
            for a in (w.get("authorships") or [])
        ]
        authors_str = _format_apa_authors([a for a in authors if a["name"]])
        if not authors_str:
            continue  # an uncitable record («(2024). Title.»)
        source = ((w.get("primary_location") or {}).get("source") or {})
        journal = (source.get("display_name") or "").strip()
        paper = {
            "title": title,
            "authors": [a for a in authors if a["name"]],
            "year": year,
            "journal": {"name": journal},
            "externalIds": {"DOI": doi},
        }
        results.append({
            "scholar_id": "",
            "title": title[:600],
            "authors": authors_str[:400],
            "year": str(year),
            "doi": doi[:256],
            "url": (f"https://doi.org/{doi}" if doi else ""),
            "journal": journal[:300],
            "apa": _build_apa_from_s2(paper),
        })
    return results


def _search_crossref_fallback(query: str, limit: int) -> list[dict]:
    """CrossRef fallback when Semantic Scholar fails or returns empty."""
    params = f"query={quote_plus(query)}&rows={limit}&select=DOI,title,author,published,container-title"
    req = Request(
        f"{_CROSSREF_API}?{params}",
        headers={"User-Agent": _UA},
    )
    with urlopen(req, timeout=_CR_TIMEOUT) as resp:
        data = json.loads(resp.read().decode("utf-8", errors="replace"))

    results = []
    for item in (data.get("message") or {}).get("items") or []:
        title_list = item.get("title") or []
        title = title_list[0].strip() if title_list else ""
        if not title:
            continue
        doi = (item.get("DOI") or "").strip()
        year_parts = (item.get("published") or item.get("published-print") or {}).get("date-parts")
        year = str(year_parts[0][0]) if year_parts and year_parts[0] else ""
        if not year:
            continue
        container = ((item.get("container-title") or [""])[0]).strip()
        raw_authors = item.get("author") or []
        apa_authors_parts = []
        for a in raw_authors[:20]:
            family = a.get("family", "")
            given_init = a.get("given", "")[:1]
            apa_authors_parts.append(f"{family}, {given_init}." if given_init else family)
        # APA 7 lists up to 20 authors; never «& et al.».
        authors_str = (
            ", ".join(apa_authors_parts[:-1]) + ", & " + apa_authors_parts[-1]
            if len(apa_authors_parts) > 1
            else (apa_authors_parts[0] if apa_authors_parts else "")
        )
        apa_parts = [
            authors_str,
            f"({year})",
            f"{title}.",
        ]
        if container:
            apa_parts.append(f"{container}.")
        if doi:
            apa_parts.append(f"https://doi.org/{doi}")
        results.append({
            "scholar_id": "",
            "title": title[:600],
            "authors": authors_str[:400],
            "year": year,
            "doi": doi[:256],
            "url": (f"https://doi.org/{doi}" if doi else ""),
            "journal": container[:300],
            "apa": " ".join(apa_parts),
        })
    return results


def search_scholar(query: str, limit: int = 6) -> dict:
    """Search for real academic papers via Semantic Scholar (fallback: CrossRef).

    Returns a list of verified papers with title, authors, year, DOI, and APA citation.
    The AI should use these results to populate add_citation — never invent references.
    """
    q = (query or "").strip()
    if not q:
        return {"error": "empty query", "results": []}
    limit = max(1, min(int(limit), 8))

    try:
        results = _search_semantic_scholar(q, limit)
    except (HTTPError, URLError, json.JSONDecodeError, OSError):
        results = []

    # Crossref matches loose words («case study», «validation») and returned off-topic records;
    # OpenAlex ranks by relevance and needs no key, so it goes before it.
    if not results:
        try:
            results = _search_openalex(q, limit)
        except (HTTPError, URLError, json.JSONDecodeError, OSError):
            results = []

    if not results:
        try:
            results = _search_crossref_fallback(q, limit)
        except (HTTPError, URLError, json.JSONDecodeError, OSError):
            results = []

    if not results:
        return {
            "results": [],
            "count": 0,
            "note": "No academic papers found. Do not invent references — write the section without citations.",
        }

    return {"results": results, "count": len(results)}
