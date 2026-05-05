# AGENTS.md — Herramienta de Optimización PBM

## Monorepo layout

- `frontend/` — Next.js 16.2.4 (App Router), Tailwind v4, `@/*` alias → `frontend/*`
- `backend/` — Django 5.1 + DRF 3.15, two Django apps: `accounts` (auth) and `projects` (core business + AI)

## Agent skills para desarrollo

- Este repo incluye skills en `.agents/skills/` para acelerar tareas comunes durante el desarrollo.
- Al iniciar una tarea, prioriza elegir una skill según el tipo de trabajo:
  - Frontend/UI: `frontend-design`, `shadcn`, `ui-ux-pro-max`, `next-best-practices`
  - Backend/API: `django-patterns`, `api-design-principles`
  - Descubrimiento y diseño: `brainstorming`, `extract-design-system`, `find-skills`
  - Documentos Office: `docx`, `xlsx`
- Si una tarea no encaja con una skill específica, usa flujo normal y documenta decisiones clave en PR/commits.

## Dev commands

```bash
# Frontend (http://localhost:3000)
cd frontend
npm install
npm run dev
npm run lint                     # ESLint only; no typecheck or test scripts exist
npm run build                    # Production build
npm run start                   # Production server

# Backend (http://localhost:8000) — must be in backend/ for manage.py to work
cd backend
python manage.py migrate
python manage.py runserver
```

## Backend env / config

- `.env.local` > `.env` > hardcoded defaults. Both are merged, never override system env vars.
- PostgreSQL is required for dev server (configure via `DATABASE_URL` or `DB_NAME`/`DB_USER`/…). Set `USE_SQLITE_FOR_TESTS=1` in `.env` for tests.
- **Tests auto-switch to SQLite** — no PostgreSQL needed for `python manage.py test`.
- AI config (`AI_API_KEY`, `AI_API_URL`, `AI_MODEL_NAME`, etc.) is **validated strictly at startup** via `backend/ai_config.py`. Test mode auto-injects dummy values; a missing `.env` in dev will crash the server.
- `backend/ai_config.py` auto-reloads `.env` changes on each request (non-production only); if tests fail unexpectedly check that your `.env` AI variables aren't interfering.

## Running tests

```bash
cd backend
python manage.py test                 # all tests (SQLite)

# Coverage (from repo root, venv active):
python -m coverage run --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage backend/manage.py test
python -m coverage report --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage
python -m coverage html --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage -d coverage/backend/html
```

## Auth

- Custom Django user model: `accounts.User` (UUID pk, email as username).
- Sessions are opaque bearer tokens stored in `accounts.Session` (NOT JWT). Frontend stores token in `localStorage` key `wordy_api_token_v1`.
- API calls include `Authorization: Bearer <token>`; the DRF auth class is `BearerSessionAuthentication`.

## API

- All endpoints under `/api/` (see `backend/urls.py`).
- OpenAPI docs: `/api/docs/` (Swagger), `/api/redoc/`, `/api/schema/`.
- SSE streaming endpoints exist for AI chat (`/api/projects/<uuid>/ai/messages?stream=1`) and prepare jobs (`/api/projects/<uuid>/prepare/events`).
- The frontend defaults to a hosted Railway backend unless `NEXT_PUBLIC_PBM_API_BASE` is set.

## Frontend conventions

- Stateful client code must use `'use client'` directive.
- Auth flows must respect `sessionReady` from `AuthContext` — it's `false` until `localStorage` is read on the client; redirecting before it's `true` causes hydration mismatches.
- Components live in `frontend/components/`, API/state logic in `frontend/lib/`.
- No test framework is configured for the frontend.

## Deployment (Railway)

- `backend/railway.json` defines the prod start command: `migrate --noinput && collectstatic --noinput && gunicorn` with gthread workers.
- Health check: `GET /api/health`.
- Static files are served via Whitenoise with `CompressedManifestStaticFilesStorage`.
