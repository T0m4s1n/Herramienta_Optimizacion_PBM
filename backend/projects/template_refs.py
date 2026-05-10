"""Resolución de plantillas: integradas y personalizadas (`user:<uuid>`)."""

from __future__ import annotations

import re
import uuid

from .models import UserDocumentTemplate
from .templates import get_section_titles

USER_TEMPLATE_PREFIX = "user:"

_USER_TEMPLATE_ID_RE = re.compile(
    r"^user:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$"
)


def is_user_template_ref(template: str) -> bool:
    return isinstance(template, str) and bool(_USER_TEMPLATE_ID_RE.match(template))


def parse_user_template_uuid(template: str) -> uuid.UUID | None:
    if not is_user_template_ref(template):
        return None
    try:
        return uuid.UUID(template[5:])  # after "user:"
    except ValueError:
        return None


def resolve_initial_section_titles(user, template_id: str) -> list[str] | None:
    """
    Devuelve los títulos de apartados para crear el proyecto, o None si la plantilla no es válida.
    """
    if not template_id or not isinstance(template_id, str):
        return None
    ut_uuid = parse_user_template_uuid(template_id)
    if ut_uuid is not None:
        try:
            ut = UserDocumentTemplate.objects.get(id=ut_uuid, owner=user)
        except UserDocumentTemplate.DoesNotExist:
            return None
        titles = []
        for row in ut.sections or []:
            if not isinstance(row, dict):
                continue
            t = (row.get("title") or "").strip()
            if t:
                titles.append(t)
        return titles or None
    titles = list(get_section_titles(template_id))
    if template_id == "blank" and not titles:
        titles = ["Contenido principal"]
    return titles if titles else None


def template_ref_is_allowed(user, template_id: str, builtin_allowed: frozenset[str]) -> bool:
    if template_id in builtin_allowed:
        return True
    ut_uuid = parse_user_template_uuid(template_id)
    if ut_uuid is None:
        return False
    return UserDocumentTemplate.objects.filter(id=ut_uuid, owner=user).exists()
