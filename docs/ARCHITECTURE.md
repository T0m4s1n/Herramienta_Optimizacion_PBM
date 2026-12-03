# Arquitectura — Wordy (Herramienta de Optimización PBM)

> Documento de referencia end-to-end. Está pensado para que una persona o una IA que toque el proyecto por primera vez entienda **cómo funciona todo sin tener que leer todo el código**.
>
> Documentos hermanos:
> - [`DATA.md`](DATA.md) — modelos, esquemas JSON, contratos de API, almacenamiento.
> - [`DESIGN.md`](DESIGN.md) — sistema visual, tokens, componentes y patrones de UI.
>
> Última revisión contra el código: 2026-12-01 (rama `main`, commit `437d79d`).

---

## Índice

1. [Qué es el producto](#1-qué-es-el-producto)
2. [Vista general del sistema](#2-vista-general-del-sistema)
3. [Infraestructura y despliegue](#3-infraestructura-y-despliegue)
4. [Estructura del repositorio](#4-estructura-del-repositorio)
5. [Backend (Django + DRF)](#5-backend-django--drf)
6. [Autenticación, sesiones, OAuth y 2FA](#6-autenticación-sesiones-oauth-y-2fa)
7. [La IA: proveedor, prompts, herramientas y flujos](#7-la-ia-proveedor-prompts-herramientas-y-flujos)
8. [Flujo E2E de creación de un documento](#8-flujo-e2e-de-creación-de-un-documento)
9. [Frontend (Next.js)](#9-frontend-nextjs)
10. [El editor (SuperDoc)](#10-el-editor-superdoc)
11. [Imágenes, assets y exportación DOCX](#11-imágenes-assets-y-exportación-docx)
12. [Streaming (SSE)](#12-streaming-sse)
13. [Configuración y variables de entorno](#13-configuración-y-variables-de-entorno)
14. [Pruebas y calidad](#14-pruebas-y-calidad)
15. [Proceso de desarrollo](#15-proceso-de-desarrollo)
16. [Limitaciones e issues conocidos](#16-limitaciones-e-issues-conocidos)
17. [Recetas: dónde tocar para…](#17-recetas-dónde-tocar-para)

---

## 1. Qué es el producto

**Wordy** es una aplicación web para redactar documentos estructurados (tesis, informes, propuestas, memos, cartas, wikis) asistida por IA. Nació como proyecto académico ("Herramienta de Optimización PBM") en la Universidad Cooperativa de Colombia (sede Pasto), por eso la portada de tesis por defecto usa datos de la UCC.

Objetivo declarado (wiki del repo): facilitar la organización y elaboración estructurada de documentos de proyectos, adaptándose a distintos lineamientos mediante **plantillas dinámicas**, con **seguimiento de progreso**, **revisión estructural por IA** y **exportación a DOCX**.

Usuarios objetivo: estudiantes (trabajos de grado), investigadores (propuestas) y profesionales (proyectos institucionales).

Capacidades actuales:

| Capacidad | Dónde vive |
|---|---|
| Registro/login por email + contraseña, Google y GitHub OAuth | `backend/accounts`, `frontend/lib/authAccounts.ts`, `frontend/lib/oauthRedirect.ts` |
| 2FA TOTP con códigos de respaldo | `backend/accounts/totp.py`, `frontend/lib/twoFactor.ts` |
| Proyectos con plantillas built-in y plantillas de usuario | `backend/projects/templates.py`, `template_refs.py`, `user_template_views.py` |
| Wizard de creación: nombre/plantilla → requisitos (brief) → estilos/portada → generación | `frontend/app/(workspace)/projects/...` |
| Generación del documento por IA (por secciones en paralelo o modo extensivo con tools) | `backend/projects/prepare_jobs.py`, `frontend/app/(workspace)/projects/[id]/preparing/page.tsx` |
| Editor tipo Word (SuperDoc / ProseMirror) con autosave | `frontend/editor/workspace/ProjectEditorWorkspaceV2.tsx` |
| Chat de IA con agente que propone cambios (tools) | `backend/projects/ai_chat_agent.py`, `chat_tools.py` |
| Edición inline sobre selección (mejorar, acortar, expandir, corregir, traducir, custom) | `ProjectAIInlineEditView` + `EditorSelectionAIToolbar` |
| Formatos académicos (APA 7, IEEE, MLA 9, Chicago, Vancouver) | `backend/projects/document_formats.py`, `frontend/lib/editor/documentFormatSpec.ts` |
| Biblioteca de citas (`savedCitations`), búsqueda académica real (Semantic Scholar / CrossRef) | `prepare_tools.py`, `EditorReferencesPanel.tsx` |
| Imágenes (Wikimedia Commons) y diagramas (Mermaid → SVG vía Kroki) generados por IA | `prepare_tools.py` |
| Exportación a DOCX (desde SuperDoc), con numeración de página | `handleExportWord` en el workspace + `ProjectDocxExport` |
| Historial de cambios y snapshots restaurables | `editor_change_history.py`, `editor_document_snapshots.py` |

---

## 2. Vista general del sistema

```mermaid
flowchart LR
    subgraph Browser["Navegador (usuario)"]
        FE["Next.js 16 App Router<br/>React 19 + Tailwind v4<br/>SuperDoc editor"]
        LS[("localStorage / sessionStorage<br/>token, prefs, caché")]
        FE <--> LS
    end

    DNS["DNS (Namecheap)<br/>wordy.lat · www · api"]

    subgraph AWS["AWS us-east-1 · VPC 10.40.0.0/16"]
        ALB["Application Load Balancer<br/>HTTPS 443 (cert ACM) · HTTP→HTTPS<br/>host api.wordy.lat → backend · resto → frontend"]
        subgraph ECS["ECS Fargate (subredes públicas, 2 AZ)"]
            NX["Servicio frontend<br/>Next.js standalone (node server.js)"]
            DJ["Servicio backend<br/>gunicorn gthread<br/>Django 5.1 + DRF 3.15"]
            TH["Hilos daemon<br/>PrepareJob / AIMessage async"]
        end
        PG[("RDS PostgreSQL 18<br/>(subredes privadas)")]
        S3[("S3 media<br/>(django-storages, URLs firmadas)")]
        DJ --- TH
        DJ <--> PG
        TH <--> PG
    end

    LLM["Proveedor LLM OpenAI-compatible<br/>(DeepSeek / OpenAI)<br/>/chat/completions, /beta/completions"]
    WM["Wikimedia Commons API"]
    KR["Kroki.io (Mermaid → SVG)"]
    S2["Semantic Scholar / CrossRef"]
    GO["Google OAuth"]
    GH["GitHub OAuth"]

    FE -.->|resuelve| DNS
    FE -- "HTTPS" --> ALB
    ALB -- "HTML/JS" --> NX
    ALB -- "REST JSON + SSE<br/>Authorization: Bearer" --> DJ
    DJ --> S3
    FE -- "img src=/raw → 302" --> S3
    DJ --> LLM
    TH --> LLM
    TH --> WM
    TH --> KR
    TH --> S2
    DJ --> GO
    DJ --> GH
```

Principios de diseño que conviene conocer:

- **El backend es la fuente de verdad** de proyectos, secciones, citas, portada, formato e historial. El frontend mantiene una caché "slim" en `localStorage` solo como respaldo offline.
- **Sesiones opacas, no JWT.** Token aleatorio guardado en la tabla `accounts_session`; se envía como `Authorization: Bearer <token>`.
- **La IA nunca muta el documento directamente desde el chat**: el agente produce un `projectPatch` (propuesta) y el usuario lo aplica con "Aplicar cambios". La generación inicial (`prepare`) sí escribe en BD.
- **Doble representación del documento**: markdown por sección (`ProjectSection.body`) + JSON ProseMirror unificado (`Project.editor_document_pm`). Ver §10.
- **Sin cola de tareas**: los trabajos largos corren en `threading.Thread(daemon=True)` dentro del worker de gunicorn. Ver §16.
- **Sin slash final en ninguna ruta de API** (`/api/auth/login`, no `/api/auth/login/`).

---

## 3. Infraestructura y despliegue

### 3.1 Entornos

| Componente | Producción | Desarrollo local |
|---|---|---|
| Frontend | AWS (ECS Fargate detrás del ALB) — `https://wordy.lat` (y `www.wordy.lat`) | `npm run dev` → `http://localhost:3000` |
| Backend | AWS (ECS Fargate detrás del ALB) — `https://api.wordy.lat` (default de `DEFAULT_PBM_API_BASE` en `frontend/lib/pbmApi.ts`) | `python manage.py runserver` → `http://localhost:8000` |
| Base de datos | Amazon RDS PostgreSQL 18 en subredes privadas (`DB_*` inyectadas por la task definition) | PostgreSQL local (`DB_*`); los **tests** usan SQLite automáticamente |
| Archivos subidos | Amazon S3 (bucket de media del stack, acceso por el task role) | `backend/media/` (filesystem) |
| LLM | Proveedor OpenAI-compatible (en uso: DeepSeek; `AI_PREPARE_MODEL_NAME` default `deepseek-v4-pro`) | igual, desde `.env` |

> Diagrama completo de la infraestructura de producción (draw.io editable + SVG/JPG): `infra/aws/diagrams/wordy-aws-produccion.*`. Guía operativa: `infra/aws/README.md`.
>
> La wiki del repo (página **Vistas**) contiene los diagramas de despliegue, funcional, contexto, información y desarrollo como imágenes: <https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/wiki/Vistas>.

### 3.2 Despliegue en AWS

Todo se define con CloudFormation en `infra/aws/cloudformation/`:

- `bootstrap.yaml` (una sola vez): repositorios ECR, secreto de la app en Secrets Manager, proveedor OIDC de GitHub y roles de despliegue.
- `app.yaml` (stack `wordy-prod-app`): VPC `10.40.0.0/16` con 2 AZ, ALB, cluster ECS Fargate (servicios `frontend` y `backend`), RDS PostgreSQL, bucket S3 de media con VPC endpoint, log groups de CloudWatch.

```
Usuario ─► DNS Namecheap (wordy.lat, www, api → ALB)
        ─► ALB :443 (cert ACM, TLS 1.3/1.2; :80 → 301 a HTTPS)
             ├─ host api.wordy.lat ─► servicio ECS backend  (gunicorn :8000) ─► RDS PostgreSQL 18 · S3 media
             └─ resto              ─► servicio ECS frontend (node server.js :3000)

push a develop ─► GitHub Actions (.github/workflows/deploy-aws.yml)
   1. tests backend   2. build + push de imágenes a ECR (tag = SHA)
   3. tarea ECS one-off `migrate` con la imagen nueva   4. aws cloudformation deploy (rolling update)
```

Contenedor backend (`backend/Dockerfile`, entrypoint `backend/docker/entrypoint.sh`):

```
web     → gunicorn backend.wsgi:application --bind 0.0.0.0:${PORT:-8000}
            --worker-class gthread --workers ${GUNICORN_WORKERS:-2} --threads ${GUNICORN_THREADS:-4}
            --timeout ${GUNICORN_TIMEOUT:-180} --graceful-timeout ${GUNICORN_GRACEFUL_TIMEOUT:-30}
            --keep-alive ${GUNICORN_KEEPALIVE:-75}
migrate → python manage.py migrate --noinput   (tarea ECS del pipeline)
```

Implicaciones:
- Las migraciones corren **antes** del rolling update, mientras el código viejo sigue sirviendo: deben ser compatibles hacia atrás.
- `collectstatic` corre en el build de la imagen; los estáticos los sirve **WhiteNoise** (`CompressedManifestStaticFilesStorage`).
- `gthread` con 2 workers × 4 hilos = **8 peticiones concurrentes** por tarea. Cada conexión SSE abierta ocupa un hilo mientras dure (ver §12).
- `--timeout 180`: gunicorn puede matar una petición bloqueante larga. El proveedor de IA captura `SystemExit` y lo convierte en `AI_PROVIDER_TIMEOUT` para no tumbar el worker a mitad de respuesta.
- `/api/health` se responde en `backend/backend/middleware.py` antes de validar el host (el ALB usa la IP de la tarea como Host).
- El filesystem del contenedor es **efímero**: los uploads van siempre a S3.
- Parámetros no secretos: `infra/aws/config/production.params`; secretos (`SECRET_KEY`, `AI_API_KEY`, OAuth secrets) en Secrets Manager.

### 3.3 Object storage (S3)

Se activa automáticamente en `backend/backend/settings.py` cuando hay bucket. En AWS solo se definen `AWS_STORAGE_BUCKET_NAME` y `AWS_S3_REGION_NAME`; las credenciales salen del task role de ECS. El código sigue aceptando cualquier proveedor S3-compatible (R2, B2, MinIO) con estas variables (los alias `R2_*` son equivalentes):

| Variable | Alias | Notas |
|---|---|---|
| `AWS_STORAGE_BUCKET_NAME` | `R2_BUCKET` | Activa el switch |
| `AWS_S3_ACCESS_KEY_ID` | `R2_ACCESS_KEY_ID` | |
| `AWS_S3_SECRET_ACCESS_KEY` | `R2_SECRET_ACCESS_KEY` | |
| `AWS_S3_ENDPOINT_URL` | `R2_ENDPOINT` | Obligatorio para R2/B2 |
| `AWS_S3_CUSTOM_DOMAIN` | `R2_PUBLIC_HOST` | Opcional |
| `AWS_S3_REGION_NAME` | — | default `auto` |
| `AWS_QUERYSTRING_AUTH` | — | default `1` → URLs firmadas |
| `AWS_QUERYSTRING_EXPIRE` | — | default `3600` s |
| `AWS_S3_ADDRESSING_STYLE` | — | default `virtual` (R2 lo exige) |

Otros parámetros fijos: `AWS_S3_FILE_OVERWRITE=False`, `AWS_DEFAULT_ACL=None`, `CacheControl: max-age=604800`. En `manage.py test` el object storage se **desactiva siempre**.

Como las URLs firmadas expiran, **nunca** se guarda la URL de S3 en el documento: se guarda la URL proxy estable `/api/projects/<id>/assets/<assetId>/raw`, que redirige (302) a una URL firmada fresca en cada carga. Ver §11.

### 3.4 Servicios externos

| Servicio | Uso | Archivo | Timeout |
|---|---|---|---|
| LLM (`AI_API_URL`) | Todo lo de IA | `projects/ai_provider.py` | `AI_TIMEOUT` (ms) |
| `oauth2.googleapis.com` | Intercambio de code / validación de id_token | `accounts/social_auth.py` | 10–15 s |
| `github.com` / `api.github.com` | Intercambio de code, perfil y emails verificados | `accounts/social_auth.py` | 10–15 s |
| `commons.wikimedia.org/w/api.php` | Búsqueda de imágenes con licencia CC/PD | `projects/prepare_tools.py` | 10 s (+12 s descarga) |
| `kroki.io/mermaid/svg` | Render de diagramas Mermaid | `projects/prepare_tools.py` | 20 s |
| `api.semanticscholar.org` → fallback `api.crossref.org` | Búsqueda de papers reales para citas | `projects/prepare_tools.py` | 10 s c/u |

Todas las llamadas salientes usan `urllib.request` (no `requests`). User-Agent de las tools: `WordyApp/1.0 (academic writing tool)`.

---

## 4. Estructura del repositorio

```
Herramienta_Optimizacion_PBM/
├── backend/                     Django (manage.py se ejecuta DESDE aquí)
│   ├── backend/                 settings.py, urls.py, ai_config.py, wsgi/asgi
│   ├── accounts/                usuarios, sesiones, OAuth, 2FA
│   │   ├── models.py            User, Session, Preferences, PasswordResetToken,
│   │   │                        AccountLinkToken, UserBackupCode, TwoFactorPendingChallenge
│   │   ├── authentication.py    BearerSessionAuthentication
│   │   ├── permissions.py       Session2FAVerified
│   │   ├── social_auth.py       Google / GitHub (urllib)
│   │   ├── totp.py              helpers TOTP + backup codes
│   │   ├── exceptions.py        handler de errores DRF → {"error":{code,message}}
│   │   ├── views.py / urls.py / serializers.py
│   │   └── tests/
│   ├── projects/                núcleo de negocio + IA
│   │   ├── models.py            Project, ProjectSection, ProjectRequirements,
│   │   │                        RequirementAttachment, ProjectAsset, ProjectDocxExport,
│   │   │                        UserDocumentTemplate, PrepareJob, AIMessage
│   │   ├── views.py             CRUD proyectos, /templates, /health
│   │   ├── ai_views.py          requisitos, adjuntos, portada IA, prepare, chat, inline-edit, /formats
│   │   ├── ai_provider.py       cliente HTTP del LLM (chat, stream, tools, FIM)
│   │   ├── ai_chat_agent.py     agente del chat (loop de tools) + compose por sección
│   │   ├── chat_tools.py        tools del chat (devuelven projectPatch)
│   │   ├── ai_messages.py       chat simple no-stream (legacy/async)
│   │   ├── prepare_jobs.py      orquestador de generación (hilo daemon)
│   │   ├── prepare_tools.py     Wikimedia, Kroki, Semantic Scholar/CrossRef, add_citation
│   │   ├── ai_output_sanitize.py limpieza de meta-texto/narración del modelo
│   │   ├── document_formats.py  specs APA7/IEEE/MLA9/Chicago/Vancouver
│   │   ├── document_blocks.py   content_blocks (tool) → markdown + estilos
│   │   ├── document_template_styles.py  estilos por plantilla/sección, seeds
│   │   ├── cover_page.py        layouts de portada, merge IA/usuario con confidence
│   │   ├── templates.py         plantillas built-in (títulos de sección)
│   │   ├── template_refs.py     resolución built-in vs `user:<uuid>`
│   │   ├── asset_views.py       upload/list/delete/raw de imágenes
│   │   ├── project_export_views.py  snapshots .docx exportados
│   │   ├── user_template_views.py   CRUD plantillas de usuario
│   │   ├── citations_normalize.py, editor_change_history.py, editor_document_snapshots.py
│   │   ├── rate_limit.py, signals.py, renderers.py, api_utils.py, asset_urls.py
│   │   └── tests/
│   ├── scripts/inspect_project.py
│   ├── Dockerfile, docker/entrypoint.sh   imagen de producción (web | migrate)
│   ├── requirements.txt, .env.example
├── frontend/                    Next.js (alias @/* → frontend/*)
│   ├── app/                     rutas (App Router)
│   ├── components/              UI compartida (auth/, editor/, ai/, prepare/, project-creation/)
│   ├── editor/workspace/        ProjectEditorWorkspaceV2.tsx (el editor)
│   ├── hooks/                   hooks del editor y del chat IA
│   ├── lib/                     clientes API, estado, utilidades del editor
│   └── Dockerfile               Next standalone (NEXT_OUTPUT_STANDALONE=1)
├── infra/aws/                   CloudFormation (bootstrap.yaml, app.yaml), config/production.params,
│                                scripts/ y diagrams/ (arquitectura de producción)
├── docs/                        ESTA documentación + docs/pruebas (ISO 29119)
├── coverage/backend/            .coveragerc y reportes
├── .agents/skills/              skills para agentes (frontend-design, django-patterns, …)
├── .github/workflows/           deploy-aws.yml (push a develop → AWS), db-import-aws.yml
├── .github/ISSUE_TEMPLATE/caso-de-prueba.yml
├── CLAUDE.md / AGENTS.md        guía rápida para agentes
└── PLANNING_PROXIMAS_TAREAS.md  backlog técnico vigente
```

---

## 5. Backend (Django + DRF)

### 5.1 Arranque y configuración

`backend/backend/settings.py`:

1. Carga `.env` y luego `.env.local` con `os.environ.setdefault` → **las variables reales del sistema nunca se sobrescriben**. Prioridad: sistema > `.env.local` > `.env` > defaults.
2. `DJANGO_ENV` (default `development`) decide `DEBUG` y `CORS_ALLOW_ALL_ORIGINS` (ambos activos fuera de producción). Detrás del ALB de AWS: `USE_X_FORWARDED_HOST = True` y `SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")`, para que `build_absolute_uri()` genere `https://`.
3. Si `"test" in sys.argv`: inyecta valores dummy de IA, fuerza SQLite, desactiva throttling y object storage.
4. `AI_CONFIG = get_ai_config(auto_reload=False)` — si falta `AI_API_KEY`, `AI_API_URL` o `AI_MODEL_NAME`, o `ENVIRONMENT` no es `development|staging|production`, **el servidor no arranca** (`ConfigError`).

`backend/backend/ai_config.py`:
- `AIConfig` inmutable con `api_key, api_url, model_name, timeout_ms, rate_limit_per_min, max_tokens, temperature, prepare_model_name, prepare_reasoning_effort, environment`.
- Defaults: `AI_TIMEOUT=60000`, `AI_RATE_LIMIT=120`, `AI_MAX_TOKENS=4096`, `AI_TEMPERATURE=0.2`, `AI_PREPARE_MODEL_NAME=deepseek-v4-pro`, `AI_PREPARE_REASONING_EFFORT=low`.
- Fuera de producción, `get_ai_config()` **re-lee `.env` si cambió su mtime** (hot reload de credenciales sin reiniciar). En producción la config se cachea.

### 5.2 DRF

```python
REST_FRAMEWORK = {
  "DEFAULT_AUTHENTICATION_CLASSES": ["accounts.authentication.BearerSessionAuthentication"],
  "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
  "EXCEPTION_HANDLER": "accounts.exceptions.api_exception_handler",
  "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.ScopedRateThrottle"],  # vacío en tests
  "DEFAULT_THROTTLE_RATES": {"auth_login": "10/min", "auth_2fa_verify": "10/min", "auth_2fa_recover": "5/min"},
}
```

- No hay `DEFAULT_PERMISSION_CLASSES`: **cada vista declara sus permisos explícitamente**. Convención: vistas de `projects` usan `[IsAuthenticated, Session2FAVerified]`.
- Todas las vistas son `APIView` (no ViewSets/routers). Los serializers se usan mayormente para documentación OpenAPI; la validación suele ser manual en la vista.
- Formato de error uniforme: `{"error": {"code": "SNAKE_UPPER", "message": "...", ...extra}}`. `api_exception_handler` normaliza 401/400/404 de DRF a ese formato.
- OpenAPI: `/api/schema/`, Swagger `/api/docs/`, ReDoc `/api/redoc/`. Admin Django en `/admin/`.

### 5.3 Apps

- **`accounts`** — identidad. Ver §6.
- **`projects`** — todo lo demás: proyectos, secciones, requisitos, adjuntos, assets, exportaciones, plantillas de usuario, trabajos de IA.

El acceso a un proyecto siempre pasa por `get_project_for_user(user, project_id)` → `Project.objects.get(id=..., owner=user)`. **No hay compartición ni roles**: un proyecto pertenece a un único usuario.

### 5.4 Mapa completo de endpoints

Todos bajo `/api/`. Auth = Bearer. "2FA" = además `Session2FAVerified`.

**Cuenta y autenticación (`accounts/urls.py`)**

| Método | Ruta | Permiso | Qué hace |
|---|---|---|---|
| POST | `auth/register` | Público | Crea usuario + sesión (201 `{user, token}`) |
| POST | `auth/login` | Público, throttle `auth_login` | `{user, token}` o `{requires_2fa, pendingToken, expiresAt}` |
| POST | `auth/oauth/exchange` | Público | Intercambia `code` de Google/GitHub (flujo redirect) |
| POST | `auth/social-login` | Público | Login con `idToken` (Google) o `accessToken` (GitHub) |
| POST | `auth/link/initiate` | Público | Cuenta solo-OAuth → verifica con proveedor → `linkToken` (15 min) |
| POST | `auth/link/complete` | Público | Usa `linkToken` para fijar contraseña e iniciar sesión |
| GET | `auth/me` | Auth | Usuario actual (no exige 2FA verificado) |
| POST | `auth/logout` | Auth | Borra la sesión actual |
| POST | `auth/password/reset-request` | Público | Crea token (60 min) y **lo devuelve en el JSON** |
| GET | `auth/password/reset-validate?token=` | Público | Valida token |
| POST | `auth/password/reset-consume` | Público | Cambia contraseña y borra token |
| PATCH | `account/profile` | Auth | email/name/phone/organization/avatarUrl |
| POST | `account/oauth/link` | Auth | Vincula Google/GitHub con mismo email a la cuenta actual |
| POST | `account/password/change` | Auth | `currentPassword`, `newPassword` |
| GET/PATCH | `account/preferences` | Auth | `weeklyDigest` |
| DELETE | `account` | Auth | Borra usuario (+cascade proyectos). `confirmText` debe ser `"ELIMINAR"` si se envía |
| POST | `auth/2fa/verify` | Público, throttle | `pendingToken` + `code` → sesión verificada |
| POST | `auth/2fa/enroll` | Auth | Genera secret + QR (no activa) |
| POST | `auth/2fa/confirm` | Auth | Verifica código, activa 2FA, devuelve 8 backup codes |
| POST | `auth/2fa/recover` | Público, throttle | email + password + backup code → sesión |
| POST | `auth/2fa/disable` | Auth | password + TOTP → desactiva y revoca otras sesiones |

**Proyectos (`projects/urls.py`)**

| Método | Ruta | Permiso | Qué hace |
|---|---|---|---|
| GET | `health` | Público | `{"ok": true}` (health check del ALB; se responde en el middleware antes de validar el host) |
| GET | `templates` | Público | Plantillas built-in + `styleProfile` |
| GET | `formats` | Público | Specs de formatos académicos |
| GET/POST | `projects` | 2FA | Listar (orden `-updated_at`) / crear |
| GET/PATCH/DELETE | `projects/<uuid>` | 2FA | Detalle / actualización parcial (ver DATA.md §3.3) / borrar |
| GET/POST | `projects/<uuid>/assets` | 2FA | Listar / subir imagen (multipart `file`) |
| DELETE | `projects/<uuid>/assets/<uuid>` | 2FA | Borrar asset (signal borra el archivo) |
| GET | `projects/<uuid>/assets/<uuid>/raw` | **Público** | 302 a URL firmada; `?inline=1` devuelve bytes |
| POST | `projects/<uuid>/exports/docx` | Auth (sin 2FA) | Guarda un .docx generado en el cliente |
| GET | `projects/<uuid>/exports/docx/<uuid>/download` | Auth (sin 2FA) | 302 a la URL del .docx |
| GET/PUT | `projects/<uuid>/requirements` | 2FA | Brief del proyecto |
| GET | `projects/<uuid>/requirements/status` | 2FA | `{hasRequirements, missingFields}` |
| POST | `projects/<uuid>/requirements/attachments` | 2FA | Subir PDF/TXT/MD/DOC/DOCX (≤10 MB) |
| DELETE | `projects/<uuid>/requirements/attachments/<uuid>` | 2FA | Borrar adjunto |
| GET | `projects/<uuid>/requirements/attachments/<uuid>/content?mode=preview\|full&maxChars=` | 2FA | Texto extraído |
| POST | `projects/<uuid>/requirements/autofill` | 2FA | Rellena campos del brief desde adjuntos (heurístico, sin IA) |
| POST | `projects/<uuid>/cover/suggest` | 2FA | IA sugiere campos de portada (**ver bug §16**) |
| POST | `projects/<uuid>/prepare` | 2FA + rate limit IA | Crea/reutiliza `PrepareJob` (202) |
| POST | `projects/<uuid>/prepare/cancel` | 2FA | Cancela job activo |
| GET | `projects/<uuid>/prepare/status` | 2FA | Último job (o uno sintético `cancelled`) |
| GET | `projects/<uuid>/prepare/events` | 2FA | **SSE** del progreso |
| GET/POST | `projects/<uuid>/ai/messages` | 2FA + rate limit | Historial / enviar mensaje (`?stream=1`, `?compose=1`, `?async=1`) |
| GET | `projects/<uuid>/ai/messages/events` | 2FA | SSE de estados de mensajes (polling) |
| POST | `projects/<uuid>/ai/inline-edit` | 2FA + rate limit | **SSE** de edición sobre selección |
| POST | `projects/<uuid>/ai/document-selection` | 2FA | Edición sobre selección no-stream (legacy) |
| GET/POST | `user-templates` | 2FA | Plantillas del usuario |
| GET/PATCH/DELETE | `user-templates/<uuid>` | 2FA | Detalle; DELETE → 409 si un proyecto la usa |

### 5.5 Rate limiting

Dos mecanismos independientes:

1. **DRF `ScopedRateThrottle`** (por IP) en login, 2FA verify y 2FA recover.
2. **`projects/rate_limit.py`** — contador por usuario y minuto en la cache de Django (`cache.add` + `cache.incr`), límite `AI_RATE_LIMIT`. Claves: `<userId>:prepare`, `<userId>:ai_messages` (compartida por chat e inline-edit), `<userId>:cover-suggest`. Responde 429 `RATE_LIMITED`.

No hay `CACHES` configurado → se usa `LocMemCache`, que es **por proceso** (ver §16).

### 5.6 Señales

`projects/signals.py`: `post_delete` de `ProjectAsset` borra el archivo físico (S3 o disco). Errores se silencian a propósito. Registrado en `ProjectsConfig.ready()`.

`RequirementAttachment` y `ProjectDocxExport` **no** tienen señal: al borrar un proyecto en cascada, sus archivos quedan huérfanos en el storage (el endpoint de borrado de adjunto sí borra el archivo explícitamente).

---

## 6. Autenticación, sesiones, OAuth y 2FA

### 6.1 Sesiones

- `accounts.Session(token, user, two_factor_verified, expires_at, created_at)`.
- Token: `secrets.token_urlsafe(32)`. TTL fijo **2 horas** desde la creación (`new_session` en `accounts/views.py`). No hay renovación deslizante ni expiración por inactividad.
- `BearerSessionAuthentication`: busca la sesión por token; si expiró la borra y lanza 401. Deja `request.user = session.user` y **`request.auth = session`** (así los permisos pueden leer `two_factor_verified`).
- Frontend: token en `localStorage["wordy_api_token_v1"]`. Cualquier 401 con token enviado dispara el evento `pbm:session_expired` → `AuthContext` limpia y redirige a `/login?reason=session_expired&next=...`.

### 6.2 Login con contraseña

```mermaid
sequenceDiagram
    participant U as Usuario
    participant FE as Frontend /login
    participant API as POST /api/auth/login
    participant DB as DB

    U->>FE: email + password
    FE->>API: {email, password}
    API->>DB: User por email
    alt sin contraseña usable y con OAuth vinculado
        API-->>FE: 409 ACCOUNT_EXISTS_WITH_OAUTH {providers}
    else credenciales inválidas
        API-->>FE: 401 INVALID_CREDENTIALS
    else user.totp_enabled
        API->>DB: TwoFactorPendingChallenge(sha256(pending), +5 min)
        API-->>FE: 200 {requires_2fa:true, pendingToken, expiresAt}
        FE->>FE: sessionStorage["wordy_pending_2fa_v1"]
        FE->>U: /login/verify
    else
        API->>DB: Session(two_factor_verified=True, +2h)
        API-->>FE: 200 {user, token}
    end
```

`_finalize_login(user)` es el punto común usado por login, OAuth (`oauth/exchange`, `social-login`) y `link/complete`: **2FA se exige también tras OAuth**.

### 6.3 OAuth (Google y GitHub)

Flujo redirect (el principal):

1. `startGoogleOAuth()` / `startGithubOAuth()` (`frontend/lib/oauthRedirect.ts`) guardan `state`, proveedor y `next` en `sessionStorage` y redirigen al proveedor. Necesitan `NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID` / `NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID` en el frontend.
2. El proveedor vuelve a `/auth/callback` (debe estar en `OAUTH_REDIRECT_URIS` del backend).
3. `/auth/callback` llama `POST /api/auth/oauth/exchange {provider, code, redirectUri}`.
4. Backend intercambia el code (Google → `id_token` → `tokeninfo`, valida `aud` y `email_verified`; GitHub → `access_token` → `/user` + `/user/emails`, usa el email verificado primario).
5. Si existe usuario con ese email → se fusiona (marca `google_linked`/`github_linked`, rellena avatar/nombre vacíos). Si no → crea usuario con `auth_origin` del proveedor y sin contraseña.
6. `_finalize_login`.
7. En el frontend, si la sesión se creó y el usuario **no** tiene 2FA, `/auth/callback` lo envía a **`/login/offer-2fa?next=…`**, que ofrece activar 2FA en ese momento (embebe `TwoFactorEnrollWizard`) o continuar sin activarlo. Hoy solo se ofrece tras OAuth, no tras login con contraseña.

Variantes:
- **Vincular proveedor a la cuenta actual** (`account/oauth/link`): el email del proveedor debe coincidir con el de la cuenta (`OAUTH_EMAIL_MISMATCH` si no).
- **Agregar contraseña a una cuenta solo-OAuth**: `/login` recibe `ACCOUNT_EXISTS_WITH_OAUTH` → el usuario verifica con su proveedor (`auth/link/initiate`) → recibe `linkToken` (15 min, un solo uso) → `/auth/link/create-password` → `auth/link/complete` fija la contraseña e inicia sesión.
- Usuarios con `auth_origin != local` no pueden cambiar su email (`EMAIL_LOCKED`).

### 6.4 2FA (TOTP)

| Paso | Endpoint | Detalle |
|---|---|---|
| Enroll | `POST auth/2fa/enroll` | `pyotp.random_base32()`, guarda `totp_secret` (sin activar). Devuelve `secret`, `otpauthUri` (issuer `Wordy`) y `qrDataUrl` (PNG base64 generado con `qrcode`) |
| Confirm | `POST auth/2fa/confirm {code}` | Verifica con `valid_window=1`; genera 8 backup codes `xxxx-xxxx` (hasheados con `make_password`); `totp_enabled=True`; marca la sesión actual como verificada |
| Verify (login) | `POST auth/2fa/verify {pendingToken, code}` | Busca challenge por `sha256(pendingToken)` no expirado (410 `PENDING_2FA_EXPIRED`), valida TOTP (401 `INVALID_2FA_CODE`, el challenge sigue vivo), crea sesión verificada |
| Recover | `POST auth/2fa/recover {email, password, backupCode}` | Consume un backup code (acepta con o sin guion); devuelve `remainingBackupCodes` |
| Disable | `POST auth/2fa/disable {password, code}` | Borra secret y backup codes, revoca **las demás** sesiones |

`Session2FAVerified`: si el usuario tiene `totp_enabled` y la sesión no está verificada → 403 `2FA_VERIFICATION_REQUIRED`. El frontend (`pbmFetch`) emite `pbm:2fa_required` y `AuthContext` redirige a `/login/verify?reason=verify_required`.

Rutas frontend: `/login/verify`, `/login/recover`, `/login/offer-2fa` (oferta tras OAuth), `/account/security` (wizard con `TwoFactorEnrollWizard`, `TwoFactorEnrollStepper`, `OtpInput`, `BackupCodesPanel`).

### 6.5 Recuperación de contraseña

`/forgot-password` → `reset-request` devuelve `{token, expiresAt}` y el frontend construye el enlace (`resetLinkFromToken`) para `/reset-password?token=`. **No se envía email**; el token se expone en la respuesta siempre (aunque `.env.example` mencione `PASSWORD_RESET_EXPOSE_TOKEN`/`EMAIL_BACKEND`, eso no está implementado). Para un email inexistente responde `{ok:true}` sin token (no revela existencia).

---

## 7. La IA: proveedor, prompts, herramientas y flujos

### 7.1 Cliente del proveedor (`projects/ai_provider.py`)

Habla con cualquier API **OpenAI-compatible**. Endpoint derivado de `AI_API_URL`:
- `…/v1` → `…/v1/chat/completions`
- FIM (Fill-In-the-Middle, DeepSeek): `…/beta/completions`.

| Función | Modelo | Thinking | Stream | Uso |
|---|---|---|---|---|
| `chat_completion(system, user)` | `AI_MODEL_NAME` | no | no | chat simple legacy, cover suggest |
| `prepare_chat_completion(system, user)` | `AI_PREPARE_MODEL_NAME` | no | no | borrador monolítico (modo extensivo); `max_tokens ≤ 10240` |
| `reasoning_completion(...)` | parámetro | **sí** (`thinking:{type:enabled}` + `reasoning_effort`) | no | no usado en flujos actuales |
| `chat_completion_stream(system, user)` | `AI_MODEL_NAME` | no | sí | compose por sección, inline-edit |
| `document_completion_stream(...)` | parámetro | no | sí | fallback de prepare |
| `reasoning_completion_stream(...)` | parámetro | sí | sí | no usado en flujos actuales |
| `chat_completion_reasoning_with_tools(messages, tools, …, use_thinking)` | parámetro | si `use_thinking and reasoning_effort` | no | agente del chat y loop de tools de prepare (ambos con `use_thinking=False`) |
| `fim_completion_stream(prefix, suffix)` | `AI_MODEL_NAME` | n/a | sí | inline-edit modo `insert`; `max_tokens ≤ 4096`; 404 → `AI_FIM_UNAVAILABLE` |

Detalles:
- El parser de stream separa `delta.reasoning_content` (kind `thinking`) de `delta.content` (kind `content`). Los consumidores descartan `thinking`.
- Errores normalizados en `AIProviderError(code, message)`: `AI_PROVIDER_ERROR`, `AI_PROVIDER_TIMEOUT`, `AI_FIM_UNAVAILABLE`.
- `SystemExit` (timeout de gunicorn) se convierte en `AI_PROVIDER_TIMEOUT`.
- Las respuestas de los modelos pasan por `ai_output_sanitize.py` (elimina `<think>…</think>`, narración tipo "Ahora preparo…", tablas "Aspecto | Detalle", fences, etiquetas "Contenido:"; convierte `<sup>`/`<sub>` a caracteres Unicode de super/subíndice y quita etiquetas HTML inline como `<b>`, `<span>`). El frontend replica esa conversión al combinar secciones en `lib/editor-v2/sectionMarkdown.ts`.

### 7.2 Mapa de flujos de IA

```mermaid
flowchart TB
    subgraph Generación inicial
      P1["POST /prepare"] --> PJ["PrepareJob (hilo daemon)"]
      PJ -->|modo normal| L["_run_light_prepare_setup:<br/>estilos por defecto + portada + vaciar cuerpos"]
      PJ -->|modo extensivo high/xhigh| X["borrador monolítico ## por sección<br/>+ loop de tools (hasta 10 iteraciones)"]
      L --> FEc["Frontend /preparing:<br/>compose de cada sección en paralelo<br/>POST /ai/messages?stream=1&compose=1"]
    end
    subgraph Editor
      CH["Chat del editor<br/>POST /ai/messages?stream=1"] --> AG["run_agent_chat_stream<br/>(≤6 iteraciones, CHAT_TOOLS)"]
      AG --> PP["projectPatch (propuesta)"] --> AP["Usuario: Aplicar cambios<br/>→ PATCH /projects/<id>"]
      SEL["Toolbar de selección / Ctrl+K"] --> IE["POST /ai/inline-edit (SSE)<br/>replace → chat stream<br/>insert → FIM (fallback chat)"]
      AN["Panel Análisis"] --> CH
    end
    subgraph Wizard
      CS["/styles → POST /cover/suggest"]
      AF["/requirements → POST /requirements/autofill (sin IA)"]
    end
```

### 7.3 Generación inicial (`prepare`)

`POST /projects/<id>/prepare {reasoning: {effort}}`:
1. Exige requisitos: `objetivo` no vacío y al menos uno de `contexto|historias|documentos|ideas` (si no, 400 `REQUIREMENTS_REQUIRED` con `details.missingFields`).
2. Rate limit `prepare`.
3. Si hay un job `queued|running` lo devuelve (idempotente). Si no, crea `PrepareJob` y llama `enqueue_prepare_job` → `threading.Thread(daemon=True)`.

`run_prepare_job` (fases y progreso):

| Fase | Progreso | Mensaje |
|---|---|---|
| `receive` | 0 | Starting |
| `docs` | 40 | Preparing context |
| `sections` | 55 | Generating document |
| (normal) `sections` | 72 → 96 | Applying template and cover → Structure ready; drafting sections |
| (extensivo) `draft` | 72–94 | Generating draft |
| (extensivo) `thinking` | 82–93 | Completing with tools / Processing content (step N) |
| `draft` + `done` | 100 | Ready to edit |
| `failed` | 80 | Processing error (`error_code` = código del proveedor o `PROCESSING_FAILED`) |

Esfuerzo efectivo (`_effective_prepare_reasoning_effort`): `none|minimal|low` se elevan a `medium`. **Extensivo = `high` o `xhigh`.** El frontend envía `high` si el usuario activó "modo extensivo" y `none` (→ `medium`) en caso contrario.

**Modo normal** (`_run_light_prepare_setup`): no llama al LLM. Aplica perfil tipográfico por defecto según plantilla (tesis: Times New Roman 12 / 1.5; memo/carta: Calibri 11 / 1.15; resto: Calibri 11 / 1.5), renderiza la portada desde `thesis_cover`, y **vacía** los cuerpos de todas las secciones excepto portada, "Brief inicial", tabla de contenido y bibliografía. El frontend redacta después cada sección.

**Modo extensivo** (`_generate_prepare_draft`):
1. Borrador monolítico con `prepare_chat_completion` (markdown con `## <título>` por sección); si falla, fallback stream sin thinking.
2. Si el borrador es "sustancial" → `split_markdown_draft_into_section_bodies` → guarda y termina.
3. Si no, guarda lo que haya y entra al **loop de tools** (`_run_tool_calling_loop`, máx. 10 iteraciones, `tool_choice=auto`) con el system prompt `_system_prompt_for_prepare_tools` + bloque de formato académico (`build_format_prompt_section`).

Tools de prepare (`prepare_jobs.py`):

| Tool | Efecto |
|---|---|
| `set_document_style_profile` | Guarda `Project.editor_style_profile` (fuentes whitelist, 8–36 pt, interlineado 1–3, espaciado 0–72) |
| `set_cover_page_fields` | Fusiona campos en `thesis_cover` respetando `confidence == 1.0` (bloqueado por el usuario) y re-renderiza la sección de portada. Solo si la plantilla tiene layout de portada |
| `search_scholar` | Semantic Scholar → fallback CrossRef. Devuelve papers reales con `apa` ya formateado |
| `add_citation` | Agrega a `saved_citations` (dedup por APA, máx. 160, `source:"ai"`, guarda `scholar_id`) |
| `find_web_image` | Wikimedia Commons (licencia CC/PD, ≥400 px, ≤10 MB) → crea `ProjectAsset` → devuelve URL `/raw` |
| `create_diagram` | Mermaid → SVG vía Kroki → `ProjectAsset` (`image/svg+xml`) → URL `/raw` |
| `set_document_sections` | **Requerida**: `sections[{section_index, section_style?, content_blocks[] \| body_markdown}]` → markdown por sección + estilos en `body_pm`; marca `status=ready`, limpia `editor_document_pm` |

Reglas del system prompt (resumen): flujo obligatorio estilo → portada → (scholar/imágenes/diagramas/citas) → secciones; citas **biyectivas** (cada cita en texto ↔ un `add_citation` de un resultado real de `search_scholar`; si no hay resultados, sin citas); ≥4 párrafos por sección; prohibido Mermaid crudo o URLs en texto; máx. 18 llamadas de tools; contenido en español.

Post-proceso: `_sanitize_mermaid_in_body` convierte cualquier bloque Mermaid que quede en el texto a imagen (o lo elimina) y `prune_uncited_references` borra de `saved_citations` las citas cuyo apellido+año no aparecen en el texto.

Cancelación: `POST /prepare/cancel` marca `cancelled`; el hilo lo comprueba entre fases, cada 2 s en el stream y antes de cada iteración del loop.

### 7.4 Redacción por sección desde el frontend (modo normal)

En `/projects/<id>/preparing` (`composeDocumentBySections`):
1. Rellena "TABLA DE CONTENIDO" localmente (`buildTableOfContentsBody`).
2. Secciones objetivo = todas menos brief, portada, TOC y bibliografía (`sectionsForParallelGeneration`).
3. Prompt por sección con `buildParallelSectionPrompt` (español; incluye outline completo, contexto del brief, mínimo de párrafos — `plannedSections[].minParagraphs` o 3/6 según modo —, instrucción de usar `### subapartados`, tablas GFM, `[IMAGEN: términos en inglés]` y bloques ```mermaid).
4. Envía `POST /ai/messages?stream=1&compose=1` con **concurrencia 5** (normal) o **3** (extensivo), timeout 210 s / 360 s, 1–2 intentos.
5. Backend `run_compose_section_stream`: stream sin tools ni thinking; al final sustituye en paralelo (hasta 8 hilos) `[IMAGEN: …]` por imágenes de Wikimedia y bloques Mermaid por SVG de Kroki.
6. Genera la bibliografía con otra llamada compose y la convierte en citas (`parseBibliographyToCitations` + `mergeCitations`).
7. `PATCH` final con todas las secciones y `status: draft`, y navega a `/projects/<id>/edit`.

### 7.5 Agente del chat del editor (`ai_chat_agent.py` + `chat_tools.py`)

`POST /ai/messages?stream=1` (sin `compose`) → `run_agent_chat_stream`:
- System prompt `_agent_system_prompt`: identidad "Wordy", nombre del proyecto, formato activo, lista de secciones con conteo de palabras, y reglas: usar tools para acciones concretas, **las tools solo preparan propuestas**, responder 1–3 frases en español, nunca narrar el proceso.
- Loop de hasta **6 iteraciones** con `chat_completion_reasoning_with_tools(tool_choice="auto", use_thinking=False)`. El texto se "streamea" en trozos de 60 caracteres (la llamada en sí no es streaming).
- Cada tool ejecutada emite `tool_call_started` y `tool_call_result` con `projectPatch`.

| Tool del chat | `projectPatch` que produce |
|---|---|
| `get_document_outline` | `{}` (solo informa ids/títulos/palabras al modelo) |
| `apply_document_format(format_id)` | `{documentFormat}` |
| `apply_style_profile(font_family?, font_size_pt?, line_spacing?, margin_cm?)` | `{documentFormatOverrides}` (merge con los actuales) |
| `rewrite_section(section_id\|section_index, new_content)` | `{rewrittenSection:{id,title,body,bodyPreview}, remountFromMarkdown:true, imageInserts?}` |
| `add_citation(apa, title?, authors?, year?)` | `{savedCitations: [...actuales, nueva]}` |
| `update_thesis_cover(titulo, autor, institucion, carrera, tutor, ciudad, anio)` | `{thesisCover, sections}` |
| `set_project_name(name)` | `{name}` |
| `find_web_image(query, alt, section_id\|index\|title, caption?)` | `{imageInsert:{sectionId,url,alt,caption,assetId}}` (el asset **sí** se crea en el momento) |
| `create_diagram(mermaid_source, caption, section_id\|index)` | `{imageInsert:{…}}` (asset creado en el momento) |

En el frontend, `useEditorAIChat` acumula los patches (`mergeChatProjectPatches`) y al pulsar **"Aplicar cambios"** ejecuta `applyChatProjectPatch` (`frontend/lib/editor/applyChatProjectPatch.ts`): exporta un snapshot vivo del editor, fusiona secciones, hace `PATCH /projects/<id>` y decide si hay que **remontar** SuperDoc desde markdown (reescritura de sección, portada) o solo reaplicar estilos / insertar imágenes en el PM vivo.

El **Panel de Análisis** (`DocumentAnalysisPanel` + `useProjectDocumentAnalysis`) reutiliza el mismo stream del chat con un prompt de análisis (coherencia, gramática, estilo, estructura) y parsea la respuesta JSON (`parseDocumentAnalysisResponse`).

### 7.6 Edición inline sobre selección (`ProjectAIInlineEditView`)

`POST /ai/inline-edit {selectedText, action, customInstruction?, context:{before, after, sectionTitle, targetLanguage?}, mode: replace|insert}` → SSE.
- Acciones: `improve | shorten | expand | proofread | translate | custom`.
- No persiste nada en BD (latencia mínima).
- `replace`: `chat_completion_stream` sin thinking, prompt mínimo; cada delta se sanea (`_sanitize_inline_edit_response` quita eco de instrucciones en inglés, comillas envolventes, etc.).
- `insert`: FIM con `prefix = [# sección] + before + selectedText`, `suffix = after`; si el proveedor no tiene FIM (404) y aún no se emitió texto → fallback a chat.
- Envía un comentario SSE de 2 KB de padding al inicio para forzar el flush de proxies.

Frontend: `EditorSelectionAIToolbar` + `useEditorSelectionAIToolbar` + `streamInlineEdit` (`frontend/lib/projectApi.ts`); el texto sugerido se muestra y el usuario acepta/rechaza (`replaceSuperdocSelection`).

### 7.7 Portada sugerida por IA y autofill de requisitos

- `POST /cover/suggest`: construye prompt con requisitos, nombre/organización del usuario y portada actual (`build_cover_suggest_prompt`), pide JSON, lo fusiona con `merge_cover_from_ai` (respeta `confidence=1.0`) y re-renderiza la sección de portada. Lo usa `/projects/<id>/styles`.
- `POST /requirements/autofill`: **no usa IA**. Lee el texto de los adjuntos (decodificación ingenua de bytes) y reparte trozos del texto en los campos. `mergeMode`: `suggest | overwrite_empty | overwrite_all`.

### 7.8 Formatos académicos

`projects/document_formats.py` define `FORMATS` (`apa7`, `ieee`, `mla9`, `chicago_author_date`, `vancouver`) con página, cuerpo, headings, portada y citas. Default por plantilla (`FORMAT_DEFAULTS_BY_TEMPLATE`): tesis/informe/carta/blank → APA 7; propuesta/memo → IEEE; wiki → MLA 9. `get_format_spec(id, overrides)` hace deep-merge con `document_format_overrides`. Detalle de cada spec en `DESIGN.md §7`.

---

## 8. Flujo E2E de creación de un documento

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant N as /projects/new
    participant R as /projects/[id]/requirements
    participant S as /projects/[id]/styles
    participant P as /projects/[id]/preparing
    participant E as /projects/[id]/edit
    participant API as Backend

    U->>N: nombre + plantilla (+ secciones planificadas)
    N->>API: POST /projects {name, template}
    API-->>N: project (secciones de la plantilla, portada sembrada)
    N->>N: localStorage generation prefs (plannedSections)
    N->>R: router.replace
    U->>R: objetivo, contexto, ideas, audiencia, tono, adjuntos, modo extensivo
    R->>API: PUT /requirements, POST /attachments (n)
    R->>API: PATCH /projects {sections:[Brief inicial + plannedSections], status:review}
    alt plantilla con portada (thesis/report/proposal)
        R->>S: router.replace
        U->>S: edita portada / "Sugerir con IA"
        S->>API: POST /cover/suggest, PATCH /projects {thesisCover}
    end
    S->>P: router.replace
    P->>API: POST /prepare {reasoning:{effort}}
    P->>API: GET /prepare/events (SSE)
    API-->>P: job_started / progress / phase_changed / completed
    P->>API: N × POST /ai/messages?stream=1&compose=1 (pool 5 ó 3)
    P->>API: PATCH /projects {sections, savedCitations, status:draft}
    P->>E: router.replace
    E->>API: GET /projects/<id>
    U->>E: edita (autosave 900 ms → PATCH)
```

Puntos importantes:
- `resolveProjectFlowRoute` (`frontend/lib/projectRouting.ts`) decide a qué paso mandar al usuario al abrir `/projects/<id>`: `preparing` si hay creación en curso; `edit` si ya hay contenido generado; `requirements` si falta el brief; `styles` si la plantilla tiene secciones con estilo y no se configuraron; `preparing` si `status=review`; si no, `edit`.
- El brief se marca con la sección **"Brief inicial"** cuyo cuerpo contiene el centinela `[WORDY_BRIEF_OK]`. Esa sección no se genera con IA y se usa como contexto.
- El paso de requisitos **reemplaza todas las secciones** por `Brief inicial` + las secciones planificadas (el PATCH con `sections` borra las que no vengan). Las secciones se recrean con UUID nuevos.
- El estado de creación (`creating | retry_wait | completed`) se guarda en `localStorage["wordy_project_creation_state_v1"]` para que el sidebar muestre progreso y para reintentos.

---

## 9. Frontend (Next.js)

### 9.1 Stack

Next.js **16.2.4** (App Router), React **19.2.4**, TypeScript 5, Tailwind CSS v4 (`@tailwindcss/postcss`), framer-motion, lucide-react + react-icons + simple-icons, react-hook-form + zod, react-markdown + remark-gfm, @dnd-kit (reordenar), superdoc + @superdoc-dev/react, docx + jszip (export), lottie-react, react-google-recaptcha. `next.config.ts` transpila `superdoc` y `@superdoc-dev/react`, define los flags de compilación de Vue que necesita SuperDoc (`__VUE_OPTIONS_API__: true`, `__VUE_PROD_DEVTOOLS__: false`, `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false`) y habilita `turbopack: {}`.

Calidad: solo `npm run lint` (ESLint 9 + `eslint-config-next`). **No hay framework de tests ni typecheck dedicado** en el frontend (el build de Next sí tipa).

### 9.2 Rutas

| Ruta | Archivo | Notas |
|---|---|---|
| `/` | `app/page.tsx` | Landing |
| `/login`, `/login/verify`, `/login/recover`, `/login/offer-2fa` | `app/login/...` | Auth + 2FA (`offer-2fa`: invitación a activar 2FA tras OAuth) |
| `/register`, `/forgot-password`, `/reset-password` | `app/...` | |
| `/auth/callback`, `/auth/link/create-password` | `app/auth/...` | OAuth |
| `/explore`, `/legal` | `app/...` | `/privacy` y `/terms` redirigen a `/legal#…` |
| `/projects` | `app/(workspace)/projects/page.tsx` | Dashboard |
| `/projects/new` | `…/projects/new/page.tsx` | Paso 1 |
| `/projects/templates/new` | `…/projects/templates/new/page.tsx` | Crear plantilla de usuario |
| `/projects/[id]` | `…/[id]/page.tsx` | Redirige según `resolveProjectFlowRoute` |
| `/projects/[id]/requirements` | `…/[id]/requirements/page.tsx` | Paso 2 |
| `/projects/[id]/styles` | `…/[id]/styles/page.tsx` | Paso 3 (si aplica) |
| `/projects/[id]/preparing` | `…/[id]/preparing/page.tsx` | Paso 4 (orquestación de IA) |
| `/projects/[id]/edit` | `…/[id]/edit/page.tsx` → `ProjectEditorWorkspace` → `ProjectEditorWorkspaceV2` | Editor |
| `/projects/[id]/word/media/[...slug]` | route handler | Repara `src="word/media/asset_<hex>.png"` → 302 a `/raw?inline=1` |
| `/account`, `/account/{security,password,settings,language,activity,learning}` | `app/(workspace)/account/...` | Cuenta |
| `/help`, `/support`, `/sandbox-editor` | `app/(workspace)/...` | |
| `POST /api/projects/[id]/export/docx` | `app/api/.../route.ts` | Export DOCX asistido por IA (layout JSON → `docx`). Runtime Node. Requiere `AI_*` en el entorno del frontend. **No está referenciado por el cliente actual** |

Las rutas antiguas en español (`/proyectos/...`, `/cuenta/...`, `/explorar`) redirigen con 308 a las inglesas (`LEGACY_ROUTE_REDIRECTS` en `frontend/lib/routes.ts`). Usar siempre los helpers de `routes`.

### 9.3 Layouts y guardas

- `app/layout.tsx`: fuentes (Poppins + Source Serif 4 vía `next/font`), `<AuthProvider>`, `<ClientLayout>`.
- `ClientLayout`: muestra el `Header` global solo en páginas públicas (no en auth, workspace ni `/legal`).
- `app/(workspace)/layout.tsx`: **guarda de sesión**. Espera `sessionReady`; si no hay usuario → `/login?next=…`. Envuelve en `ProyectosShell` (sidebar + chrome del workspace).
- Regla: cualquier lógica dependiente de auth debe esperar `sessionReady` (es `false` hasta leer `localStorage`); redirigir antes causa errores de hidratación.

### 9.4 Capa de datos

- `lib/pbmApi.ts` — `pbmFetch<T>(path, {auth?, timeoutMs?=15000})`: base URL de `NEXT_PUBLIC_PBM_API_BASE` (o el default `https://api.wordy.lat`), añade Bearer, timeout con `AbortController`, convierte errores a `ApiError(code, status, details)` (`NETWORK`, `TIMEOUT`, o el `error.code` del backend). Emite `pbm:session_expired` y `pbm:2fa_required`.
- `lib/AuthContext.tsx` — `user`, `sessionReady`, `login(user, token)`, `logout()`, `updateProfile()`; bootstrap con `GET /api/auth/me`.
- `lib/projectsStorage.ts` — CRUD de proyectos con **fallback a caché local** (`wordy_projects_v1`, versión "slim" sin PM; si se llena el cuota guarda 24). Emite `wordy-projects-changed`.
- `lib/projectApi.ts` — requisitos, adjuntos, prepare (+SSE), mensajes IA (+SSE), inline-edit (SSE), assets.
- `lib/twoFactor.ts`, `lib/authAccounts.ts`, `lib/oauthRedirect.ts`, `lib/userTemplatesApi.ts`, `lib/templatesApi.ts`.
- Estado local auxiliar: ver `DATA.md §6`.

### 9.5 Hooks principales

| Hook | Responsabilidad |
|---|---|
| `hooks/ai/useEditorAIChat` | Estado del chat, envío, patches pendientes, aplicar |
| `hooks/ai/useAIChatStreaming` | Stream con reintentos (`TIMEOUT`, `NETWORK`, `AI_PROVIDER_*`) |
| `hooks/ai/useAIChatMessages`, `useAIChatContext`, `useAIChatActions` | Mensajes, contexto (selección/sección), acciones rápidas |
| `hooks/ai/useProjectDocumentAnalysis` | Panel de análisis |
| `hooks/editor/useEditorSelectionAIToolbar` | Toolbar flotante de selección + composer Ctrl+K |
| `hooks/editor/useActiveSection`, `useSectionContentStats`, `usePageInfo`, `useEditorZoom`, `useEditorSearch` | Navegación, estadísticas, páginas, zoom, buscar/reemplazar |
| `hooks/editor/useEditorChangeHistory`, `useDocumentSnapshots` | Historial y versiones (persisten en el proyecto) |

---

## 10. El editor (SuperDoc)

### 10.1 Piezas

- `SuperDocWorkspaceEditor` (`frontend/components/SuperDocWorkspaceEditor.tsx`): wrapper de `@superdoc-dev/react`. Recibe `markdown` **o** `jsonOverride`, `handleImageUpload`, `initialMedia`, `modules` (comentarios nativos desactivados). Si hay JSON sustancial lo usa; si no, monta un doc vacío y aplica el markdown (SuperDoc ignora `markdown` si se le pasa un `document`).
- `ProjectEditorWorkspaceV2` (`frontend/editor/workspace/`): orquesta todo — carga, autosave, ribbon (`EditorSuperDocRibbon`), header (`EditorWorkspaceHeader`), nav rail, paneles laterales (secciones, buscar, referencias, historial, análisis, chat), status bar, atajos, numeración de página, export.
- Documentación oficial de SuperDoc (priorizarla sobre leer `node_modules`): <https://docs.superdoc.dev/> · índice para LLMs: <https://docs.superdoc.dev/llms.txt>. Licencia **AGPL-3.0** (`lib/editor-v2/superdocLicense.ts`).

### 10.2 Modelo de documento y sincronización

```mermaid
flowchart LR
    DB1["ProjectSection.body<br/>(markdown por sección)"] -->|combineSectionsToMarkdown| BOOT{resolveEditorBootstrap}
    DB2["Project.editor_document_pm<br/>(ProseMirror JSON + _wordyMedia)"] --> BOOT
    BOOT -->|PM con ≥40 chars de texto| JSON[SuperDoc con jsonOverride]
    BOOT -->|si no| MD[SuperDoc desde markdown]
    JSON & MD --> ED((Editor vivo))
    ED -->|autosave 900 ms<br/>getJSON + getMarkdown| SPLIT[splitCombinedMarkdownToSectionBodies]
    SPLIT -->|PATCH sections + editorDocumentPm| DB1 & DB2
```

- **Bootstrap**: si `editor_document_pm` tiene texto real (`isSubstantivePmJson`, ≥40 caracteres) se carga el JSON; si no, se combina el markdown de las secciones (cada sección como `## Título`). Si el PM guardado está "vacío" pero las secciones tienen texto (`isStaleEmptyEditorPm`), se descarta y se limpia en el servidor.
- **Autosave** (`scheduleSave`, debounce `AUTO_SAVE_DEBOUNCE_MS = 900`): obtiene `getJSON()` y `getMarkdown()`, divide el markdown en cuerpos por sección según los títulos y hace `PATCH {name, editorSchemaVersion:1, sections?, editorDocumentPm?}`. Guardas anti-pérdida de contenido (`lib/editor-v2/documentContent.ts`):
  - No guarda nada si ni el PM ni el markdown son sustanciales y las secciones ya tenían texto.
  - **Solo envía `sections`** si el markdown es fiable (`shouldPersistMarkdownAsSectionBodies`: no es "solo encabezados", no pierde más del 55 % del texto) y el PM **no contiene imágenes** (`pmJsonHasImages`): con imágenes, `getMarkdown()` de SuperDoc suele exportar solo los `##`. En ese caso el PM es la fuente de verdad.
  - `mergeSectionsPreservingBodies` rechaza respuestas del servidor que vaciarían los cuerpos.
  - Al guardar el PM normaliza `_wordyMedia` y garantiza que cada nodo de imagen tenga una URL proxy HTTP(S).
  - `allowAutosaveRef` bloquea el autosave durante remounts.
- Tras guardar **no** se actualiza `editorDocumentPm` en el estado React: hacerlo provocaría que SuperDoc recargue el documento.
- Cuando la IA (prepare, chat) escribe markdown, el backend pone `editor_document_pm = {}` → la próxima carga parte del markdown.
- `ProjectSection.body_pm` guarda **metadatos de estilo** por sección (de `set_document_sections`), no el PM de la sección.

### 10.3 Estilos aplicados al documento

- `applyTemplateStylesToSuperdoc` / `applyAiStylesToSuperdoc` (`lib/editor/applySuperdocTemplateStyles.ts`): perfil de plantilla y `editor_style_profile` de la IA.
- `applyDocumentFormatToSuperdoc` (`lib/editor/applyDocumentFormatToSuperdoc.ts`) + `documentFormatSpec.ts`: aplica el formato académico + overrides.
- `reapplyEditorDocumentStyles`: se llama tras cambios de formato sin remount.
- Numeración de página: overlay visual (`applyPageNumbersOverlay`, capa `.wordy-page-numbers-layer` z-25) y campo PAGE real en el .docx exportado (`applyPageNumbersToExportedBlob`, `superdocPageNumbersDocx.ts`). Config por formato (`resolvePageNumbersConfig`).

### 10.4 Otras funciones del editor

Buscar/reemplazar (`superdocSearch.ts`, resaltado con CSS Custom Highlight API inyectada en runtime + fallback `<mark>`), estadísticas por sección y legibilidad de secciones (`documentSectionReadiness.ts`), índice/TOC (`tocUtils.ts`), zoom, tamaños de papel (Carta 816×1056 px, Oficio 816×1344 px, márgenes 96 px), historial de cambios (máx. 100 entradas) y snapshots restaurables (máx. 12).

---

## 11. Imágenes, assets y exportación DOCX

### 11.1 Ciclo de vida de una imagen

```mermaid
sequenceDiagram
    participant U as Usuario
    participant SD as SuperDoc
    participant WS as Workspace (handleImageUpload)
    participant API as POST /assets
    participant ST as S3 / disco

    U->>SD: pega / arrastra / inserta imagen
    SD->>WS: handleImageUpload(file)
    WS->>WS: valida MIME (png/jpeg/webp/gif) y ≤10 MB
    WS->>API: multipart file
    API->>ST: projects/<pid>/assets/<aid>/<nombre>
    API-->>WS: {asset.url = .../assets/<aid>/raw} (normalizada a https)
    WS->>WS: inlineUrl = url?inline=1
    WS->>SD: seedMediaOnEditor({"word/media/<file.name>": inlineUrl, "word/media/asset_<hex>.png": inlineUrl}) + hidratación
    WS-->>SD: return inlineUrl  (SuperDoc espera una URL, no una clave)
    Note over SD,WS: el nodo guarda src="word/media/<file.name>" · autosave guarda PM + `_wordyMedia` (clave → URL proxy)
```

- El PM guardado incluye `_wordyMedia` (`WORDY_MEDIA_KEY`): mapa `word/media/...` → URL `/raw`. Al cargar se rehidrata (`hydrateSuperdocMedia`, `preparePmJsonForSuperDoc`, observer de `src`).
- Imágenes generadas por IA llegan como markdown `![alt](…/raw)`; `buildMediaMapFromSectionBodies` construye el mapa.
- Si el navegador resuelve una ruta relativa `word/media/asset_<32hex>.png`, el route handler `/projects/[id]/word/media/[...slug]` reconstruye el UUID y redirige a `/raw?inline=1`.
- `/raw` es **público** (seguridad por UUID v4 no adivinable, mismo modelo que Notion/Linear). Con `?inline=1` **o** cuando el storage es filesystem (dev) sirve los bytes directamente con CORS y `Cache-Control: public, max-age=86400, immutable` (necesario para que SuperDoc pueda hacer `fetch` al precargar/exportar). Con object storage (S3) y sin `inline` responde 302 a la URL firmada con `Cache-Control: no-store`.
- Las URLs proxy deben ser `https://` en producción (si no, el navegador las bloquea como contenido mixto): el backend confía en `X-Forwarded-Proto` del ALB (`SECURE_PROXY_SSL_HEADER`, `USE_X_FORWARDED_HOST`) y el cliente además normaliza el esquema en `uploadProjectAsset` y `normalizeMediaMap`.
- SVG solo se admite cuando lo crea el backend (diagramas); los uploads de usuario no aceptan SVG (riesgo XSS).

### 11.2 Exportación DOCX

`handleExportWord` en el workspace:
1. `inlineMediaForDocxExport(inst)` incrusta temporalmente las imágenes.
2. `inst.export({triggerDownload:false})` → Blob .docx generado por SuperDoc.
3. `applyPageNumbersToExportedBlob` inserta el campo de número de página según el formato.
4. `POST /projects/<id>/exports/docx` (multipart) → `ProjectDocxExport` en storage → URL (firmada si hay object storage) → `window.open`.
5. Se registra en el historial de cambios.

`handleExportWordLocal` hace lo mismo pero descarga localmente sin subir. El route handler Next `POST /api/projects/[id]/export/docx` (layout JSON generado por IA → librería `docx`) es una ruta alternativa no conectada a la UI.

---

## 12. Streaming (SSE)

Formato: `event: <nombre>\ndata: <json compacto>\n\n`. Headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `X-Accel-Buffering: no` (y `Content-Encoding: identity` en inline-edit). El renderer DRF `EventStreamRenderer` existe solo para content negotiation.

| Endpoint | Eventos | Mecánica |
|---|---|---|
| `GET /prepare/events` | `job_started`, `progress`, `phase_changed`, `completed`, `failed`, `ping` (cada 20 s) | Polling a BD cada 0.25 s comparando `updated_at`; termina en estado final |
| `POST /ai/messages?stream=1` | `message_started`, `message_delta {delta, response}`, `tool_call_started`, `tool_call_result {projectPatch}`, `message_completed {response, appliedActions}`, `message_failed {errorCode}` | Generador del agente |
| `POST /ai/messages?stream=1&compose=1` | `message_started`, `message_delta`, `message_completed`, `message_failed` | Stream directo del LLM |
| `POST /ai/inline-edit` | padding, `started`, `connecting {engine: fim\|chat\|chat_fallback}`, `delta {delta, text}`, `completed {text}`, `failed` | Stream directo del LLM |
| `GET /ai/messages/events` | `ping`, `message_started`, `message_completed`, `message_failed` | Polling cada 1 s, **sin condición de salida** |

El frontend consume con `fetch` + `ReadableStream` (no `EventSource`, porque necesita el header Authorization), en `streamPrepareEvents`, `sendAiEditMessageStream` y `streamInlineEdit` (`frontend/lib/projectApi.ts`). `/preparing` además hace polling de `/prepare/status` como respaldo.

---

## 13. Configuración y variables de entorno

### 13.1 Backend (`backend/.env`, `.env.local`)

| Variable | Requerida | Default | Uso |
|---|---|---|---|
| `SECRET_KEY` | prod | `django-insecure-dev-key` | Django |
| `DJANGO_ENV` | | `development` | `production` desactiva DEBUG y CORS abierto |
| `DJANGO_DEBUG` | | según env | |
| `DJANGO_ALLOWED_HOSTS` | | `localhost,127.0.0.1,.railway.app` (default heredado en `settings.py`) | En AWS: `api.wordy.lat` (task definition) |
| `CORS_ALLOWED_ORIGINS` | | default heredado en `settings.py` (localhost + dominio viejo) | En AWS: `https://wordy.lat,https://www.wordy.lat` |
| `CORS_ALLOW_ALL_ORIGINS` | | `1` fuera de prod | |
| `DATABASE_URL` o `DB_NAME/DB_USER/DB_PASSWORD/DB_HOST/DB_PORT` | sí (no tests) | `pbm/pbm_user/pbm_password@localhost:5432` | PostgreSQL. `DB_SSLMODE`, `DB_CONN_MAX_AGE` (60) |
| `USE_SQLITE_FOR_TESTS` | | | Forzar SQLite |
| `ENVIRONMENT` | **sí** | = `DJANGO_ENV` | `development\|staging\|production` |
| `AI_API_KEY` | **sí** | — | |
| `AI_API_URL` | **sí** | — | Base OpenAI-compatible (`…/v1`) |
| `AI_MODEL_NAME` | **sí** | — | Modelo para chat/inline/compose |
| `AI_PREPARE_MODEL_NAME` | | `deepseek-v4-pro` | Modelo para prepare |
| `AI_PREPARE_REASONING_EFFORT` | | `low` | `none\|minimal\|low\|medium\|high\|xhigh` |
| `AI_TIMEOUT` | | `60000` | ms (100–300000) |
| `AI_RATE_LIMIT` | | `120` | req/min/usuario |
| `AI_MAX_TOKENS` | | `4096` | |
| `AI_TEMPERATURE` | | `0.2` | 0–1 |
| `GOOGLE_OAUTH_CLIENT_ID` / `_SECRET` | para Google | | |
| `GITHUB_OAUTH_CLIENT_ID` / `_SECRET` | para GitHub | | |
| `OAUTH_REDIRECT_URIS` | | default heredado en `settings.py` (localhost + dominio viejo) | Lista blanca exacta. En AWS: `https://wordy.lat/auth/callback,https://www.wordy.lat/auth/callback` |
| `PUBLIC_API_BASE_URL` | recomendado prod | `http://127.0.0.1:8000` | Base para URLs `/raw` construidas sin `request` (hilos de prepare) |
| `AWS_*` / `R2_*` | prod | | Ver §3.3 |
| `GUNICORN_*` | | ver `backend/docker/entrypoint.sh` | En AWS: `GunicornWorkers`/`GunicornThreads` en `production.params` |

> `.env.example` incluye variables de referencia que **no** se leen en el código (`JWT_*`, `RATE_LIMIT_*`, `EMAIL_*`, `PASSWORD_RESET_EXPOSE_TOKEN`, `FRONTEND_PUBLIC_URL`). Nunca pongas claves reales en `.env.example`.

### 13.2 Frontend (`frontend/.env`, `.env.local`)

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_PBM_API_BASE` | Base del backend. Sin ella `pbmFetch` usa `https://api.wordy.lat`; el route handler `word/media` usa `http://127.0.0.1:8000` |
| `NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID`, `NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID` | Inicio de OAuth (sin ellas el botón no inicia el flujo) |
| `NEXT_PUBLIC_OAUTH_REDIRECT_URI` | Redirect URI; por defecto `<origin>/auth/callback`. Debe estar en `OAUTH_REDIRECT_URIS` del backend |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | reCAPTCHA en `/login` y `/register` |
| `NEXT_PUBLIC_EDITOR_DEBUG` | Activa `editorDebugLog` (logs de carga/autosave del editor) |
| `AI_API_KEY`, `AI_API_URL`, `AI_MODEL_NAME` (+ `AI_MAX_TOKENS`, `AI_TEMPERATURE`, `AI_TIMEOUT`) (server-only) | Solo para el route handler `/api/projects/[id]/export/docx` |

### 13.3 Comandos

```bash
# Backend (desde backend/)
python -m venv .venv && .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
python manage.py test                                   # toda la suite (SQLite)
python manage.py test projects.tests.test_ai_provider   # un módulo

# Frontend (desde frontend/)
npm install
npm run dev | npm run lint | npm run build | npm run start
```

Cobertura (desde la raíz, venv activo): ver `CLAUDE.md` (`coverage/backend/.coveragerc`).

---

## 14. Pruebas y calidad

- Backend: `accounts/tests` (API, autenticación, excepciones, managers, 2FA) y `projects/tests` (~27 módulos: endpoints de IA, provider, prepare jobs/tools, formatos, portada, assets, export, sanitizadores, Mermaid, rate limit…). Última ejecución documentada: **298 tests OK**. Los tests nunca llaman al LLM real (config dummy + mocks).
- Plan y evidencias de pruebas (ISO/IEC/IEEE 29119): `docs/pruebas/` (README, INFORME-COMPLETO-PRUEBAS, REGISTRO-CASOS-DE-PRUEBA, métricas, scripts JMeter/k6/latencia) y la página **Resultados de pruebas** de la wiki. Resumen de la última campaña (2026-05-20, producción): 15 casos aprobados, 2 con observaciones (TC-W3C-02, TC-A11Y-01); `/api/health` p50 128 ms / p95 562 ms; Lighthouse Performance 96, Accessibility 86; TLS válido.
- Issues de casos de prueba: plantilla `.github/ISSUE_TEMPLATE/caso-de-prueba.yml`, etiqueta `test-case`.
- Requisitos y escenarios de calidad (wiki): RF001–RF036, 11 RNF, EC001–EC012. Metas clave: auth < 2 s (p95), 100 % HTTPS, sesión expira a los 30 min de inactividad, cobertura ≥ 80 %, disponibilidad ≥ 99 %, consultas < 500 ms.

---

## 15. Proceso de desarrollo

- Metodología **Kanban** en GitHub Projects: tablero "HerramientaPBM" (<https://github.com/users/T0m4s1n/projects/1>) con columnas Backlog → To Do → In Progress → Review/Testing → Done.
- Flujo de ramas: `feat/<tema>` → PR a `main` en `T0m4s1n/Herramienta_Optimizacion_PBM`.
- Backlog técnico vigente: [`PLANNING_PROXIMAS_TAREAS.md`](../PLANNING_PROXIMAS_TAREAS.md) (tareas independientes y dependientes).
- Guía rápida para agentes: `CLAUDE.md` / `AGENTS.md`; skills en `.agents/skills/`.
- Documentación funcional (requisitos, historias de usuario, escenarios de calidad, vistas): wiki del repo.

---

## 16. Limitaciones e issues conocidos

Verificados contra el código en la fecha de revisión. Úsalos como checklist antes de asumir que algo "funciona".

| # | Área | Problema | Ubicación |
|---|---|---|---|
| 1 | IA / portada | `ProjectCoverSuggestView` usa `result.content` (el objeto tiene `.text`), `Project` no está importado en `ai_views.py` y `exc.message` no existe en `AIProviderError` → el endpoint `/cover/suggest` falla con 500 | `backend/projects/ai_views.py` (~L453–473) |
| 2 | Trabajos en segundo plano | Prepare y mensajes `?async=1` corren en hilos daemon dentro de gunicorn. Un redeploy/reinicio los mata y el job queda en `running` para siempre (el siguiente `POST /prepare` lo devuelve como activo) | `prepare_jobs.enqueue_prepare_job`, `ai_messages.enqueue_ai_message` |
| 3 | Rate limit | Usa `LocMemCache` (sin `CACHES` configurado): el contador es por proceso, así que con 2 workers el límite real es ~2× | `projects/rate_limit.py` |
| 4 | SSE | Cada stream ocupa un hilo de gunicorn (8 en total). `/ai/messages/events` nunca termina por sí mismo | `ai_views.py` |
| 5 | Sesiones | TTL fijo de 2 h, sin expiración por inactividad (RNF/EC004 piden 30 min de inactividad) | `accounts/views.new_session` |
| 6 | Reset de contraseña | Token devuelto en el JSON, no se envía email; TTL 60 min (EC003 pide < 15 min) | `ResetRequestView` |
| 7 | 2FA | Cuentas solo-OAuth con 2FA no pueden desactivarlo ni usar `recover` (ambos exigen contraseña) | `TwoFactorDisableView`, `TwoFactorRecoverView` |
| 8 | 2FA | `exports/docx` usa solo `IsAuthenticated` (sin `Session2FAVerified`) | `project_export_views.py` |
| 9 | Adjuntos | Extracción de texto de PDF/DOCX es decodificación de bytes (no hay `pypdf`); el autofill no usa IA | `_read_attachment_text`, `_build_autofill_payload` |
| 10 | Storage | Borrar un proyecto deja huérfanos los archivos de `RequirementAttachment` y `ProjectDocxExport` | `signals.py` solo cubre `ProjectAsset` |
| 11 | Frontend | Default de API inconsistente: `pbmFetch` → `https://api.wordy.lat`; route `word/media` → `127.0.0.1:8000` | `lib/pbmApi.ts`, `app/(workspace)/projects/[id]/word/media/...` |
| 12 | Frontend | Route handler `/api/projects/[id]/export/docx` no usado por la UI | `frontend/app/api/...` |
| 13 | Datos | `rebuild_project_content` / `Project.content` es texto plano derivado; no usarlo como fuente de verdad | `projects/views.py` |
| 14 | Plantillas | Títulos de tesis sin tildes ("INTRODUCCION", "METODOLOGIA"); las comparaciones normalizan acentos y mayúsculas | `templates.py`, `normalize_section_key` |
| 15 | Licencia | SuperDoc es AGPL-3.0 | `lib/editor-v2/superdocLicense.ts` |

Trabajo planificado relacionado (ver `PLANNING_PROXIMAS_TAREAS.md`): estilos del flujo 2FA, z-index del header del editor, plantilla de tesis con guías por sección, referencias APA estructuradas (modelo `Reference`), generación APA nativa con tools, anexos con scraping + R2.

---

## 17. Recetas: dónde tocar para…

| Quiero… | Toca |
|---|---|
| Añadir un endpoint protegido | Vista `APIView` con `permission_classes = [IsAuthenticated, Session2FAVerified]`, `get_project_for_user`, `error_response`; registrar en `projects/urls.py` **sin slash final**; añadir el código de error a `ApiErrorCode` en `frontend/lib/pbmApi.ts`; test en `projects/tests/` |
| Añadir una plantilla built-in | `projects/templates.py` (títulos), `Project.TEMPLATE_CHOICES`, `FORMAT_DEFAULTS_BY_TEMPLATE`, opcional `SECTION_STYLE_PROFILES`/`SECTION_COVER_LAYOUT`; frontend `lib/projectTypes.ts`, `lib/documentStructure.ts` (`TEMPLATE_SECTION_TITLES`), `WordTemplatePicker` |
| Añadir un formato académico | `projects/document_formats.py` (`FORMATS`, `FORMAT_CHOICES`), enum en `chat_tools.apply_document_format`; frontend `lib/editor/documentFormatSpec.ts`, `lib/citations/formatters/` |
| Añadir una tool al chat | Schema en `CHAT_TOOLS` + handler en `dispatch_chat_tool` (devuelve `(texto, label, projectPatch)`) + `tool_args_preview`; si el patch trae un campo nuevo, manejarlo en `frontend/lib/editor/applyChatProjectPatch.ts` |
| Añadir una tool a prepare | Definición en `prepare_jobs.py`, incluirla en `_BASE_PREPARE_TOOLS`/`_FAST_PREPARE_TOOLS`, rama en `_run_tool_calling_loop`, implementación en `prepare_tools.py` |
| Cambiar prompts | Prepare: `_system_prompt_for_prepare_tools`, `_system_prompt_for_prepare_stream_fallback`; compose por sección: `buildParallelSectionPrompt` (frontend) + `run_compose_section_stream`; chat: `_agent_system_prompt`; inline: `_INLINE_EDIT_ACTION_INSTRUCTIONS` |
| Activar/desactivar "thinking" | Parámetros `reasoning_effort`/`use_thinking` en `ai_provider.py` (hoy desactivado en chat, inline y prepare) |
| Cambiar persistencia del editor | `scheduleSave` en `ProjectEditorWorkspaceV2.tsx`, `lib/editor-v2/documentContent.ts`, `lib/editor-v2/sectionMarkdown.ts` |
| Cambiar estilos visuales globales | `frontend/app/globals.css` (tokens) — ver `DESIGN.md` |
