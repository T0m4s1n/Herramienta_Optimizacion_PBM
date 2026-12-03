# Datos — Wordy (Herramienta de Optimización PBM)

> Modelos, esquemas JSON, contratos de API, almacenamiento de archivos y estado del cliente.
> Para la arquitectura y los flujos ver [`ARCHITECTURE.md`](ARCHITECTURE.md); para la UI ver [`DESIGN.md`](DESIGN.md).
>
> Última revisión contra el código: 2026-12-01 (rama `main`, commit `437d79d`).

---

## Índice

1. [Panorama y diagrama ER](#1-panorama-y-diagrama-er)
2. [App `accounts`](#2-app-accounts)
3. [App `projects`](#3-app-projects)
4. [Esquemas de los campos JSON](#4-esquemas-de-los-campos-json)
5. [Contratos de la API](#5-contratos-de-la-api)
6. [Estado en el cliente (localStorage / sessionStorage)](#6-estado-en-el-cliente)
7. [Almacenamiento de archivos](#7-almacenamiento-de-archivos)
8. [Catálogos estáticos (plantillas, formatos, portadas)](#8-catálogos-estáticos)
9. [Códigos de error](#9-códigos-de-error)
10. [Migraciones](#10-migraciones)
11. [Reglas de integridad y límites](#11-reglas-de-integridad-y-límites)

---

## 1. Panorama y diagrama ER

- Motor: **PostgreSQL** en dev/prod (psycopg 3); **SQLite** en tests (automático).
- Todas las PK de negocio son **UUID v4** (`Session`, `Preferences`, `PasswordResetToken`, `AccountLinkToken` usan el `BigAutoField` por defecto).
- Mucho estado del documento vive en **campos JSON de `Project`** (no en tablas normalizadas): citas, portada, perfil de estilo, overrides de formato, historial, snapshots y el JSON ProseMirror.
- Todas las fechas en UTC (`USE_TZ=True`, `TIME_ZONE='UTC'`). La API serializa ISO-8601 con `Z` en endpoints de IA y `datetime.isoformat()` en el resto.
- Las claves JSON de la API son **camelCase**; los campos de modelo son **snake_case**.

```mermaid
erDiagram
    User ||--o| Preferences : "1:1"
    User ||--o{ Session : tiene
    User ||--o{ PasswordResetToken : tiene
    User ||--o{ AccountLinkToken : tiene
    User ||--o{ UserBackupCode : tiene
    User ||--o{ TwoFactorPendingChallenge : tiene
    User ||--o{ Project : "owner (CASCADE)"
    User ||--o{ UserDocumentTemplate : "owner (CASCADE)"
    User |o--o{ ProjectAsset : "uploaded_by (SET_NULL)"
    User |o--o{ ProjectDocxExport : "uploaded_by (SET_NULL)"
    Project ||--o{ ProjectSection : "sections (orden position,id)"
    Project ||--o| ProjectRequirements : "1:1"
    ProjectRequirements ||--o{ RequirementAttachment : attachments
    Project ||--o{ ProjectAsset : assets
    Project ||--o{ ProjectDocxExport : docx_exports
    Project ||--o{ PrepareJob : prepare_jobs
    Project ||--o{ AIMessage : ai_messages
    Project }o..o| UserDocumentTemplate : "template = 'user:<uuid>' (referencia por string, sin FK)"
```

Borrar un `User` borra en cascada todo lo suyo (proyectos, secciones, jobs, mensajes, plantillas, sesiones…). Borrar un `Project` borra secciones, requisitos, adjuntos, assets, exports, jobs y mensajes (los archivos físicos: ver §7.3).

---

## 2. App `accounts`

Archivo: `backend/accounts/models.py`. `AUTH_USER_MODEL = "accounts.User"`.

### 2.1 `User` (`AbstractBaseUser` + `PermissionsMixin`)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `email` | EmailField unique | `USERNAME_FIELD`; se guarda en minúsculas (`save()` y manager) |
| `name` | Char(150) | `REQUIRED_FIELDS = ["name"]` |
| `phone` | Char(30) null | |
| `organization` | Char(150) null | Se usa para sembrar `university` en la portada |
| `avatar_url` | Text null | `https://…` (OAuth) o `data:image/…` (subida local en el cliente) |
| `is_active`, `is_staff` | bool | `is_superuser` viene de `PermissionsMixin` |
| `auth_origin` | Char(20) | `local` \| `google` \| `github` (`User.AuthOrigin`). No-local ⇒ email no editable |
| `google_linked`, `github_linked` | bool | Proveedores vinculados |
| `github_login` | Char(39) null | @usuario de GitHub |
| `totp_secret` | Char(64) null | Base32; se fija en enroll, se borra en disable |
| `totp_enabled` | bool | `True` solo tras confirm |
| `password` | (heredado) | `set_unusable_password()` para cuentas creadas por OAuth |
| `created_at`, `updated_at` | DateTime | |

Manager: `create_user(email, password=None, **extra)` (sin contraseña ⇒ inutilizable), `create_superuser`.

### 2.2 `Session`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | BigAuto | |
| `token` | Char(512) unique | `secrets.token_urlsafe(32)` en texto plano |
| `user` | FK User (CASCADE) | related `sessions` |
| `two_factor_verified` | bool | `True` en login sin 2FA, tras verify/recover y tras confirm (sesión actual) |
| `expires_at` | DateTime | creación + 2 h |
| `created_at` | DateTime | |

### 2.3 Otros modelos de cuenta

| Modelo | Campos | Comportamiento |
|---|---|---|
| `Preferences` | `user` (1:1), `weekly_digest` (bool), timestamps | Se crea en register/OAuth; `GET/PATCH /account/preferences` |
| `PasswordResetToken` | `token` (Char 512 unique, plano), `user`, `email`, `expires_at` (+60 min), `created_at` | Se borra al consumir |
| `AccountLinkToken` | `token` (plano), `user`, `email`, `expires_at` (+15 min), `used_at`, `created_at` | Un solo uso; para fijar contraseña en cuentas solo-OAuth |
| `UserBackupCode` | `id` UUID, `user`, `code_hash` (Char 256, `make_password`), `used_at`, `created_at`; índice `(user, used_at)` | 8 por usuario; se regeneran (y se borran los viejos) en cada confirm |
| `TwoFactorPendingChallenge` | `id` UUID, `user`, `token_hash` (Char 64 unique, SHA-256 del pendingToken), `expires_at` (+5 min), `created_at` | Se borra al verificar; `cleanup_expired(user)` antes de crear uno nuevo |

### 2.4 Usuario público (lo que ve el frontend)

`UserPublicSerializer` → objeto `user` de todas las respuestas de auth:

```json
{
  "email": "ana@ejemplo.com",
  "name": "Ana Pérez",
  "phone": null,
  "organization": "Universidad X",
  "avatarUrl": "https://…",
  "socialProviders": ["google", "github"],
  "emailEditable": true,
  "githubLogin": "anaperez",
  "totpEnabled": false
}
```

`emailEditable = (auth_origin == "local")`. El frontend lo normaliza en `normalizeUser()` (`frontend/lib/AuthContext.tsx`); avatares que no sean `data:image/` ni `http(s)://` se descartan.

---

## 3. App `projects`

Archivo: `backend/projects/models.py`.

### 3.1 `Project`

| Campo | Tipo | Default | Notas |
|---|---|---|---|
| `id` | UUID PK | uuid4 | |
| `owner` | FK User (CASCADE) | | related `projects` |
| `owner_email` | EmailField, index | | Copia en minúsculas de `owner.email` (se sincroniza en `save()` y al cambiar email en `ProfileView`) |
| `name` | Char(200) | | |
| `template` | Char(48) | | Built-in (`blank, report, proposal, wiki, thesis, memo, carta`) **o** `user:<uuid>` |
| `status` | Char(20) | `draft` | `draft \| review \| ready` (ver §3.2) |
| `content` | Text | `""` | Texto plano **derivado** (concatenación de cuerpos o texto del PM). No es fuente de verdad |
| `editor_document_pm` | JSON | `{}` | Documento ProseMirror unificado de SuperDoc + `_wordyMedia`. Ver §4.1 |
| `editor_schema_version` | PositiveSmallInt | 1 | 1–32767 |
| `saved_citations` | JSON list | `[]` | Biblioteca de referencias. Ver §4.4 |
| `editor_style_profile` | JSON | `{}` | Tipografía global elegida por IA/defaults. Ver §4.3 |
| `thesis_cover` | JSON | `{}` | Campos de portada con `confidence`. Ver §4.2 |
| `document_format` | Char(32) | `apa7` | `apa7 \| ieee \| mla9 \| chicago_author_date \| vancouver` |
| `document_format_overrides` | JSON | `{}` | Deep-merge sobre el spec del formato. Ver §4.5 |
| `editor_change_history` | JSON list | `[]` | ≤100 entradas. Ver §4.6 |
| `editor_document_snapshots` | JSON list | `[]` | ≤12 versiones restaurables. Ver §4.7 |
| `created_at`, `updated_at` | DateTime | | `updated_at` (auto_now) ordena el listado |

Constantes en la clase: `TEMPLATE_*`, `TEMPLATE_CHOICES`, `STATUS_*`, `STATUS_CHOICES`. El campo `template` **no** tiene `choices` en BD (admite `user:<uuid>`).

### 3.2 Ciclo de vida de `Project.status`

```mermaid
stateDiagram-v2
    [*] --> draft: POST /projects
    draft --> review: requisitos guardados (PATCH desde /requirements)
    review --> ready: prepare extensivo aplica borrador / set_document_sections
    review --> draft: prepare normal (_run_light_prepare_setup) o fin del compose en /preparing
    ready --> draft: PATCH status (frontend tras componer)
    draft --> draft: edición/autosave
```

El frontend usa `status=review` como señal de "generación pendiente" (`resolveProjectFlowRoute`). `ready` lo pone el backend cuando la IA escribió el documento completo.

### 3.3 `ProjectSection`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | El cliente puede enviar un id propio (UUID) al crear vía PATCH |
| `project` | FK Project (CASCADE) | related `sections` |
| `title` | Char(200) | |
| `body` | Text | **Markdown** de la sección (sin el `## título`) |
| `body_pm` | JSON | **Metadatos de estilo** de la sección (no es PM). Ver §4.8 |
| `position` | PositiveInt, index | 0-based. `Meta.ordering = ["position", "id"]` |

Secciones especiales (por título normalizado sin tildes y en mayúsculas):
- **"Brief inicial"** (o cualquiera cuyo cuerpo contenga `[WORDY_BRIEF_OK]`): brief del usuario; nunca se genera con IA.
- **Portada**: `PORTADA` (thesis) o `RESUMEN` (report/proposal); su cuerpo se renderiza desde `thesis_cover`.
- **TABLA DE CONTENIDO / ÍNDICE**: se rellena localmente con la lista de secciones.
- **BIBLIOGRAFÍA / REFERENCIAS / REFERENCES**: se genera aparte y alimenta `saved_citations`.

### 3.4 `ProjectRequirements` (brief)

1:1 con `Project` (related `requirements`). Campos de texto libre: `contexto`, `historias`, `documentos`, `ideas`, `objetivo`, `audiencia`, `tono` (Char 40; valores usados: `formal`, `neutral`, `casual`), `updated_at`.

"Tiene requisitos" (`_requirements_status`) ⇔ `objetivo` no vacío **y** al menos uno de `contexto | historias | documentos | ideas` no vacío. Si no, `missingFields` lista los que faltan.

### 3.5 `RequirementAttachment`

| Campo | Notas |
|---|---|
| `id` UUID, `requirements` FK (CASCADE, related `attachments`) | |
| `file` | `projects/<projectId>/requirements/<attachmentId>/<nombre_saneado>` (max_length 255) |
| `filename`, `mime_type`, `size_bytes`, `uploaded_at` | MIME permitidos: `application/pdf`, `text/plain`, `text/markdown`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`. Máx. 10 MB |

### 3.6 `ProjectAsset`

Imágenes (y SVG de diagramas generados por el backend) incrustadas en el documento.

| Campo | Notas |
|---|---|
| `id` UUID, `project` FK (CASCADE, related `assets`) | |
| `uploaded_by` FK User (SET_NULL) | null para assets creados por la IA |
| `kind` | `image \| file` (hoy siempre `image`) |
| `file` | `projects/<projectId>/assets/<assetId>/<nombre_saneado>` |
| `original_filename`, `mime_type`, `size_bytes` | Upload de usuario: `image/png, image/jpeg, image/jpg, image/webp, image/gif`, ≤10 MB. IA: además `image/svg+xml` (Kroki) |
| `width`, `height` | Opcionales (1–20000), enviados por el cliente |
| `alt_text` | ≤300; en imágenes de Wikimedia incluye la atribución y licencia |
| `created_at` | Índices `(project, kind)` y `(project, created_at)`; orden `-created_at` |

Nombres generados por la IA: `wikimedia_<8hex>.<ext>`, `diagram_<8hex>.svg`.

### 3.7 `ProjectDocxExport`

Snapshot .docx generado en el navegador y subido. `file` → `projects/<projectId>/exports/<exportId>/<nombre>.docx` (fuerza extensión). `original_filename`, `mime_type` (docx o `application/msword`), `size_bytes` (≤10 MB), `uploaded_by`, `created_at` (orden `-created_at`).

### 3.8 `UserDocumentTemplate`

| Campo | Notas |
|---|---|
| `id` UUID, `owner` FK (CASCADE, related `document_templates`) | |
| `name` (≤200), `description`, `structure_hint` | `structure_hint`: pista libre para la IA |
| `sections` | JSON list `[{ "title": str, "minParagraphs": int(1..12, default 3) }]`, mínimo 1 |
| `created_at`, `updated_at` | |

Se referencia desde `Project.template = "user:<uuid>"` (regex de UUID v1–8 en `template_refs.py`). Al crear el proyecto se copian **solo los títulos**. No se puede borrar mientras algún proyecto del usuario la use (409 `CONFLICT`).

### 3.9 `PrepareJob`

| Campo | Valores / notas |
|---|---|
| `id` UUID, `project` FK (CASCADE, related `prepare_jobs`) | |
| `status` | `queued → running → done \| failed \| cancelled` |
| `phase` | `receive → docs → sections → (thinking) → draft` |
| `progress` | 0–100 (acotado en `_set_job_state`) |
| `message` | ≤200, texto de estado (en inglés) |
| `started_at`, `finished_at`, `updated_at` | `updated_at` se fija manualmente en cada `update()` para que el SSE detecte cambios |
| `error_code` | `AI_PROVIDER_ERROR`, `AI_PROVIDER_TIMEOUT`, `PROCESSING_FAILED`, … |
| `reasoning_effort` | Lo que pidió el cliente (`none…xhigh`); el efectivo se calcula en el hilo |
| `reasoning_text` | Hoy siempre vacío (thinking desactivado) |
| `current_section_index` | Sección que está escribiendo el loop de tools |

Solo puede haber un job `queued|running` por proyecto (la vista devuelve el existente).

### 3.10 `AIMessage`

| Campo | Valores / notas |
|---|---|
| `id` UUID, `project` FK (CASCADE, related `ai_messages`) | |
| `role` | `user \| assistant \| system` (en la práctica siempre `user`; la respuesta va en `response`) |
| `prompt` | Prompt enviado (en compose: el prompt completo de la sección) |
| `response` | Respuesta final saneada |
| `scope_mode` | `document \| selection`; `selected_text` si es `selection` |
| `status` | `queued → running → done \| failed` |
| `error_code`, `reasoning_effort` | |
| `created_at`, `updated_at` | |

El endpoint de inline-edit **no** crea `AIMessage`. El chat por stream y el compose sí (un registro por mensaje/sección).

---

## 4. Esquemas de los campos JSON

### 4.1 `Project.editor_document_pm`

Documento ProseMirror exportado por SuperDoc (`editor.getJSON()`), más una clave propia:

```json
{
  "type": "doc",
  "content": [ { "type": "paragraph", "content": [ { "type": "text", "text": "…" } ] }, … ],
  "_wordyMedia": {
    "word/media/<nombre-original>.png": "https://<api>/api/projects/<pid>/assets/<aid>/raw?inline=1",
    "word/media/asset_<32hex>.png": "https://<api>/api/projects/<pid>/assets/<aid>/raw?inline=1"
  }
}
```

- Se considera "sustancial" si `type=="doc"`, `content` no vacío y ≥40 caracteres de texto visible (`isSubstantivePmJson`). Un PM no sustancial se ignora al cargar y se limpia en el servidor.
- El backend lo resetea a `{}` siempre que la IA reescribe secciones (prepare, `_apply_draft_to_project`, `set_document_sections`). El frontend también lo vacía al remontar desde markdown.
- `_wordyMedia` (`WORDY_MEDIA_KEY` en `frontend/lib/editor/superdocImageMedia.ts`) mapea las claves de media de SuperDoc (`word/media/<nombre-de-archivo>`, más la clave estable `word/media/asset_<uuid-sin-guiones>.png`) a URLs proxy HTTP(S). Los valores **siempre** son URLs (nunca otra clave `word/media/…` ni `blob:`/`data:`); `normalizeMediaMap` las sanea y las pasa a `https`. Si falta una entrada, se reconstruye la URL desde la clave `asset_<hex>` (`reconstructAssetUrlFromKey`).
- Cuando el documento tiene imágenes, el PM es la fuente de verdad: el autosave no sobrescribe `ProjectSection.body` con el markdown exportado (ver ARCHITECTURE §10.2).

### 4.2 `Project.thesis_cover`

```json
{
  "layoutId": "thesis_ucc",
  "title": "SISTEMA DE …", "author1": "ANA PÉREZ", "author2": "",
  "advisor": "Asesor: Juan Gómez", "university": "UNIVERSIDAD COOPERATIVA DE COLOMBIA",
  "faculty": "", "program": "", "city": "PASTO", "year": "2026",
  "fields": { "title": "…", "author1": "…", "...": "…" },
  "confidence": { "title": 0.85, "year": 0.95, "author1": 0.65, "university": 1.0 },
  "bodyMarkdown": "…opcional, portada libre (layout freeform)…"
}
```

- Campos canónicos (`COVER_FIELD_IDS`): `title, author1, author2, advisor, university, faculty, program, city, year`. Se guardan **duplicados** en la raíz y en `fields` (`_sync_cover_fields`).
- `confidence` ∈ [0, 1]. **`1.0` = confirmado por el usuario: la IA no puede sobrescribirlo** (`merge_cover_from_ai` lo salta y limita la confianza de la IA a 0.99). Los PATCH del usuario (`merge_cover_from_request`) sí pueden poner 1.0.
- Semilla al crear (`build_cover_seed`): `title` = nombre del proyecto en mayúsculas (0.85), `year` = año actual (0.95), `author1` = nombre del usuario (0.65), `university` = organización del usuario en layout `thesis_ucc` (0.55). Sin placeholders.
- Si hay `bodyMarkdown`, se usa tal cual como cuerpo de la portada.
- Layouts: `thesis_ucc`, `report_simple`, `freeform` (§8.3).
- En el frontend: `ThesisCoverWithConfidence` (`frontend/lib/thesisCoverContent.ts`).

### 4.3 `Project.editor_style_profile`

Fijado por la tool `set_document_style_profile` o por `_default_style_profile_args`:

```json
{
  "baseFontFamily": "Times New Roman",
  "baseFontSizePt": 12,
  "baseLineHeight": 1.5,
  "headingFontFamily": "Times New Roman",
  "paragraphSpacingPt": 6
}
```

Validación: fuentes en `{Times New Roman, Arial, Calibri, Cambria, Georgia, Verdana, Helvetica, Courier New}`; tamaño 8–36; interlineado 1–3; espaciado 0–72. Vacío ⇒ se usan los estilos fijos de la plantilla.

### 4.4 `Project.saved_citations`

Lista (≤160) de:

```json
{
  "id": "uuid",
  "apa": "Apellido, N. (2023). Título. Revista. https://doi.org/…",
  "authors": "Smith, J., & Doe, A.",
  "title": "…",
  "year": "2023",
  "url": "https://doi.org/…",
  "doi": "10.…",
  "notes": "",
  "source": "user | ai",
  "savedAt": "2026-…T…",
  "scholar_id": "…solo en citas añadidas por prepare desde Semantic Scholar…"
}
```

Normalización en `PATCH` (`citations_normalize.py`): `apa` obligatorio (≥3, ≤3800), ids únicos (si falta se genera), recortes: authors 400, title 600, year 32, url 2048, doi 256, notes 600. `savedCitations: null` ⇒ lista vacía. **Ojo:** la normalización del PATCH no conserva `scholar_id`.

La IA (prepare) deduplica por `apa` (case-insensitive) y luego **poda** las citas no referenciadas en el texto (`prune_uncited_references`: apellido del primer autor + año dentro de una ventana de ~90 caracteres).

Formateadores en el cliente: `frontend/lib/citations/formatters/{apa7,ieee,mla9}.ts`.

### 4.5 `Project.document_format_overrides`

Deep-merge sobre el spec del formato (`get_format_spec`). Claves que produce hoy el chat (`apply_style_profile`):

```json
{
  "body": { "fontFamily": "Arial", "fontSize": 11, "lineSpacing": 1.5 },
  "page": { "marginCm": 2.5 }
}
```

Nota: el spec de backend usa snake_case (`font_family_default`, `margin_cm`), mientras que los overrides del chat usan camelCase; el cliente los interpreta en `frontend/lib/editor/documentFormatSpec.ts` (`resolveDocumentBodyStyle`, `resolvePageMarginCm`). `null` en el PATCH ⇒ `{}`.

### 4.6 `Project.editor_change_history`

```json
[ { "id": "uuid", "text": "Exportaste el documento a Word (.docx)", "createdAt": "ISO" } ]
```

≤100 entradas, `text` ≤500. Se normaliza en `editor_change_history.py`.

### 4.7 `Project.editor_document_snapshots`

```json
[ {
  "id": "uuid", "label": "Antes de aplicar cambios de IA", "reason": "manual | …", "createdAt": "ISO",
  "data": {
    "name": "…",
    "sections": [ { "id": "…", "title": "…", "body": "…", "bodyPm": {} } ],
    "editorDocumentPm": {},
    "documentFormat": "apa7",
    "documentFormatOverrides": {},
    "savedCitations": [],
    "thesisCover": {},
    "editorStyleProfile": {}
  }
} ]
```

≤12 snapshots, ≤80 secciones por snapshot, `label` ≤200 (obligatorio), `reason` ≤40. La caché local del frontend guarda los snapshots sin `editorDocumentPm`.

### 4.8 `ProjectSection.body_pm`

Metadatos de estilo producidos por `set_document_sections` (`extract_section_style_data`):

```json
{
  "version": 1,
  "section_style": { "fontFamily": "Times New Roman", "fontSizePt": 12, "alignment": "justify", "bold": false, "italic": false, "spacingBeforePt": 0 },
  "block_styles": [ null, { "alignment": "center", "bold": true }, … ]
}
```

`block_styles[i]` corresponde al bloque i de `content_blocks`. `{}` si no hay estilos. Rangos: tamaño 8–36, `spacingBeforePt` 0–144, alineación `left|center|right|justify`.

### 4.9 `content_blocks` (entrada de la tool `set_document_sections`)

Se convierten a markdown con `blocks_to_markdown` (`document_blocks.py`):

| `type` | Campos | Markdown resultante |
|---|---|---|
| `heading` | `text`, `level` 1–6 | `### texto` |
| `paragraph`, `styled_paragraph` | `text` | párrafo |
| `bullet_list` | `items[]` | `- item` |
| `numbered_list` | `items[]` | `1. item` |
| `blockquote` | `text` | `> texto` |
| `table` | `headers[]`, `rows[][]` | tabla GFM (escapa `|`) |
| `image`, `diagram` | `url`, `alt`, `caption` | `![alt](url)` + `*caption*` |

Alternativa legacy: `body_markdown` por sección.

---

## 5. Contratos de la API

Convenciones: base `/api/`, **sin slash final**, JSON camelCase, auth `Authorization: Bearer <token>`, errores `{"error": {"code", "message", ...}}`.

### 5.1 Auth

```http
POST /api/auth/register      {"email","name","password(≥8)"}         → 201 {user, token}
POST /api/auth/login         {"email","password"}                     → 200 {user, token}
                                                                       | 200 {requires_2fa:true, pendingToken, expiresAt(ms)}
POST /api/auth/2fa/verify    {"pendingToken","code"}                  → 200 {user, token}
POST /api/auth/2fa/enroll                                             → 200 {secret, qrDataUrl, otpauthUri}
POST /api/auth/2fa/confirm   {"code"}                                 → 200 {ok, backupCodes[8]}
POST /api/auth/2fa/recover   {"email","password","backupCode"}        → 200 {user, token, remainingBackupCodes}
POST /api/auth/2fa/disable   {"password","code"}                      → 200 {ok}
POST /api/auth/oauth/exchange {"provider":"google|github","code","redirectUri"} → igual que login
POST /api/auth/social-login  {"provider","idToken"|"accessToken"}     → igual que login
POST /api/auth/link/initiate {"email","provider","code","redirectUri"} → 200 {linkToken}
POST /api/auth/link/complete {"linkToken","newPassword"}              → igual que login
GET  /api/auth/me                                                     → 200 {user}
POST /api/auth/logout                                                 → 200 {ok}
POST /api/auth/password/reset-request {"email"}                       → 200 {ok, token?, expiresAt?}
GET  /api/auth/password/reset-validate?token=                         → 200 {ok, email} | 400 INVALID | 410 EXPIRED
POST /api/auth/password/reset-consume {"token","newPassword"}         → 200 {ok}
PATCH /api/account/profile   {email?, name?, phone?, organization?, avatarUrl?} → 200 {user}
POST /api/account/oauth/link {"provider","code","redirectUri"}        → 200 {user}
POST /api/account/password/change {"currentPassword","newPassword"}   → 200 {ok}
GET|PATCH /api/account/preferences {weeklyDigest?}                    → 200 {weeklyDigest}
DELETE /api/account          {confirmText?: "ELIMINAR"}               → 200 {ok, deletedProjects}
```

Frontend: `loginWithPassword` devuelve la unión `{ok:true, kind:'session', user, token} | {ok:true, kind:'requires_2fa', pendingToken, expiresAt} | {ok:false, …}`.

### 5.2 Proyecto (respuesta)

`ProjectSerializer` — forma de `project` en `GET/POST/PATCH /api/projects[/<id>]` y de cada item de `GET /api/projects`:

```json
{
  "id": "uuid",
  "ownerEmail": "ana@ejemplo.com",
  "name": "Mi tesis",
  "template": "thesis",
  "status": "draft",
  "content": "texto plano derivado…",
  "editorDocumentPm": {},
  "editorSchemaVersion": 1,
  "savedCitations": [],
  "editorStyleProfile": {},
  "thesisCover": {},
  "documentFormat": "apa7",
  "documentFormatOverrides": {},
  "editorChangeHistory": [],
  "editorDocumentSnapshots": [],
  "sections": [ { "id": "uuid", "title": "PORTADA", "body": "…", "bodyPm": {} } ],
  "createdAt": "ISO",
  "updatedAt": "ISO"
}
```

Tipo TS equivalente: `Project` / `ProjectSection` / `ProjectSavedCitation` en `frontend/lib/projectTypes.ts`.

### 5.3 Crear y actualizar proyecto

`POST /api/projects {"name", "template"}`:
1. Valida plantilla (built-in o `user:<uuid>` del usuario).
2. Títulos: los de la plantilla; `blank` ⇒ `["Contenido principal"]`; `user:` ⇒ títulos de la plantilla de usuario.
3. `document_format` = default de la plantilla.
4. Crea secciones con `position` en orden; siembra cuerpos con estilo (`seed_section_body`).
5. Si la plantilla tiene portada (thesis → `PORTADA`, report/proposal → `RESUMEN`) crea `thesis_cover` semilla y renderiza el cuerpo.

`PATCH /api/projects/<id>` — **actualización parcial por presencia de clave**:

| Clave | Semántica |
|---|---|
| `name`, `content` | Reemplazo directo |
| `template` | Validado igual que en create (no regenera secciones) |
| `status` | Debe ser `draft\|review\|ready` |
| `sections` | **Lista completa y ordenada.** Upsert por `id` (si el id no existe se crea con ese id), `position` = índice, y **se borran las secciones que no vengan**. Recalcula `content` |
| `editorDocumentPm` | Objeto (o se rechaza). Si viene sin `sections`, recalcula `content` desde el PM |
| `editorSchemaVersion` | int 1–32767 |
| `savedCitations` | Normaliza (§4.4); `null` ⇒ `[]` |
| `thesisCover` | Merge con la portada actual (§4.2); si no vienen `sections`, re-renderiza el cuerpo de la sección `PORTADA` |
| `documentFormat` | Debe existir en `FORMATS` |
| `documentFormatOverrides` | Objeto o `null` (⇒ `{}`) |
| `editorChangeHistory`, `editorDocumentSnapshots` | Normalizados (§4.6, §4.7) |

Todo dentro de una transacción; responde el proyecto completo.

### 5.4 Requisitos y adjuntos

```http
GET  /projects/<id>/requirements            → 200 {requirements} | 404 REQUIREMENTS_NOT_FOUND
PUT  /projects/<id>/requirements            {contexto,historias,documentos,ideas,objetivo,audiencia,tono} → 200 {requirements}
GET  /projects/<id>/requirements/status     → 200 {hasRequirements, missingFields[]}
POST /projects/<id>/requirements/attachments  multipart file → 201 {attachment}
DELETE /projects/<id>/requirements/attachments/<aid>          → 204
GET  /projects/<id>/requirements/attachments/<aid>/content?mode=preview|full&maxChars= → {attachmentId, mode, content, truncated}
POST /projects/<id>/requirements/autofill   {attachmentIds[], mergeMode: suggest|overwrite_empty|overwrite_all}
     → {contexto, historias, documentos, ideas, objetivo, audiencia, tono, sources[{attachmentId, confidence}]}
```

`requirements` = `{projectId, contexto, historias, documentos, ideas, objetivo, audiencia, tono, attachments[], updatedAt}`; `attachment` = `{id, filename, mimeType, sizeBytes, url, uploadedAt}`. `content` por defecto: 1200 caracteres (preview) / 20000 (full).

### 5.5 Prepare

```http
POST /projects/<id>/prepare        {reasoning?: {effort: none|minimal|low|medium|high|xhigh}} → 202 {job}
GET  /projects/<id>/prepare/status → 200 {job}
POST /projects/<id>/prepare/cancel → 200 {ok, cancelled, job?}
GET  /projects/<id>/prepare/events → SSE
```

`job` = `{id, projectId, status, phase, progress, message, startedAt, updatedAt, finishedAt, errorCode, reasoningText?}`. Si no hay job o el proyecto no existe, `status` devuelve un **job sintético** `cancelled` (`id:null`, `errorCode: PROCESSING_NOT_FOUND | NOT_FOUND`) para que el polling se detenga.

Payload de eventos SSE: `{jobId, status, phase, progress, message, errorCode?, reasoningText?, currentSectionIndex?}`.

### 5.6 Mensajes de IA

```http
GET  /projects/<id>/ai/messages                          → {messages[]}
POST /projects/<id>/ai/messages[?stream=1[&compose=1] | ?async=1]
     {prompt, scope?: {mode: document|selection, selectedText?}}
```

- Sin flags: síncrono → `{message}`.
- `?async=1`: hilo daemon → 202 `{message}` (seguir con `/ai/messages/events`).
- `?stream=1`: SSE del agente (§ARCHITECTURE 7.5). `?stream=1&compose=1`: SSE de redacción de sección.
- `async` y `stream` juntos ⇒ 400.

`message` = `{id, projectId, role, prompt, response, scope:{mode, selectedText}, status, createdAt, updatedAt, errorCode}`.

Evento `tool_call_result`: `{messageId, toolCallId, status:"ok", summary, projectPatch}`. Claves posibles de `projectPatch`: `documentFormat`, `documentFormatOverrides`, `rewrittenSection{id,title,body,bodyPreview}`, `remountFromMarkdown`, `imageInsert{sectionId,url,alt,caption,assetId}`, `imageInserts[]`, `savedCitations`, `thesisCover`, `sections`, `name`.

### 5.7 Edición inline

```http
POST /projects/<id>/ai/inline-edit
{ "selectedText": "…", "action": "improve|shorten|expand|proofread|translate|custom",
  "customInstruction": "…(si custom)", "mode": "replace|insert",
  "context": { "before": "…", "after": "…", "sectionTitle": "…", "targetLanguage": "en" } }
→ SSE: started {action, mode} · connecting {provider, engine} · delta {delta, text} · completed {text} · failed {errorCode, message}
```

Legacy no-stream: `POST /ai/document-selection` (mismo input + `sectionId`, `blockIndex`, `context.documentName`, `context.paperSize`) → `{replacementText, message}`.

### 5.8 Assets y exportaciones

```http
GET    /projects/<id>/assets                 → {assets[]}
POST   /projects/<id>/assets   multipart: file, width?, height?, alt? → 201 {asset}
DELETE /projects/<id>/assets/<aid>           → 204
GET    /projects/<id>/assets/<aid>/raw[?inline=1]   (público) → bytes (si inline=1 o storage filesystem; cache 1 día, immutable) | 302 a URL firmada S3 (no-store)
POST   /projects/<id>/exports/docx  multipart: file → 201 {exportId, filename, url}
GET    /projects/<id>/exports/docx/<eid>/download   → 302
```

`asset` = `{id, kind, originalFilename, mimeType, sizeBytes, width, height, altText, createdAt, url}` donde `url` es la URL absoluta `/raw` (nunca la de S3).

### 5.9 Catálogos y plantillas de usuario

```http
GET /api/templates   → {items:[{id, name, structureTitles[], styleProfile?}]}
GET /api/formats     → {items:[{id, label, body, headings, citations, page}]}
GET|POST /api/user-templates          {name, description?, structureHint?, sections[{title, minParagraphs?}]}
GET|PATCH|DELETE /api/user-templates/<id>
```

`styleProfile` = `{documentDefaults, styledSections[{sectionTitle, layout, coverLayoutId, coverLayout, typography, paragraphStyles, aiInstructions, seedOnCreate}]}` (solo thesis y report).

---

## 6. Estado en el cliente

### 6.1 localStorage

| Clave | Módulo | Contenido |
|---|---|---|
| `wordy_api_token_v1` | `lib/pbmApi.ts` | Token de sesión |
| `wordy_projects_v1` | `lib/projectsStorage.ts` | Caché "slim" de proyectos (sin `editorDocumentPm`, `content` ≤12 000 chars). Fallback cuando la API falla; si excede cuota guarda 24 |
| `wordy_generation_prefs_v1` | `lib/generationPreferences.ts` | Por proyecto: `{extensiveMode, plannedSections[{title, minParagraphs}], stylesConfigured, documentStyles{thesisCover?}}` |
| `wordy_project_creation_state_v1` | `lib/projectCreationState.ts` | Por proyecto: `{phase: creating\|retry_wait\|completed, attempt, lastError, nextRetryAt, updatedAt}` |
| `wordy_project_requirements_v1` | `lib/projectRequirementsLocal.ts` | Borrador local de requisitos |
| `wordy_archived_projects_v1` | `lib/projectArchive.ts` | Ids de proyectos archivados (**solo local**, no existe en backend) |
| `wordy_editor_search_opts_v1` | `lib/editor/superdocSearch.ts` | Opciones de buscar/reemplazar |

### 6.2 sessionStorage

| Clave | Contenido |
|---|---|
| `wordy_pending_2fa_v1` | `{pendingToken, expiresAt}` entre `/login` y `/login/verify` |
| `wordy_oauth_state`, `wordy_oauth_provider`, `wordy_oauth_next` | Estado del flujo OAuth |
| `wordy_oauth_link_email`, `wordy_after_link_login_next`, `wordy_oauth_link_provider` | Flujos de vinculación |

### 6.3 Eventos de ventana

`pbm:session_expired`, `pbm:2fa_required` (de `pbmFetch`), `wordy-projects-changed` (de `projectsStorage`).

---

## 7. Almacenamiento de archivos

### 7.1 Rutas en el bucket / disco

| Tipo | Ruta |
|---|---|
| Adjunto de requisitos | `projects/<projectId>/requirements/<attachmentId>/<nombre>` |
| Asset (imagen/diagrama) | `projects/<projectId>/assets/<assetId>/<nombre>` |
| Export .docx | `projects/<projectId>/exports/<exportId>/<nombre>.docx` |

Los nombres se sanean con `PurePosixPath(name.replace("\\", "/")).name` (evita separadores de Windows). `AWS_S3_FILE_OVERWRITE=False`.

### 7.2 Backend de storage

- Sin bucket ⇒ `FileSystemStorage` en `backend/media/` (servido en `/media/` solo con `DEBUG`).
- Con bucket ⇒ `storages.backends.s3.S3Storage` (en producción Amazon S3; también R2/B2/MinIO), URLs firmadas (1 h) por defecto.
- `file.url` es transparente para ambos; por eso `/raw` y `/download` solo redirigen a `file.url`.

### 7.3 Borrado

| Objeto | ¿Se borra el archivo físico? |
|---|---|
| `ProjectAsset` | Sí, señal `post_delete` (también en cascada) |
| `RequirementAttachment` | Solo vía su endpoint DELETE (no en cascada) |
| `ProjectDocxExport` | No (no hay endpoint ni señal) |

---

## 8. Catálogos estáticos

### 8.1 Plantillas built-in (`projects/templates.py`)

| id | Secciones | Formato por defecto | Portada |
|---|---|---|---|
| `blank` | (Contenido principal) | APA 7 | — |
| `report` | Resumen, Objetivo, Metodología, Resultados, Conclusiones | APA 7 | `RESUMEN` → `report_simple` |
| `proposal` | Resumen, Problema, Propuesta, Alcance, Costes, Cronograma | IEEE | `RESUMEN` → `report_simple` |
| `wiki` | Resumen, Guía, FAQ, Referencias | MLA 9 | — |
| `thesis` | PORTADA, INTRODUCCION, TABLA DE CONTENIDO, PLANTEAMIENTO DE PROBLEMA, JUSTIFICACION, OBJETIVOS, METODOLOGIA, CONCLUSIONES, BIBLIOGRAFIA | APA 7 | `PORTADA` → `thesis_ucc` |
| `memo` | Resumen, Contexto, Decisiones, Acciones | IEEE | — |
| `carta` | Asunto, Introducción, Cuerpo, Cierre | APA 7 | — |

El frontend mantiene su propia copia de títulos en `frontend/lib/documentStructure.ts` (`TEMPLATE_SECTION_TITLES`) para creación offline: mantener ambas sincronizadas.

### 8.2 Formatos académicos (`projects/document_formats.py`)

Resumen (detalle visual en `DESIGN.md §7`):

| id | Cuerpo | Interlineado | Márgenes (cm) | Nº página | Citas en texto | Lista de referencias |
|---|---|---|---|---|---|---|
| `apa7` | TNR 12 (whitelist TNR, Calibri, Arial, Georgia), izq., sangría 1.27 | 2.0 | 2.54 | arriba-der. | `(Apellido, Año)`; et al. desde 3 | "Referencias", alfabética, sangría francesa 1.27 |
| `ieee` | TNR 10, justificado, sangría 0.5 | 1.0 | 1.9/2.54/1.45/1.45 | abajo-centro | `[N]` | "References", orden de aparición |
| `mla9` | TNR 12, izq., sangría 1.27 | 2.0 | 2.54 | arriba-der. (con apellido) | `(Apellido página)` | "Works Cited", alfabética |
| `chicago_author_date` | TNR 12, izq., sangría 1.27 | 2.0 | 2.54 | arriba-der., omite 1ª | `(Apellido Año, página)`; et al. desde 4 | "Bibliografía", alfabética |
| `vancouver` | TNR 12 (o Arial), justificado, 6 pt después | 1.5 | 2.54 | abajo-centro | `(N)` o superíndice | "Referencias", orden de aparición |

### 8.3 Layouts de portada (`projects/cover_page.py`)

| layout | Tipografía | Campos (orden de render) |
|---|---|---|
| `thesis_ucc` | TNR 12, centrado | title (MAYÚS), espacio, author1, author2 (MAYÚS), espacio, advisor, espacio, university, faculty, program, city (MAYÚS), year |
| `report_simple` | Calibri 12, centrado | title (MAYÚS), espacio, author1, year |
| `freeform` | TNR 12 | Sin campos: la IA escribe `bodyMarkdown` |

`DEFAULT_INSTITUTION` (UCC / Facultad de Ingeniería de Software / Pasto) existe como referencia pero **no se siembra** automáticamente.

---

## 9. Códigos de error

Lista canónica del cliente: `ApiErrorCode` en `frontend/lib/pbmApi.ts`.

| Código | HTTP | Origen |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Payload inválido (general) |
| `UNAUTHORIZED` | 401 | Sin sesión / token inválido o expirado |
| `NOT_FOUND` | 404 | Recurso inexistente o ajeno |
| `EMAIL_TAKEN` | 409 | Registro / cambio de email / vinculación |
| `EMAIL_LOCKED` | 403 | Cambiar email en cuenta OAuth |
| `INVALID_CREDENTIALS` | 401 | Login, recover, disable |
| `ACCOUNT_EXISTS_WITH_OAUTH` | 409 | Login con contraseña en cuenta solo-OAuth (`providers[]`) |
| `INVALID_REDIRECT` | 400 | `redirectUri` fuera de `OAUTH_REDIRECT_URIS` |
| `PROVIDER_NOT_ENABLED` | 503 | Falta client id/secret |
| `SOCIAL_AUTH_FAILED` / `SOCIAL_PROVIDER_UNAVAILABLE` | 401 / 503 | OAuth |
| `OAUTH_EMAIL_MISMATCH` | 400 | Email del proveedor ≠ cuenta (`oauthEmail`, `expectedEmail`) |
| `OAUTH_PROVIDER_NOT_LINKED`, `USER_NOT_FOUND`, `METHOD_ALREADY_EXISTS`, `INVALID_OR_EXPIRED_LINK_TOKEN` | 400/404/409/410 | Vinculación de contraseña |
| `BAD_CURRENT`, `SAME_PASSWORD` | 401 / 400 | Cambio de contraseña |
| `INVALID`, `EXPIRED` | 400 / 410 | Reset de contraseña |
| `2FA_VERIFICATION_REQUIRED` | 403 | `Session2FAVerified` |
| `2FA_ALREADY_ENABLED`, `2FA_NOT_ENABLED`, `2FA_NOT_ENROLLED` | 409 / 400 / 400 | 2FA |
| `INVALID_2FA_CODE`, `INVALID_BACKUP_CODE` | 401 | 2FA |
| `PENDING_2FA_EXPIRED` | 410 | 2FA verify |
| `REQUIREMENTS_REQUIRED` (`details.missingFields`), `REQUIREMENTS_NOT_FOUND` | 400 / 404 | Prepare / requisitos |
| `RATE_LIMITED` | 429 | Límite de IA por usuario (DRF throttle responde 429 con su propio formato) |
| `FILE_TOO_LARGE`, `UNSUPPORTED_MEDIA` | 413 / 415 | Uploads |
| `AI_PROVIDER_ERROR`, `AI_PROVIDER_TIMEOUT`, `AI_FIM_UNAVAILABLE`, `AI_PARSE_ERROR`, `AI_MESSAGE_INVALID_SCOPE` | 502/503/400 | IA |
| `PROCESSING_NOT_FOUND`, `PROCESSING_FAILED`, `DB_UNAVAILABLE` | 404/—/503 | Prepare |
| `CONFLICT` | 409 | Borrar plantilla en uso |
| `NETWORK`, `TIMEOUT`, `UNKNOWN` | 0 / 408 / — | Solo cliente (`pbmFetch`) |

---

## 10. Migraciones

`accounts`:
1. `0001_initial` — User, Preferences, Session, PasswordResetToken
2. `0002_alter_user_managers`
3. `0003_user_auth_origin_user_github_linked_and_more` — origen y vínculos OAuth
4. `0004_account_link_token`
5. `0005_user_github_login`
6. `0006_session_two_factor_verified_user_totp_enabled_and_more` — 2FA

`projects`:
1. `0001_initial` — Project, ProjectSection
2. `0002_ai_requirements` — ProjectRequirements, RequirementAttachment, PrepareJob, AIMessage
3. `0003_alter_requirementattachment_file`
4. `0004_add_reasoning_effort_fields`
5. `0005_alter_project_template`
6. `0006_user_document_template_and_project_template`
7. `0007_projectsection_position` (con backfill de orden)
8. `0008_projectasset`
9. `0009_add_thinking_phase_and_reasoning_text`
10. `0010_editor_superdoc_fields` — `editor_document_pm`, `editor_schema_version`, `body_pm` y modelo `ProjectDocxExport`
11. `0011_project_saved_citations`
12. `0012_project_editor_style_profile`
13. `0013_project_thesis_cover`
14. `0014_project_document_format` (+ overrides)
15. `0015_preparejob_current_section_index`
16. `0016_project_editor_change_history`
17. `0017_project_editor_document_snapshots`

> Antes de desplegar cambios de modelo, verifica con `python manage.py makemigrations --check --dry-run` que no falten migraciones.

Las migraciones corren automáticamente en cada deploy a AWS: el pipeline (`.github/workflows/deploy-aws.yml`) lanza una tarea ECS one-off `migrate` con la imagen nueva **antes** del rolling update, así que deben ser compatibles con el código anterior.

---

## 11. Reglas de integridad y límites

| Regla | Valor |
|---|---|
| Aislamiento | Toda consulta de proyecto filtra por `owner=request.user` |
| Orden de secciones | `(position, id)`; el PATCH asigna `position` por índice |
| Citas | ≤160; `apa` 3–3800 chars; ids únicos |
| Historial / snapshots | ≤100 / ≤12 (≤80 secciones c/u) |
| Uploads | 10 MB (adjuntos, assets, exports) |
| Prepare | 1 job activo por proyecto; ≤10–20 iteraciones de tools; `max_tokens` ≤10 240 |
| Chat agente | ≤6 iteraciones por mensaje |
| Inline-edit | contexto recortado (300/600 chars), FIM ≤4096 tokens |
| Sesión | 2 h; challenge 2FA 5 min; link token 15 min; reset 60 min |
| Throttle | login 10/min, 2FA verify 10/min, recover 5/min (por IP); IA `AI_RATE_LIMIT`/min/usuario |
| Imágenes Wikimedia | MIME png/jpeg/webp/gif, ≥400 px de ancho, ≤10 MB, licencia CC/PD (o desconocida) |
