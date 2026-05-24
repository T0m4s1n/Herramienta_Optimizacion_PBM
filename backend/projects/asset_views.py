"""
Vistas REST para `ProjectAsset` — archivos (típicamente imágenes) embebidos
en documentos del editor.

Endpoints:
    POST   /api/projects/<uuid:id>/assets         multipart, sube imagen y devuelve URL
    GET    /api/projects/<uuid:id>/assets         lista los assets del proyecto
    DELETE /api/projects/<uuid:id>/assets/<uuid>  borra el asset (file en R2 vía signal)
    GET    /api/projects/<uuid:id>/assets/<uuid>/raw   redirige a URL firmada fresca
           ?inline=1                                   devuelve bytes (CORS: display/export/HEAD de SuperDoc)

Diseño del endpoint `/raw`:
    El frontend inserta en el HTML del editor un `<img src=".../assets/<id>/raw">`,
    NO la URL firmada directa de R2. Cada vez que el navegador carga la imagen,
    el backend devuelve un 302 a una URL firmada nueva. Así las URLs en el
    documento nunca expiran, aunque el bucket use firma con TTL corto.

    `/raw` no requiere Bearer token: el UUID v4 del asset es prácticamente
    impredecible (122 bits de entropía) y el endpoint solo expone la imagen
    si el `asset_id` y `project_id` ya son conocidos. Mismo patrón que usan
    Notion, Linear, Substack para imágenes embebidas.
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


# MIME types aceptados para upload. Mantén la lista pequeña: los formatos de
# imagen estándar de la web (sin TIFF, BMP, HEIC que muchos browsers no
# renderizan bien). SVG va deshabilitado por defecto porque puede contener
# scripts (riesgo XSS si se sirve inline).
_ALLOWED_IMAGE_MIME = frozenset(
    [
        "image/png",
        "image/jpeg",
        "image/jpg",  # alias no estándar que algunos browsers envían
        "image/webp",
        "image/gif",
    ]
)
_MAX_ASSET_BYTES = 10 * 1024 * 1024  # 10 MB


def _serialize_asset(asset: ProjectAsset, request) -> dict:
    """Serializa un asset al formato que consume el frontend."""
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
        # `url` apunta al endpoint /raw del backend; el frontend lo inserta
        # directamente como src del <img>. Nunca expira.
        "url": proxy_url,
    }


def _coerce_int(value, *, minimum: int = 0, maximum: int | None = None) -> int | None:
    """Convierte un campo FormData str → int seguro. Retorna None si inválido."""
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
    GET  — Lista todos los assets del proyecto del usuario autenticado.
    POST — Sube un asset nuevo. Multipart con campo `file`. Opcional:
           `width`, `height`, `alt` (texto alternativo).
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

        # El signal `post_delete` se encarga de borrar el archivo físico en R2.
        # Si fallara la red, la fila ya se borró: cero inconsistencia.
        asset.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectAssetRawView(APIView):
    """
    Endpoint público (sin auth) que redirige al asset físico.

    Por qué sin auth: el `asset_id` es UUID v4 (~122 bits de entropía), lo que
    hace impractical adivinar URLs. Mismo modelo que Notion/Linear para
    imágenes embebidas: la URL se considera secreta por el UUID.

    Retorna 302 a una URL firmada fresca de R2 (cuando el storage es S3) o
    a la URL local de MEDIA cuando es filesystem. Esto desacopla la URL
    visible en el documento del TTL de las firmas en object storage.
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

        # `?inline=1` sirve el binario en la misma respuesta API (con CORS del middleware).
        # SuperDoc hace `fetch(url)` al exportar DOCX; un 302 a R2 o /media/ suele fallar
        # por CORS desde el origen del frontend (localhost:3000).
        if request.GET.get("inline") == "1":
            mime = (asset.mime_type or "application/octet-stream").split(";")[0].strip()
            try:
                return FileResponse(asset.file.open("rb"), content_type=mime)
            except Exception:
                return error_response("NOT_FOUND", "Asset file unavailable", status.HTTP_404_NOT_FOUND)

        # `.file.url` genera la URL firmada (S3Storage) o la pública (/media/)
        # de forma transparente. 302 (temporary) porque la URL firmada cambia
        # cada vez; el navegador no debería cachear el redirect.
        try:
            target = asset.file.url
        except Exception:
            return error_response("NOT_FOUND", "Asset URL unavailable", status.HTTP_404_NOT_FOUND)

        response = HttpResponseRedirect(target)
        # Browsers respetan estas pistas para no cachear agresivamente la
        # respuesta 302 (la URL firmada cambia cada vez).
        response["Cache-Control"] = "no-store, private, max-age=0"
        response["Pragma"] = "no-cache"
        return response
