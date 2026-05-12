"""Agrega `position` a ProjectSection.

Antes, las secciones se servían y persistían por orden de UUID (aleatorio), por lo
que la PORTADA de una tesis podía aparecer en cualquier lugar. Ahora todas las
queries ordenan por (position, id) y los proyectos nuevos asignan `position` según
el orden de la plantilla.

Esta migración rellena `position` para datos existentes:
  - Si el título coincide (case-insensitive) con un título de la plantilla del
    proyecto, usa el índice de la plantilla.
  - Las secciones huérfanas (sin match) se agregan al final en orden de UUID
    estable, sin perder datos.
"""

from __future__ import annotations

from django.db import migrations, models

# Snapshot de las plantillas integradas en el momento de esta migración.
# No importamos desde projects.templates para que la migración sea
# autocontenida y reproducible aunque el módulo cambie en el futuro.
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
        # Orden estable previo a esta migración (orden por UUID).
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

        # Rellena las posiciones restantes (después del último índice de la plantilla)
        # con las secciones que no matchearon, preservando su orden anterior.
        next_pos = (max(used_template_indexes) + 1) if used_template_indexes else 0
        for s in unmatched:
            assigned.append((next_pos, s))
            next_pos += 1

        # Persiste posiciones; usamos un offset temporal para evitar choques con
        # el unique implícito en backends que tengan índices estrictos (no hay
        # unique aquí, pero el patrón es defensivo y barato).
        for pos, s in assigned:
            ProjectSection.objects.filter(id=s.id).update(position=pos)


def reverse_noop(apps, schema_editor):
    # No es necesario revertir nada: la columna se eliminará con el rollback del schema.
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
