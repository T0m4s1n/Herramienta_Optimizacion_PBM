"""Normalización del historial de cambios del editor (JSON en Project)."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

MAX_EDITOR_CHANGE_HISTORY = 100
MAX_ENTRY_TEXT_LEN = 500


def normalize_editor_change_history(raw) -> tuple[list[dict] | None, str | None]:
    """
    Devuelve (lista normalizada, mensaje de error).
    `raw is None` → no actualizar (caller debe comprobar ``in request.data``).
    """
    if raw is None:
        return None, None
    if not isinstance(raw, list):
        return None, "editorChangeHistory must be a list"

    out: list[dict] = []
    for item in raw[:MAX_EDITOR_CHANGE_HISTORY]:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        if len(text) > MAX_ENTRY_TEXT_LEN:
            text = text[:MAX_ENTRY_TEXT_LEN]

        eid = str(item.get("id") or "").strip()
        if not eid:
            eid = str(uuid.uuid4())

        created = item.get("createdAt") or item.get("created_at")
        if isinstance(created, str) and created.strip():
            created_at = created.strip()
        else:
            created_at = datetime.now(timezone.utc).isoformat()

        out.append({"id": eid, "text": text, "createdAt": created_at})

    return out, None
