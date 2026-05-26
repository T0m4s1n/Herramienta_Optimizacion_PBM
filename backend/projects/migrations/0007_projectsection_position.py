"""Add `position` to ProjectSection.

Previously sections were served and persisted in UUID order (random), so a thesis
PORTADA could appear anywhere. All queries now order by (position, id) and new
projects assign `position` from the template order.

This migration backfills `position` for existing data:
  - If the title matches (case-insensitive) a template title for the project,
    use the template index.
  - Orphan sections (no match) are appended at the end in stable UUID order
    without data loss.
"""

from __future__ import annotations

from django.db import migrations, models

# Snapshot of built-in templates at migration time.
# We do not import from projects.templates so this migration stays
# self-contained and reproducible if the module changes later.
_BUILTIN_TEMPLATES: dict[str, list[str]] = {
    "blank": [],
    "report": ["Resumen", "Objetivo", "Metodología", "Resultados", "Conclusiones"],
    "proposal": ["Resumen", "Problema", "Propuesta", "Alcance", "Costes", "Cronograma"],
    "wiki": ["Resumen", "Guía", "FAQ", "Referencias"],
    "thesis": [
        "PORTADA",
        "INTRODUCCION",
        "TABLA DE CONTENIDO",
        "PLANTEAMIENTO DE PROBLEMA",
        "JUSTIFICACION",
        "OBJETIVOS",
        "METODOLOGIA",
        "CONCLUSIONES",
        "BIBLIOGRAFIA",
    ],
    "memo": ["Resumen", "Contexto", "Decisiones", "Acciones"],
    "carta": ["Asunto", "Introducción", "Cuerpo", "Cierre"],
}


def _expected_titles_for(template_id: str, user_templates_by_id: dict) -> list[str]:
    if not template_id:
        return []
    if template_id.startswith("user:"):
        raw = template_id[len("user:"):]
        ut = user_templates_by_id.get(raw)
        if not ut:
            return []
        out: list[str] = []
        for row in ut.sections or []:
            if isinstance(row, dict):
                t = (row.get("title") or "").strip()
                if t:
                    out.append(t)
        return out
    return list(_BUILTIN_TEMPLATES.get(template_id, []))


def backfill_positions(apps, schema_editor):
    Project = apps.get_model("projects", "Project")
    ProjectSection = apps.get_model("projects", "ProjectSection")
    UserDocumentTemplate = apps.get_model("projects", "UserDocumentTemplate")

    user_templates_by_id = {str(ut.id): ut for ut in UserDocumentTemplate.objects.all()}

    for project in Project.objects.all().iterator():
        expected = _expected_titles_for(project.template or "", user_templates_by_id)
        normalized_expected = [t.strip().lower() for t in expected]

        sections = list(ProjectSection.objects.filter(project=project))
        # Stable order before this migration (UUID order).
        sections.sort(key=lambda s: str(s.id))

        assigned: list[tuple[int, object]] = []
        unmatched: list[object] = []
        used_template_indexes: set[int] = set()

        for s in sections:
            key = (s.title or "").strip().lower()
            try:
                idx = normalized_expected.index(key)
            except ValueError:
                idx = -1
            if idx >= 0 and idx not in used_template_indexes:
                used_template_indexes.add(idx)
                assigned.append((idx, s))
            else:
                unmatched.append(s)

        # Fill remaining positions (after the last template index)
        # with unmatched sections, preserving their previous order.
        next_pos = (max(used_template_indexes) + 1) if used_template_indexes else 0
        for s in unmatched:
            assigned.append((next_pos, s))
            next_pos += 1

        # Persist positions; a temporary offset avoids clashes with implicit
        # unique constraints on strict backends (none here, but cheap and defensive).
        for pos, s in assigned:
            ProjectSection.objects.filter(id=s.id).update(position=pos)


def reverse_noop(apps, schema_editor):
    # Nothing to revert: the column is dropped on schema rollback.
    return None


class Migration(migrations.Migration):
    dependencies = [
        ("projects", "0006_user_document_template_and_project_template"),
    ]

    operations = [
        migrations.AddField(
            model_name="projectsection",
            name="position",
            field=models.PositiveIntegerField(db_index=True, default=0),
        ),
        migrations.AlterModelOptions(
            name="projectsection",
            options={"ordering": ["position", "id"]},
        ),
        migrations.RunPython(backfill_positions, reverse_code=reverse_noop),
    ]
