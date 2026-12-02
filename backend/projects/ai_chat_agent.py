"""
Orchestrator for the editor AI chat agent.

Uses chat_completion_reasoning_with_tools (blocking, per-iteration) and emits SSE events.
New SSE events: tool_call_started, tool_call_result (additive — old clients ignore them).
"""

import json
import re as _re
import uuid as _uuid

from django.utils import timezone

from backend.ai_config import get_ai_config

from .ai_output_sanitize import looks_like_process_narration, sanitize_agent_chat_response
from .ai_provider import AIProviderError, chat_completion_reasoning_with_tools
from .chat_tools import CHAT_TOOLS, dispatch_chat_tool, tool_args_preview
from .document_formats import FORMATS
from .models import AIMessage, ProjectSection
from .reference_material import build_reference_block
from .ai_context import get_project_ai_context

# Character budgets for the user's reference material in each prompt.
COMPOSE_REFERENCE_BUDGET = 9000
CHAT_REFERENCE_BUDGET = 4000


_IMAGE_PLACEHOLDER_RE = _re.compile(r'\[IMAGEN:\s*([^\]]{1,200})\]', _re.IGNORECASE)

_MERMAID_KEYWORDS = (
    r'(?:graph|flowchart|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?'
    r'|erDiagram|gantt|mindmap|pie|gitGraph)'
)

# Fenced: ```mermaid\n...\n```  or  ```\n<keyword>\n...\n```
_MERMAID_FENCED_RE = _re.compile(
    r'`{3,}[ \t]*mermaid[ \t]*\n([\s\S]*?)`{3,}'
    r'|`{3,}[ \t]*\n(' + _MERMAID_KEYWORDS + r'\b[\s\S]*?)`{3,}',
    _re.IGNORECASE,
)

# Bare (no backticks): optional leading "mermaid" line then keyword line
_MERMAID_BARE_RE = _re.compile(
    r'(?:(?:^|\n)[ \t]*mermaid[ \t]*\n)((' + _MERMAID_KEYWORDS + r'\b)[^\n]*(?:\n(?![ \t]*\n|`{3}).*)*)'
    r'|(?:^|\n)((' + _MERMAID_KEYWORDS + r'\b)[^\n]+(?:\n[ \t]*[A-Za-z\[\]{}()\-\->|:"\' \t_]+)*)',
    _re.IGNORECASE | _re.MULTILINE,
)


def _substitute_media_placeholders(text: str, project, request=None) -> str:
    """Replace [IMAGEN:query], fenced mermaid and bare mermaid with real asset URLs.

    All HTTP calls (Wikimedia + Kroki) run in parallel so total latency equals the
    slowest individual call rather than the sum of all calls. Non-fatal: errors produce "".
    """
    from concurrent.futures import ThreadPoolExecutor, wait as _futures_wait

    from .prepare_tools import create_diagram, diagram_caption_from_source, find_web_image

    # --- 1. Collect all unique work items from the text ---
    image_queries: list[str] = []
    seen_queries: set[str] = set()
    for m in _IMAGE_PLACEHOLDER_RE.finditer(text):
        q = m.group(1).strip()
        if q and q not in seen_queries:
            image_queries.append(q)
            seen_queries.add(q)

    mermaid_sources: list[str] = []
    seen_srcs: set[str] = set()
    for m in _MERMAID_FENCED_RE.finditer(text):
        src = (m.group(1) or m.group(2) or "").strip()
        if src and src not in seen_srcs:
            mermaid_sources.append(src)
            seen_srcs.add(src)
    for m in _MERMAID_BARE_RE.finditer(text):
        src = (m.group(1) or "").strip()
        if src and src not in seen_srcs:
            mermaid_sources.append(src)
            seen_srcs.add(src)

    if not image_queries and not mermaid_sources:
        return text

    # --- 2. Fetch everything in parallel ---
    image_cache: dict[str, dict] = {}
    diagram_cache: dict[str, dict] = {}

    def _fetch_image(query: str) -> None:
        try:
            image_cache[query] = find_web_image(project=project, query=query, alt=query, request=request)
        except Exception:
            image_cache[query] = {"error": "exception"}

    def _fetch_diagram(src: str) -> None:
        caption = diagram_caption_from_source(src)
        try:
            diagram_cache[src] = create_diagram(
                project=project, mermaid_source=src, caption=caption, request=request
            )
        except Exception:
            diagram_cache[src] = {"error": "exception"}

    max_workers = max(1, len(image_queries) + len(mermaid_sources))
    with ThreadPoolExecutor(max_workers=min(max_workers, 8)) as executor:
        futures = [executor.submit(_fetch_image, q) for q in image_queries]
        futures += [executor.submit(_fetch_diagram, s) for s in mermaid_sources]
        _futures_wait(futures)

    # --- 3. Substitute using precomputed results (no more HTTP calls) ---
    def _replace_image(m: _re.Match) -> str:
        query = m.group(1).strip()
        img = image_cache.get(query, {})
        if img.get("error") or not img.get("url"):
            return ""
        url = img["url"]
        attr = img.get("attribution", "")
        block = f"![{query[:200]}]({url})"
        if attr:
            block += f"\n\n*{attr}*"
        return block

    def _render_mermaid(src: str) -> str:
        src = src.strip()
        if not src:
            return ""
        d = diagram_cache.get(src, {})
        if d.get("error") or not d.get("url"):
            return ""
        caption = diagram_caption_from_source(src)
        return f"![{caption}]({d['url']})"

    def _replace_fenced(m: _re.Match) -> str:
        return _render_mermaid(m.group(1) or m.group(2) or "")

    def _replace_bare(m: _re.Match) -> str:
        return _render_mermaid(m.group(1) or "")

    result = text
    try:
        result = _IMAGE_PLACEHOLDER_RE.sub(_replace_image, result)
    except Exception:
        pass
    try:
        result = _MERMAID_FENCED_RE.sub(_replace_fenced, result)
    except Exception:
        pass
    try:
        result = _MERMAID_BARE_RE.sub(_replace_bare, result)
    except Exception:
        pass
    return result


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


def _agent_system_prompt(project) -> str:
    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    section_lines = [
        f"  {i + 1}. {s.title} ({len((s.body or '').split())} words)"
        for i, s in enumerate(sections)
    ]
    sections_block = ("\nDocument sections:\n" + "\n".join(section_lines)) if section_lines else ""

    format_id = project.document_format or "apa7"
    format_label = FORMATS.get(format_id, {}).get("label", format_id)

    return (
        f"You are Wordy, a writing agent for academic documents.\n"
        f"Current project: {project.name}\n"
        f"Active academic format: {format_label}"
        f"{sections_block}\n\n"
        "RULES:\n"
        "- When the user asks to apply format, change typography, rewrite sections, "
        "add citations, or other concrete actions, USE THE TOOLS. Tools prepare "
        "a PROPOSAL (projectPatch); the document does NOT change until the user clicks "
        "«Aplicar al documento» in chat.\n"
        "- After running tools, reply in 1–3 sentences: what you proposed and that the user should click "
        "«Aplicar al documento». No internal step narration or summary tables.\n"
        "- FORBIDDEN in your visible message: process phrases like «Ahora preparo», «Listo», "
        "«He identificado», tool narration, approval prompts, «Suggested title», «Contenido:», "
        "«Aspecto | Detalle» lists.\n"
        "- Academic text goes ONLY in `rewrite_section` (`new_content`), never in the user message.\n"
        "- Do NOT say you already applied changes if you only prepared a proposal.\n"
        "- For conceptual requests (explanation, question), reply without calling tools.\n"
        "- To illustrate the document use `find_web_image` (CC photos on Wikimedia) or `create_diagram` "
        "(Mermaid → SVG). ALWAYS pass `section_id` (UUID from get_document_outline) or exact `section_title`.\n"
        "- After a successful `find_web_image`, include the figure in `rewrite_section` as "
        "![description](url) with the exact URL returned by the tool.\n"
        "- Recommended order: 1) find_web_image with section_id, 2) rewrite_section in the same section.\n"
        "- Always respond to the user in Spanish."
    )


def run_compose_section_stream(project, message, request=None):
    """
    Direct streaming for section compose in /preparando.
    Bypasses the agent tools — the AI writes plain markdown text in response.
    The prompt already contains all system instructions (role, rules, context).
    After the stream completes, [IMAGEN:query] and ```mermaid...``` blocks are
    substituted with real asset URLs before the message_completed event is emitted.
    """
    from .ai_provider import chat_completion_stream

    message_id = str(message.id)
    yield _sse("message_started", {"messageId": message_id})

    from django.utils import timezone as _tz
    AIMessage.objects.filter(id=message.id).update(
        status=AIMessage.STATUS_RUNNING,
        updated_at=_tz.now(),
    )

    system = (
        "You are an academic writer. Write the section body in Spanish. "
        "Reply ONLY with the section body in markdown (no ## heading). "
        "Use ### for sub-sections. "
        "Tables: use GFM syntax (| Header | … | / | --- | … | / | cell | … |). "
        "Images: write [IMAGEN: English search terms] where a real illustration would add value. "
        "Flow/sequence diagrams: use a ```mermaid block with valid Mermaid code. "
        "Forbidden: meta-text, process narration, placeholders like [Author name] or [Title]. "
        "When the prompt includes the user's reference material, ground the section on it: "
        "reuse its facts, figures and terminology faithfully and never contradict it."
    )
    user_prompt = message.prompt
    reference = build_reference_block(project, message.prompt, COMPOSE_REFERENCE_BUDGET)
    if reference:
        user_prompt = f"{message.prompt}\n\n{reference}"

    full_response = ""
    try:
        for chunk in chat_completion_stream(system=system, user=user_prompt):
            if chunk.kind != "content" or not chunk.delta:
                continue
            full_response += chunk.delta
            yield _sse(
                "message_delta",
                {"messageId": message_id, "delta": chunk.delta, "response": full_response},
            )
    except AIProviderError as exc:
        AIMessage.objects.filter(id=message.id).update(
            status=AIMessage.STATUS_FAILED,
            error_code=exc.code,
            updated_at=_tz.now(),
        )
        yield _sse("message_failed", {"messageId": message_id, "errorCode": exc.code})
        return
    except Exception:
        AIMessage.objects.filter(id=message.id).update(
            status=AIMessage.STATUS_FAILED,
            error_code="AI_PROVIDER_ERROR",
            updated_at=_tz.now(),
        )
        yield _sse("message_failed", {"messageId": message_id, "errorCode": "AI_PROVIDER_ERROR"})
        return

    if not full_response.strip():
        AIMessage.objects.filter(id=message.id).update(
            status=AIMessage.STATUS_FAILED,
            error_code="AI_PROVIDER_ERROR",
            updated_at=_tz.now(),
        )
        yield _sse("message_failed", {"messageId": message_id, "errorCode": "AI_PROVIDER_ERROR"})
        return

    # Substitute [IMAGEN:query] and mermaid blocks with real asset URLs before finalizing
    if project is not None and (
        _IMAGE_PLACEHOLDER_RE.search(full_response)
        or _MERMAID_FENCED_RE.search(full_response)
        or _MERMAID_BARE_RE.search(full_response)
    ):
        full_response = _substitute_media_placeholders(full_response, project, request=request)

    AIMessage.objects.filter(id=message.id).update(
        status=AIMessage.STATUS_DONE,
        response=full_response,
        error_code=None,
        updated_at=_tz.now(),
    )
    yield _sse(
        "message_completed",
        {"messageId": message_id, "response": full_response, "appliedActions": []},
    )


def run_agent_chat_stream(project, message, request=None):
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
    try:
        # Shared per-project context (template guide, brief, structure, files overview).
        system_prompt += "\n\n" + get_project_ai_context(project)
    except Exception:
        pass  # the chat still works without it
    reference = build_reference_block(project, message.prompt, CHAT_REFERENCE_BUDGET)
    if reference:
        system_prompt += (
            "\n\nThe user attached reference files to this project. Excerpts relevant to the current "
            "request follow; use them when answering or rewriting.\n\n" + reference
        )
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

        # Stream text content in small chunks for responsiveness (no process narration)
        content = sanitize_agent_chat_response((assistant_msg.get("content") or "").strip())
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

    full_response = sanitize_agent_chat_response(full_response)

    # If tools ran, do not leave process narration as the visible response
    if applied_actions and (not full_response or looks_like_process_narration(full_response)):
        labels = "; ".join(a["label"] for a in applied_actions[:4])
        full_response = (
            f"Propuesta lista ({labels}). Revisa los cambios y pulsa «Aplicar al documento» para llevarlos al documento."
        )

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
