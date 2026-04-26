# Endpoints Test Report (IA + SSE + Chat)

Fecha: 2026-04-26

## Alcance

Validación punto por punto de los requisitos de [message.txt](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/message.txt) y pruebas automatizadas de los endpoints nuevos.

Notas importantes:
- Este backend usa **Bearer token de sesión** (no JWT). En las pruebas de “JWT ausente/expirado” se valida **token ausente/ inválido** (equivalente operativo en este stack).
- No se incluye ninguna credencial real en el repositorio. `.env*` está ignorado por git.

## Resumen (✅/❌)

| Endpoint | Método | Esperado (message.txt) | Obtenido | ✅/❌ | Observaciones |
|---|---:|---|---:|:---:|---|
| `/api/projects/{id}/requirements` | PUT | 200 | 200 | ✅ | Devuelve `requirements` con contrato estable |
| `/api/projects/{id}/requirements` | GET | 200 | 200 | ✅ | 404 `REQUIREMENTS_NOT_FOUND` si no existe |
| `/api/projects/{id}/requirements/status` | GET | 200 | 200 | ✅ | Regla mínima implementada |
| `/api/projects/{id}/requirements/attachments` | POST | 201 | 201 | ✅ | Soporta multipart `file` |
| `/api/projects/{id}/requirements/attachments/{attachmentId}` | DELETE | 204 | 204 | ✅ | Borra DB + fichero |
| `/api/projects/{id}/prepare` | POST | 202 | 202 | ✅ | Idempotente mientras `queued|running` |
| `/api/projects/{id}/prepare/status` | GET | 200 | 200 | ✅ | 404 `PROCESSING_NOT_FOUND` si no existe |
| `/api/projects/{id}/prepare/events` | GET | SSE | SSE | ✅ | Snapshot inmediato + ping + cierre al finalizar |
| `/api/projects/{id}/ai/messages` | POST | 200/202 | 200/202 | ✅ | Sync por defecto; `?async=1` devuelve 202 |
| `/api/projects/{id}/ai/messages` | GET | 200 | 200 | ✅ | Lista normalizada por `createdAt` |
| `/api/projects/{id}/ai/messages/events` | GET | SSE recomendado | SSE | ✅ | Eventos básicos + ping (sin delta) |

Obtenido:
- Validado por tests: [test_ai_endpoints.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/tests/test_ai_endpoints.py) y [test_ai_config.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/tests/test_ai_config.py)

## Evidencia (pruebas automatizadas)

### Ejecución

Migraciones:

```bash
python manage.py migrate
```

Suite de tests:

```bash
python manage.py test
```

### Mocks del proveedor IA

Para no depender del proveedor externo y evitar exponer credenciales, las pruebas mockean la llamada al proveedor:
- [test_ai_endpoints.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/tests/test_ai_endpoints.py)
- Cliente proveedor: [ai_provider.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_provider.py)

## Verificación punto por punto (message.txt)

### Reglas globales

- Auth Bearer obligatorio: ✅ Todos los endpoints nuevos usan `IsAuthenticated`. Implementación: [ai_views.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py)
- Fechas ISO-8601 UTC: ✅ Serializador `_iso()` convierte a `Z`. Implementación: [ai_views.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py)
- IDs UUID: ✅ Modelos con `UUIDField` (requirements, attachments, jobs, messages). Modelos: [models.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/models.py)

### 1.1 Requisitos del proyecto

- PUT `/requirements` (200): ✅ Guarda/actualiza y devuelve `ProjectRequirements` con `attachments` y `updatedAt`.
- GET `/requirements` (200): ✅; si no existe: 404 `REQUIREMENTS_NOT_FOUND`.
- GET `/requirements/status` (200): ✅ `hasRequirements=true` si `objetivo` y al menos uno entre `contexto/historias/documentos/ideas`.

Código: [ProjectRequirementsView](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py) y [ProjectRequirementsStatusView](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py)

### 1.2 Adjuntos de requisitos

- POST `/requirements/attachments` (201): ✅ multipart `file`, valida tamaño (10MB) y mime allowlist.
- DELETE `/requirements/attachments/{attachmentId}` (204): ✅ elimina el registro y el fichero asociado.

Código: [ProjectRequirementsAttachmentsView](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py) y [ProjectRequirementsAttachmentDeleteView](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py)

### 1.3 Preparación IA previa (job async)

- POST `/prepare` (202): ✅ crea `PrepareJob` o devuelve el existente si `queued|running`.
- GET `/prepare/status` (200): ✅ devuelve el último job.
- GET `/prepare/events` (SSE): ✅ headers correctos y eventos `job_started|progress|phase_changed|completed|failed|ping`. Snapshot inmediato al conectar. Cierra si ya finalizó.

Código: [ProjectPrepareView](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py), [ProjectPrepareEventsView](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py), worker: [prepare_jobs.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/prepare_jobs.py)

### 1.4 Chat IA del editor

- POST `/ai/messages` (202 recomendado o 200): ✅ soporta ambos:
  - 200 por defecto (sync)
  - 202 si `?async=1` (queued/running)
- GET `/ai/messages` (200): ✅ lista `messages`.
- SSE recomendado `/ai/messages/events`: ✅ implementado básico; **no** implementa `message_delta` (sugerido, no obligatorio).

Código: [ProjectAIMessageListCreateView](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py), worker: [ai_messages.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_messages.py)

### Errores mínimos

Implementados (subset + extras):
- ✅ `REQUIREMENTS_REQUIRED`, `REQUIREMENTS_NOT_FOUND`, `PROCESSING_NOT_FOUND`, `PROCESSING_FAILED`, `UNSUPPORTED_MEDIA`, `FILE_TOO_LARGE`, `AI_MESSAGE_INVALID_SCOPE`, `AI_PROVIDER_TIMEOUT`, `AI_PROVIDER_ERROR`
- ➕ Extra: `RATE_LIMITED` (429) para rate limiting (requerido “básico”, sin código obligatorio en message.txt)

Formato común: `{ "error": { "code", "message", "details?" } }` implementado en [api_utils.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/api_utils.py)

## Casos de prueba (ejemplos de petición)

Headers comunes:
- `Authorization: Bearer <token>`
- `Content-Type: application/json` (JSON) o `multipart/form-data` (adjuntos)

Ejemplo registro (dev):

```bash
curl -s -X POST http://localhost:8000/api/auth/register \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"testuser@example.com\",\"name\":\"TestUser\",\"password\":\"TestUser123!\"}"
```

Ejemplo PUT requirements:

```bash
curl -s -X PUT http://localhost:8000/api/projects/<projectId>/requirements \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d "{\"objetivo\":\"...\",\"contexto\":\"...\",\"tono\":\"formal\"}"
```

Ejemplo SSE prepare:

```bash
curl -N http://localhost:8000/api/projects/<projectId>/prepare/events \
  -H "Authorization: Bearer <token>" \
  -H "Accept: text/event-stream"
```

## Defectos encontrados

| Severidad | Defecto | Estado |
|---|---|---|
| Media | `ai/messages/events` podía tardar hasta el primer `ping` si no había eventos (mejor UX emitir `ping` inicial) | ✅ Corregido (emite `ping` inmediato) |

Cambio aplicado en: [ai_views.py](file:///c:/PROGRAMACION/Herramienta_Optimizacion_PBM/backend/projects/ai_views.py)

## Recomendaciones (seguridad/rendimiento)

- Mover jobs async (`prepare`, `ai/messages async`) a una cola real (Celery/RQ) para producción.
- Persistir/servir adjuntos desde storage externo (S3/GCS) en producción; `MEDIA_ROOT` es dev-only.
- Rate limiting: si se despliega multi-instancia, usar cache/Redis compartido para consistencia.
