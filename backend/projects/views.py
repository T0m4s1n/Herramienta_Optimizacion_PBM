from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import status
from accounts.permissions import Session2FAVerified
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .api_utils import error_response
from .citations_normalize import normalize_saved_citations_from_request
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
from .document_template_styles import get_template_style_bundle, seed_section_body
from .templates import TEMPLATES

BUILTIN_TEMPLATE_IDS = frozenset(c[0] for c in Project.TEMPLATE_CHOICES)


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
            project = Project.objects.create(owner=request.user, name=name, template=template, status=Project.STATUS_DRAFT)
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

