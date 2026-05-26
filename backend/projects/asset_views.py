"""
REST views for `ProjectAsset` — files (typically images) embedded
in editor documents.

Endpoints:
    POST   /api/projects/<uuid:id>/assets         multipart upload, returns URL
    GET    /api/projects/<uuid:id>/assets         list project assets
    DELETE /api/projects/<uuid:id>/assets/<uuid>  delete asset (R2 file via signal)
    GET    /api/projects/<uuid:id>/assets/<uuid>/raw   redirect to fresh signed URL
           ?inline=1                                   return bytes (CORS: SuperDoc display/export/HEAD)

`/raw` endpoint design:
    The frontend inserts `<img src=".../assets/<id>/raw">` in editor HTML,
    NOT the direct signed R2 URL. Each browser load gets a new 302 to a fresh
    signed URL so document URLs never expire with short bucket TTL.

    `/raw` needs no Bearer token: the v4 asset UUID is practically
    unguessable (~122 bits entropy) and the endpoint only serves the image
    when `asset_id` and `project_id` are already known. Same pattern as
    Notion, Linear, Substack for embedded images.
"""

from __future__ import annotations

from django.http import FileResponse, HttpResponseRedirect
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from accounts.permissions import Session2FAVerified
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .api_utils import error_response, get_project_for_user
from .models import Project, ProjectAsset


# Accepted MIME types for upload. Keep the list small: standard web image
# formats (no TIFF, BMP, HEIC that many browsers render poorly). SVG is
# disabled by default because it may contain scripts (XSS risk if served inline).
_ALLOWED_IMAGE_MIME = frozenset(
    [
        "image/png",
        "image/jpeg",
        "image/jpg",  # non-standard alias some browsers send
        "image/webp",
        "image/gif",
    ]
)
_MAX_ASSET_BYTES = 10 * 1024 * 1024  # 10 MB


def _serialize_asset(asset: ProjectAsset, request) -> dict:
    """Serialize an asset for the frontend."""
    proxy_path = f"/api/projects/{asset.project_id}/assets/{asset.id}/raw"
    proxy_url = request.build_absolute_uri(proxy_path) if request is not None else proxy_path
    return {
        "id": str(asset.id),
        "kind": asset.kind,
        "originalFilename": asset.original_filename,
        "mimeType": asset.mime_type,
        "sizeBytes": int(asset.size_bytes),
        "width": asset.width,
        "height": asset.height,
        "altText": asset.alt_text,
        "createdAt": asset.created_at.isoformat() if asset.created_at else None,
        # `url` points at the backend /raw endpoint; the frontend uses it
        # directly as the <img> src. Never expires.
        "url": proxy_url,
    }


def _coerce_int(value, *, minimum: int = 0, maximum: int | None = None) -> int | None:
    """Safely coerce a FormData str field to int. Returns None if invalid."""
    if value in (None, "", "null"):
        return None
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    if n < minimum:
        return None
    if maximum is not None and n > maximum:
        return None
    return n


class ProjectAssetsListCreateView(APIView):
    """
    GET  — List all assets for the authenticated user's project.
    POST — Upload a new asset. Multipart with `file` field. Optional:
           `width`, `height`, `alt` (alt text).
    """

    permission_classes = [IsAuthenticated, Session2FAVerified]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(operation_id="projects_assets_list")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        assets = ProjectAsset.objects.filter(project=project).order_by("-created_at")
        return Response(
            {"assets": [_serialize_asset(a, request) for a in assets]},
            status=status.HTTP_200_OK,
        )

    @extend_schema(operation_id="projects_assets_create")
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
        if size > _MAX_ASSET_BYTES:
            return error_response(
                "FILE_TOO_LARGE",
                f"File exceeds {_MAX_ASSET_BYTES // (1024 * 1024)} MB",
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )

        mime = (getattr(uploaded, "content_type", "") or "").lower()
        if mime not in _ALLOWED_IMAGE_MIME:
            return error_response(
                "UNSUPPORTED_MEDIA",
                f"Unsupported media type '{mime}'. Allowed: {', '.join(sorted(_ALLOWED_IMAGE_MIME))}",
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            )

        width = _coerce_int(request.data.get("width"), minimum=1, maximum=20000)
        height = _coerce_int(request.data.get("height"), minimum=1, maximum=20000)
        alt_text = (request.data.get("alt") or "").strip()[:300]

        asset = ProjectAsset.objects.create(
            project=project,
            uploaded_by=request.user,
            kind=ProjectAsset.KIND_IMAGE,
            file=uploaded,
            original_filename=getattr(uploaded, "name", "image") or "image",
            mime_type=mime,
            size_bytes=size,
            width=width,
            height=height,
            alt_text=alt_text,
        )
        return Response(
            {"asset": _serialize_asset(asset, request)},
            status=status.HTTP_201_CREATED,
        )


class ProjectAssetDeleteView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_assets_delete")
    def delete(self, request, id, assetId):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        asset = ProjectAsset.objects.filter(id=assetId, project=project).first()
        if not asset:
            return error_response("NOT_FOUND", "Asset not found", status.HTTP_404_NOT_FOUND)

        # The `post_delete` signal deletes the physical file in R2.
        # If the network fails, the row is already gone: no inconsistency.
        asset.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectAssetRawView(APIView):
    """
    Public endpoint (no auth) that redirects to the physical asset.

    Why no auth: `asset_id` is UUID v4 (~122 bits entropy), making URL
    guessing impractical. Same model as Notion/Linear for embedded images:
    the URL is secret by UUID.

    Returns 302 to a fresh R2 signed URL (S3 storage) or local MEDIA URL
    on filesystem. Decouples the document-visible URL from object-storage
    signature TTL.
    """

    permission_classes = [AllowAny]

    @extend_schema(operation_id="projects_assets_raw_get")
    def get(self, request, id, assetId):
        asset = (
            ProjectAsset.objects
            .filter(id=assetId, project_id=id)
            .only("id", "project_id", "file", "mime_type")
            .first()
        )
        if not asset or not asset.file:
            return error_response("NOT_FOUND", "Asset not found", status.HTTP_404_NOT_FOUND)

        mime = (asset.mime_type or "application/octet-stream").split(";")[0].strip()

        # `?inline=1` OR filesystem storage (dev): serve bytes directly so that
        # cross-origin fetch (SuperDoc export, editor preload) always gets CORS headers
        # from the corsheaders middleware, avoiding blocked requests against /media/.
        from django.core.files.storage import FileSystemStorage
        using_filesystem = isinstance(asset.file.storage, FileSystemStorage)

        if request.GET.get("inline") == "1" or using_filesystem:
            try:
                response = FileResponse(asset.file.open("rb"), content_type=mime)
                # Allow browsers to cache the bytes (immutable asset content).
                response["Cache-Control"] = "public, max-age=86400, immutable"
                return response
            except Exception:
                return error_response("NOT_FOUND", "Asset file unavailable", status.HTTP_404_NOT_FOUND)

        # Object storage (R2/S3): redirect to a fresh signed URL.
        # `.file.url` yields signed URL transparently.
        # 302 (temporary) because the signed URL changes each time.
        try:
            target = asset.file.url
        except Exception:
            return error_response("NOT_FOUND", "Asset URL unavailable", status.HTTP_404_NOT_FOUND)

        response = HttpResponseRedirect(target)
        # Prevent browsers from caching the 302 (signed URLs expire).
        response["Cache-Control"] = "no-store, private, max-age=0"
        response["Pragma"] = "no-cache"
        return response
