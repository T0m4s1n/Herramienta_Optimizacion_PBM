"""Validación/normalización para `Project.saved_citations`."""

from __future__ import annotations

import uuid
from typing import Any

from django.utils import timezone

MAX_ITEMS = 160
APA_MAX = 3800


def normalize_saved_citations_from_request(raw: Any) -> tuple[list[dict[str, Any]] | None, str | None]:
    """
    Lista vacía = borrar todas las citas.
    Cuando NO se debe tocar la biblioteca no se llama a esta función.
    Segundo valor = mensaje de error de negocio.
    """
    if raw is None:
        return [], None
    if not isinstance(raw, list):
        return None, "savedCitations must be a JSON array"
    if len(raw) > MAX_ITEMS:
        return None, f"savedCitations: máximo {MAX_ITEMS} elementos"
    out: list[dict[str, Any]] = []
    for idx, row in enumerate(raw):
        if not isinstance(row, dict):
            return None, f"Cita índice {idx}: objeto inválido"
        cid = row.get("id")
        apa = row.get("apa")
        source = row.get("source", "user")
        saved_at = row.get("savedAt", row.get("saved_at"))
        if not isinstance(cid, str) or not cid.strip():
            try:
                cid = str(uuid.uuid4())
            except Exception:
                return None, f"Cita índice {idx}: id inválido"
        if not isinstance(apa, str) or len(apa.strip()) < 3:
            return None, f"Cita índice {idx}: falta apa (cadena APA legible)"
        apa_s = apa.strip()
        if len(apa_s) > APA_MAX:
            return None, f"Cita índice {idx}: apa demasiado larga"

        authors = row.get("authors") or ""
        title = row.get("title") or ""
        year = row.get("year") or ""
        url = row.get("url") or ""
        doi = row.get("doi") or ""
        notes = row.get("notes") or ""

        safe = {
            "id": str(cid).strip(),
            "apa": apa_s,
            "authors": str(authors)[:400] if authors is not None else "",
            "title": str(title)[:600] if title is not None else "",
            "year": str(year)[:32] if year is not None else "",
            "url": str(url)[:2048] if url is not None else "",
            "doi": str(doi)[:256] if doi is not None else "",
            "notes": str(notes)[:600] if notes is not None else "",
            "source": source if source in ("user", "ai") else "user",
            "savedAt": (
                str(saved_at)[:64]
                if saved_at not in (None, "")
                else timezone.now().replace(microsecond=0).isoformat()
            ),
        }
        out.append(safe)

    ids = [x["id"] for x in out]
    if len(set(ids)) != len(ids):
        return None, "savedCitations: ids duplicados"
    return out, None
