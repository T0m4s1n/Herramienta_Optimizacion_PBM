import re
import threading
import time

from django.db import close_old_connections, transaction
from django.utils import timezone

from backend.ai_config import get_ai_config

from .ai_provider import AIProviderError, reasoning_completion_stream
from .models import PrepareJob, Project, ProjectSection


def _set_job_state(
    *,
    job_id,
    status: str | None = None,
    phase: str | None = None,
    progress: int | None = None,
    message: str | None = None,
    error_code: str | None = None,
    reasoning_text: str | None = None,
    started_at=None,
    finished_at=None,
):
    updates: dict = {}
    if status is not None:
        updates["status"] = status
    if phase is not None:
        updates["phase"] = phase
    if progress is not None:
        updates["progress"] = max(0, min(100, int(progress)))
    if message is not None:
        updates["message"] = message
    if error_code is not None:
        updates["error_code"] = error_code
    if reasoning_text is not None:
        updates["reasoning_text"] = reasoning_text
    if started_at is not None:
        updates["started_at"] = started_at
    if finished_at is not None:
        updates["finished_at"] = finished_at
    if updates:
        # auto_now=True solo se dispara en Model.save(); con QuerySet.update() hay que
        # tocar updated_at manualmente para que la vista SSE detecte el cambio y emita
        # el evento de progreso al cliente.
        updates["updated_at"] = timezone.now()
        PrepareJob.objects.filter(id=job_id).update(**updates)


def _system_prompt_for_prepare(project: Project) -> str:
    return (
        "Eres un asistente que ayuda a preparar un proyecto de redacción.\n"
        "Devuelve un borrador inicial en texto plano, claro y estructurado."
    )


def _user_prompt_for_prepare(project: Project) -> str:
    req = getattr(project, "requirements", None)
    attachments = []
    if req is not None:
        attachments = list(req.attachments.all())

    # Meta.ordering = ["position", "id"] ya garantiza el orden de plantilla
    # (PORTADA primero, etc.). Lo hacemos explícito para no depender del default.
    section_titles = [
        section.title for section in project.sections.order_by("position", "id").all()
    ]
    parts = [
        f"Proyecto: {project.name}",
        f"Template: {project.template}",
        "Genera el documento completo en markdown usando encabezados H2 para cada sección exacta en este orden:",
        *[f"- {title}" for title in section_titles],
        "Requisitos:",
        f"- objetivo: {getattr(req, 'objetivo', '')}",
        f"- contexto: {getattr(req, 'contexto', '')}",
        f"- historias: {getattr(req, 'historias', '')}",
        f"- documentos: {getattr(req, 'documentos', '')}",
        f"- ideas: {getattr(req, 'ideas', '')}",
        f"- audiencia: {getattr(req, 'audiencia', '')}",
        f"- tono: {getattr(req, 'tono', '')}",
    ]
    if attachments:
        parts.append("Adjuntos:")
        for a in attachments:
            parts.append(f"- {a.filename} ({a.mime_type}, {a.size_bytes} bytes)")
    return "\n".join(parts).strip()


_THINK_TAG_RE = re.compile(r"<think>.*?</think>", re.DOTALL)
_BRACKET_BLOCK_RE = re.compile(
    r"\[(?:[^\[\]]|\n){40,}\]",
    re.DOTALL,
)


def _clean_draft(raw: str) -> str:
    """Remove embedded thinking/planning text from the model's response."""
    cleaned = _THINK_TAG_RE.sub("", raw)
    cleaned = _BRACKET_BLOCK_RE.sub("", cleaned)

    heading = re.search(r"^#{1,6}\s", cleaned, re.MULTILINE)
    if heading and heading.start() > 0:
        preamble = cleaned[: heading.start()]
        if not re.search(r"[A-ZÁÉÍÓÚa-záéíóú]{10,}", preamble.replace("\n", " ")):
            cleaned = cleaned[heading.start() :]
        else:
            non_bracket = _BRACKET_BLOCK_RE.sub("", preamble).strip()
            if not non_bracket:
                cleaned = cleaned[heading.start() :]

    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _apply_draft_to_project(project: Project, draft: str):
    sections = list(
        ProjectSection.objects.filter(project=project).order_by("position", "id")
    )
    if not sections:
        return
    sections[0].body = draft
    for s in sections[1:]:
        if not s.body:
            s.body = ""
    ProjectSection.objects.bulk_update(sections, ["body"])
    project.content = "\n\n".join([s.body for s in sections if s.body])
    project.status = Project.STATUS_READY
    project.save(update_fields=["content", "status", "updated_at"])


def run_prepare_job(job_id):
    close_old_connections()
    now = timezone.now()
    _set_job_state(job_id=job_id, status=PrepareJob.STATUS_RUNNING, phase=PrepareJob.PHASE_RECEIVE, progress=0, message="Iniciando", started_at=now)
    time.sleep(0.05)

    try:
        job = PrepareJob.objects.select_related("project").get(id=job_id)
    except PrepareJob.DoesNotExist:
        return

    if job.status == PrepareJob.STATUS_CANCELLED:
        return

    try:
        _set_job_state(job_id=job_id, phase=PrepareJob.PHASE_DOCS, progress=35, message="Leyendo anexos")
        time.sleep(0.05)

        if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
            return

        _set_job_state(job_id=job_id, phase=PrepareJob.PHASE_SECTIONS, progress=60, message="Definiendo estructura")
        time.sleep(0.05)

        j = PrepareJob.objects.filter(id=job_id).first()
        if j is None or j.status == PrepareJob.STATUS_CANCELLED:
            return

        cfg = get_ai_config()

        content_chunks: list[str] = []
        thinking_chunks: list[str] = []
        last_progress_bump = time.monotonic()
        last_cancel_check = time.monotonic()
        cancelled = False
        in_thinking = True
        inline_bracket_buf = ""
        inside_bracket = False

        _set_job_state(
            job_id=job_id,
            phase=PrepareJob.PHASE_THINKING,
            progress=65,
            message="El modelo está razonando...",
        )

        for chunk in reasoning_completion_stream(
            system=_system_prompt_for_prepare(job.project),
            user=_user_prompt_for_prepare(job.project),
            model=cfg.prepare_model_name,
            reasoning_effort=(job.reasoning_effort or cfg.prepare_reasoning_effort),
        ):
            if chunk.kind == "thinking" and chunk.delta:
                thinking_chunks.append(chunk.delta)
            elif chunk.kind == "content" and chunk.delta:
                if in_thinking:
                    in_thinking = False
                    _set_job_state(
                        job_id=job_id,
                        phase=PrepareJob.PHASE_DRAFT,
                        progress=80,
                        message="Generando borrador",
                        reasoning_text="".join(thinking_chunks),
                    )
                content_chunks.append(chunk.delta)

                for ch in chunk.delta:
                    if ch == "[":
                        inside_bracket = True
                        inline_bracket_buf = ""
                    elif ch == "]" and inside_bracket:
                        inside_bracket = False
                        if len(inline_bracket_buf) >= 40:
                            thinking_chunks.append(inline_bracket_buf)
                        inline_bracket_buf = ""
                    elif inside_bracket:
                        inline_bracket_buf += ch

            now_mono = time.monotonic()
            if now_mono - last_cancel_check >= 2.0:
                last_cancel_check = now_mono
                if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
                    cancelled = True
                    break

            if now_mono - last_progress_bump >= 1.0:
                last_progress_bump = now_mono
                if in_thinking:
                    full_thinking = "".join(thinking_chunks)
                    progress = min(79, 65 + len(full_thinking) // 500)
                    _set_job_state(
                        job_id=job_id,
                        progress=progress,
                        message="Razonando...",
                        reasoning_text=full_thinking,
                    )
                else:
                    full_thinking = "".join(thinking_chunks)
                    progress = min(95, 80 + len("".join(content_chunks)) // 400)
                    _set_job_state(
                        job_id=job_id,
                        progress=progress,
                        message="Generando borrador (streaming)",
                        reasoning_text=full_thinking if full_thinking else None,
                    )

        if cancelled:
            return

        j = PrepareJob.objects.filter(id=job_id).first()
        if j is None or j.status == PrepareJob.STATUS_CANCELLED:
            return

        if thinking_chunks:
            _set_job_state(
                job_id=job_id,
                reasoning_text="".join(thinking_chunks),
            )

        draft_text = _clean_draft("".join(content_chunks))
        if not draft_text:
            raise AIProviderError("AI_PROVIDER_ERROR", "AI provider returned empty stream")

        with transaction.atomic():
            project = Project.objects.select_for_update().get(id=job.project_id)
            _apply_draft_to_project(project, draft_text)

        finished = timezone.now()
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_DONE, phase=PrepareJob.PHASE_DRAFT, progress=100, message="Listo para editar", finished_at=finished, error_code=None)
    except AIProviderError as e:
        finished = timezone.now()
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_FAILED, progress=80, message="Error en procesamiento", finished_at=finished, error_code=e.code)
    except Exception:
        finished = timezone.now()
        _set_job_state(job_id=job_id, status=PrepareJob.STATUS_FAILED, progress=80, message="Error en procesamiento", finished_at=finished, error_code="PROCESSING_FAILED")


def enqueue_prepare_job(job_id):
    t = threading.Thread(target=run_prepare_job, args=(job_id,), daemon=True)
    t.start()
