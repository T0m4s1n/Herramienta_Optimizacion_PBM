# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. `AGENTS.md` at the repo root has the same information for other coding agents.

**Full end-to-end documentation lives in `docs/`** — read these before exploring the code:
- `docs/ARCHITECTURE.md` — infra, backend/frontend structure, auth/2FA, every AI flow (prompts, tools, SSE), editor sync, known issues, "where to change X" recipes.
- `docs/DATA.md` — all models, JSON field schemas, API contracts, client storage keys, error codes, migrations.
- `docs/DESIGN.md` — design tokens, typography, components/class recipes, academic document formats, editor anatomy.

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

- Custom user model `accounts.User` (UUID pk, email as username). Fields: `totp_secret`, `totp_enabled`.
- Sessions are **opaque bearer tokens** stored in `accounts.Session` — not JWT. DRF authentication class is `BearerSessionAuthentication`. Session field: `two_factor_verified`.
- Frontend stores the token in `localStorage` under `wordy_api_token_v1` and sends it as `Authorization: Bearer <token>`.

### 2FA (TOTP)

The 2FA flow spans several files and must be understood as a whole:

**Backend:**
- `accounts/totp.py` — pure TOTP helpers (`generate_totp_secret`, `verify_totp`, `build_qr_data_url`, `generate_backup_codes`, `consume_backup_code`, `sha256_hex`).
- `accounts/models.py` — two new models: `UserBackupCode` (bcrypt-hashed one-time codes) and `TwoFactorPendingChallenge` (SHA-256 hashed token, 5-min TTL).
- `accounts/permissions.py` — `Session2FAVerified` DRF permission. Returns 403 `2FA_VERIFICATION_REQUIRED` if `user.totp_enabled` and `session.two_factor_verified=False`. Applied to all `projects/*` views (`[IsAuthenticated, Session2FAVerified]`).
- `accounts/views.py` — `LoginView` bifurcates: if `user.totp_enabled`, creates a `TwoFactorPendingChallenge` and returns `{requires_2fa, pendingToken}` instead of a session. Same logic in `_finalize_login()` reused by OAuth views.
- New endpoints (no trailing slash): `POST /api/auth/2fa/verify`, `/enroll`, `/confirm`, `/recover`, `/disable`.

**Frontend:**
- `frontend/lib/twoFactor.ts` — API client for all 5 endpoints. Pending state stored in `sessionStorage` key `wordy_pending_2fa_v1`.
- `frontend/lib/authAccounts.ts` — `loginWithPassword` returns a discriminated union: `{ ok:true, kind:'session', user, token }` | `{ ok:true, kind:'requires_2fa', pendingToken, expiresAt }` | `{ ok:false }`.
- Login page redirects to `/login/verify` on `requires_2fa`; recover flow is at `/login/recover`.
- `/account/security` — enroll/disable wizard using `TwoFactorEnrollWizard`, `OtpInput`, `BackupCodesPanel` components.

### API surface

- All endpoints live under `/api/` (see `backend/backend/urls.py` and `backend/projects/urls.py`).
- **No trailing slashes** on any endpoint — Django's `APPEND_SLASH=False` is the convention used throughout.
- OpenAPI: `/api/schema/`, Swagger UI at `/api/docs/`, ReDoc at `/api/redoc/`.
- Health check: `GET /api/health`.
- Two SSE streaming endpoints power the AI features:
  - `/api/projects/<uuid>/ai/messages?stream=1` — AI chat stream.
  - `/api/projects/<uuid>/prepare/events` — prepare-job progress stream.
- 2FA endpoints: `POST /api/auth/2fa/{verify,enroll,confirm,recover,disable}`.
- Backend base URL defaults to the AWS production API (`https://api.wordy.lat`) unless `NEXT_PUBLIC_PBM_API_BASE` is set.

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
- `FloatingWorkspacePageHeading` requires `backHref: string` (required, not optional) — omitting it causes a React `href=undefined` error.
- No test framework is configured for the frontend.

### SuperDoc (frontend DOCX editor)

- Project documents are edited with **SuperDoc** (`superdoc`, `@superdoc-dev/react`). To understand export, images, `handleImageUpload`, `jsonOverride`, collaboration, etc., **prioritize the official docs**: [https://docs.superdoc.dev/](https://docs.superdoc.dev/) (agent/LLM index: [https://docs.superdoc.dev/llms.txt](https://docs.superdoc.dev/llms.txt)).
- Do not rely only on `node_modules/superdoc` for API or product behavior; the official docs are usually more up to date than the minified bundle.
- Integration in this repo: `frontend/components/SuperDocWorkspaceEditor.tsx`, `frontend/editor/workspace/ProjectEditorWorkspaceV2.tsx`, helpers in `frontend/lib/editor/superdoc*.ts` (media persisted in `_wordyMedia`, assets via `POST /api/projects/<id>/assets`).

## Deployment (AWS — target of the Railway migration)

- Full guide: `infra/aws/README.md`. IaC is CloudFormation: `infra/aws/cloudformation/bootstrap.yaml` (one-off: ECR, Secrets Manager, GitHub OIDC + deploy roles) and `app.yaml` (VPC, ALB, ECS Fargate backend/frontend, RDS PostgreSQL, S3 media).
- `.github/workflows/deploy-aws.yml` deploys on push to `develop` (AWS deploys go through `develop`, not `main`): backend tests → build/push images to ECR (tag = git SHA) → `manage.py migrate` as a one-off ECS task with the new image → `cloudformation deploy`. Non-secret config lives in `infra/aws/config/production.params`.
- Images: `backend/Dockerfile` (collectstatic at build, entrypoint `web|migrate`) and `frontend/Dockerfile` (Next standalone, enabled by `NEXT_OUTPUT_STANDALONE=1`; `NEXT_PUBLIC_*` are build args).
- `backend/backend/middleware.py` answers `/api/health` before host validation (ALB health checks use the task IP as Host). Keep it first in `MIDDLEWARE`.
- Migrations run before the rolling update while the old code still serves traffic: keep them backward compatible.

## Deployment (Railway)

- `backend/railway.json` defines prod start: `migrate --noinput && collectstatic --noinput && gunicorn` with gthread workers.
- Static files: Whitenoise + `CompressedManifestStaticFilesStorage`.
- For prod media on Railway, set `AWS_STORAGE_BUCKET_NAME` (or `R2_BUCKET`) plus the matching `AWS_S3_*` / `R2_*` credentials; otherwise uploads land on the ephemeral container filesystem and disappear on redeploy.
