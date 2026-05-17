# 2FA para usuarios — Guía de implementación (Django + Next.js + PostgreSQL)

Documento orientado a **una sola aplicación para usuarios finales** (sin panel admin ni roles operador). El contexto de destino es el monorepo **Herramienta de Optimización PBM** (`frontend/` Next.js + `backend/` Django + PostgreSQL).

La sección [Patrón de referencia](#patrón-de-referencia-proyecto-e-commerce) resume ideas tomadas de otro proyecto (TOTP + backup codes); la [implementación recomendada para PBM](#implementación-recomendada-herramienta-optimización-pbm) usa **sesiones opacas Bearer**, como ya define `AGENTS.md` en ese repo.

---

## Tabla de contenidos

1. [Contexto del proyecto destino (PBM)](#1-contexto-del-proyecto-destino-pbm)
2. [Qué tipo de 2FA implementar](#2-qué-tipo-de-2fa-implementar)
3. [Modelo de datos (PostgreSQL)](#3-modelo-de-datos-postgresql)
4. [Modelo de sesión y estados 2FA](#4-modelo-de-sesión-y-estados-2fa)
5. [API — endpoints propuestos](#5-api--endpoints-propuestos)
6. [Flujos de usuario (UX)](#6-flujos-de-usuario-ux)
7. [Frontend Next.js (PBM)](#7-frontend-nextjs-pbm)
8. [Decisiones de diseño](#8-decisiones-de-diseño)
9. [Oportunidades de mejora UX](#9-oportunidades-de-mejora-ux)
10. [Implementación paso a paso en Django](#10-implementación-paso-a-paso-en-django)
11. [Checklist de implementación](#11-checklist-de-implementación)
12. [Patrón de referencia (proyecto e-commerce)](#12-patrón-de-referencia-proyecto-e-commerce)

---

## 1. Contexto del proyecto destino (PBM)

Según `Herramienta_Optimizacion_PBM/AGENTS.md`:

| Capa | Stack |
|------|--------|
| Frontend | Next.js 16 (App Router), React 19, Tailwind v4, `frontend/` |
| Backend | Django 5.1 + DRF 3.15, apps `accounts` + `projects` |
| Base de datos | PostgreSQL (SQLite solo en tests) |
| Usuario | `accounts.User` — UUID, email como username |
| Auth actual | **Token Bearer opaco** en `accounts.Session`, **no JWT** |
| Cliente | `localStorage` → clave `wordy_api_token_v1`, header `Authorization: Bearer <token>` |
| Auth UI | `AuthContext` en `frontend/lib/AuthContext.tsx`; esperar `sessionReady` antes de redirigir |

**Implicación para 2FA:** no copiar JWT RS256 tal cual; extender `accounts` con TOTP y marcar en la **sesión** (o en un challenge intermedio) si el usuario completó el segundo factor en este login.

---

## 2. Qué tipo de 2FA implementar

| Aspecto | Recomendación |
|--------|----------------|
| Estándar | **TOTP** (RFC 6238) — 6 dígitos, apps Authenticator / Authy / 1Password |
| Librería Django | `pyotp` + generación QR (`qrcode` o `segno`) |
| Recuperación | **8 códigos de respaldo** de un solo uso, hasheados (`make_password` / `check_password`) |
| Política | **Opcional** en ajustes de cuenta; **obligatorio en login** solo si el usuario ya activó 2FA |
| No incluir en v1 | SMS login OTP, WebAuthn (v2), roles admin |

---

## 3. Modelo de datos (PostgreSQL)

### 3.1 Campos en `accounts.User`

```python
# accounts/models.py (extensión del User existente)
totp_secret = models.CharField(max_length=255, null=True, blank=True)
totp_enabled = models.BooleanField(default=False)
```

### 3.2 Tabla de backup codes (recomendado)

```python
class UserBackupCode(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='backup_codes',
    )
    code_hash = models.CharField(max_length=128)
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['user', 'used_at'])]
```

### 3.3 Challenge pendiente de 2FA (recomendado con sesiones Bearer)

En lugar de un JWT `2fa_pending`, un registro corto de vida:

```python
class TwoFactorPendingChallenge(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    token_hash = models.CharField(max_length=128, unique=True)  # hash del token que devuelves al cliente
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)
```

El cliente guarda el **pending token** en `sessionStorage` (no en `localStorage` de sesión larga) hasta completar el TOTP.

### 3.4 Extensión de `accounts.Session`

```python
# En Session (o campos nuevos en la tabla de sesión existente)
two_factor_verified = models.BooleanField(default=False)
```

- `False` tras login con password si `user.totp_enabled` (aún no pasó TOTP).
- `True` tras verify TOTP o recover con backup code.
- Si el usuario **no** tiene 2FA activo, puede quedar `True` por defecto al crear la sesión.

### Estados lógicos del usuario

| totp_secret | totp_enabled | Significado |
|-------------|--------------|-------------|
| NULL | false | Nunca configuró 2FA |
| set | false | Empezó enrolamiento (QR generado), no confirmó |
| set | true | 2FA activo; cada login pide código |

---

## 4. Modelo de sesión y estados 2FA

```mermaid
sequenceDiagram
    participant U as Usuario
    participant FE as Next.js PBM
    participant API as Django DRF
    participant DB as PostgreSQL

    U->>FE: email + password
    FE->>API: POST /api/auth/login/
    API->>DB: validar credenciales
    alt totp_enabled
        API->>DB: crear TwoFactorPendingChallenge
        API-->>FE: requires_2fa + pending_token
        FE->>U: pantalla 6 dígitos
        U->>FE: código TOTP
        FE->>API: POST /api/auth/2fa/verify/
        API->>DB: verificar TOTP, crear Session two_factor_verified=true
        API-->>FE: session_token (Bearer)
    else sin 2FA
        API->>DB: crear Session two_factor_verified=true
        API-->>FE: session_token
    end
    FE->>FE: localStorage wordy_api_token_v1
```

### Regla en API protegida

Si `user.totp_enabled` y la sesión actual tiene `two_factor_verified=False`, las vistas de proyectos/IA deben responder **403** con mensaje claro (`2FA verification required`), excepto endpoints de verify/enroll/confirm/recover/me.

---

## 5. API — endpoints propuestos

Base: `/api/` (como el resto de PBM). Autenticación: `BearerSessionAuthentication`.

| Método | Ruta | Auth | Función |
|--------|------|------|---------|
| POST | `/api/auth/login/` | No | Email + password → sesión o `requires_2fa` + `pending_token` |
| POST | `/api/auth/2fa/verify/` | No (lleva `pending_token`) | TOTP correcto → crea sesión Bearer |
| POST | `/api/auth/2fa/enroll/` | Sesión | Genera secreto + QR (no activa aún) |
| POST | `/api/auth/2fa/confirm/` | Sesión | Primer código TOTP → `totp_enabled=true` + backup codes en respuesta |
| POST | `/api/auth/2fa/recover/` | No | Email + password + backup code → sesión verificada |
| GET | `/api/auth/me/` | Sesión | `{ email, totp_enabled, ... }` para ajustes |
| POST | `/api/auth/2fa/backup-codes/regenerate/` | Sesión + TOTP | (v2) nuevos códigos |
| POST | `/api/auth/2fa/disable/` | Sesión + password + TOTP | (v2) desactivar 2FA |

**Rate limiting:** throttling DRF en login, verify y recover (ej. 5 intentos / 15 min por IP + email).

**TOTP:** `pyotp.TOTP(secret).verify(code, valid_window=1)` (ampliar a `2` si hay quejas de reloj).

---

## 6. Flujos de usuario (UX)

### 6.1 Login (sin 2FA activo)

1. Email + contraseña → sesión Bearer → redirigir al workspace (proyectos).
2. Mismo flujo que hoy, sin paso extra.

### 6.2 Login (con 2FA activo)

1. Email + contraseña → pantalla **solo** código de 6 dígitos (input grande, mono).
2. Verify → guardar `wordy_api_token_v1` → entrar a la app.
3. Enlace visible: **“Usar código de respaldo”** → `/login/recover`.

```mermaid
stateDiagram-v2
    [*] --> Credenciales
    Credenciales --> CodigoTOTP: totp_enabled
    Credenciales --> App: no totp
    CodigoTOTP --> App: verify OK
    CodigoTOTP --> Recover: link recuperación
    Recover --> App: backup OK
```

### 6.3 Activar 2FA (ajustes de cuenta)

Ruta sugerida: `/settings/security` o sección en perfil.

| Paso | Pantalla |
|------|----------|
| 1 | Explicación + botón “Activar autenticación en dos pasos” |
| 2 | QR + clave manual para copiar |
| 3 | Input de 6 dígitos para confirmar |
| 4 | Mostrar 8 backup codes **una vez** + “Copiar” / “Descargar” + checkbox “Los guardé” |
| 5 | Mensaje: “En tu próximo inicio de sesión te pediremos el código” |

**Importante:** tras `confirm`, invalidar sesiones antiguas o marcar `two_factor_verified=False` y pedir **re-login** con TOTP, para que la sesión actual refleje el nuevo estado de seguridad.

### 6.4 Recuperación

- Ruta: `/login/recover`
- Campos: email, contraseña, código de respaldo (formato mono).
- Éxito: nueva sesión Bearer → redirigir a proyectos.
- Mostrar cuántos backup codes quedan (`remaining_backup_codes`).

### 6.5 Rutas sugeridas en Next.js

```
app/
  (auth)/
    login/page.tsx
    login/recover/page.tsx
  (app)/
    settings/
      security/page.tsx    # activar / ver estado 2FA
  # resto: proyectos, editor, etc.
```

---

## 7. Frontend Next.js (PBM)

### 7.1 Integración con `AuthContext`

Extender el contexto existente:

```typescript
// Esquema conceptual — adaptar a AuthContext.tsx real
type AuthState = {
  sessionReady: boolean;
  token: string | null;
  user: { email: string; totp_enabled: boolean } | null;
  pending2fa: boolean;  // true mientras falta verify tras login
};
```

- Tras login, si `requires_2fa`: **no** escribir `wordy_api_token_v1`; guardar `pending_token` en `sessionStorage`.
- Tras verify: escribir token en `localStorage`, limpiar `sessionStorage`, `sessionReady=true`.

### 7.2 Esperar `sessionReady`

Patrón ya documentado en AGENTS.md: no redirigir a `/login` o al dashboard hasta que `sessionReady` sea `true` (lectura de `localStorage` en cliente). Igual para guards de rutas protegidas.

### 7.3 Cliente API (`frontend/lib/`)

Funciones nuevas junto al cliente existente:

```typescript
export async function login(email: string, password: string) { ... }
export async function verify2fa(code: string, pendingToken: string) { ... }
export async function enroll2fa() { ... }
export async function confirm2fa(code: string) { ... }
export async function recover2fa(email: string, password: string, backupCode: string) { ... }
export async function getMe() { ... }
```

### 7.4 Componentes UI sugeridos

| Componente | Responsabilidad |
|------------|-----------------|
| `OtpInput` | 6 dígitos, auto-focus, auto-submit al completar |
| `TwoFactorEnrollWizard` | intro → QR → confirm → backup codes |
| `RecoverAccountForm` | email + password + backup |
| `SecuritySettingsCard` | estado activo/inactivo + CTA activar |

Usar el design system del proyecto (Tailwind v4, componentes en `frontend/components/`).

### 7.5 OpenAPI

Documentar endpoints en el schema DRF existente (`/api/docs/`) para que el frontend y futuros clientes tengan contratos claros.

---

## 8. Decisiones de diseño

| Decisión | Motivo | Trade-off |
|----------|--------|-----------|
| Sesión Bearer opaca (PBM) | Revocable en DB, coherente con auth actual | Más tablas que JWT stateless |
| `TwoFactorPendingChallenge` | Separa password OK de TOTP OK sin JWT | Un paso más de implementación |
| 2FA opcional en ajustes | Menor fricción para usuarios nuevos | Cuentas solo-password hasta que activen |
| Backup codes hasheados | Buena práctica | Usuario debe guardarlos al activar |
| `sessionStorage` para pending | No mezclar con sesión larga en `localStorage` | Se pierde al cerrar pestaña (aceptable) |
| Sin panel admin | Un solo tipo de usuario | Sin gates por rol |

---

## 9. Oportunidades de mejora UX

### Prioridad alta

1. **Auto-submit** al 6.º dígito en login y confirmación.
2. **Copiar / descargar** backup codes + checkbox obligatorio antes de cerrar.
3. **Re-login o rotar sesión** tras activar 2FA en ajustes.
4. Mensajes de error claros: “Código incorrecto o expirado”; sugerir revisar hora del teléfono.
5. **Throttling** visible: “Demasiados intentos, espera 15 minutos”.

### Prioridad media

6. Indicador de pasos en enrolamiento (1 → 2 → 3).
7. Regenerar backup codes (password + TOTP actual).
8. Desactivar 2FA (password + TOTP).
9. Email transaccional al activar/desactivar 2FA.
10. Contador “Te quedan N códigos de respaldo” en ajustes.

### Prioridad baja (v2)

11. “Recordar este dispositivo 30 días” (`TrustedDevice` + cookie firmada).
12. WebAuthn / passkeys.
13. Tabla `AuthEvent` para auditoría (login, 2fa_fail, enroll, recover).

---

## 10. Implementación paso a paso en Django

### 10.1 Dependencias

```
pyotp>=2.9
qrcode>=7.4
```

### 10.2 Servicio TOTP (`accounts/totp.py`)

```python
import pyotp
import secrets
from django.contrib.auth.hashers import make_password, check_password
from django.utils import timezone

def generate_totp_secret() -> str:
    return pyotp.random_base32()

def build_provisioning_uri(*, secret: str, email: str, issuer: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=issuer)

def verify_totp(*, secret: str, code: str, valid_window: int = 1) -> bool:
    return pyotp.TOTP(secret).verify(code, valid_window=valid_window)

def generate_backup_codes(user, count: int = 8) -> list[str]:
    plain = [secrets.token_hex(4) for _ in range(count)]
    for value in plain:
        UserBackupCode.objects.create(user=user, code_hash=make_password(value))
    return plain

def consume_backup_code(user, plain: str) -> bool:
    for row in user.backup_codes.filter(used_at__isnull=True):
        if check_password(plain, row.code_hash):
            row.used_at = timezone.now()
            row.save(update_fields=['used_at'])
            return True
    return False
```

### 10.3 Login con bifurcación 2FA

```python
# Pseudocódigo en accounts/views.py
def login(request):
  user = authenticate(email, password)
  if not user:
    return 401
  if user.totp_enabled:
    pending_plain = secrets.token_urlsafe(32)
    TwoFactorPendingChallenge.objects.create(
      user=user,
      token_hash=make_password(pending_plain),
      expires_at=timezone.now() + timedelta(minutes=5),
    )
    return Response({'requires_2fa': True, 'pending_token': pending_plain})
  session = create_session(user, two_factor_verified=True)
  return Response({'token': session.key, 'user': serialize_user(user)})
```

### 10.4 Verify 2FA

```python
def verify_2fa(request):
  pending_token = request.data['pending_token']
  code = request.data['code']
  challenge = find_valid_challenge(pending_token)  # comparar hash, no expirado
  if not challenge or not verify_totp(secret=challenge.user.totp_secret, code=code):
    return 401
  challenge.delete()
  session = create_session(challenge.user, two_factor_verified=True)
  return Response({'token': session.key, 'user': serialize_user(challenge.user)})
```

### 10.5 Permiso DRF para rutas sensibles

```python
class Session2FAVerified(BasePermission):
    def has_permission(self, request, view):
        session = request.auth  # tu objeto Session ligado al Bearer
        if session is None:
            return False
        if not session.user.totp_enabled:
            return True
        return session.two_factor_verified
```

Aplicar en vistas de `projects` (no en enroll/confirm/me).

### 10.6 Tests (`python manage.py test accounts`)

- Login sin 2FA → token directo.
- Login con 2FA → `requires_2fa`, verify OK → sesión.
- Verify con código malo → 401.
- Enroll + confirm → `totp_enabled`, backup codes devueltos.
- Recover consume un backup; segundo uso falla.
- Sesión con `two_factor_verified=False` → 403 en `GET /api/projects/`.

---

## 11. Checklist de implementación

### Backend (`accounts`)

- [ ] Migración: `totp_secret`, `totp_enabled` en User
- [ ] Modelo `UserBackupCode`
- [ ] Modelo `TwoFactorPendingChallenge`
- [ ] Campo `two_factor_verified` en Session
- [ ] Vistas: login (bifurcación), verify, enroll, confirm, recover, me
- [ ] Permiso `Session2FAVerified` en APIs de proyectos
- [ ] Throttling en login / verify / recover
- [ ] Tests unitarios e integración
- [ ] Entradas en OpenAPI schema

### Frontend (`frontend/`)

- [ ] Login en dos pasos (`requires_2fa`)
- [ ] `/login/recover`
- [ ] `/settings/security` con wizard de enrolamiento
- [ ] Extender `AuthContext` (`pending2fa`, `totp_enabled` en user)
- [ ] `sessionStorage` para `pending_token`
- [ ] Componentes `OtpInput`, `TwoFactorEnrollWizard`
- [ ] Enlace a seguridad desde menú de usuario / ajustes
- [ ] Manejo 403 `2FA verification required` con redirect a login

### UX / producto

- [ ] Copy en español claro en cada paso
- [ ] Copiar/descargar backup codes
- [ ] Re-login tras activar 2FA
- [ ] (Opcional) email de notificación

---

## 12. Patrón de referencia (proyecto e-commerce)

Implementación previa en otro repo (Node + Express + Next), **solo como referencia de flujo TOTP**, no como arquitectura objetivo:

| Idea reutilizable | Detalle |
|-------------------|---------|
| TOTP + QR + backup codes | Misma UX de enrolamiento |
| Login en dos pasos | Password → código 6 dígitos |
| Recover con backup | Email + password + código |
| `GET /auth/me` | Estado `totp_enabled` en ajustes |

| **No** trasladar a PBM | Motivo |
|------------------------|--------|
| JWT RS256 + `twoFactorVerified` en claim | PBM usa sesión Bearer en DB |
| Portal `admin.freck.lat` | Fuera de alcance |
| Roles admin/operador/cliente | Solo usuarios |
| Cookie `document.cookie` | PBM usa `localStorage` + Bearer |
| `require2FA` en rutas `/admin/*` | No aplica |

Archivos de referencia en repo `pow` (si los consultas): `ec2-api-orders/src/routes/auth.js`, `ec2-dashboard/components/auth/TwoFactorEnroll.tsx`, `ec2-dashboard/app/(user)/settings/security/page.tsx`.

---

## Resumen ejecutivo

Para **Herramienta de Optimización PBM**, el 2FA de usuarios debe:

1. Guardar secreto TOTP y flag `totp_enabled` en `accounts.User`, backup codes en tabla hija.
2. Usar un **challenge pendiente** de 5 minutos entre password y sesión Bearer final.
3. Marcar `two_factor_verified` en `accounts.Session` y exigirlo en APIs de proyectos si el usuario tiene 2FA activo.
4. Ofrecer enrolamiento opcional en **ajustes**, login en dos pasos, y recuperación por backup codes.
5. Integrar todo en **AuthContext** respetando `sessionReady` y `wordy_api_token_v1`.

Con eso se obtiene una experiencia clara para el usuario final, alineada con Django + Next.js + PostgreSQL, sin complejidad de paneles ni roles administrativos.

---

*Documento orientado a Herramienta_Optimizacion_PBM. Patrón TOTP inspirado en implementación de referencia; arquitectura de sesión según AGENTS.md del monorepo PBM.*
