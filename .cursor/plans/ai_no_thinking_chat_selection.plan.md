---
name: IA sin thinking en chat y selección (latencia)
overview: Eliminar el thinking/reasoning de los endpoints de chat asistente e inline-edit para reducir TTFT de 5-15s a <2-3s. La generación inicial de documentos (prepare jobs) sigue usando thinking porque ahí calidad > latencia.
todos:
  - id: f1-audit-frontend
    content: "F1: Grep en frontend/ para localizar dónde se construye el payload de /ai/messages y confirmar que se manda reasoning.effort"
    status: completed
  - id: f2-backend-chat
    content: "F2: ai_views.py — ignorar reasoning.effort en ProjectAIMessageListCreateView y persistir siempre reasoning_effort='' para mensajes de chat"
    status: completed
  - id: f3-backend-provider
    content: "F3: ai_provider.py — añadir parámetro use_thinking: bool = True a chat_completion_reasoning_with_tools; cuando False omite thinking y reasoning_effort del payload pero mantiene tools"
    status: completed
  - id: f4-frontend-chat
    content: "F4: Eliminar reasoning: { effort: ... } del body POST a /ai/messages en el cliente frontend del chat"
    status: completed
  - id: f5-tests-backend
    content: "F5: test_ai_endpoints.py — caso: POST chat con reasoning.effort=high → no invoca reasoning_completion_stream; AIMessage.reasoning_effort == ''"
    status: completed
  - id: f6-tests-provider
    content: "F6: test_ai_provider.py — casos use_thinking=False (sin thinking/effort en payload) y use_thinking=True (comportamiento actual)"
    status: completed
  - id: f7-verify
    content: "F7: Verificación manual — chat TTFT <2s, inline-edit TTFT <3s, prepare job sigue con thinking"
    status: completed
isProject: false
---

# IA sin `thinking` en chat y selección (latencia)

## Contexto

El chat asistente y las operaciones de inline-edit (mejorar, acortar, expandir, corregir, traducir) no necesitan thinking/reasoning. El overhead de activarlo añade 5–15 s de latencia innecesaria. La generación inicial de documentos (prepare jobs) sí requiere thinking porque calidad > latencia ahí.

## Estado actual (auditado)

| Flujo | Endpoint | ¿Manda thinking hoy? | Código |
|---|---|---|---|
| Chat asistente (stream) | `POST /api/projects/<id>/ai/messages?stream=1` | **Condicional** — si cliente manda `reasoning.effort` usa `reasoning_completion_stream` | `ai_views.py:740-753` |
| Chat asistente (async/sync) | mismo sin `stream` | **Condicional** — usa `reasoning_completion` si `effort` | `ai_messages.py:38-47` |
| Inline edit (selección) | `POST /api/projects/<id>/ai/inline-edit` | **No** — ya usa `chat_completion_stream` y `fim_completion_stream` | `ai_views.py:1019,1032` ✅ |
| Prepare jobs (generación inicial) | `POST /api/projects/<id>/prepare` | **Sí** — `chat_completion_reasoning_with_tools` | `prepare_jobs.py:474` ✅ correcto |

**Diagnóstico:** El backend ya tiene el path sin thinking. El problema es que el frontend está enviando `reasoning.effort` en el body del chat, disparando el branch de thinking.

## Plan detallado

### F1 — Auditoría frontend
- Grep en `frontend/` por `reasoning` y `effort` en llamadas a `/ai/messages`.
- Identificar el archivo del chat client (candidatos: `frontend/lib/aiMessages.ts`, `frontend/editor/workspace/*`).
- Confirmar que inline-edit no manda effort (debería estar limpio ya).

### F2 — Backend: forzar chat sin thinking
**Archivo:** `backend/projects/ai_views.py`

En `ProjectAIMessageListCreateView.post` (~línea 704): eliminar el parseo de `reasoning_effort` del payload y persistir siempre `reasoning_effort=""`. No hay razón para que un mensaje de chat conversacional active thinking.

```python
# ANTES (líneas 704-720):
reasoning_effort = _parse_reasoning_effort(payload)
...
reasoning_effort=reasoning_effort or "",

# DESPUÉS: eliminar las dos líneas y hardcodear:
reasoning_effort="",
```

### F3 — Backend: api disponible para tool-calling sin thinking
**Archivo:** `backend/projects/ai_provider.py`

Añadir `use_thinking: bool = True` a `chat_completion_reasoning_with_tools` (línea 310). Cuando `use_thinking=False`, omite `payload["thinking"]` y `payload["reasoning_effort"]`. No se invoca desde nada nuevo aún; queda como API disponible para futuras optimizaciones.

```python
def chat_completion_reasoning_with_tools(
    *,
    messages: list[dict],
    tools: list[dict],
    tool_choice: str | dict | None,
    model: str,
    reasoning_effort: str | None,
    use_thinking: bool = True,   # <-- nuevo
) -> dict:
    ...
    if use_thinking and reasoning_effort:
        payload["thinking"] = {"type": "enabled"}
        payload["reasoning_effort"] = reasoning_effort
```

### F4 — Frontend: quitar effort del payload de chat
**Archivo:** identificado en F1.
- Eliminar `reasoning: { effort: ... }` del body POST.
- Validar que el scope `selection` dentro del chat tampoco lo mande.

### F5 — Tests: endpoint chat
**Archivo:** `backend/projects/tests/test_ai_endpoints.py`
```python
def test_chat_ignores_reasoning_effort(self):
    # POST con reasoning.effort=high → chat_completion_stream se invoca, NOT reasoning_completion_stream
    # AIMessage.reasoning_effort == ""
```

### F6 — Tests: provider use_thinking
**Archivo:** `backend/projects/tests/test_ai_provider.py`
```python
def test_tools_without_thinking_omits_thinking_payload(self):
    # use_thinking=False → payload sin "thinking" ni "reasoning_effort"

def test_tools_with_thinking_includes_thinking_payload(self):
    # use_thinking=True (default) → comportamiento actual
```

### F7 — Verificación manual
1. Backend + frontend dev.
2. Chat: "hola, resume el documento" → cronómetro al primer SSE `message_delta`: **<2s**.
3. Seleccionar párrafo → "reescribir" → primer token: **<3s**.
4. Prepare job → verificar en logs que llega `thinking: enabled` (no regresión).

## Criterios de aceptación

- [ ] Chat: TTFT < 2s (DevTools Network → primer `message_delta`).
- [ ] Selección inline-edit: TTFT < 3s.
- [ ] Prepare jobs siguen con thinking.
- [ ] Tests verdes.

## Estimación

~2–3 h: 30 min auditoría front · 30 min backend · 30 min front · 1 h tests + verificación.

## Riesgos

- **Regresión en prepare**: si algún código compartido con chat pierde thinking. Mitigación: `test_prepare_jobs.py` ya cubre el path con thinking.
- **Datos históricos**: `AIMessage.reasoning_effort` poblado en mensajes viejos. Sin impacto: solo afecta re-runs que no existen.
