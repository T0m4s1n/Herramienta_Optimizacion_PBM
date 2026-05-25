"""Versiones restaurables del documento (snapshots en Project)."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

MAX_DOCUMENT_SNAPSHOTS = 12
MAX_SNAPSHOT_SECTIONS = 80


def normalize_editor_document_snapshots(raw) -> tuple[list[dict] | None, str | None]:
    if raw is None:
        return None, None
    if not isinstance(raw, list):
        return None, "editorDocumentSnapshots must be a list"

    out: list[dict] = []
    for item in raw[:MAX_DOCUMENT_SNAPSHOTS]:
        if not isinstance(item, dict):
            continue
        label = str(item.get("label") or "").strip()
        if not label:
            continue
        data = item.get("data")
        if not isinstance(data, dict):
            continue
        sections = data.get("sections")
        if not isinstance(sections, list):
            continue

        norm_sections: list[dict] = []
        for s in sections[:MAX_SNAPSHOT_SECTIONS]:
            if not isinstance(s, dict):
                continue
            sid = str(s.get("id") or "").strip()
            title = str(s.get("title") or "")
            body = str(s.get("body") or "")
            if not sid:
                continue
            body_pm = s.get("bodyPm", s.get("body_pm", {}))
            if not isinstance(body_pm, dict):
                body_pm = {}
            norm_sections.append(
                {"id": sid, "title": title, "body": body, "bodyPm": body_pm}
            )
        if not norm_sections:
            continue

        eid = str(item.get("id") or "").strip() or str(uuid.uuid4())
        reason = str(item.get("reason") or "manual").strip()[:40]
        created = item.get("createdAt") or item.get("created_at")
        if isinstance(created, str) and created.strip():
            created_at = created.strip()
        else:
            created_at = datetime.now(timezone.utc).isoformat()

        norm_data: dict = {
            "name": str(data.get("name") or "")[:300],
            "sections": norm_sections,
            "editorDocumentPm": data.get("editorDocumentPm")
            if isinstance(data.get("editorDocumentPm"), dict)
            else {},
            "documentFormat": str(data.get("documentFormat") or "apa7")[:40],
            "documentFormatOverrides": data.get("documentFormatOverrides")
            if isinstance(data.get("documentFormatOverrides"), dict)
            else {},
            "savedCitations": data.get("savedCitations")
            if isinstance(data.get("savedCitations"), list)
            else [],
            "thesisCover": data.get("thesisCover") if isinstance(data.get("thesisCover"), dict) else {},
            "editorStyleProfile": data.get("editorStyleProfile")
            if isinstance(data.get("editorStyleProfile"), dict)
            else {},
        }

        out.append(
            {
                "id": eid,
                "label": label[:200],
                "createdAt": created_at,
                "reason": reason,
                "data": norm_data,
            }
        )

    return out, None
