"""Extrae texto plano desde un documento ProseMirror/SuperDoc serializado como JSON."""

from __future__ import annotations

import re
from typing import Any


def pm_json_to_plaintext(doc: Any) -> str:
    if not doc or not isinstance(doc, dict):
        return ""
    chunks: list[str] = []

    def walk(node: Any) -> None:
        if not isinstance(node, dict):
            return
        if node.get("type") == "text":
            chunks.append(str(node.get("text", "")))
            return
        for child in node.get("content") or []:
            walk(child)

    walk(doc)
    raw = "\n".join(chunks)
    return re.sub(r"\n{3,}", "\n\n", raw).strip()
