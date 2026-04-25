from django.db import transaction
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Project, ProjectSection
from .serializers import ProjectSerializer
from .templates import TEMPLATES, get_section_titles


def error_response(code: str, message: str, http_status: int):
    return Response({"error": {"code": code, "message": message}}, status=http_status)


def rebuild_content_from_sections(sections: list[ProjectSection]):
    return "\n\n".join([s.body for s in sections if s.body])


class HealthView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"ok": True}, status=status.HTTP_200_OK)


class TemplatesView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        items = []
        for template_id, titles in TEMPLATES.items():
            items.append({"id": template_id, "name": template_id, "structureTitles": titles})
        return Response({"items": items}, status=status.HTTP_200_OK)


class ProjectsListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = (
            Project.objects.filter(owner=request.user)
            .prefetch_related("sections")
            .order_by("-updated_at")
        )
        items = [ProjectSerializer(p).data for p in qs]
        return Response({"items": items}, status=status.HTTP_200_OK)

    def post(self, request):
        name = request.data.get("name")
        template = request.data.get("template")
        if not name or not template:
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        if template not in dict(Project.TEMPLATE_CHOICES):
            return error_response("VALIDATION_ERROR", "Invalid template", status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            project = Project.objects.create(owner=request.user, name=name, template=template, status=Project.STATUS_DRAFT)
            titles = get_section_titles(template)
            sections = []
            for title in titles:
                sections.append(ProjectSection.objects.create(project=project, title=title, body=""))
            project.content = rebuild_content_from_sections(sections)
            project.save()

        project = Project.objects.prefetch_related("sections").get(id=project.id)
        return Response({"project": ProjectSerializer(project).data}, status=status.HTTP_201_CREATED)


class ProjectDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get_object(self, request, id):
        try:
            return Project.objects.prefetch_related("sections").get(id=id, owner=request.user)
        except Project.DoesNotExist:
            return None

    def get(self, request, id):
        project = self.get_object(request, id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)
        return Response({"project": ProjectSerializer(project).data}, status=status.HTTP_200_OK)

    def patch(self, request, id):
        project = self.get_object(request, id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        name = request.data.get("name", None)
        template = request.data.get("template", None)
        status_value = request.data.get("status", None)
        content = request.data.get("content", None)
        sections_payload = request.data.get("sections", None)

        with transaction.atomic():
            if name is not None:
                project.name = name
            if template is not None:
                if template not in dict(Project.TEMPLATE_CHOICES):
                    return error_response("VALIDATION_ERROR", "Invalid template", status.HTTP_400_BAD_REQUEST)
                project.template = template
            if status_value is not None:
                if status_value not in dict(Project.STATUS_CHOICES):
                    return error_response("VALIDATION_ERROR", "Invalid status", status.HTTP_400_BAD_REQUEST)
                project.status = status_value
            if content is not None:
                project.content = content

            if sections_payload is not None:
                if not isinstance(sections_payload, list):
                    return error_response("VALIDATION_ERROR", "Invalid sections", status.HTTP_400_BAD_REQUEST)

                incoming_ids = set()
                for s in sections_payload:
                    sid = s.get("id", None)
                    title = s.get("title", "")
                    body = s.get("body", "")
                    if sid:
                        incoming_ids.add(str(sid))

                    if sid:
                        updated = ProjectSection.objects.filter(project=project, id=sid).update(title=title, body=body)
                        if not updated:
                            ProjectSection.objects.create(project=project, id=sid, title=title, body=body)
                    else:
                        created = ProjectSection.objects.create(project=project, title=title, body=body)
                        incoming_ids.add(str(created.id))

                ProjectSection.objects.filter(project=project).exclude(id__in=incoming_ids).delete()

                refreshed_sections = list(ProjectSection.objects.filter(project=project).order_by("id"))
                project.content = rebuild_content_from_sections(refreshed_sections)

            project.save()

        project = Project.objects.prefetch_related("sections").get(id=project.id)
        return Response({"project": ProjectSerializer(project).data}, status=status.HTTP_200_OK)

    def delete(self, request, id):
        project = self.get_object(request, id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)
        project.delete()
        return Response({"ok": True}, status=status.HTTP_200_OK)

