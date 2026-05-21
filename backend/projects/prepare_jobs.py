import json
import re
import threading
import time

from django.db import close_old_connections, transaction
from django.utils import timezone

from backend.ai_config import get_ai_config

from .ai_provider import (
    AIProviderError,
    AIProviderStreamChunk,
    chat_completion_reasoning_with_tools,
    reasoning_completion_stream,
)
from .document_blocks import section_payload_to_body
from .document_template_styles import ai_style_hints_for_section
from .models import PrepareJob, Project, ProjectSection

SET_DOCUMENT_SECTIONS_TOOL: dict = {
    "type": "function",
    "function": {
        "name": "set_document_sections",
        "description": (
            "OBLIGATORIO cuando el borrador esté listo: guarda el contenido de cada apartado. "
            "Usa `content_blocks` (formato estructurado, NO markdown libre en el chat). "
            "No repitas el título del apartado; la plantilla ya lo muestra."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "sections": {
                    "type": "array",
                    "description": "Un elemento por cada sección de la plantilla, mismo orden (índice 0 = primera).",
                    "items": {
                        "type": "object",
                        "properties": {
                            "section_index": {
                                "type": "integer",
                                "minimum": 0,
                                "description": "Índice base 0 según la lista ordenada de la plantilla.",
                            },
                            "content_blocks": {
                                "type": "array",
                                "description": "Bloques de contenido en orden de lectura.",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "type": {
                                            "type": "string",
                                            "enum": [
                                                "paragraph",
                                                "styled_paragraph",
                                                "heading",
                                                "bullet_list",
                                                "numbered_list",
                                                "blockquote",
                                            ],
                                        },
                                        "text": {"type": "string"},
                                        "level": {
                                            "type": "integer",
                                            "minimum": 1,
                                            "maximum": 6,
                                            "description": "Solo para heading (2-4 típico en cuerpo).",
                                        },
                                        "items": {
                                            "type": "array",
                                            "items": {"type": "string"},
                                            "description": "Viñetas o lista numerada.",
                                        },
                                    },
                                    "required": ["type"],
                                },
                            },
                            "body_markdown": {
                                "type": "string",
                                "description": "Legacy: solo si no usas content_blocks.",
                            },
                        },
                        "required": ["section_index"],
                    },
                }
            },
            "required": ["sections"],
        },
    },
}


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


def _system_prompt_for_prepare_tools() -> str:
    return (
        "Eres un redactor académico/profesional en español.\n"
        "Cuando tengas el borrador listo, DEBES llamar una vez a `set_document_sections` con `sections` "
        "(section_index 0, 1, 2… alineado a la plantilla).\n"
        "En cada sección usa `content_blocks`: array de objetos con `type` "
        "(paragraph | styled_paragraph | heading | bullet_list | numbered_list | blockquote), `text` y opcionalmente `level` o `items`.\n"
        "En secciones con instrucciones de estilo (p. ej. PORTADA de tesis), respeta formato y mayúsculas indicados.\n"
        "NO devuelvas el documento como markdown en el mensaje de chat; solo en la herramienta.\n"
        "No inventes datos citables. No dupliques el título del apartado en los bloques."
    )


def _system_prompt_for_prepare_stream_fallback() -> str:
    return (
        "Eres un asistente que ayuda a preparar un proyecto de redacción.\n"
        "Devuelve un borrador inicial en markdown: un encabezado `##` por cada sección de la plantilla, "
        "en el mismo orden, con el mismo texto de título que se te indicó, seguido del cuerpo de ese apartado."
    )


def _user_prompt_for_prepare(project: Project) -> str:
    """Prompt legado para fallback por streaming (markdown con ## por sección)."""
    req = getattr(project, "requirements", None)
    attachments = []
    if req is not None:
        attachments = list(req.attachments.all())

    section_titles = [
        section.title for section in project.sections.order_by("position", "id").all()
    ]
    parts = [
        f"Proyecto: {project.name}",
        f"Template: {project.template}",
        "Genera el documento completo en markdown. Para cada sección usa exactamente una línea:",
        "`## <título de sección>` (mismo título que abajo), luego el cuerpo en markdown.",
        "Orden obligatorio de secciones:",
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


def _user_prompt_for_prepare_tools(project: Project, ordered_sections: list[ProjectSection]) -> str:
    """Instrucciones para tool calling: índices explícitos alineados con la plantilla."""
    base = _user_prompt_for_prepare(project)
    idx_lines = ["", "Índices para `set_document_sections` (section_index → título exacto):"]
    for i, s in enumerate(ordered_sections):
        idx_lines.append(f"  {i}: {s.title}")
        hint = ai_style_hints_for_section(project.template, s.title)
        if hint:
            idx_lines.append(f"      [estilo] {hint}")
        if s.title.strip().upper() == "PORTADA" and (s.body or "").strip():
            idx_lines.append(
                "      [IMPORTANTE] PORTADA ya está definida por el usuario: "
                "no cambies su texto; en `set_document_sections` usa `content_blocks` "
                "que reproduzcan exactamente el contenido actual o deja esa sección sin bloques nuevos."
            )
    return base + "\n".join(idx_lines)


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


def split_markdown_draft_into_section_bodies(draft: str, sections: list[ProjectSection]) -> list[str]:
    """
    Parte un markdown con encabezados ## en cuerpos paralelos a `sections` (mismo orden).
    Si no hay ##, todo el texto va al primer apartado (compat. respuestas sin estructura).
    Si hay más bloques ## que secciones, el excedente se concatena al último apartado.
    """
    raw = draft if isinstance(draft, str) else ""
    t = raw.strip()
    n = len(sections)
    if n == 0:
        return []
    if not t:
        return [""] * n

    pat = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)
    matches = list(pat.finditer(t))
    if not matches:
        bodies = [""] * n
        bodies[0] = raw
        return bodies

    segment_bodies: list[str] = []
    for i, m in enumerate(matches):
        start_body = m.end()
        end_body = matches[i + 1].start() if i + 1 < len(matches) else len(t)
        segment_bodies.append(t[start_body:end_body].strip())

    preamble = t[: matches[0].start()].strip()
    bodies: list[str] = [""] * n

    if preamble:
        bodies[0] = preamble

    for i in range(n):
        if i >= len(segment_bodies):
            break
        chunk = segment_bodies[i]
        if bodies[i]:
            bodies[i] = (bodies[i] + "\n\n" + chunk).strip() if chunk else bodies[i]
        else:
            bodies[i] = chunk

    if len(segment_bodies) > n:
        extra = "\n\n".join(segment_bodies[n:])
        bodies[n - 1] = (bodies[n - 1] + "\n\n" + extra).strip() if bodies[n - 1] else extra

    return bodies


def _apply_draft_to_project(project: Project, draft: str):
    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    if not sections:
        return
    bodies = split_markdown_draft_into_section_bodies(draft, sections)
    for s, body in zip(sections, bodies):
        s.body = body
    ProjectSection.objects.bulk_update(sections, ["body"])
    project = Project.objects.get(pk=project.pk)
    project.content = "\n\n".join(s.body for s in sections if s.body)
    project.status = Project.STATUS_READY
    project.editor_document_pm = {}
    project.save(update_fields=["content", "status", "editor_document_pm", "updated_at"])


def _apply_set_document_tool_message(project: Project, message: dict) -> bool:
    """
    Aplica `set_document_sections` desde `choices[0].message` (tool_calls OpenAI-compatible).
    Devuelve True si se persistió al menos un cuerpo de sección.
    """
    raw_calls = message.get("tool_calls")
    if not isinstance(raw_calls, list) or not raw_calls:
        return False

    rows = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    if not rows:
        return False

    touched = False
    for tc in raw_calls:
        if not isinstance(tc, dict):
            continue
        fn = tc.get("function")
        if not isinstance(fn, dict) or fn.get("name") != "set_document_sections":
            continue
        args_raw = fn.get("arguments")
        if not isinstance(args_raw, str):
            continue
        try:
            args = json.loads(args_raw)
        except json.JSONDecodeError:
            continue
        arr = args.get("sections")
        if not isinstance(arr, list):
            continue
        for item in arr:
            if not isinstance(item, dict):
                continue
            idx = item.get("section_index")
            body = section_payload_to_body(item)
            if not body:
                continue
            try:
                ii = int(idx)
            except (TypeError, ValueError):
                continue
            if 0 <= ii < len(rows):
                rows[ii].body = body
                touched = True

    if not touched:
        return False

    ProjectSection.objects.bulk_update(rows, ["body"])
    project.content = "\n\n".join(s.body for s in rows if s.body)
    project.status = Project.STATUS_READY
    project.editor_document_pm = {}
    project.save(update_fields=["content", "status", "editor_document_pm", "updated_at"])
    return True


def _run_streaming_prepare_fallback(*, job_id, project: Project, cfg, reasoning_effort: str) -> str:
    """Genera texto vía stream (sin tools) y devuelve el borrador limpio."""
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
        message="Generando borrador (modo texto)",
    )

    for chunk in reasoning_completion_stream(
        system=_system_prompt_for_prepare_stream_fallback(),
        user=_user_prompt_for_prepare(project),
        model=cfg.prepare_model_name,
        reasoning_effort=reasoning_effort,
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
        return ""

    if thinking_chunks:
        _set_job_state(
            job_id=job_id,
            reasoning_text="".join(thinking_chunks),
        )

    return _clean_draft("".join(content_chunks))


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
        job = PrepareJob.objects.select_related("project").get(id=job_id)
        project = job.project
        ordered_sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
        if not ordered_sections:
            raise AIProviderError("AI_PROVIDER_ERROR", "Project has no sections")

        _set_job_state(
            job_id=job_id,
            phase=PrepareJob.PHASE_THINKING,
            progress=68,
            message="Generando contenido (tool calling)",
        )

        messages = [
            {"role": "system", "content": _system_prompt_for_prepare_tools()},
            {"role": "user", "content": _user_prompt_for_prepare_tools(project, ordered_sections)},
        ]

        tool_ok = False
        try:
            assistant_msg = chat_completion_reasoning_with_tools(
                messages=messages,
                tools=[SET_DOCUMENT_SECTIONS_TOOL],
                tool_choice={"type": "function", "function": {"name": "set_document_sections"}},
                model=cfg.prepare_model_name,
                reasoning_effort=(job.reasoning_effort or cfg.prepare_reasoning_effort) or None,
            )
            with transaction.atomic():
                proj = Project.objects.select_for_update().get(id=project.id)
                tool_ok = _apply_set_document_tool_message(proj, assistant_msg)
        except AIProviderError:
            tool_ok = False

        if not tool_ok:
            _set_job_state(
                job_id=job_id,
                phase=PrepareJob.PHASE_DRAFT,
                progress=72,
                message="Reintentando en modo texto (streaming)",
            )
            eff = (job.reasoning_effort or cfg.prepare_reasoning_effort or "high").strip()
            draft_text = _run_streaming_prepare_fallback(
                job_id=job_id, project=project, cfg=cfg, reasoning_effort=eff
            )
            if not draft_text:
                if PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists():
                    return
                raise AIProviderError("AI_PROVIDER_ERROR", "AI provider returned empty stream")

            with transaction.atomic():
                proj = Project.objects.select_for_update().get(id=project.id)
                _apply_draft_to_project(proj, draft_text)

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
