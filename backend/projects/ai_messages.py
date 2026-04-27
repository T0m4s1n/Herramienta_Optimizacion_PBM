import threading

from django.db import close_old_connections
from django.utils import timezone

from backend.ai_config import get_ai_config

from .ai_provider import AIProviderError, chat_completion, reasoning_completion
from .models import AIMessage


def _system_prompt_for_chat() -> str:
    return (
        "Eres un asistente de redacción. Responde en español, con claridad y concisión.\n"
        "No inventes datos. Si falta contexto, pide aclaraciones."
    )


def _user_prompt_for_message(message: AIMessage) -> str:
    scope = message.scope_mode
    if scope == AIMessage.SCOPE_SELECTION:
        return f"Texto seleccionado:\n{message.selected_text}\n\nInstrucción:\n{message.prompt}".strip()

    project = message.project
    return f"Documento actual:\n{project.content}\n\nInstrucción:\n{message.prompt}".strip()


def run_ai_message(message_id):
    close_old_connections()
    AIMessage.objects.filter(id=message_id).update(status=AIMessage.STATUS_RUNNING, updated_at=timezone.now())
    try:
        message = AIMessage.objects.select_related("project").get(id=message_id)
    except AIMessage.DoesNotExist:
        return

    try:
        reasoning_effort = (message.reasoning_effort or "").strip().lower()
        if reasoning_effort:
            cfg = get_ai_config()
            result = reasoning_completion(
                system=_system_prompt_for_chat(),
                user=_user_prompt_for_message(message),
                model=cfg.prepare_model_name,
                reasoning_effort=reasoning_effort,
            )
        else:
            result = chat_completion(system=_system_prompt_for_chat(), user=_user_prompt_for_message(message))
        AIMessage.objects.filter(id=message_id).update(
            status=AIMessage.STATUS_DONE,
            response=result.text,
            error_code=None,
            updated_at=timezone.now(),
        )
    except AIProviderError as e:
        AIMessage.objects.filter(id=message_id).update(
            status=AIMessage.STATUS_FAILED,
            error_code=e.code,
            updated_at=timezone.now(),
        )
    except Exception:
        AIMessage.objects.filter(id=message_id).update(
            status=AIMessage.STATUS_FAILED,
            error_code="AI_PROVIDER_ERROR",
            updated_at=timezone.now(),
        )
    except BaseException:
        # Last-resort guard against non-Exception aborts (e.g. SystemExit injected by worker timeout).
        AIMessage.objects.filter(id=message_id).update(
            status=AIMessage.STATUS_FAILED,
            error_code="AI_PROVIDER_TIMEOUT",
            updated_at=timezone.now(),
        )


def enqueue_ai_message(message_id):
    t = threading.Thread(target=run_ai_message, args=(message_id,), daemon=True)
    t.start()
