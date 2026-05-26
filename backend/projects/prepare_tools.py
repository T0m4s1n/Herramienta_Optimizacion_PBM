"""Herramientas auxiliares ejecutadas durante el PrepareJob multi-turno.

Cada función recibe el proyecto y argumentos del tool_call y devuelve un dict
que se serializa como content del mensaje `role:"tool"` hacia el modelo.
"""
from __future__ import annotations

import json
import uuid
from urllib.error import HTTPError, URLError
from urllib.parse import quote_plus
from urllib.request import Request, urlopen

from django.core.files.base import ContentFile
from django.utils import timezone

from .asset_urls import build_asset_raw_url
from .models import Project, ProjectAsset

_WIKIMEDIA_API = "https://commons.wikimedia.org/w/api.php"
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
        title = page.get("title", "imagen")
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


def find_web_image(project: Project, query: str, alt: str) -> dict:
    """Busca una imagen en Wikimedia Commons, la descarga y crea un ProjectAsset.

    Devuelve {asset_id, url, attribution} si tuvo éxito, o {error} si falló.
    La URL devuelta es el proxy estable del backend (/api/projects/.../assets/.../raw).
    """
    if not query.strip():
        return {"error": "query vacía"}

    picked = _wikimedia_search(query)
    if not picked:
        return {"error": "No se encontró imagen adecuada en Wikimedia Commons para esa búsqueda"}
    image_url, image_mime, image_attribution = picked

    try:
        img_req = Request(image_url, headers={"User-Agent": _UA})
        with urlopen(img_req, timeout=12) as resp:
            image_bytes = resp.read()
    except (HTTPError, URLError, OSError):
        return {"error": "No se pudo descargar la imagen desde Wikimedia"}

    if len(image_bytes) > _MAX_BYTES:
        return {"error": "Imagen demasiado grande (>10 MB)"}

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

    proxy_url = build_asset_raw_url(project.id, asset.id)
    return {"asset_id": str(asset.id), "url": proxy_url, "attribution": attribution}


def create_diagram(project: Project, mermaid_source: str, caption: str) -> dict:
    """Renderiza código Mermaid a SVG vía Kroki y lo persiste como ProjectAsset.

    Devuelve {asset_id, url} si tuvo éxito, o {error} si falló.
    """
    if not mermaid_source.strip():
        return {"error": "mermaid_source vacío"}

    kroki_url = f"{_KROKI_URL}/mermaid/svg"
    encoded = mermaid_source.encode("utf-8")
    req = Request(
        kroki_url,
        data=encoded,
        headers={"Content-Type": "text/plain; charset=utf-8"},
        method="POST",
    )
    try:
        with urlopen(req, timeout=20) as resp:
            svg_bytes = resp.read()
    except (HTTPError, URLError, OSError) as e:
        return {"error": f"No se pudo renderizar el diagrama con Kroki: {e}"}

    if len(svg_bytes) > _MAX_BYTES:
        return {"error": "SVG del diagrama demasiado grande (>10 MB)"}

    if not svg_bytes.strip().startswith(b"<"):
        return {"error": "Kroki devolvió una respuesta no SVG"}

    filename = f"diagram_{uuid.uuid4().hex[:8]}.svg"
    alt_text = (caption or "Diagrama").strip()[:300]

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

    proxy_url = build_asset_raw_url(project.id, asset.id)
    return {"asset_id": str(asset.id), "url": proxy_url}


def add_citation(project: Project, reference: dict) -> dict:
    """Agrega una cita bibliográfica a Project.saved_citations.

    Devuelve {citation_id} si tuvo éxito. Ignora duplicados (misma APA normalizada).
    """
    apa = (reference.get("apa") or "").strip()
    if len(apa) < 3:
        return {"error": "Campo 'apa' vacío o demasiado corto"}

    fresh = Project.objects.only("saved_citations").get(pk=project.pk)
    existing: list[dict] = list(fresh.saved_citations) if isinstance(fresh.saved_citations, list) else []

    apa_lower = apa.lower()
    for c in existing:
        if isinstance(c, dict) and c.get("apa", "").strip().lower() == apa_lower:
            return {"citation_id": c.get("id", ""), "duplicate": True}

    if len(existing) >= 160:
        return {"error": "Límite de 160 citas alcanzado"}

    cite_id = str(uuid.uuid4())
    new_entry: dict = {
        "id": cite_id,
        "apa": apa[:3800],
        "authors": str(reference.get("authors") or "")[:400],
        "title": str(reference.get("title") or "")[:600],
        "year": str(reference.get("year") or "")[:32],
        "url": str(reference.get("url") or "")[:2048],
        "doi": str(reference.get("doi") or "")[:256],
        "notes": str(reference.get("notes") or "")[:600],
        "source": "ai",
        "savedAt": timezone.now().replace(microsecond=0).isoformat(),
    }
    Project.objects.filter(pk=project.pk).update(saved_citations=existing + [new_entry])
    return {"citation_id": cite_id}
