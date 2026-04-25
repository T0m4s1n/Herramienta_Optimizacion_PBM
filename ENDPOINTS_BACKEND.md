# Endpoints Backend (API)

Base URL (local):
`http://127.0.0.1:8000`

Headers comunes:
- `Content-Type: application/json`
- `Authorization: Bearer <token>` (solo endpoints protegidos)

---

## GET /api/health

URL:
`/api/health`

Request (JSON):
N/A

Response esperada (200):
```json
{
  "ok": true
}
```

---

## GET /api/templates

URL:
`/api/templates`

Request (JSON):
N/A

Response esperada (200):
```json
{
  "items": [
    {
      "id": "report",
      "name": "report",
      "structureTitles": ["Resumen", "Objetivo", "Metodología", "Resultados", "Conclusiones"]
    },
    {
      "id": "blank",
      "name": "blank",
      "structureTitles": []
    }
  ]
}
```

---

## POST /api/auth/register

URL:
`/api/auth/register`

Request (JSON):
```json
{
  "email": "user@example.com",
  "name": "User",
  "password": "Password123!"
}
```

Response esperada (201):
```json
{
  "user": {
    "email": "user@example.com",
    "name": "User",
    "phone": null,
    "organization": null,
    "avatarUrl": null
  },
  "token": "eyJ...token..."
}
```

Errores típicos:
- 400 `VALIDATION_ERROR` (payload inválido)
- 409 `EMAIL_TAKEN` (ya registrado)

---

## POST /api/auth/login

URL:
`/api/auth/login`

Request (JSON):
```json
{
  "email": "user@example.com",
  "password": "Password123!"
}
```

Response esperada (200):
```json
{
  "user": {
    "email": "user@example.com",
    "name": "User",
    "phone": null,
    "organization": null,
    "avatarUrl": null
  },
  "token": "eyJ...token..."
}
```

Errores típicos:
- 400 `VALIDATION_ERROR`
- 401 `INVALID_CREDENTIALS`

---

## GET /api/auth/me

URL:
`/api/auth/me`

Request (JSON):
N/A

Headers:
- `Authorization: Bearer <token>`

Response esperada (200):
```json
{
  "user": {
    "email": "user@example.com",
    "name": "User",
    "phone": null,
    "organization": null,
    "avatarUrl": null
  }
}
```

Errores típicos:
- 401 `UNAUTHORIZED` (token inválido/expirado)

---

## POST /api/auth/logout

URL:
`/api/auth/logout`

Request (JSON):
N/A

Headers:
- `Authorization: Bearer <token>`

Response esperada (200):
```json
{
  "ok": true
}
```

---

## POST /api/auth/password/reset-request

URL:
`/api/auth/password/reset-request`

Request (JSON):
```json
{
  "email": "user@example.com"
}
```

Response esperada (200):
```json
{
  "ok": true,
  "token": "reset_token_dev",
  "expiresAt": 1735689600000
}
```

Notas:
- Si el email no existe, igual responde `{"ok": true}` (para no filtrar usuarios).
- En un flujo productivo normalmente el token se envía por email; aquí se devuelve para facilitar pruebas.

---

## GET /api/auth/password/reset-validate?token=...

URL:
`/api/auth/password/reset-validate?token=reset_token_dev`

Request (JSON):
N/A

Response esperada (200):
```json
{
  "ok": true,
  "email": "user@example.com"
}
```

Errores típicos:
- 400 `INVALID` (falta token o token inválido)
- 410 `EXPIRED` (token vencido)

---

## POST /api/auth/password/reset-consume

URL:
`/api/auth/password/reset-consume`

Request (JSON):
```json
{
  "token": "reset_token_dev",
  "newPassword": "Password456!"
}
```

Response esperada (200):
```json
{
  "ok": true
}
```

Errores típicos:
- 400 `VALIDATION_ERROR` (payload inválido)
- 400 `INVALID` (token inválido)
- 410 `EXPIRED` (token vencido)

---

## PATCH /api/account/profile

URL:
`/api/account/profile`

Headers:
- `Authorization: Bearer <token>`

Request (JSON) (todos los campos son opcionales):
```json
{
  "email": "new@example.com",
  "name": "Nuevo Nombre",
  "phone": "+57 300 000 0000",
  "organization": "Mi Empresa",
  "avatarUrl": "https://example.com/avatar.png"
}
```

Response esperada (200):
```json
{
  "user": {
    "email": "new@example.com",
    "name": "Nuevo Nombre",
    "phone": "+57 300 000 0000",
    "organization": "Mi Empresa",
    "avatarUrl": "https://example.com/avatar.png"
  }
}
```

Errores típicos:
- 409 `EMAIL_TAKEN` (si se intenta cambiar a un email existente)
- 401 `UNAUTHORIZED`

---

## POST /api/account/password/change

URL:
`/api/account/password/change`

Headers:
- `Authorization: Bearer <token>`

Request (JSON):
```json
{
  "currentPassword": "Password123!",
  "newPassword": "Password456!"
}
```

Response esperada (200):
```json
{
  "ok": true
}
```

Errores típicos:
- 400 `VALIDATION_ERROR` (payload incompleto)
- 400 `SAME_PASSWORD` (misma contraseña)
- 401 `BAD_CURRENT` (currentPassword incorrecta)

---

## GET /api/account/preferences

URL:
`/api/account/preferences`

Headers:
- `Authorization: Bearer <token>`

Request (JSON):
N/A

Response esperada (200):
```json
{
  "weeklyDigest": false
}
```

---

## PATCH /api/account/preferences

URL:
`/api/account/preferences`

Headers:
- `Authorization: Bearer <token>`

Request (JSON):
```json
{
  "weeklyDigest": true
}
```

Response esperada (200):
```json
{
  "weeklyDigest": true
}
```

Errores típicos:
- 400 `VALIDATION_ERROR` (ej: weeklyDigest no boolean)

---

## DELETE /api/account

URL:
`/api/account`

Headers:
- `Authorization: Bearer <token>`

Request (JSON) (opcional):
```json
{
  "confirmText": "ELIMINAR"
}
```

Response esperada (200):
```json
{
  "ok": true,
  "deletedProjects": 2
}
```

Errores típicos:
- 400 `VALIDATION_ERROR` (si `confirmText` existe y es distinto de `ELIMINAR`)

---

## GET /api/projects

URL:
`/api/projects`

Headers:
- `Authorization: Bearer <token>`

Request (JSON):
N/A

Response esperada (200):
```json
{
  "items": [
    {
      "id": "b4f0b1f6-3de1-4cc9-86f7-7bdbd9b6bb8e",
      "ownerEmail": "user@example.com",
      "name": "P1",
      "template": "report",
      "status": "draft",
      "content": "",
      "sections": [
        { "id": "e11f9db9-40c6-4cc5-8e2a-8a0a2d28d59c", "title": "Resumen", "body": "" }
      ],
      "createdAt": "2026-04-25T12:00:00Z",
      "updatedAt": "2026-04-25T12:00:00Z"
    }
  ]
}
```

---

## POST /api/projects

URL:
`/api/projects`

Headers:
- `Authorization: Bearer <token>`

Request (JSON):
```json
{
  "name": "Mi Proyecto",
  "template": "report"
}
```

Response esperada (201):
```json
{
  "project": {
    "id": "b4f0b1f6-3de1-4cc9-86f7-7bdbd9b6bb8e",
    "ownerEmail": "user@example.com",
    "name": "Mi Proyecto",
    "template": "report",
    "status": "draft",
    "content": "",
    "sections": [
      { "id": "e11f9db9-40c6-4cc5-8e2a-8a0a2d28d59c", "title": "Resumen", "body": "" }
    ],
    "createdAt": "2026-04-25T12:00:00Z",
    "updatedAt": "2026-04-25T12:00:00Z"
  }
}
```

Errores típicos:
- 400 `VALIDATION_ERROR` (falta name o template)
- 400 `VALIDATION_ERROR` (template inválido)

---

## GET /api/projects/<id>

URL:
`/api/projects/b4f0b1f6-3de1-4cc9-86f7-7bdbd9b6bb8e`

Headers:
- `Authorization: Bearer <token>`

Request (JSON):
N/A

Response esperada (200):
```json
{
  "project": {
    "id": "b4f0b1f6-3de1-4cc9-86f7-7bdbd9b6bb8e",
    "ownerEmail": "user@example.com",
    "name": "Mi Proyecto",
    "template": "report",
    "status": "draft",
    "content": "",
    "sections": [
      { "id": "e11f9db9-40c6-4cc5-8e2a-8a0a2d28d59c", "title": "Resumen", "body": "" }
    ],
    "createdAt": "2026-04-25T12:00:00Z",
    "updatedAt": "2026-04-25T12:00:00Z"
  }
}
```

Errores típicos:
- 404 `NOT_FOUND` (si no existe o no pertenece al usuario)

---

## PATCH /api/projects/<id>

URL:
`/api/projects/b4f0b1f6-3de1-4cc9-86f7-7bdbd9b6bb8e`

Headers:
- `Authorization: Bearer <token>`

Request (JSON) (campos opcionales):
```json
{
  "name": "Mi Proyecto (editado)",
  "status": "review",
  "sections": [
    { "id": "e11f9db9-40c6-4cc5-8e2a-8a0a2d28d59c", "title": "Resumen", "body": "<p>Hola</p>" },
    { "title": "Nueva Sección", "body": "Texto" }
  ]
}
```

Response esperada (200):
```json
{
  "project": {
    "id": "b4f0b1f6-3de1-4cc9-86f7-7bdbd9b6bb8e",
    "ownerEmail": "user@example.com",
    "name": "Mi Proyecto (editado)",
    "template": "report",
    "status": "review",
    "content": "<p>Hola</p>\n\nTexto",
    "sections": [
      { "id": "e11f9db9-40c6-4cc5-8e2a-8a0a2d28d59c", "title": "Resumen", "body": "<p>Hola</p>" },
      { "id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "title": "Nueva Sección", "body": "Texto" }
    ],
    "createdAt": "2026-04-25T12:00:00Z",
    "updatedAt": "2026-04-25T12:05:00Z"
  }
}
```

Regla importante de `sections`:
- Si envías `sections`, la lista se toma como “estado final”: se hace upsert de las secciones enviadas y se eliminan las que no aparezcan.

Errores típicos:
- 400 `VALIDATION_ERROR` (template/status inválidos, o `sections` no es lista)
- 404 `NOT_FOUND`

---

## DELETE /api/projects/<id>

URL:
`/api/projects/b4f0b1f6-3de1-4cc9-86f7-7bdbd9b6bb8e`

Headers:
- `Authorization: Bearer <token>`

Request (JSON):
N/A

Response esperada (200):
```json
{
  "ok": true
}
```

Errores típicos:
- 404 `NOT_FOUND`

