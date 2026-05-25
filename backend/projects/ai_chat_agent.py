"""
Orchestrator for the editor AI chat agent.

Uses chat_completion_reasoning_with_tools (blocking, per-iteration) and emits SSE events.
New SSE events: tool_call_started, tool_call_result (additive — old clients ignore them).
"""

import json
import uuid as _uuid

from django.utils import timezone

from backend.ai_config import get_ai_config

from .ai_provider import AIProviderError, chat_completion_reasoning_with_tools
from .chat_tools import CHAT_TOOLS, dispatch_chat_tool, tool_args_preview
from .document_formats import FORMATS
from .models import AIMessage, ProjectSection


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


def _agent_system_prompt(project) -> str:
    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    section_lines = [
        f"  {i + 1}. {s.title} ({len((s.body or '').split())} palabras)"
        for i, s in enumerate(sections)
    ]
    sections_block = ("\nSecciones del documento:\n" + "\n".join(section_lines)) if section_lines else ""

    format_id = project.document_format or "apa7"
    format_label = FORMATS.get(format_id, {}).get("label", format_id)

    return (
        f"Eres Wordy, un agente de redacción para documentos académicos.\n"
        f"Proyecto actual: {project.name}\n"
        f"Formato académico activo: {format_label}"
        f"{sections_block}\n\n"
        "REGLAS:\n"
        "- Cuando el usuario pida aplicar formato, cambiar tipografía, reescribir secciones, "
        "agregar citas u otras acciones concretas, USA LAS HERRAMIENTAS. Las herramientas preparan "
        "una PROPUESTA (projectPatch); el documento NO cambia hasta que el usuario pulse "
        "«Aplicar cambios» en el chat.\n"
        "- Tras ejecutar herramientas, resume qué cambios quedaron pendientes de aprobación.\n"
        "- NO digas que ya aplicaste cambios al documento si solo preparaste la propuesta.\n"
        "- Si la solicitud es conceptual (explicación, pregunta), responde sin llamar herramientas.\n"
        "- Para ilustrar el documento usa `find_web_image` (fotos CC en Wikimedia) o `create_diagram` "
        "(Mermaid → SVG). SIEMPRE pasa `section_id` (UUID de get_document_outline) o `section_title` exacto.\n"
        "- Tras `find_web_image` exitoso, en `rewrite_section` incluye la figura como "
        "![descripción](url) con la URL exacta devuelta por la herramienta.\n"
        "- Orden recomendado: 1) find_web_image con section_id, 2) rewrite_section en el mismo apartado.\n"
        "- Responde siempre en español."
    )


def run_agent_chat_stream(project, message):
    """
    Generator that yields SSE strings for the agent chat stream.

    Events emitted:
      message_started      — once at the beginning
      message_delta        — each text chunk from the LLM
      tool_call_started    — before each tool execution
      tool_call_result     — after each tool execution (with projectPatch)
      message_completed    — on success (includes appliedActions)
      message_failed       — on unrecoverable error
    """
    message_id = str(message.id)
    yield _sse("message_started", {"messageId": message_id})

    AIMessage.objects.filter(id=message.id).update(
        status=AIMessage.STATUS_RUNNING,
        updated_at=timezone.now(),
    )

    cfg = get_ai_config()
    system_prompt = _agent_system_prompt(project)
    messages: list[dict] = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": message.prompt},
    ]

    full_response = ""
    applied_actions: list[dict] = []
    MAX_ITERATIONS = 6

    for _iteration in range(MAX_ITERATIONS):
        try:
            assistant_msg = chat_completion_reasoning_with_tools(
                messages=messages,
                tools=CHAT_TOOLS,
                tool_choice="auto",
                model=cfg.model_name,
                reasoning_effort=None,
                use_thinking=False,
            )
        except AIProviderError as exc:
            AIMessage.objects.filter(id=message.id).update(
                status=AIMessage.STATUS_FAILED,
                error_code=exc.code,
                updated_at=timezone.now(),
            )
            yield _sse("message_failed", {"messageId": message_id, "errorCode": exc.code})
            return
        except Exception:
            AIMessage.objects.filter(id=message.id).update(
                status=AIMessage.STATUS_FAILED,
                error_code="AI_PROVIDER_ERROR",
                updated_at=timezone.now(),
            )
            yield _sse("message_failed", {"messageId": message_id, "errorCode": "AI_PROVIDER_ERROR"})
            return

        messages.append({"role": "assistant", **assistant_msg})

        # Stream text content in small chunks for responsiveness
        content = (assistant_msg.get("content") or "").strip()
        if content:
            chunk_size = 60
            for i in range(0, len(content), chunk_size):
                chunk = content[i : i + chunk_size]
                full_response += chunk
                yield _sse(
                    "message_delta",
                    {"messageId": message_id, "delta": chunk, "response": full_response},
                )

        tool_calls = assistant_msg.get("tool_calls") or []
        if not tool_calls:
            break

        for idx, tc in enumerate(tool_calls):
            tc_id = tc.get("id") or f"tc_{_iteration}_{idx}_{_uuid.uuid4().hex[:8]}"
            fn = tc.get("function") or {}
            fn_name = (fn.get("name") or "").strip()
            fn_args_raw = fn.get("arguments") or "{}"

            try:
                fn_args = json.loads(fn_args_raw)
                if not isinstance(fn_args, dict):
                    fn_args = {}
            except (json.JSONDecodeError, ValueError):
                fn_args = {}

            args_preview = tool_args_preview(fn_name, fn_args)

            yield _sse(
                "tool_call_started",
                {
                    "messageId": message_id,
                    "toolCallId": tc_id,
                    "name": fn_name,
                    "argsPreview": args_preview,
                },
            )

            result_text, label, project_patch = dispatch_chat_tool(project, fn_name, fn_args)
            applied_actions.append({"name": fn_name, "label": label})

            yield _sse(
                "tool_call_result",
                {
                    "messageId": message_id,
                    "toolCallId": tc_id,
                    "status": "ok",
                    "summary": label,
                    "projectPatch": project_patch,
                },
            )

            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tc_id,
                    "content": result_text,
                }
            )

    # Ensure the response is never empty when tools ran
    if not full_response and applied_actions:
        full_response = "✓ " + "; ".join(a["label"] for a in applied_actions[:4]) + "."

    AIMessage.objects.filter(id=message.id).update(
        status=AIMessage.STATUS_DONE,
        response=full_response,
        error_code=None,
        updated_at=timezone.now(),
    )
    yield _sse(
        "message_completed",
        {
            "messageId": message_id,
            "response": full_response,
            "appliedActions": applied_actions,
        },
    )
