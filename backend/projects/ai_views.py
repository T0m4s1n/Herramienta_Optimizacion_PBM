import json
import re
import time
from datetime import UTC, datetime

from django.db import DatabaseError
from django.http import StreamingHttpResponse
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from accounts.permissions import Session2FAVerified
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from backend.ai_config import get_ai_config

from .ai_messages import _user_prompt_for_message, enqueue_ai_message, run_ai_message
from .ai_chat_agent import run_agent_chat_stream, run_compose_section_stream
from .api_utils import error_response, get_project_for_user
from .models import (
    AIMessage,
    PrepareJob,
    ProjectRequirements,
    RequirementAttachment,
)
from .prepare_jobs import enqueue_prepare_job
from .ai_provider import (
    AIProviderError,
    AIProviderStreamChunk,
    chat_completion,
    chat_completion_stream,
    fim_completion_stream,
)
from .cover_page import (
    build_cover_suggest_prompt,
    cover_section_title_for_template,
    merge_cover_from_ai,
    parse_cover_suggest_json,
    render_cover_body,
    resolve_cover_layout_id,
)
from .rate_limit import check_rate_limit
from .renderers import EventStreamRenderer

ALLOWED_REASONING_EFFORTS = {"none", "minimal", "low", "medium", "high", "xhigh"}
ALLOWED_SELECTION_ACTIONS = {"improve", "shorten", "expand", "proofread", "translate", "custom"}


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt, UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _serialize_attachment(attachment: RequirementAttachment, request) -> dict:
    url = attachment.file.url
    if request is not None:
        url = request.build_absolute_uri(url)
    return {
        "id": str(attachment.id),
        "filename": attachment.filename,
        "mimeType": attachment.mime_type,
        "sizeBytes": int(attachment.size_bytes),
        "url": url,
        "uploadedAt": _iso(attachment.uploaded_at),
    }


def _serialize_requirements(req: ProjectRequirements, request) -> dict:
    return {
        "projectId": str(req.project_id),
        "contexto": req.contexto,
        "historias": req.historias,
        "documentos": req.documentos,
        "ideas": req.ideas,
        "objetivo": req.objetivo,
        "audiencia": req.audiencia,
        "tono": req.tono,
        "attachments": [_serialize_attachment(a, request) for a in req.attachments.order_by("-uploaded_at").all()],
        "updatedAt": _iso(req.updated_at),
    }


def _requirements_status(req: ProjectRequirements | None) -> dict:
    missing: list[str] = []
    objetivo = (getattr(req, "objetivo", "") or "").strip()
    contexto = (getattr(req, "contexto", "") or "").strip()
    historias = (getattr(req, "historias", "") or "").strip()
    documentos = (getattr(req, "documentos", "") or "").strip()
    ideas = (getattr(req, "ideas", "") or "").strip()

    if not objetivo:
        missing.append("objetivo")

    if not (contexto or historias or documentos or ideas):
        missing.extend(["contexto", "historias", "documentos", "ideas"])

    return {"hasRequirements": len(missing) == 0, "missingFields": missing}


def _serialize_job(job: PrepareJob) -> dict:
    data = {
        "id": str(job.id),
        "projectId": str(job.project_id),
        "status": job.status,
        "phase": job.phase,
        "progress": int(job.progress),
        "message": job.message,
        "startedAt": _iso(job.started_at),
        "updatedAt": _iso(job.updated_at),
        "finishedAt": _iso(job.finished_at),
        "errorCode": job.error_code,
    }
    if job.reasoning_text:
        data["reasoningText"] = job.reasoning_text
    return data


def _synthetic_cancelled_job(*, project_id, error_code: str, message: str) -> dict:
    """Job sintético en estado cancelled para responder al polling cuando el
    proyecto o el job ya no existen. Permite que clientes en bucle de polling
    detengan su setInterval sin romper el contrato (no requiere status==404)."""
    now_iso = _iso(timezone.now())
    return {
        "id": None,
        "projectId": str(project_id),
        "status": PrepareJob.STATUS_CANCELLED,
        "phase": None,
        "progress": 0,
        "message": message,
        "startedAt": None,
        "updatedAt": now_iso,
        "finishedAt": now_iso,
        "errorCode": error_code,
    }


def _serialize_message(message: AIMessage) -> dict:
    return {
        "id": str(message.id),
        "projectId": str(message.project_id),
        "role": message.role,
        "prompt": message.prompt,
        "response": message.response,
        "scope": {
            "mode": message.scope_mode,
            "selectedText": message.selected_text or None,
        },
        "status": message.status,
        "createdAt": _iso(message.created_at),
        "updatedAt": _iso(message.updated_at),
        "errorCode": message.error_code,
    }


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


def _parse_reasoning_effort(payload: dict) -> str | None:
    reasoning = payload.get("reasoning")
    if reasoning is None:
        return None
    if not isinstance(reasoning, dict):
        raise ValueError("reasoning must be an object")
    effort = (reasoning.get("effort") or "").strip().lower()
    if not effort:
        return None
    if effort not in ALLOWED_REASONING_EFFORTS:
        raise ValueError("Invalid reasoning effort")
    return effort


def _read_attachment_text(attachment: RequirementAttachment) -> str:
    """
    Best-effort extractor compatible with current allowed mime types.
    Returns plain text (possibly empty) without raising.
    """
    try:
        file_obj = attachment.file
        file_obj.open("rb")
        raw = file_obj.read()
    except Exception:
        return ""
    finally:
        try:
            attachment.file.close()
        except Exception:
            pass

    if not raw:
        return ""

    # For plain text / markdown we can decode directly.
    if attachment.mime_type in {"text/plain", "text/markdown"}:
        return raw.decode("utf-8", errors="replace")

    # Minimal fallback for binary formats (pdf/doc/docx): decode bytes as best effort.
    # This keeps API shape stable even when rich parsing libraries are unavailable.
    try:
        return raw.decode("utf-8", errors="replace")
    except Exception:
        try:
            return raw.decode("latin-1", errors="replace")
        except Exception:
            return ""


def _clip(text: str, limit: int) -> str:
    t = (text or "").strip()
    if limit <= 0:
        return t
    return t[:limit].strip()


def _build_autofill_payload(base_text: str) -> dict:
    cleaned = " ".join((base_text or "").split())
    if not cleaned:
        return {
            "contexto": "",
            "historias": "",
            "documentos": "",
            "ideas": "",
            "objetivo": "",
            "audiencia": "",
            "tono": "",
            "sources": [],
        }
    return {
        "contexto": _clip(cleaned, 450),
        "historias": _clip(cleaned[120:], 450),
        "documentos": _clip(cleaned[240:], 450),
        "ideas": _clip(cleaned[360:], 450),
        "objetivo": _clip(cleaned, 220),
        "audiencia": _clip(cleaned[80:], 220),
        "tono": "formal",
        "sources": [],
    }


class ProjectRequirementsView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_requirements_get")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        req = ProjectRequirements.objects.filter(project=project).first()
        if not req:
            return error_response("REQUIREMENTS_NOT_FOUND", "Requirements not found", status.HTTP_404_NOT_FOUND)
        return Response({"requirements": _serialize_requirements(req, request)}, status=status.HTTP_200_OK)

    @extend_schema(operation_id="projects_requirements_put")
    def put(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        fields = {
            "contexto": payload.get("contexto", ""),
            "historias": payload.get("historias", ""),
            "documentos": payload.get("documentos", ""),
            "ideas": payload.get("ideas", ""),
            "objetivo": payload.get("objetivo", ""),
            "audiencia": payload.get("audiencia", ""),
            "tono": payload.get("tono", ""),
        }

        req, _ = ProjectRequirements.objects.update_or_create(project=project, defaults=fields)
        return Response({"requirements": _serialize_requirements(req, request)}, status=status.HTTP_200_OK)


class ProjectRequirementsStatusView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_requirements_status_get")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        req = ProjectRequirements.objects.filter(project=project).first()
        return Response(_requirements_status(req), status=status.HTTP_200_OK)


class ProjectRequirementsAttachmentsView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(operation_id="projects_requirements_attachments_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        req, _ = ProjectRequirements.objects.get_or_create(project=project)

        uploaded = request.FILES.get("file") or next(iter(request.FILES.values()), None)
        if uploaded is None:
            return error_response("VALIDATION_ERROR", "Missing file", status.HTTP_400_BAD_REQUEST)

        max_bytes = 10 * 1024 * 1024
        if int(getattr(uploaded, "size", 0)) > max_bytes:
            return error_response("FILE_TOO_LARGE", "File too large", status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)

        mime = (getattr(uploaded, "content_type", "") or "").lower()
        allowed = {
            "application/pdf",
            "text/plain",
            "text/markdown",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }
        if mime not in allowed:
            return error_response("UNSUPPORTED_MEDIA", "Unsupported media type", status.HTTP_415_UNSUPPORTED_MEDIA_TYPE)

        attachment = RequirementAttachment.objects.create(
            requirements=req,
            file=uploaded,
            filename=getattr(uploaded, "name", "file"),
            mime_type=mime,
            size_bytes=int(getattr(uploaded, "size", 0)),
        )
        return Response({"attachment": _serialize_attachment(attachment, request)}, status=status.HTTP_201_CREATED)


class ProjectRequirementsAttachmentDeleteView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_requirements_attachments_delete")
    def delete(self, request, id, attachmentId):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        attachment = (
            RequirementAttachment.objects.select_related("requirements")
            .filter(id=attachmentId, requirements__project=project)
            .first()
        )
        if not attachment:
            return error_response("NOT_FOUND", "Attachment not found", status.HTTP_404_NOT_FOUND)

        attachment.file.delete(save=False)
        attachment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectRequirementsAttachmentContentView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_requirements_attachment_content_get")
    def get(self, request, id, attachmentId):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        attachment = (
            RequirementAttachment.objects.select_related("requirements")
            .filter(id=attachmentId, requirements__project=project)
            .first()
        )
        if not attachment:
            return error_response("NOT_FOUND", "Attachment not found", status.HTTP_404_NOT_FOUND)

        mode = ((request.query_params.get("mode") or "preview").strip().lower() or "preview")
        if mode not in {"preview", "full"}:
            return error_response("VALIDATION_ERROR", "Invalid mode", status.HTTP_400_BAD_REQUEST)
        max_chars_raw = (request.query_params.get("maxChars") or "").strip()
        max_chars = 0
        if max_chars_raw:
            try:
                max_chars = max(0, int(max_chars_raw))
            except ValueError:
                return error_response("VALIDATION_ERROR", "Invalid maxChars", status.HTTP_400_BAD_REQUEST)
        if max_chars <= 0:
            max_chars = 1200 if mode == "preview" else 20000

        content = _read_attachment_text(attachment)
        truncated = len(content) > max_chars
        if truncated:
            content = content[:max_chars]
        return Response(
            {
                "attachmentId": str(attachment.id),
                "mode": mode,
                "content": content,
                "truncated": truncated,
            },
            status=status.HTTP_200_OK,
        )


class ProjectCoverSuggestView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_cover_suggest_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        cover_section = cover_section_title_for_template(project.template)
        if not cover_section:
            return error_response(
                "VALIDATION_ERROR",
                "Esta plantilla no tiene portada configurable.",
                status.HTTP_400_BAD_REQUEST,
            )
        layout_id = resolve_cover_layout_id(project.template, cover_section)
        if not layout_id:
            return error_response(
                "VALIDATION_ERROR",
                "Esta plantilla no tiene portada configurable.",
                status.HTTP_400_BAD_REQUEST,
            )

        req = ProjectRequirements.objects.filter(project=project).first()
        req_parts = []
        if req:
            for attr in ("contexto", "historias", "documentos", "ideas", "objetivo", "audiencia", "tono"):
                val = (getattr(req, attr, "") or "").strip()
                if val:
                    req_parts.append(f"{attr}: {val}")
        requirements_text = "\n".join(req_parts)

        user_name = (getattr(request.user, "name", "") or "").strip()
        user_org = (getattr(request.user, "organization", "") or "").strip()
        current = project.thesis_cover if isinstance(project.thesis_cover, dict) else {}

        system, user_msg = build_cover_suggest_prompt(
            layout_id=layout_id,
            project_name=project.name or "",
            template_id=project.template,
            requirements_text=requirements_text,
            user_name=user_name,
            user_org=user_org,
            current_cover=current,
        )

        cfg = get_ai_config()
        ok = check_rate_limit(key=f"{request.user.id}:cover-suggest", limit_per_minute=cfg.rate_limit_per_min)
        if not ok:
            return error_response("RATE_LIMITED", "Rate limit exceeded", status.HTTP_429_TOO_MANY_REQUESTS)

        try:
            result = chat_completion(system=system, user=user_msg)
            raw = (result.content or "").strip()
        except AIProviderError as exc:
            return error_response(exc.code, exc.message, status.HTTP_503_SERVICE_UNAVAILABLE)

        parsed = parse_cover_suggest_json(raw)
        if not parsed:
            return error_response(
                "AI_PARSE_ERROR",
                "No se pudo interpretar la sugerencia de portada.",
                status.HTTP_502_BAD_GATEWAY,
            )

        merged, _changed = merge_cover_from_ai(
            current, parsed, layout_id=parsed.get("layoutId") or layout_id
        )
        body = render_cover_body(merged)

        from .models import ProjectSection

        Project.objects.filter(id=project.id).update(thesis_cover=merged)
        ProjectSection.objects.filter(project=project, title__iexact=cover_section).update(body=body)

        return Response(
            {"thesisCover": merged, "coverBody": body, "layoutId": merged.get("layoutId", layout_id)},
            status=status.HTTP_200_OK,
        )


class ProjectRequirementsAutofillView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_requirements_autofill_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        attachment_ids = payload.get("attachmentIds")
        if not isinstance(attachment_ids, list) or not attachment_ids:
            return error_response("VALIDATION_ERROR", "attachmentIds is required", status.HTTP_400_BAD_REQUEST)
        merge_mode = ((payload.get("mergeMode") or "suggest").strip().lower() or "suggest")
        if merge_mode not in {"suggest", "overwrite_empty", "overwrite_all"}:
            return error_response("VALIDATION_ERROR", "Invalid mergeMode", status.HTTP_400_BAD_REQUEST)

        attachments = list(
            RequirementAttachment.objects.select_related("requirements")
            .filter(requirements__project=project, id__in=attachment_ids)
            .order_by("-uploaded_at")
        )
        if not attachments:
            return error_response("NOT_FOUND", "No valid attachments found", status.HTTP_404_NOT_FOUND)

        combined_text = "\n\n".join([_read_attachment_text(a) for a in attachments]).strip()
        result = _build_autofill_payload(combined_text)
        result["sources"] = [{"attachmentId": str(a.id), "confidence": 1.0} for a in attachments]

        req = ProjectRequirements.objects.filter(project=project).first()
        if merge_mode in {"overwrite_empty", "overwrite_all"} and req:
            current = {
                "contexto": req.contexto or "",
                "historias": req.historias or "",
                "documentos": req.documentos or "",
                "ideas": req.ideas or "",
                "objetivo": req.objetivo or "",
                "audiencia": req.audiencia or "",
                "tono": req.tono or "",
            }
            if merge_mode == "overwrite_empty":
                for field in current:
                    if current[field].strip():
                        result[field] = current[field]
            elif merge_mode == "overwrite_all":
                pass

        return Response(result, status=status.HTTP_200_OK)


class ProjectPrepareView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_prepare_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        req = ProjectRequirements.objects.filter(project=project).first()
        status_info = _requirements_status(req)
        if not status_info["hasRequirements"]:
            return error_response(
                "REQUIREMENTS_REQUIRED",
                "Completa requisitos antes de iniciar la preparacion IA.",
                status.HTTP_400_BAD_REQUEST,
                details=status_info,
            )

        payload = request.data or {}
        try:
            reasoning_effort = _parse_reasoning_effort(payload)
        except ValueError as e:
            return error_response("VALIDATION_ERROR", str(e), status.HTTP_400_BAD_REQUEST)

        cfg = get_ai_config()
        ok = check_rate_limit(key=f"{request.user.id}:prepare", limit_per_minute=cfg.rate_limit_per_min)
        if not ok:
            return error_response("RATE_LIMITED", "Rate limit exceeded", status.HTTP_429_TOO_MANY_REQUESTS)

        existing = (
            PrepareJob.objects.filter(project=project, status__in=[PrepareJob.STATUS_QUEUED, PrepareJob.STATUS_RUNNING])
            .order_by("-updated_at")
            .first()
        )
        if existing:
            return Response({"job": _serialize_job(existing)}, status=status.HTTP_202_ACCEPTED)

        job = PrepareJob.objects.create(
            project=project,
            status=PrepareJob.STATUS_QUEUED,
            phase=PrepareJob.PHASE_RECEIVE,
            progress=0,
            message="En cola",
            reasoning_effort=reasoning_effort or "",
        )
        enqueue_prepare_job(job.id)
        return Response({"job": _serialize_job(job)}, status=status.HTTP_202_ACCEPTED)


class ProjectPrepareStatusView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_prepare_status_get")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            # En lugar de 404, devolvemos un "job sintético" en estado cancelled.
            # Razón: si un cliente con la página de preparación abierta entra a
            # polear este endpoint y el proyecto fue borrado, devolver 404 hace
            # que el frontend (especialmente versiones viejas en pestañas no
            # recargadas) entre en bucle infinito de reintentos. Devolver un
            # cancelled hace que el cliente limpie su setInterval y libere
            # recursos sin tener que recargar manualmente.
            return Response(
                {
                    "job": _synthetic_cancelled_job(
                        project_id=id,
                        error_code="NOT_FOUND",
                        message="El proyecto ya no existe o no es accesible.",
                    )
                },
                status=status.HTTP_200_OK,
            )

        job = PrepareJob.objects.filter(project=project).order_by("-updated_at").first()
        if not job:
            # Mismo razonamiento: sin job activo, marcamos cancelled para que el
            # cliente deje de polear; si quiere uno nuevo debe POST /prepare.
            return Response(
                {
                    "job": _synthetic_cancelled_job(
                        project_id=project.id,
                        error_code="PROCESSING_NOT_FOUND",
                        message="No hay preparación activa para este proyecto.",
                    )
                },
                status=status.HTTP_200_OK,
            )
        return Response({"job": _serialize_job(job)}, status=status.HTTP_200_OK)


class ProjectPrepareCancelView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_prepare_cancel_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        job = (
            PrepareJob.objects.filter(
                project=project,
                status__in=[PrepareJob.STATUS_QUEUED, PrepareJob.STATUS_RUNNING],
            )
            .order_by("-updated_at")
            .first()
        )
        if not job:
            return Response({"ok": True, "cancelled": False}, status=status.HTTP_200_OK)

        finished = timezone.now()
        PrepareJob.objects.filter(id=job.id).update(
            status=PrepareJob.STATUS_CANCELLED,
            message="Cancelado por el usuario",
            finished_at=finished,
            error_code=None,
        )
        job = PrepareJob.objects.get(id=job.id)
        return Response({"ok": True, "cancelled": True, "job": _serialize_job(job)}, status=status.HTTP_200_OK)


class ProjectPrepareEventsView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]
    renderer_classes = [EventStreamRenderer]

    @extend_schema(operation_id="projects_prepare_events_sse_get")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        try:
            job = PrepareJob.objects.filter(project=project).order_by("-updated_at").first()
        except DatabaseError:
            return error_response(
                "DB_UNAVAILABLE",
                "Database unavailable while loading prepare stream",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if not job:
            return error_response("PROCESSING_NOT_FOUND", "Prepare job not found", status.HTTP_404_NOT_FOUND)

        def stream():
            last_updated = job.updated_at
            last_phase = job.phase
            last_status = job.status
            last_progress = int(job.progress)
            last_ping = time.time()

            yield _snapshot_event(job)

            if job.status in [PrepareJob.STATUS_DONE, PrepareJob.STATUS_FAILED, PrepareJob.STATUS_CANCELLED]:
                return

            while True:
                try:
                    refreshed = PrepareJob.objects.filter(id=job.id).first()
                except DatabaseError:
                    yield _sse(
                        "failed",
                        {
                            "jobId": str(job.id),
                            "status": PrepareJob.STATUS_FAILED,
                            "phase": last_phase,
                            "progress": last_progress,
                            "message": "Database unavailable during prepare stream",
                            "errorCode": "DB_UNAVAILABLE",
                        },
                    )
                    return
                if refreshed is None:
                    return

                if refreshed.updated_at != last_updated:
                    if refreshed.status != last_status:
                        last_status = refreshed.status
                    if refreshed.phase != last_phase:
                        last_phase = refreshed.phase
                        yield _sse("phase_changed", _event_job_payload(refreshed))
                    elif int(refreshed.progress) != last_progress:
                        last_progress = int(refreshed.progress)
                        yield _sse("progress", _event_job_payload(refreshed))
                    else:
                        yield _sse("progress", _event_job_payload(refreshed))
                    last_updated = refreshed.updated_at

                if refreshed.status == PrepareJob.STATUS_DONE:
                    yield _sse("completed", _event_job_payload(refreshed))
                    return
                if refreshed.status in [PrepareJob.STATUS_FAILED, PrepareJob.STATUS_CANCELLED]:
                    yield _sse("failed", _event_job_payload(refreshed))
                    return

                now_ts = time.time()
                if now_ts - last_ping >= 20:
                    last_ping = now_ts
                    yield _sse("ping", {"ts": _iso(timezone.now())})

                time.sleep(0.25)

        resp = StreamingHttpResponse(stream(), content_type="text/event-stream")
        resp["Cache-Control"] = "no-cache"
        resp["X-Accel-Buffering"] = "no"
        return resp


def _event_job_payload(job: PrepareJob) -> dict:
    payload = {
        "jobId": str(job.id),
        "status": job.status,
        "phase": job.phase,
        "progress": int(job.progress),
        "message": job.message,
    }
    if job.error_code:
        payload["errorCode"] = job.error_code
    if job.reasoning_text:
        payload["reasoningText"] = job.reasoning_text
    if job.current_section_index is not None:
        payload["currentSectionIndex"] = job.current_section_index
    return payload


def _snapshot_event(job: PrepareJob) -> str:
    if job.status == PrepareJob.STATUS_RUNNING and job.phase == PrepareJob.PHASE_RECEIVE and int(job.progress) == 0:
        return _sse("job_started", _event_job_payload(job))
    if job.status == PrepareJob.STATUS_DONE:
        return _sse("completed", _event_job_payload(job))
    if job.status in [PrepareJob.STATUS_FAILED, PrepareJob.STATUS_CANCELLED]:
        return _sse("failed", _event_job_payload(job))
    return _sse("progress", _event_job_payload(job))


class ProjectAIMessageListCreateView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_ai_messages_list")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        qs = AIMessage.objects.filter(project=project).order_by("created_at")
        return Response({"messages": [_serialize_message(m) for m in qs]}, status=status.HTTP_200_OK)

    @extend_schema(operation_id="projects_ai_messages_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        prompt = (payload.get("prompt", "") or "").strip()
        if not prompt:
            return error_response("VALIDATION_ERROR", "Missing prompt", status.HTTP_400_BAD_REQUEST)

        scope = payload.get("scope") or {}
        mode = (scope.get("mode") or AIMessage.SCOPE_DOCUMENT).strip()
        selected_text = (scope.get("selectedText") or "").strip()
        if mode not in (AIMessage.SCOPE_DOCUMENT, AIMessage.SCOPE_SELECTION):
            return error_response("AI_MESSAGE_INVALID_SCOPE", "Invalid scope", status.HTTP_400_BAD_REQUEST)
        if mode == AIMessage.SCOPE_SELECTION and not selected_text:
            return error_response("AI_MESSAGE_INVALID_SCOPE", "selectedText is required for selection scope", status.HTTP_400_BAD_REQUEST)

        cfg = get_ai_config()
        ok = check_rate_limit(key=f"{request.user.id}:ai_messages", limit_per_minute=cfg.rate_limit_per_min)
        if not ok:
            return error_response("RATE_LIMITED", "Rate limit exceeded", status.HTTP_429_TOO_MANY_REQUESTS)

        message = AIMessage.objects.create(
            project=project,
            role=AIMessage.ROLE_USER,
            prompt=prompt,
            scope_mode=mode,
            selected_text=selected_text,
            status=AIMessage.STATUS_QUEUED,
            reasoning_effort="",
        )

        async_mode = (request.query_params.get("async") or "").lower() in ("1", "true", "yes")
        stream_mode = (request.query_params.get("stream") or "").lower() in ("1", "true", "yes")

        compose_mode = (request.query_params.get("compose") or "").lower() in ("1", "true", "yes")

        if stream_mode:
            if async_mode:
                return error_response(
                    "VALIDATION_ERROR",
                    "async and stream modes are mutually exclusive",
                    status.HTTP_400_BAD_REQUEST,
                )

            stream_handler = run_compose_section_stream if compose_mode else run_agent_chat_stream

            def stream():
                try:
                    yield from stream_handler(project, message)
                except Exception:
                    AIMessage.objects.filter(id=message.id).update(
                        status=AIMessage.STATUS_FAILED,
                        error_code="AI_PROVIDER_ERROR",
                        updated_at=timezone.now(),
                    )
                    yield _sse("message_failed", {"messageId": str(message.id), "errorCode": "AI_PROVIDER_ERROR"})

            resp = StreamingHttpResponse(stream(), content_type="text/event-stream")
            resp["Cache-Control"] = "no-cache"
            resp["X-Accel-Buffering"] = "no"
            return resp

        if async_mode:
            enqueue_ai_message(message.id)
            message = AIMessage.objects.get(id=message.id)
            return Response({"message": _serialize_message(message)}, status=status.HTTP_202_ACCEPTED)

        run_ai_message(message.id)
        message = AIMessage.objects.get(id=message.id)
        return Response({"message": _serialize_message(message)}, status=status.HTTP_200_OK)


class ProjectAIMessageEventsView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]
    renderer_classes = [EventStreamRenderer]

    @extend_schema(operation_id="projects_ai_messages_events_sse_get")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        def stream():
            yield _sse("ping", {"ts": _iso(timezone.now())})
            last_ping = time.time()
            last_seen: dict[str, str] = {}
            while True:
                qs = AIMessage.objects.filter(project=project).order_by("created_at")
                for m in qs:
                    prev = last_seen.get(str(m.id))
                    cur = f"{m.status}:{_iso(m.updated_at)}"
                    if prev is None:
                        last_seen[str(m.id)] = cur
                        if m.status == AIMessage.STATUS_RUNNING:
                            yield _sse("message_started", {"messageId": str(m.id)})
                        elif m.status == AIMessage.STATUS_DONE:
                            yield _sse("message_completed", {"messageId": str(m.id)})
                        elif m.status == AIMessage.STATUS_FAILED:
                            yield _sse("message_failed", {"messageId": str(m.id), "errorCode": m.error_code})
                        continue
                    if prev != cur:
                        last_seen[str(m.id)] = cur
                        if m.status == AIMessage.STATUS_RUNNING:
                            yield _sse("message_started", {"messageId": str(m.id)})
                        elif m.status == AIMessage.STATUS_DONE:
                            yield _sse("message_completed", {"messageId": str(m.id)})
                        elif m.status == AIMessage.STATUS_FAILED:
                            yield _sse("message_failed", {"messageId": str(m.id), "errorCode": m.error_code})

                now_ts = time.time()
                if now_ts - last_ping >= 20:
                    last_ping = now_ts
                    yield _sse("ping", {"ts": _iso(timezone.now())})

                time.sleep(1.0)

        resp = StreamingHttpResponse(stream(), content_type="text/event-stream")
        resp["Cache-Control"] = "no-cache"
        resp["X-Accel-Buffering"] = "no"
        return resp


_INLINE_EDIT_ACTION_INSTRUCTIONS = {
    "improve": (
        "Reescribe el texto con mayor claridad, fluidez y precisión. Mantén el mismo idioma, "
        "el mismo significado y un tono coherente con el contexto. No cambies la longitud sustancialmente."
    ),
    "shorten": (
        "Acorta el texto eliminando redundancias y palabras vacías. Mantén las ideas clave y el "
        "mismo idioma. Devuelve aproximadamente el 60–80% de la longitud original."
    ),
    "expand": (
        "Expande el texto con mayor detalle y precisión. Añade contexto, ejemplos o matices que "
        "enriquezcan las ideas. Mantén el mismo idioma y registro."
    ),
    "proofread": (
        "Corrige ortografía, gramática y puntuación SIN cambiar el estilo, las ideas ni el tono. "
        "No reescribas: solo limpia errores."
    ),
    "translate": (
        "Traduce el texto al idioma objetivo indicado en el contexto. Si no se indica idioma "
        "objetivo, traduce al inglés. Mantén el sentido, registro y estructura. No comentes."
    ),
}


_INLINE_META_MARKERS = (
    "we are asked",
    "we need to output",
    "the original selected text",
    "original selected text is",
    "respond with only",
    "output only the replacement",
    "without explanations",
    "quotes, or tags",
    "acción:",
    "instrucción:",
)

_INLINE_META_LINE_RE = re.compile(
    r"^\s*(we are asked|we need to|the original selected|output only|respond with only|"
    r"without explanations|instruction:|action:|acción:|instrucción:)",
    re.IGNORECASE,
)


def _inline_edit_stream_delta(chunk: AIProviderStreamChunk) -> str:
    """Solo texto visible; excluye reasoning/thinking del proveedor (DeepSeek, etc.)."""
    if chunk.kind == "thinking":
        return ""
    return chunk.delta if isinstance(chunk.delta, str) else ""


def _sanitize_inline_edit_response(text: str, selected_text: str) -> str:
    """Elimina meta-razonamiento en inglés que algunos modelos devuelven en lugar del reemplazo."""
    cleaned = text.strip()
    if cleaned.startswith("```") and cleaned.endswith("```"):
        cleaned = re.sub(r"^```\w*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```$", "", cleaned).strip()

    # Cortar todo lo anterior a delimitadores de eco del prompt.
    for pattern in (
        r"(?is)^.*?(?:the original selected text is:|texto seleccionado:)\s*",
        r"(?is)^.*?(?:we need to output only[^.]*\.\s*)+",
        r"(?is)^.*?(?:we are asked[^.]*\.\s*)+",
    ):
        trimmed = re.sub(pattern, "", cleaned, count=1).strip()
        if trimmed and trimmed != cleaned:
            cleaned = trimmed
            break

    lines = []
    for line in cleaned.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if _INLINE_META_LINE_RE.match(stripped):
            continue
        low = stripped.lower()
        if any(m in low for m in _INLINE_META_MARKERS) and len(stripped) < 220:
            continue
        lines.append(line)
    cleaned = "\n".join(lines).strip()

    low = cleaned.lower()
    if any(m in low for m in _INLINE_META_MARKERS):
        parts = [p.strip() for p in re.split(r"\n\s*\n", cleaned) if p.strip()]
        for part in reversed(parts):
            pl = part.lower()
            if any(m in pl for m in _INLINE_META_MARKERS):
                continue
            if len(part) >= max(12, len(selected_text) // 5):
                cleaned = part
                break

    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in "\"'`":
        cleaned = cleaned[1:-1].strip()

    if any(m in cleaned.lower() for m in _INLINE_META_MARKERS):
        return ""

    sel = selected_text.strip()
    if sel and cleaned == sel:
        return ""

    return cleaned.strip()


def _build_inline_edit_user_prompt(
    *,
    action: str,
    instruction: str,
    selected_text: str,
    context: dict,
) -> str:
    """Prompt mínimo → menos tokens y menos eco de instrucciones en la salida."""
    target_lang = (context.get("targetLanguage") or "").strip()
    if action == "translate" and target_lang:
        return f"{instruction} (idioma: {target_lang})\n\n{selected_text}"
    return f"{instruction}\n\n{selected_text}"


class ProjectAIInlineEditView(APIView):
    """Endpoint optimizado para edits de selección rápidos.

    A diferencia de `ProjectAIDocumentSelectionView`:
    - No persiste ningún `AIMessage` (cero writes a DB → menos latencia).
    - Devuelve SSE en streaming: el frontend pinta el reemplazo a medida que la IA lo genera.
    - Usa `chat_completion_stream` (sin reasoning) por defecto: time-to-first-token ~1–2 s.
    - Prompt cortos y específicos por acción (improve/shorten/expand/proofread/translate/custom).
    - Recorta `context.before`/`after` a 240 caracteres para no perder tiempo en tokens irrelevantes.
    """

    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_ai_inline_edit_sse_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        selected_text = (payload.get("selectedText") or "").strip()
        action = (payload.get("action") or "").strip().lower()
        context = payload.get("context") or {}
        custom_instruction = (payload.get("customInstruction") or "").strip()
        # mode: 'insert' → FIM (Fill In the Middle, ~30–50% más rápido al primer token);
        # 'replace' → chat completion (necesita instruction-following).
        # Default 'replace' por backward-compat con la firma original.
        edit_mode = (payload.get("mode") or "replace").strip().lower()

        if not selected_text:
            return error_response("VALIDATION_ERROR", "selectedText is required", status.HTTP_400_BAD_REQUEST)
        if action not in ALLOWED_SELECTION_ACTIONS:
            return error_response("VALIDATION_ERROR", "Invalid action", status.HTTP_400_BAD_REQUEST)
        if action == "custom" and not custom_instruction:
            return error_response("VALIDATION_ERROR", "customInstruction is required", status.HTTP_400_BAD_REQUEST)
        if not isinstance(context, dict):
            return error_response("VALIDATION_ERROR", "context must be an object", status.HTTP_400_BAD_REQUEST)
        if edit_mode not in ("insert", "replace"):
            return error_response("VALIDATION_ERROR", "mode must be 'insert' or 'replace'", status.HTTP_400_BAD_REQUEST)

        cfg = get_ai_config()
        ok = check_rate_limit(key=f"{request.user.id}:ai_messages", limit_per_minute=cfg.rate_limit_per_min)
        if not ok:
            return error_response("RATE_LIMITED", "Rate limit exceeded", status.HTTP_429_TOO_MANY_REQUESTS)

        instruction = (
            custom_instruction if action == "custom" else _INLINE_EDIT_ACTION_INSTRUCTIONS[action]
        )
        system_prompt = (
            "Editor de documentos. Responde ÚNICAMENTE con el texto que reemplaza la selección. "
            "Mismo idioma que el fragmento. Prohibido: explicar, meta-texto en inglés, repetir "
            "instrucciones, comillas envolventes, encabezados o etiquetas."
        )
        user_prompt = _build_inline_edit_user_prompt(
            action=action,
            instruction=instruction,
            selected_text=selected_text,
            context=context,
        )

        # ---- FIM prompt para mode='insert' ----
        # Para "insert" no tenemos texto a transformar: el `selectedText` es el bloque actual
        # y el modelo debe generar contenido que continúe naturalmente. FIM brilla aquí porque:
        # - No necesita instruction-following ("escribe esto"), solo continúa el contexto.
        # - El proveedor optimiza el TTFT para FIM (objetivo: code/text completion).
        # Construimos prefix = before + selectedText, suffix = after; FIM rellena entre ambos.
        fim_prefix = ""
        fim_suffix = ""
        if edit_mode == "insert":
            section_title = (context.get("sectionTitle") or "").strip()
            before = _clip(str(context.get("before") or ""), 600)
            after = _clip(str(context.get("after") or ""), 600)
            header_lines: list[str] = []
            if section_title:
                header_lines.append(f"# {section_title}")
            if action == "custom" and custom_instruction:
                # Comentario inline que guía al modelo sin atravesar la frontera prefix→suffix.
                header_lines.append(f"<!-- {custom_instruction} -->")
            header = ("\n".join(header_lines) + "\n\n") if header_lines else ""
            fim_prefix = header + (before + ("\n\n" if before else "") + selected_text).rstrip() + " "
            fim_suffix = ("\n\n" + after) if after else ""

        def stream():
            yield ":" + (" " * 2048) + "\n\n"
            yield _sse("started", {"action": action, "mode": edit_mode})
            yield _sse("connecting", {"provider": "ai", "engine": "fim" if edit_mode == "insert" else "chat"})
            full_response = ""
            try:
                if edit_mode == "insert":
                    try:
                        chunks = fim_completion_stream(prefix=fim_prefix, suffix=fim_suffix)
                        for chunk in chunks:
                            if not chunk.delta:
                                continue
                            full_response += chunk.delta
                            yield _sse(
                                "delta",
                                {"delta": chunk.delta, "text": full_response},
                            )
                    except AIProviderError as fim_err:
                        # Fallback silencioso a chat si FIM no está disponible (otro provider).
                        # Solo aplicamos fallback cuando aún NO hemos emitido deltas.
                        if fim_err.code == "AI_FIM_UNAVAILABLE" and not full_response:
                            yield _sse("connecting", {"provider": "ai", "engine": "chat_fallback"})
                            for chunk in chat_completion_stream(
                                system=system_prompt, user=user_prompt
                            ):
                                delta = _inline_edit_stream_delta(chunk)
                                if not delta:
                                    continue
                                full_response += delta
                                cleaned_so_far = _sanitize_inline_edit_response(
                                    full_response, selected_text
                                )
                                if not cleaned_so_far:
                                    continue
                                yield _sse(
                                    "delta",
                                    {"delta": delta, "text": cleaned_so_far},
                                )
                        else:
                            raise
                else:
                    for chunk in chat_completion_stream(system=system_prompt, user=user_prompt):
                        delta = _inline_edit_stream_delta(chunk)
                        if not delta:
                            continue
                        full_response += delta
                        cleaned_so_far = _sanitize_inline_edit_response(
                            full_response, selected_text
                        )
                        if not cleaned_so_far:
                            continue
                        yield _sse(
                            "delta",
                            {"delta": delta, "text": cleaned_so_far},
                        )
                cleaned = _sanitize_inline_edit_response(full_response, selected_text)
                if not cleaned:
                    yield _sse(
                        "failed",
                        {"errorCode": "AI_PROVIDER_ERROR", "message": "Respuesta vacía del proveedor."},
                    )
                    return
                yield _sse("completed", {"text": cleaned})
            except AIProviderError as e:
                yield _sse(
                    "failed",
                    {"errorCode": e.code, "message": "Error del proveedor IA durante el stream."},
                )
            except Exception:
                yield _sse(
                    "failed",
                    {"errorCode": "AI_PROVIDER_ERROR", "message": "Error inesperado durante el stream."},
                )

        resp = StreamingHttpResponse(stream(), content_type="text/event-stream")
        resp["Cache-Control"] = "no-cache"
        # X-Accel-Buffering=no: estándar para deshabilitar buffering en nginx/Railway/Cloudflare.
        resp["X-Accel-Buffering"] = "no"
        # Content-Encoding identity: evita que algún middleware intente comprimir y, al hacerlo,
        # acumule el stream completo antes de mandarlo.
        resp["Content-Encoding"] = "identity"
        return resp


class ProjectAIDocumentSelectionView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_ai_document_selection_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        selected_text = (payload.get("selectedText") or "").strip()
        action = (payload.get("action") or "").strip().lower()
        context = payload.get("context") or {}
        section_id = str(payload.get("sectionId") or "").strip()
        block_index = payload.get("blockIndex", 0)
        custom_instruction = (payload.get("customInstruction") or "").strip()
        if not selected_text:
            return error_response("VALIDATION_ERROR", "selectedText is required", status.HTTP_400_BAD_REQUEST)
        if action not in ALLOWED_SELECTION_ACTIONS:
            return error_response("VALIDATION_ERROR", "Invalid action", status.HTTP_400_BAD_REQUEST)
        if action == "custom" and not custom_instruction:
            return error_response("VALIDATION_ERROR", "customInstruction is required", status.HTTP_400_BAD_REQUEST)
        if not isinstance(context, dict):
            return error_response("VALIDATION_ERROR", "context must be an object", status.HTTP_400_BAD_REQUEST)

        action_instruction_map = {
            "improve": "Mejora claridad y fluidez manteniendo el significado original.",
            "shorten": "Acorta el texto manteniendo las ideas clave.",
            "expand": "Expande el texto con mayor detalle y precision.",
            "proofread": "Corrige ortografia y gramatica, manteniendo el estilo.",
            "translate": "Traduce el texto al idioma objetivo del documento.",
            "custom": custom_instruction,
        }
        action_instruction = action_instruction_map[action]

        section_title = (context.get("sectionTitle") or "").strip()
        before = _clip(str(context.get("before") or ""), 300)
        after = _clip(str(context.get("after") or ""), 300)
        document_name = (context.get("documentName") or "").strip()
        paper_size = (context.get("paperSize") or "").strip()
        prompt = "\n".join(
            [
                "Eres un asistente de redaccion para edicion de texto seleccionado.",
                "Devuelve SOLO el texto final para reemplazar la seleccion, sin explicaciones ni encabezados.",
                f"Accion: {action}",
                f"Instruccion: {action_instruction}",
                f"Documento: {document_name or 'N/A'}",
                f"Seccion: {section_title or 'N/A'}",
                f"BlockIndex: {block_index}",
                f"SectionId: {section_id or 'N/A'}",
                f"Papel: {paper_size or 'N/A'}",
                f"Contexto antes: {before}",
                f"Texto seleccionado: {selected_text}",
                f"Contexto despues: {after}",
            ]
        )

        message = AIMessage.objects.create(
            project=project,
            role=AIMessage.ROLE_USER,
            prompt=prompt,
            scope_mode=AIMessage.SCOPE_SELECTION,
            selected_text=selected_text,
            status=AIMessage.STATUS_QUEUED,
        )
        run_ai_message(message.id)
        message = AIMessage.objects.get(id=message.id)
        replacement = (message.response or "").strip()
        if not replacement:
            return error_response("AI_PROVIDER_ERROR", "No replacement text generated", status.HTTP_502_BAD_GATEWAY)

        return Response(
            {
                "replacementText": replacement,
                "message": _serialize_message(message),
            },
            status=status.HTTP_200_OK,
        )


class FormatsView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(operation_id="formats_list")
    def get(self, request):
        from .document_formats import FORMATS
        items = [
            {
                "id": spec["id"],
                "label": spec["label"],
                "body": spec.get("body", {}),
                "headings": spec.get("headings", []),
                "citations": spec.get("citations", {}),
                "page": spec.get("page", {}),
            }
            for spec in FORMATS.values()
        ]
        return Response({"items": items}, status=status.HTTP_200_OK)
