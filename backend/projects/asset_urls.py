"""Proxy URLs for `/assets/<id>/raw` (absolute, for markdown and the editor)."""
from __future__ import annotations

import os
import uuid


def default_api_base_url() -> str:
    return os.getenv("PUBLIC_API_BASE_URL", "http://127.0.0.1:8000").strip().rstrip("/")


def build_asset_raw_url(project_id: uuid.UUID | str, asset_id: uuid.UUID | str, request=None) -> str:
    path = f"/api/projects/{project_id}/assets/{asset_id}/raw"
    if request is not None:
        return request.build_absolute_uri(path)
    return f"{default_api_base_url()}{path}"
