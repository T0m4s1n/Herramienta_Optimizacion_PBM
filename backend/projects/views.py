from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import status
from accounts.permissions import Session2FAVerified
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .api_utils import error_response
from .citations_normalize import normalize_saved_citations_from_request
from .editor_change_history import normalize_editor_change_history
from .editor_document_snapshots import normalize_editor_document_snapshots
from .models import Project, ProjectSection
from .pm_plaintext import pm_json_to_plaintext
from .serializers import (
    HealthResponseSerializer,
    OkResponseSerializer,
    ProjectCreateSerializer,
    ProjectPatchSerializer,
    ProjectResponseSerializer,
    ProjectsListResponseSerializer,
    ProjectSerializer,
    TemplatesResponseSerializer,
)
from .template_refs import resolve_initial_section_titles, template_ref_is_allowed
from .cover_page import (
    build_cover_seed,
    merge_cover_from_request,
    render_cover_body,
    resolve_cover_layout_id,
)
from .document_template_styles import get_template_style_bundle, seed_section_body
from .document_formats import FORMAT_DEFAULTS_BY_TEMPLATE, FORMATS
from .templates import TEMPLATES

BUILTIN_TEMPLATE_IDS = frozenset(c[0] for c in Project.TEMPLATE_CHOICES)

_THESIS_COVER_FIELDS = ("title", "author1", "author2", "advisor", "university", "faculty", "program", "city", "year")


def _build_default_thesis_cover(user, project) -> dict:
    """Portada inicial: título + año; resto vacío o inferido mínimo (sin placeholders)."""
    layout_id = resolve_cover_layout_id(project.template, "PORTADA") or "thesis_ucc"
    name = (getattr(user, "name", "") or "").strip()
    org = (getattr(user, "organization", "") or "").strip()
    return build_cover_seed(
        layout_id,
        project.name or "",
        user_name=name,
        user_org=org,
    )


def _merge_thesis_cover_from_request(current: dict, incoming: dict) -> dict | None:
    return merge_cover_from_request(current if isinstance(current, dict) else {}, incoming)


def rebuild_project_content(project: Project, sections: list[ProjectSection], *, use_pm: bool) -> str:
    if use_pm:
        data = project.editor_document_pm
        if isinstance(data, dict) and data:
            plain = pm_json_to_plaintext(data)
            if plain:
                return plain
    return "\n\n".join([s.body for s in sections if s.body])


class HealthView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="health_get",
        responses={200: HealthResponseSerializer},
    )
    def get(self, request):
        return Response({"ok": True}, status=status.HTTP_200_OK)


class TemplatesView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="templates_list",
        responses={200: TemplatesResponseSerializer},
    )
    def get(self, request):
        items = []
        for template_id, titles in TEMPLATES.items():
            item = {"id": template_id, "name": template_id, "structureTitles": titles}
            style_profile = get_template_style_bundle(template_id)
            if style_profile is not None:
                item["styleProfile"] = style_profile
            items.append(item)
        return Response({"items": items}, status=status.HTTP_200_OK)


class ProjectsListCreateView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(
        operation_id="projects_list",
        responses={200: ProjectsListResponseSerializer},
    )
    def get(self, request):
        qs = (
            Project.objects.filter(owner=request.user)
            .prefetch_related("sections")
            .order_by("-updated_at")
        )
        items = [ProjectSerializer(p).data for p in qs]
        return Response({"items": items}, status=status.HTTP_200_OK)

    @extend_schema(
        operation_id="projects_create",
        request=ProjectCreateSerializer,
        responses={201: ProjectResponseSerializer},
    )
    def post(self, request):
        name = request.data.get("name")
        template = request.data.get("template")
        if not name or not template:
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        if not template_ref_is_allowed(request.user, template, BUILTIN_TEMPLATE_IDS):
            return error_response("VALIDATION_ERROR", "Invalid template", status.HTTP_400_BAD_REQUEST)

        titles = resolve_initial_section_titles(request.user, template)
        if not titles:
            return error_response("VALIDATION_ERROR", "Invalid template", status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            default_format = FORMAT_DEFAULTS_BY_TEMPLATE.get(template, "apa7")
            project = Project.objects.create(
                owner=request.user,
                name=name,
                template=template,
                status=Project.STATUS_DRAFT,
                document_format=default_format,
            )
            sections = []
            # `position` preserva el orden de la plantilla (p. ej. PORTADA siempre primero).
            for idx, title in enumerate(titles):
                initial_body = seed_section_body(
                    template_id=template,
                    section_title=title,
                    project_name=name,
                )
                sections.append(
                    ProjectSection.objects.create(
                        project=project,
                        title=title,
                        body=initial_body,
                        position=idx,
                    )
                )
            cover_section = "PORTADA" if project.template == Project.TEMPLATE_THESIS else None
            if not cover_section:
                from .cover_page import resolve_cover_layout_id

                if resolve_cover_layout_id(project.template, "RESUMEN"):
                    cover_section = "RESUMEN"
            if cover_section:
                thesis_cover = _build_default_thesis_cover(request.user, project)
                project.thesis_cover = thesis_cover
                portada_body = render_cover_body(thesis_cover)
                for s in sections:
                    if s.title.strip().upper() == cover_section:
                        s.body = portada_body
                        s.save(update_fields=["body"])
            project.content = rebuild_project_content(project, sections, use_pm=False)
            project.save()

        project = Project.objects.prefetch_related("sections").get(id=project.id)
        return Response({"project": ProjectSerializer(project).data}, status=status.HTTP_201_CREATED)


class ProjectDetailView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    def get_object(self, request, id):
        try:
            return Project.objects.prefetch_related("sections").get(id=id, owner=request.user)
        except Project.DoesNotExist:
            return None

    @extend_schema(
        operation_id="projects_get",
        responses={200: ProjectResponseSerializer},
    )
    def get(self, request, id):
        project = self.get_object(request, id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)
        return Response({"project": ProjectSerializer(project).data}, status=status.HTTP_200_OK)

    @extend_schema(
        operation_id="projects_update",
        request=ProjectPatchSerializer,
        responses={200: ProjectResponseSerializer},
    )
    def patch(self, request, id):
        project = self.get_object(request, id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        name = request.data.get("name", None)
        template = request.data.get("template", None)
        status_value = request.data.get("status", None)
        content = request.data.get("content", None)
        sections_payload = request.data.get("sections", None)
        editor_document_pm = request.data.get("editorDocumentPm", None)
        editor_schema_version = request.data.get("editorSchemaVersion", None)
        citations_payload_provided = "savedCitations" in request.data
        citations_payload = request.data.get("savedCitations", None)
        thesis_cover_provided = "thesisCover" in request.data
        thesis_cover_payload = request.data.get("thesisCover", None)
        document_format_payload = request.data.get("documentFormat", None)
        document_format_overrides_provided = "documentFormatOverrides" in request.data
        document_format_overrides_payload = request.data.get("documentFormatOverrides", None)
        editor_change_history_provided = "editorChangeHistory" in request.data
        editor_change_history_payload = request.data.get("editorChangeHistory", None)
        editor_document_snapshots_provided = "editorDocumentSnapshots" in request.data
        editor_document_snapshots_payload = request.data.get("editorDocumentSnapshots", None)

        with transaction.atomic():
            if name is not None:
                project.name = name
            if template is not None:
                if not template_ref_is_allowed(request.user, template, BUILTIN_TEMPLATE_IDS):
                    return error_response("VALIDATION_ERROR", "Invalid template", status.HTTP_400_BAD_REQUEST)
                project.template = template
            if status_value is not None:
                if status_value not in dict(Project.STATUS_CHOICES):
                    return error_response("VALIDATION_ERROR", "Invalid status", status.HTTP_400_BAD_REQUEST)
                project.status = status_value
            if content is not None:
                project.content = content

            if editor_document_pm is not None:
                if not isinstance(editor_document_pm, dict):
                    return error_response(
                        "VALIDATION_ERROR",
                        "editorDocumentPm must be an object",
                        status.HTTP_400_BAD_REQUEST,
                    )
                project.editor_document_pm = editor_document_pm

            if editor_schema_version is not None:
                try:
                    v = int(editor_schema_version)
                except (TypeError, ValueError):
                    return error_response(
                        "VALIDATION_ERROR",
                        "Invalid editorSchemaVersion",
                        status.HTTP_400_BAD_REQUEST,
                    )
                if v < 1 or v > 32767:
                    return error_response(
                        "VALIDATION_ERROR",
                        "editorSchemaVersion out of range",
                        status.HTTP_400_BAD_REQUEST,
                    )
                project.editor_schema_version = v

            if sections_payload is not None:
                if not isinstance(sections_payload, list):
                    return error_response("VALIDATION_ERROR", "Invalid sections", status.HTTP_400_BAD_REQUEST)

                incoming_ids = set()
                # El cliente manda las secciones en el orden visual; cada índice se
                # persiste como `position` para que el backend respete ese orden.
                for index, s in enumerate(sections_payload):
                    sid = s.get("id", None)
                    title = s.get("title", "")
                    body = s.get("body", "")
                    body_pm = s.get("bodyPm", s.get("body_pm", {}))
                    if not isinstance(body_pm, dict):
                        return error_response(
                            "VALIDATION_ERROR",
                            "bodyPm must be an object",
                            status.HTTP_400_BAD_REQUEST,
                        )
                    if sid:
                        incoming_ids.add(str(sid))

                    if sid:
                        updated = ProjectSection.objects.filter(project=project, id=sid).update(
                            title=title, body=body, body_pm=body_pm, position=index
                        )
                        if not updated:
                            ProjectSection.objects.create(
                                project=project,
                                id=sid,
                                title=title,
                                body=body,
                                body_pm=body_pm,
                                position=index,
                            )
                    else:
                        created = ProjectSection.objects.create(
                            project=project,
                            title=title,
                            body=body,
                            body_pm=body_pm,
                            position=index,
                        )
                        incoming_ids.add(str(created.id))

                ProjectSection.objects.filter(project=project).exclude(id__in=incoming_ids).delete()

                refreshed_sections = list(ProjectSection.objects.filter(project=project))
                use_pm = editor_document_pm is not None
                project.content = rebuild_project_content(project, refreshed_sections, use_pm=use_pm)

            elif editor_document_pm is not None:
                refreshed_sections = list(ProjectSection.objects.filter(project=project))
                project.content = rebuild_project_content(project, refreshed_sections, use_pm=True)

            if citations_payload_provided:
                normed, cerr = normalize_saved_citations_from_request(citations_payload)
                if cerr:
                    return error_response("VALIDATION_ERROR", cerr, status.HTTP_400_BAD_REQUEST)
                project.saved_citations = normed if normed is not None else []

            if thesis_cover_provided:
                if thesis_cover_payload is not None:
                    if not isinstance(thesis_cover_payload, dict):
                        return error_response(
                            "VALIDATION_ERROR",
                            "thesisCover must be an object",
                            status.HTTP_400_BAD_REQUEST,
                        )
                    normed_tc = _merge_thesis_cover_from_request(
                        project.thesis_cover if isinstance(project.thesis_cover, dict) else {},
                        thesis_cover_payload,
                    )
                    if normed_tc is None:
                        return error_response(
                            "VALIDATION_ERROR",
                            "Invalid thesisCover",
                            status.HTTP_400_BAD_REQUEST,
                        )
                    project.thesis_cover = normed_tc
                    if sections_payload is None:
                        portada_body = render_cover_body(normed_tc)
                        ProjectSection.objects.filter(project=project, title__iexact="PORTADA").update(
                            body=portada_body
                        )

            if document_format_payload is not None:
                fmt = str(document_format_payload).strip()
                if fmt not in FORMATS:
                    return error_response("VALIDATION_ERROR", "Invalid documentFormat", status.HTTP_400_BAD_REQUEST)
                project.document_format = fmt

            if document_format_overrides_provided:
                if document_format_overrides_payload is None:
                    project.document_format_overrides = {}
                elif isinstance(document_format_overrides_payload, dict):
                    project.document_format_overrides = document_format_overrides_payload
                else:
                    return error_response(
                        "VALIDATION_ERROR",
                        "documentFormatOverrides must be an object",
                        status.HTTP_400_BAD_REQUEST,
                    )

            if editor_change_history_provided:
                normed_hist, hist_err = normalize_editor_change_history(editor_change_history_payload)
                if hist_err:
                    return error_response("VALIDATION_ERROR", hist_err, status.HTTP_400_BAD_REQUEST)
                if normed_hist is not None:
                    project.editor_change_history = normed_hist

            if editor_document_snapshots_provided:
                normed_snaps, snap_err = normalize_editor_document_snapshots(
                    editor_document_snapshots_payload
                )
                if snap_err:
                    return error_response("VALIDATION_ERROR", snap_err, status.HTTP_400_BAD_REQUEST)
                if normed_snaps is not None:
                    project.editor_document_snapshots = normed_snaps

            project.save()

        project = Project.objects.prefetch_related("sections").get(id=project.id)
        return Response({"project": ProjectSerializer(project).data}, status=status.HTTP_200_OK)

    @extend_schema(
        operation_id="projects_delete",
        responses={200: OkResponseSerializer},
    )
    def delete(self, request, id):
        project = self.get_object(request, id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)
        project.delete()
        return Response({"ok": True}, status=status.HTTP_200_OK)

