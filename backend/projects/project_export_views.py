"""Exportación de snapshots .docx del proyecto (subida multipart → storage)."""

from __future__ import annotations

from django.http import HttpResponseRedirect
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .api_utils import error_response, get_project_for_user
from .models import ProjectDocxExport

_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
_DOCX_ALIASES = frozenset(
    [
        _DOCX_MIME,
        "application/msword",
    ]
)
_MAX_BYTES = 10 * 1024 * 1024


class ProjectDocxExportCreateView(APIView):
    """POST multipart `file` → guarda .docx y devuelve URL de descarga (firmada si aplica)."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(operation_id="projects_docx_export_create")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        uploaded = request.FILES.get("file") or next(iter(request.FILES.values()), None)
        if uploaded is None:
            return error_response("VALIDATION_ERROR", "Missing file", status.HTTP_400_BAD_REQUEST)

        size = int(getattr(uploaded, "size", 0))
        if size <= 0:
            return error_response("VALIDATION_ERROR", "Empty file", status.HTTP_400_BAD_REQUEST)
        if size > _MAX_BYTES:
            return error_response(
                "FILE_TOO_LARGE",
                "File exceeds 10 MB",
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )

        mime = (getattr(uploaded, "content_type", "") or "").lower().split(";")[0].strip()
        if mime not in _DOCX_ALIASES:
            return error_response(
                "UNSUPPORTED_MEDIA",
                f"Expected Word document; got '{mime}'",
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            )

        original = (getattr(uploaded, "name", None) or "document.docx").strip() or "document.docx"
        export = ProjectDocxExport.objects.create(
            project=project,
            uploaded_by=request.user,
            file=uploaded,
            original_filename=original[:255],
            mime_type=mime or _DOCX_MIME,
            size_bytes=size,
        )

        try:
            url = export.file.url
        except Exception:
            return error_response("UNKNOWN", "Could not build file URL", status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response(
            {
                "exportId": str(export.id),
                "filename": export.original_filename,
                "url": url,
            },
            status=status.HTTP_201_CREATED,
        )


class ProjectDocxExportDownloadView(APIView):
    """GET autenticado → 302 a URL firmada del export (evita CORS con bucket privado)."""

    permission_classes = [IsAuthenticated]

    @extend_schema(operation_id="projects_docx_export_download")
    def get(self, request, id, exportId):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        export = ProjectDocxExport.objects.filter(id=exportId, project=project).first()
        if not export or not export.file:
            return error_response("NOT_FOUND", "Export not found", status.HTTP_404_NOT_FOUND)

        try:
            target = export.file.url
        except Exception:
            return error_response("NOT_FOUND", "Export URL unavailable", status.HTTP_404_NOT_FOUND)

        response = HttpResponseRedirect(target)
        response["Cache-Control"] = "no-store, private, max-age=0"
        response["Pragma"] = "no-cache"
        return response
