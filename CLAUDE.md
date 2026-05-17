# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. `AGENTS.md` at the repo root has the same information for other coding agents.

## Repo shape

Monorepo with two top-level apps:

- `frontend/` — Next.js 16.2.4 (App Router), React 19, Tailwind v4, TypeScript. Alias `@/*` → `frontend/*`.
- `backend/` — Django 5.1 + DRF 3.15. Two apps: `accounts` (auth) and `projects` (core business + AI).

## Agent skills para desarrollo

- Este repo incluye skills en `.agents/skills/` para acelerar tareas comunes durante el desarrollo.
- Al iniciar una tarea, prioriza elegir una skill según el tipo de trabajo:
  - Frontend/UI: `frontend-design`, `shadcn`, `ui-ux-pro-max`, `next-best-practices`
  - Backend/API: `django-patterns`, `api-design-principles`
  - Descubrimiento y diseño: `brainstorming`, `extract-design-system`, `find-skills`
  - Documentos Office: `docx`, `xlsx`
- Si una tarea no encaja con una skill específica, usa flujo normal y documenta decisiones clave en PR/commits.

## Common commands

### Frontend (http://localhost:3000)

```bash
cd frontend
npm install
npm run dev        # dev server
npm run lint       # ESLint — only QA script available; no typecheck, no test framework
npm run build      # production build
npm run start      # production server
```

### Backend (http://localhost:8000) — `manage.py` must run from `backend/`

```bash
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1     # PowerShell; or `source .venv/bin/activate`
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

### Tests (backend) — auto-switch to SQLite, no Postgres needed

```bash
cd backend
python manage.py test                                       # all tests
python manage.py test projects.tests.test_ai_provider       # one module
python manage.py test projects.tests.test_ai_provider.ClassName.test_method   # one test
```

Coverage report (from repo root, venv active):

```bash
python -m coverage run --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage backend/manage.py test
python -m coverage report --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage
python -m coverage html --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage -d coverage/backend/html
```

## Backend config / env

- Env precedence: `.env.local` > `.env` > hardcoded defaults. Both files are merged; neither overrides real system env vars.
- PostgreSQL required for the dev server (`DATABASE_URL` or `DB_NAME`/`DB_USER`/`DB_PASSWORD`/`DB_HOST`/`DB_PORT`). Optional: `USE_SQLITE_FOR_TESTS=1` in `.env` for tests.
- **Tests auto-switch to SQLite** — no PostgreSQL needed for `python manage.py test` (forced via `"test" in sys.argv` in `settings.py`).
- AI config is validated **strictly at startup** by `backend/ai_config.py` (`AI_API_KEY`, `AI_API_URL`, `AI_MODEL_NAME`, etc.). A missing `.env` crashes the dev server. Tests auto-inject dummies.
- In non-production, `.env` is re-read per request; test failures with weird AI errors usually mean a stale or conflicting `.env`.

### Media storage (uploads de usuarios)

- Por defecto los archivos van a `backend/media/` (filesystem local).
- **En Railway el filesystem es efímero** — cada redeploy borra los uploads. Para producción usamos S3-compatible storage (Cloudflare R2 recomendado; también AWS S3, Backblaze B2, MinIO).
- Para activar object storage en Railway, agregar estas env vars al servicio backend:

  ```
  AWS_STORAGE_BUCKET_NAME   # o R2_BUCKET, ej: wordy-prod-assets
  AWS_S3_ACCESS_KEY_ID      # o R2_ACCESS_KEY_ID
  AWS_S3_SECRET_ACCESS_KEY  # o R2_SECRET_ACCESS_KEY
  AWS_S3_ENDPOINT_URL       # o R2_ENDPOINT, ej: https://<account>.r2.cloudflarestorage.com (requerido para R2/B2)
  AWS_S3_CUSTOM_DOMAIN      # o R2_PUBLIC_HOST (opcional, ej: assets.tudominio.com)
  AWS_S3_REGION_NAME        # default "auto" para R2; AWS pide "us-east-1" etc.
  AWS_QUERYSTRING_AUTH      # default "1": URLs firmadas con expiración para attachments privados
  ```

- El switch es automático: si `AWS_STORAGE_BUCKET_NAME` (o `R2_BUCKET`) está vacío, cae a filesystem.
- Tests siempre usan filesystem → no necesitan credenciales de R2 aunque estén configuradas en el entorno.

## Architecture — things that take multiple files to see

### Auth

- Custom user model `accounts.User` (UUID pk, email as username).
- Sessions are **opaque bearer tokens** stored in `accounts.Session` — not JWT. DRF authentication class is `BearerSessionAuthentication`.
- Frontend stores the token in `localStorage` under `wordy_api_token_v1` and sends it as `Authorization: Bearer <token>`.

### API surface

- All endpoints live under `/api/` (see `backend/backend/urls.py` and `backend/projects/urls.py`).
- OpenAPI: `/api/schema/`, Swagger UI at `/api/docs/`, ReDoc at `/api/redoc/`.
- Health check: `GET /api/health`.
- Two SSE streaming endpoints power the AI features:
  - `/api/projects/<uuid>/ai/messages?stream=1` — AI chat stream.
  - `/api/projects/<uuid>/prepare/events` — prepare-job progress stream.
- Backend base URL defaults to a hosted Railway deployment unless `NEXT_PUBLIC_PBM_API_BASE` is set.

### Projects app shape

- `projects/views.py` — CRUD on projects/templates.
- `projects/ai_views.py`, `ai_provider.py`, `ai_messages.py` — AI chat, inline edit, document-selection, autofill, prepare jobs (long-running async tasks with cancel/status/events).
- `projects/asset_views.py` — per-project uploaded assets (storage backend depends on env, see above).
- `projects/user_template_views.py` — user-owned templates separate from built-in templates.
- Project model uses UUID pks and template/status enums declared on the class (`TEMPLATE_*`, `STATUS_*`).

### Frontend conventions

- Stateful/client-only code requires `'use client'`.
- Auth-aware flows must wait for `sessionReady` from `AuthContext` (in `frontend/lib/AuthContext.tsx`). It's `false` until `localStorage` is read on the client; redirecting before it flips causes hydration mismatches.
- `frontend/lib/` holds API clients and shared state; `frontend/components/` holds shared UI; `frontend/editor/` holds the editor workspace.
- No test framework is configured for the frontend.

## Deployment (Railway)

- `backend/railway.json` defines prod start: `migrate --noinput && collectstatic --noinput && gunicorn` with gthread workers.
- Static files: Whitenoise + `CompressedManifestStaticFilesStorage`.
- For prod media on Railway, set `AWS_STORAGE_BUCKET_NAME` (or `R2_BUCKET`) plus the matching `AWS_S3_*` / `R2_*` credentials; otherwise uploads land on the ephemeral container filesystem and disappear on redeploy.
