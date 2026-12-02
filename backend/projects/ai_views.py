import json
import re
import time
from datetime import UTC, datetime

from django.core.exceptions import ValidationError as DjangoValidationError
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
    UserDocumentTemplate,
)
from .prepare_jobs import enqueue_prepare_job
from .ai_provider import (
    AIProviderError,
    AIProviderStreamChunk,

    chat_completion_streamed,
    chat_completion_stream,
    fim_completion_stream,
)
from .cover_page import (
    COVER_FIELD_IDS,
    build_cover_suggest_prompt,
    cover_suggestion_args,
    cover_section_title_for_template,
    merge_cover_from_ai,
    parse_cover_suggest_json,
    render_cover_body,
    resolve_cover_layout_id,
)
from .rate_limit import check_rate_limit
from .requirements_ai import (
    ALLOWED_ATTACHMENT_MIMES,
    BRIEF_FIELDS,
    build_brief_prompt,
    clip_sources,
    parse_brief_json,
    resolve_attachment_mime,
)
from .template_refs import parse_user_template_uuid
from .reference_material import build_reference_block, get_attachment_text, read_attachment_text
from .ai_context import get_project_ai_context
from .section_compose import mark_stale_job_if_needed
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

    # hasRecord: a brief still incomplete may already hold attachments (uploading creates the row).
    return {"hasRequirements": len(missing) == 0, "missingFields": missing, "hasRecord": req is not None}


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
    if job.current_section_index is not None:
        data["currentSectionIndex"] = job.current_section_index
    if job.section_progress:
        data["sectionProgress"] = job.section_progress
    return data


def _synthetic_cancelled_job(*, project_id, error_code: str, message: str) -> dict:
    """Synthetic cancelled job for polling when the project or job no longer exists.
    Lets polling clients stop setInterval without breaking the contract (no status==404)."""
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
    """Plain text (possibly empty) extracted from the stored file, without raising."""
    return read_attachment_text(attachment)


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

        mime = resolve_attachment_mime(getattr(uploaded, "name", ""), getattr(uploaded, "content_type", ""))
        if mime not in ALLOWED_ATTACHMENT_MIMES:
            return error_response("UNSUPPORTED_MEDIA", "Unsupported media type", status.HTTP_415_UNSUPPORTED_MEDIA_TYPE)

        attachment = RequirementAttachment.objects.create(
            requirements=req,
            file=uploaded,
            filename=getattr(uploaded, "name", "file"),
            mime_type=mime,
            size_bytes=int(getattr(uploaded, "size", 0)),
        )
        # Extract once now so every later prompt reuses the cached text.
        get_attachment_text(attachment)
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
                "This template has no configurable cover page.",
                status.HTTP_400_BAD_REQUEST,
            )
        layout_id = resolve_cover_layout_id(project.template, cover_section)
        if not layout_id:
            return error_response(
                "VALIDATION_ERROR",
                "This template has no configurable cover page.",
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
        current = dict(project.thesis_cover) if isinstance(project.thesis_cover, dict) else {}
        # Unsaved values typed in the form win over the stored cover and are never overwritten.
        typed = (request.data or {}).get("fields") if isinstance(request.data, dict) else None
        stored_conf = current.get("confidence") if isinstance(current.get("confidence"), dict) else {}
        # Locked = typed by the user now, or confirmed by them before (confidence 1.0).
        locked = {k for k, c in stored_conf.items() if isinstance(c, (int, float)) and c >= 1.0}
        if isinstance(typed, dict):
            for key, value in typed.items():
                if key in COVER_FIELD_IDS and isinstance(value, str):
                    current[key] = value.strip()
                    locked.add(key)
        reference_text = build_reference_block(
            project,
            "portada título autor estudiante asesor director tutor universidad facultad escuela "
            "programa carrera ciudad año " + (project.name or ""),
            8000,
        )

        system, user_msg = build_cover_suggest_prompt(
            layout_id=layout_id,
            project_name=project.name or "",
            template_id=project.template,
            requirements_text=requirements_text,
            user_name=user_name,
            user_org=user_org,
            # Only the user's own values are shown as fixed; the AI proposes everything else.
            current_cover={k: current[k] for k in locked if k in COVER_FIELD_IDS and str(current.get(k) or "").strip()},
            reference_text=reference_text,
            current_year=timezone.now().year,
        )

        cfg = get_ai_config()
        ok = check_rate_limit(key=f"{request.user.id}:cover-suggest", limit_per_minute=cfg.rate_limit_per_min)
        if not ok:
            return error_response("RATE_LIMITED", "Rate limit exceeded", status.HTTP_429_TOO_MANY_REQUESTS)

        try:
            result = chat_completion_streamed(system=system, user=user_msg)
            raw = (result.text or "").strip()
        except AIProviderError as exc:
            return error_response(exc.code, str(exc), status.HTTP_503_SERVICE_UNAVAILABLE)

        parsed = parse_cover_suggest_json(raw)
        if not parsed:
            return error_response(
                "AI_PARSE_ERROR",
                "Could not parse the cover page suggestion.",
                status.HTTP_502_BAD_GATEWAY,
            )

        args = cover_suggestion_args(
            parsed,
            current,
            layout_id=layout_id,
            defaults={"year": str(timezone.now().year), "author1": user_name.upper(), "title": (project.name or "").upper()},
            locked=locked,
        )
        # Fields the AI may rewrite must not be treated as user-confirmed by the merge.
        for field in args:
            if field != "confidence" and field not in locked:
                current.setdefault("confidence", {})
                if isinstance(current["confidence"], dict):
                    current["confidence"].pop(field, None)
        merged, _changed = merge_cover_from_ai(current, args, layout_id=layout_id)
        body = render_cover_body(merged)

        from .models import Project, ProjectSection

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


_TEMPLATE_LABELS = {
    "blank": "Documento libre",
    "report": "Informe",
    "proposal": "Propuesta",
    "wiki": "Wiki / documentación",
    "thesis": "Tesis académica",
    "memo": "Memorando",
    "carta": "Carta",
}


def _template_context(user, template_id: str) -> tuple[str, str, list[str]]:
    """(label, guide, section titles) for the project template, including user templates."""
    ut_uuid = parse_user_template_uuid(template_id or "")
    if ut_uuid is not None:
        ut = UserDocumentTemplate.objects.filter(id=ut_uuid, owner=user).first()
        if ut:
            titles = [
                (row.get("title") or "").strip()
                for row in (ut.sections or [])
                if isinstance(row, dict) and (row.get("title") or "").strip()
            ]
            return f"Plantilla propia «{ut.name}»", (ut.structure_hint or "").strip(), titles
        return "Plantilla propia", "", []
    return _TEMPLATE_LABELS.get(template_id, "Documento"), "", []


class ProjectRequirementsAISuggestView(APIView):
    """Propose brief fields with AI from the description, current fields and attachments."""

    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_requirements_ai_suggest_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        payload = request.data if isinstance(request.data, dict) else {}
        raw_current = payload.get("current") if isinstance(payload.get("current"), dict) else {}
        current = {f: str(raw_current.get(f) or "")[:4000] for f in BRIEF_FIELDS}
        description = str(payload.get("description") or "").strip()[:2000]

        raw_fields = payload.get("fields")
        if raw_fields is None:
            fields = [f for f in BRIEF_FIELDS if not current[f].strip()]
        elif isinstance(raw_fields, list) and all(isinstance(f, str) for f in raw_fields):
            fields = [f for f in BRIEF_FIELDS if f in raw_fields]
            if len(fields) != len(set(raw_fields)):
                return error_response("VALIDATION_ERROR", "Unknown field", status.HTTP_400_BAD_REQUEST)
        else:
            return error_response("VALIDATION_ERROR", "fields must be a list", status.HTTP_400_BAD_REQUEST)
        if not fields:
            return Response({"suggestions": {}, "sources": []}, status=status.HTTP_200_OK)

        raw_sections = payload.get("sections")
        sections = (
            [str(t).strip() for t in raw_sections if str(t).strip()][:40] if isinstance(raw_sections, list) else []
        )

        attachments_qs = RequirementAttachment.objects.filter(requirements__project=project)
        attachment_ids = payload.get("attachmentIds")
        if attachment_ids is not None:
            if not isinstance(attachment_ids, list):
                return error_response("VALIDATION_ERROR", "attachmentIds must be a list", status.HTTP_400_BAD_REQUEST)
            try:
                attachments_qs = attachments_qs.filter(id__in=attachment_ids)
            except (ValueError, DjangoValidationError):
                return error_response("VALIDATION_ERROR", "Invalid attachment id", status.HTTP_400_BAD_REQUEST)
        attachments = list(attachments_qs.order_by("uploaded_at")[:10])

        extracted = [(a, get_attachment_text(a)) for a in attachments]
        sources = clip_sources([(a.filename, text) for a, text in extracted])

        cfg = get_ai_config()
        if not check_rate_limit(key=f"{request.user.id}:requirements-ai", limit_per_minute=cfg.rate_limit_per_min):
            return error_response("RATE_LIMITED", "Rate limit exceeded", status.HTTP_429_TOO_MANY_REQUESTS)

        label, guide, template_sections = _template_context(request.user, project.template)
        system, user_msg = build_brief_prompt(
            project_name=project.name or "",
            template_label=label,
            template_guide=guide,
            sections=sections or template_sections,
            description=description,
            current=current,
            fields=fields,
            sources=sources,
        )
        try:
            result = chat_completion_streamed(system=system, user=user_msg)
        except AIProviderError as exc:
            return error_response(exc.code, str(exc), status.HTTP_503_SERVICE_UNAVAILABLE)

        suggestions = parse_brief_json(result.text or "", fields)
        if suggestions is None:
            return error_response("AI_PARSE_ERROR", "Could not parse the AI suggestion.", status.HTTP_502_BAD_GATEWAY)

        return Response(
            {
                "suggestions": suggestions,
                "sources": [
                    {"attachmentId": str(a.id), "filename": a.filename, "readable": bool(text.strip())}
                    for a, text in extracted
                ],
            },
            status=status.HTTP_200_OK,
        )


def _parse_prepare_options(payload: dict) -> dict:
    """Validate ``options.plannedSections`` = [{title, minParagraphs}] sent by the client."""
    raw = payload.get("options")
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise ValueError("options must be an object")
    planned_raw = raw.get("plannedSections") or []
    if not isinstance(planned_raw, list):
        raise ValueError("options.plannedSections must be a list")
    planned = []
    for row in planned_raw[:80]:
        if not isinstance(row, dict):
            continue
        title = str(row.get("title") or "").strip()[:200]
        try:
            min_p = max(1, min(12, int(row.get("minParagraphs") or 3)))
        except (TypeError, ValueError):
            min_p = 3
        if title:
            planned.append({"title": title, "minParagraphs": min_p})
    return {"plannedSections": planned}


class ProjectAIContextView(APIView):
    """The project's AI context markdown (template guide + brief + structure + files)."""

    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_ai_context_get")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)
        markdown = get_project_ai_context(project)
        return Response({"markdown": markdown, "hash": project.ai_context_hash}, status=status.HTTP_200_OK)


class ProjectPrepareView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_prepare_post")
    def post(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            return error_response("NOT_FOUND", "Project not found", status.HTTP_404_NOT_FOUND)

        req = ProjectRequirements.objects.filter(project=project).first()
        if req is None:
            # The brief step saves the requirements row (even with optional fields empty).
            return error_response(
                "REQUIREMENTS_REQUIRED",
                "Complete requirements before starting AI prepare.",
                status.HTTP_400_BAD_REQUEST,
                details=_requirements_status(req),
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

        try:
            options = _parse_prepare_options(payload)
        except ValueError as e:
            return error_response("VALIDATION_ERROR", str(e), status.HTTP_400_BAD_REQUEST)

        existing = (
            PrepareJob.objects.filter(project=project, status__in=[PrepareJob.STATUS_QUEUED, PrepareJob.STATUS_RUNNING])
            .order_by("-updated_at")
            .first()
        )
        if existing:
            existing = mark_stale_job_if_needed(existing)
        if existing and existing.status in (PrepareJob.STATUS_QUEUED, PrepareJob.STATUS_RUNNING):
            # Idempotent: reopening /preparing (or another tab) attaches to the running worker.
            return Response({"job": _serialize_job(existing)}, status=status.HTTP_202_ACCEPTED)

        job = PrepareJob.objects.create(
            project=project,
            status=PrepareJob.STATUS_QUEUED,
            phase=PrepareJob.PHASE_RECEIVE,
            progress=0,
            message="En cola…",
            reasoning_effort=reasoning_effort or "",
            options=options,
        )
        enqueue_prepare_job(job.id)
        return Response({"job": _serialize_job(job)}, status=status.HTTP_202_ACCEPTED)


class ProjectPrepareStatusView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(operation_id="projects_prepare_status_get")
    def get(self, request, id):
        project = get_project_for_user(user=request.user, project_id=id)
        if not project:
            # Instead of 404, return a synthetic cancelled job.
            # If a client with the prepare page open polls after the project was
            # deleted, 404 can trap old frontends in infinite retries. Returning
            # cancelled lets the client clear setInterval without a manual reload.
            return Response(
                {
                    "job": _synthetic_cancelled_job(
                        project_id=id,
                        error_code="NOT_FOUND",
                        message="El proyecto ya no existe o no tienes acceso.",
                    )
                },
                status=status.HTTP_200_OK,
            )

        job = PrepareJob.objects.filter(project=project).order_by("-updated_at").first()
        if job:
            job = mark_stale_job_if_needed(job)
        if not job:
            # Same reasoning: no active job → cancelled so the client stops polling;
            # POST /prepare to start a new one.
            return Response(
                {
                    "job": _synthetic_cancelled_job(
                        project_id=project.id,
                        error_code="PROCESSING_NOT_FOUND",
                        message="Este proyecto todavía no tiene una generación en curso.",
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
            message="Cancelled by user",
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
        job = mark_stale_job_if_needed(job)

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
                refreshed = mark_stale_job_if_needed(refreshed)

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
    if job.section_progress:
        payload["sectionProgress"] = job.section_progress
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
                    yield from stream_handler(project, message, request)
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
        "Rewrite for clarity, flow, and precision. Keep the same language, "
        "meaning, and tone consistent with context. Do not change length substantially."
    ),
    "shorten": (
        "Shorten noticeably: cut redundancy, filler, examples and secondary details. "
        "Keep the key ideas and the same language."
    ),
    "expand": (
        "Expand with more detail and precision. Add context, examples, or nuance "
        "that enrich the ideas. Keep the same language and register."
    ),
    "proofread": (
        "Fix spelling, grammar, and punctuation WITHOUT changing style, ideas, or tone. "
        "Do not rewrite—only clean errors."
    ),
    "translate": (
        "Translate to the target language indicated in context. If none is given, "
        "translate to English. Preserve meaning, register, and structure. No commentary."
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
    """Visible text only; excludes provider reasoning/thinking (DeepSeek, etc.)."""
    if chunk.kind == "thinking":
        return ""
    return chunk.delta if isinstance(chunk.delta, str) else ""


def _sanitize_inline_edit_response(text: str, selected_text: str) -> str:
    """Strip meta-reasoning some models return instead of the replacement text."""
    cleaned = text.strip()
    if cleaned.startswith("```") and cleaned.endswith("```"):
        cleaned = re.sub(r"^```\w*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```$", "", cleaned).strip()

    # Cut everything before prompt-echo delimiters.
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
    """Minimal prompt → fewer tokens and less instruction echo in output."""
    target_lang = (context.get("targetLanguage") or "").strip()
    if action == "translate" and target_lang:
        return f"{instruction} (language: {target_lang})\n\n{selected_text}"
    if action == "shorten":
        return f"{instruction} {_shorten_length_target(selected_text)}\n\n{selected_text}"
    return f"{instruction}\n\n{selected_text}"


def _shorten_length_target(selected_text: str) -> str:
    """Explicit word cap (about half): with only «shorten» models trim a few words and stop."""
    words = len(selected_text.split())
    target = max(3, round(words * 0.5))
    return f"The original has {words} words: reply with at most {target} words."


class ProjectAIInlineEditView(APIView):
    """Optimized endpoint for fast selection edits.

    Unlike `ProjectAIDocumentSelectionView`:
    - Does not persist any `AIMessage` (zero DB writes → lower latency).
    - Returns streaming SSE: the frontend paints the replacement as the AI generates it.
    - Uses `chat_completion_stream` (no reasoning) by default: time-to-first-token ~1–2 s.
    - Short, action-specific prompts (improve/shorten/expand/proofread/translate/custom).
    - Trims `context.before`/`after` to 240 chars to avoid irrelevant tokens.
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
        # mode: 'insert' → FIM (Fill In the Middle, ~30–50% faster time-to-first-token);
        # 'replace' → chat completion (needs instruction-following).
        # Default 'replace' for backward-compat with the original signature.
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
            "Document editor. Reply ONLY with text that replaces the selection. "
            "Same language as the fragment. Forbidden: explain, English meta-text, repeat "
            "instructions, wrapping quotes, headings, or tags."
        )
        user_prompt = _build_inline_edit_user_prompt(
            action=action,
            instruction=instruction,
            selected_text=selected_text,
            context=context,
        )

        # ---- FIM prompt for mode='insert' ----
        # For "insert" there is no text to transform: `selectedText` is the current block
        # and the model should continue naturally. FIM works well here because:
        # - No instruction-following needed ("write this")—just continue context.
        # - The provider optimizes TTFT for FIM (code/text completion).
        # Build prefix = before + selectedText, suffix = after; FIM fills the gap.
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
                # Inline comment guides the model without crossing the prefix→suffix boundary.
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
                        # Silent fallback to chat if FIM is unavailable (other provider).
                        # Only fallback when we have NOT emitted deltas yet.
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
                        {"errorCode": "AI_PROVIDER_ERROR", "message": "Empty response from provider."},
                    )
                    return
                yield _sse("completed", {"text": cleaned})
            except AIProviderError as e:
                yield _sse(
                    "failed",
                    {"errorCode": e.code, "message": "AI provider error during stream."},
                )
            except Exception:
                yield _sse(
                    "failed",
                    {"errorCode": "AI_PROVIDER_ERROR", "message": "Unexpected error during stream."},
                )

        resp = StreamingHttpResponse(stream(), content_type="text/event-stream")
        resp["Cache-Control"] = "no-cache"
        # X-Accel-Buffering=no: standard to disable buffering on nginx/Railway/Cloudflare.
        resp["X-Accel-Buffering"] = "no"
        # Content-Encoding identity: prevents middleware from compressing and buffering
        # the full stream before sending.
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
            "improve": "Improve clarity and flow while keeping the original meaning.",
            "shorten": (
                "Shorten the text noticeably while keeping the key ideas. "
                + _shorten_length_target(selected_text)
            ),
            "expand": "Expand the text with more detail and precision.",
            "proofread": "Fix spelling and grammar while keeping the style.",
            "translate": "Translate the text to the document target language.",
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
                "You are a writing assistant for selected-text editing.",
                "Return ONLY the final replacement text, no explanations or headings.",
                f"Action: {action}",
                f"Instruction: {action_instruction}",
                f"Document: {document_name or 'N/A'}",
                f"Section: {section_title or 'N/A'}",
                f"BlockIndex: {block_index}",
                f"SectionId: {section_id or 'N/A'}",
                f"Paper: {paper_size or 'N/A'}",
                f"Context before: {before}",
                f"Selected text: {selected_text}",
                f"Context after: {after}",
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
