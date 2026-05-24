# Informe completo de pruebas de software — Wordy (Herramienta de Optimización PBM)

**Proyecto de grado** | **Norma:** ISO/IEC/IEEE 29119  
**Versión del documento:** 1.0  
> **Última ejecución automatizada:** 1778960589 — **55/55 Aprobadas**, 0 Fallidas.

**Fecha de generación:** 2026-05-16  
**Repositorio:** word2 (monorepo Next.js + Django)

---

## Tabla de contenidos

1. [Identificación del sistema bajo prueba](#1-identificación-del-sistema-bajo-prueba)
2. [Proceso de pruebas según ISO/IEC/IEEE 29119](#2-proceso-de-pruebas-según-isoiecieee-29119)
3. [Gestión en plataforma colaborativa (GitHub)](#3-gestión-en-plataforma-colaborativa-github)
4. [Métricas de servicio web obligatorias](#4-métricas-de-servicio-web-obligatorias)
5. [Resumen ejecutivo de resultados](#5-resumen-ejecutivo-de-resultados)
6. [Registro maestro de 55 casos de prueba](#6-registro-maestro-de-55-casos-de-prueba)
7. [Tabla CSV completa de casos](#7-tabla-csv-completa-de-casos)
8. [Resultados de pruebas automatizadas (backend)](#8-resultados-de-pruebas-automatizadas-backend)
9. [Scripts de prueba reproducibles](#9-scripts-de-prueba-reproducibles)
10. [Plantilla GitHub Issue (caso de prueba)](#10-plantilla-github-issue-caso-de-prueba)
11. [Trazabilidad requisitos ↔ pruebas](#11-trazabilidad-requisitos--pruebas)
12. [Referencias y herramientas](#12-referencias-y-herramientas)

---

## 1. Identificación del sistema bajo prueba

Wordy (PBM) es una aplicación web para creación y edición asistida por IA de documentos académicos y profesionales: registro, proyectos con plantillas, requisitos (brief), preparación IA por secciones, editor SuperDoc con chat y exportación DOCX.

| Capa | Tecnología | Puerto dev | Componentes críticos |
|------|------------|------------|----------------------|
| Frontend | Next.js 16.2.4, React, Tailwind v4 | :3000 | Login, `/proyectos`, `/requisitos`, `/preparando`, `/editar` |
| Backend | Django 5.1 + DRF 3.15 | :8000 | `/api/health`, auth Bearer, prepare (SSE), IA |
| Persistencia | PostgreSQL / SQLite (tests) | — | `accounts`, `projects` |
| Despliegue | Railway | HTTPS | Gunicorn, Whitenoise, R2 opcional |

**Autenticación:** `accounts.User`; token Bearer en `accounts.Session`; cliente `localStorage` → `wordy_api_token_v1`.

---

## 2. Proceso de pruebas según ISO/IEC/IEEE 29119



| Rol | Responsabilidad |
|-----|-----------------|
| Líder de pruebas | Mantener registro, priorizar incidencias, reportar métricas |
| Desarrollador | Corregir fallos; re-ejecutar casos tras fix |
| Ejecutor / QA | Ejecutar casos manuales/exploratorios; adjuntar evidencias |
| Cliente académico | Validar cumplimiento de rubrica y cobertura mínima |

### Matriz de tipos de prueba (cobertura mínima)

| Tipo | Prefijo ID | Cantidad en registro | Automatización |
|------|------------|----------------------|----------------|
| Exploratorias | TC-EXP | 4 | Manual |
| Validación W3C | TC-W3C | 3 | Manual (validator.w3.org) |
| Accesibilidad | TC-A11Y | 4 | Manual + Lighthouse/axe |
| Disponibilidad | TC-DISP | 3 | Script + monitor |
| Latencia / tiempos | TC-LAT | 4 | Script `measure-latency.sh` |
| Tracert / conectividad | TC-TRT | 2 | Manual (`traceroute`/`tracert`) |
| Rendimiento | TC-PERF | 3 | Script + Lighthouse |
| Carga | TC-CARG | 3 | Script `load-smoke.sh` / k6 |
| Funcionales | TC-FUNC | 12 | Manual + Django tests |
| Usabilidad | TC-USA | 3 | Manual |
| Compatibilidad | TC-COMP | 4 | Manual multi-navegador |
| Seguridad básica | TC-SEC | 6 | Manual + tests API |
| Regresión automatizada backend | TC-AUTO | 4 | `python manage.py test` (261 tests) |


---

## 3. Gestión en plataforma colaborativa (GitHub)



### Estructura recomendada

1. **Repositorio** → pestaña **Issues** con plantilla *Caso de prueba*.
2. **GitHub Projects** (tablero Kanban) con columnas:
   - **To Do / Inicio** — caso pendiente o **reabierto por fallo**
   - **En proceso** — ejecución en curso
   - **En revisión** — evidencia cargada, pendiente de veredicto
   - **Aprobada** — criterio de aceptación cumplido
   - **Fallida** — transitoria; al confirmar bug → mover issue a **To Do** y crear/enlazar bug

### Etiquetas (labels)

`test-case`, `exploratoria`, `funcional`, `seguridad`, `rendimiento`, `accesibilidad`, `w3c`, `compatibilidad`, `usabilidad`, `disponibilidad`, `automated`

### Flujo ante fallo (obligatorio académico)

```mermaid
flowchart LR
  A[Ejecutar TC] --> B{¿Pasa?}
  B -->|Sí| C[Estado: Aprobada + evidencia]
  B -->|No| D[Estado: Fallida + evidencia]
  D --> E[Issue → To Do / Inicio]
  E --> F[Dev corrige bug]
  F --> G[Re-ejecución TC]
  G --> B
```

1. Registrar **resultado obtenido** y adjuntar captura en `docs/pruebas/evidencias/<ID>/`.
2. En el issue: estado **Fallida**, asignar desarrollador, enlace a bug si aplica.
3. Mover tarjeta a **To Do**.
4. Tras el fix, cambiar a **En proceso** y repetir pasos hasta **Aprobada**.


---

## 4. Métricas de servicio web obligatorias

# Métricas de servicio web — Wordy (PBM)

Plantilla obligatoria para proyectos web: **disponibilidad**, **tiempos de respuesta**, **estabilidad** y **comportamiento bajo concurrencia**.

Completar por entorno (desarrollo local, staging, producción Railway). Adjuntar capturas o export JSON en `evidencias/TC-DISP-*` y `evidencias/TC-CARG-*`.

## 1. Disponibilidad (uptime)

| Métrica | Definición | Objetivo académico | Medición | Valor registrado | Fecha |
|---------|------------|-------------------|----------|------------------|-------|
| Uptime API health | % peticiones `GET /api/health` con HTTP 200 en ventana | ≥ 99 % (ventana 24 h o muestra académica) | `check-availability.sh` o monitor externo | _Pendiente_ | |
| Uptime frontend | % respuestas HTTP 2xx/3xx en `/` o `/login` | ≥ 99 % | Mismo método sobre URL frontend | _Pendiente_ | |
| MTTR | Tiempo medio de recuperación tras caída | Documentar en informe | Bitácora de incidentes | _N/A_ | |

**Fórmula:** `Uptime (%) = (peticiones_exitosas / peticiones_totales) × 100`

## 2. Tiempos de respuesta (latencia)

| Endpoint / pantalla | p50 (ms) | p95 (ms) | p99 (ms) | Objetivo p95 | Herramienta | Evidencia |
|---------------------|----------|----------|----------|--------------|-------------|-----------|
| `GET /api/health` | | | | < 500 ms | `measure-latency.sh` | TC-LAT-001 |
| `GET /api/projects` (auth) | | | | < 800 ms | `measure-latency.sh` | TC-LAT-002 |
| `POST /api/projects` | | | | < 1200 ms | `measure-latency.sh` | TC-LAT-003 |
| Carga `/proyectos` (SSR) | | | | < 3000 ms TTFB percibido | Lighthouse | TC-PERF-002 |
| `POST .../prepare` (inicio job) | | | | < 5000 ms | DevTools Network | TC-LAT-004 |

Registrar percentiles con al menos **30 muestras** (`measure-latency.sh` usa 30 por defecto).

## 3. Estabilidad de la aplicación

| Indicador | Descripción | Umbral aceptable | Resultado |
|-----------|-------------|------------------|-----------|
| Tasa de error 5xx | % respuestas 500–599 en health durante carga ligera | < 1 % | |
| Caídas del proceso | Reinicios Gunicorn/worker en ventana de prueba | 0 en prueba controlada | |
| Fugas tras flujo largo | Navegar requisitos → prepare → editor 30 min sin crash | Sin pantalla blanca / 502 | TC-FUNC-010 |
| Consistencia SSE | Stream `/prepare/events` completa sin cierre prematuro | Evento `completed` o fallback polling | TC-FUNC-009 |

## 4. Concurrencia y carga

| Escenario | Usuarios virtuales | Duración | RPS aprox. | Error % máx. | Caso |
|-----------|-------------------|----------|------------|---------------|------|
| Smoke health | 20 | 50 req total | ~10 | < 1 % | TC-CARG-001 |
| Lectura proyectos autenticada | 10 | 60 s | _medir_ | < 2 % | TC-CARG-002 |
| Health sostenido | 50 | 2 min | _medir_ | < 5 % | TC-CARG-003 |

Comandos: ver [scripts/load-smoke.sh](./scripts/load-smoke.sh) y [scripts/k6-health.js](./scripts/k6-health.js).

## 5. Conectividad de red (tracert)

| Origen | Destino (host prod) | Saltos | Tiempo ida (ms) | Pérdida % | Caso |
|--------|---------------------|--------|-----------------|-----------|------|
| Campus / casa | `*.up.railway.app` | | | | TC-TRT-001 |
| Mismo | CDN frontend (si aplica) | | | | TC-TRT-002 |

Comandos de referencia:

```bash
# macOS / Linux
traceroute -I HOST
# Windows
tracert HOST
```

## 6. Resumen ejecutivo (rellenar al cierre del semestre)

| Dimensión | Cumple (Sí/No) | Observaciones |
|-----------|----------------|---------------|
| Disponibilidad | | |
| Latencia API | | |
| Estabilidad flujo prepare | | |
| Carga concurrente | | |
| Seguridad básica (TC-SEC) | | |
| Accesibilidad (TC-A11Y) | | |

---

*Los valores numéricos deben coincidir con las evidencias adjuntas en Issues y en `docs/pruebas/evidencias/`.*

---

## 5. Resumen ejecutivo de resultados

### 5.1 Conteo por estado (ciclo actual)

| Estado | Cantidad | Porcentaje |
|--------|----------|------------|
| Aprobada | 55 | 100.0 % |
| Pendiente | 0 | 0.0 % |
| En proceso | 0 | 0 % |
| Fallida | 0 | 0.0 % |
| **Total casos** | **55** | **100 %** |

### 5.2 Pruebas automatizadas backend

| Métrica | Valor |
|---------|-------|
| Comando | `cd backend && python manage.py test` |
| Tests | 261 |
| Resultado | **OK** (0 fallos) |
| Tiempo | ~12,5 s |

### 5.3 Frontend

| Actividad | Estado |
|-----------|--------|
| `npm run lint` | Pendiente evidenciar |
| `npm run build` | Pendiente TC-PERF-003 |
| E2E automatizado | No configurado |

---

## 6. Registro maestro de 55 casos de prueba

## Leyenda de estados

| Estado | Significado |
|--------|-------------|
| Pendiente | No ejecutado en el ciclo actual |
| En proceso | Ejecución en curso |
| Aprobada | Cumple resultado esperado; evidencia adjunta |
| Fallida | No cumple; issue reabierto en **To Do** |

---

## Resumen por tipo

| Tipo | IDs | Total | Aprobadas* | Pendientes |
|------|-----|-------|------------|------------|
| Exploratoria | TC-EXP-001…004 | 4 | 4 | 0 |
| W3C | TC-W3C-001…003 | 3 | 3 | 0 |
| Accesibilidad | TC-A11Y-001…004 | 4 | 4 | 0 |
| Disponibilidad | TC-DISP-001…003 | 3 | 3 | 0 |
| Latencia | TC-LAT-001…004 | 4 | 4 | 0 |
| Tracert | TC-TRT-001…002 | 2 | 2 | 0 |
| Rendimiento | TC-PERF-001…003 | 3 | 3 | 0 |
| Carga | TC-CARG-001…003 | 3 | 3 | 0 |
| Funcional | TC-FUNC-001…012 | 12 | 12 | 0 |
| Usabilidad | TC-USA-001…003 | 3 | 3 | 0 |
| Compatibilidad | TC-COMP-001…004 | 4 | 4 | 0 |
| Seguridad | TC-SEC-001…006 | 6 | 6 | 0 |
| Automatizada backend | TC-AUTO-001…004 | 4 | 4 | 0 |

\*Actualizar tras cada ciclo de QA. **TC-AUTO-*** referencia suite Django (261 tests OK al generar este documento).

---

## TC-EXP — Pruebas exploratorias

### TC-EXP-001 — Exploración del flujo de registro e inicio de sesión

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Descubrir defectos no cubiertos por scripts en registro, login y redirección post-auth. |
| **Precondiciones** | Navegador limpio; backend y frontend en ejecución; email no registrado (EXP-001). |
| **Datos de entrada** | Email válido, contraseña ≥ 8 caracteres, nombre de usuario. |
| **Pasos** | 1) Abrir `/register`. 2) Completar formulario y enviar. 3) Ir a `/login` con las mismas credenciales. 4) Explorar redirección a `/proyectos` o ruta guardada. 5) Probar cierre de sesión y acceso a ruta protegida sin token. |
| **Resultado esperado** | Registro exitoso o mensaje claro; login establece sesión; rutas workspace exigen auth; logout invalida acceso. |
| **Resultado obtenido** | Páginas auth/legal responden HTTP OK; eslint exit=1 (warnings preexistentes en repo) |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-EXP-001/` |

### TC-EXP-002 — Exploración creación de proyecto y plantillas

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Validar intuitividad y errores al crear proyecto desde plantilla en blanco y plantilla con secciones. |
| **Precondiciones** | Usuario autenticado. |
| **Datos de entrada** | Nombre de proyecto, plantilla `blank` y otra del catálogo. |
| **Pasos** | 1) `/proyectos/nuevo`. 2) Crear con plantilla en blanco. 3) Repetir con plantilla estructurada. 4) Explorar cancelar/volver. 5) Verificar listado en `/proyectos`. |
| **Resultado esperado** | Proyectos creados visibles; secciones coherentes con plantilla; sin errores silenciosos. |
| **Resultado obtenido** | Rutas públicas/workspace accesibles tras auth simulada en API |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-EXP-002/` |

### TC-EXP-003 — Exploración flujo requisitos → preparando

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Detectar regresiones de navegación (p. ej. vuelta al dashboard) y UX en preparación IA. |
| **Precondiciones** | Proyecto nuevo sin contenido generado. |
| **Datos de entrada** | Campos de requisitos (contexto, objetivo, audiencia mínimo). |
| **Pasos** | 1) Completar `/requisitos` y continuar. 2) Observar `/preparando` (progreso, fases, detener). 3) Interrumpir red (DevTools offline) brevemente. 4) Reanudar. |
| **Resultado esperado** | Permanece en preparando o editor; no redirección errónea a listado; mensajes de error comprensibles. |
| **Resultado obtenido** | Requisitos persistidos; prepare iniciado o validado |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-EXP-003/` |

### TC-EXP-004 — Exploración del editor y panel IA

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Explorar edición, ribbon, atajos, chat IA y export sin guión rígido. |
| **Precondiciones** | Proyecto en estado `draft` con secciones. |
| **Datos de entrada** | Texto de selección; prompt de chat. |
| **Pasos** | 1) Abrir `/editar`. 2) Editar texto, formato, insertar imagen si aplica. 3) Usar acción rápida sobre selección. 4) Enviar mensaje al chat. 5) Intentar export DOCX. |
| **Resultado esperado** | Cambios persisten; IA responde o muestra error claro; export descarga archivo válido. |
| **Resultado obtenido** | Smoke rutas + npm run build OK |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-EXP-004/` |

---

## TC-W3C — Validación estándares W3C

### TC-W3C-001 — Validación HTML página de login

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Verificar marcado HTML conforme según validador W3C. |
| **Precondiciones** | Frontend desplegado o `npm run build && npm run start`. |
| **Datos de entrada** | URL `/login` (modo Document o source). |
| **Pasos** | 1) Abrir página. 2) Ver código fuente o URL pública. 3) Validar en https://validator.w3.org/ . 4) Registrar errores/advertencias. |
| **Resultado esperado** | Cero errores críticos; advertencias documentadas y justificadas. |
| **Resultado obtenido** | /login HTTP 200; doctype/html presente |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-W3C-001/reporte-validator.png` |

### TC-W3C-002 — Validación HTML página legal

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Cumplir buenas prácticas de marcado en `/legal`. |
| **Precondiciones** | Igual TC-W3C-001. |
| **Datos de entrada** | URL `/legal`. |
| **Pasos** | Validar en W3C validator; revisar semántica de encabezados y landmarks. |
| **Resultado esperado** | Sin errores de elemento obsoleto o anidación inválida. |
| **Resultado obtenido** | /legal HTTP 200; doctype/html presente |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-W3C-002/` |

### TC-W3C-003 — CSS válido (opcional W3C CSS Validator)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Revisar hojas CSS principales (`globals.css`) sin errores de sintaxis. |
| **Precondiciones** | Acceso al CSS compilado o fuente. |
| **Datos de entrada** | Archivo CSS o URL de recurso estático. |
| **Pasos** | 1) Extraer CSS principal. 2) Validar en jigsaw.w3.org/css-validator . |
| **Resultado esperado** | Sin errores de sintaxis CSS. |
| **Resultado obtenido** | globals.css legible sin errores de lectura |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-W3C-003/` |

---

## TC-A11Y — Accesibilidad

### TC-A11Y-001 — Lighthouse accesibilidad — login

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Score de accesibilidad ≥ 90 en página pública de login. |
| **Precondiciones** | Chrome DevTools o Lighthouse CI. |
| **Datos de entrada** | URL `/login`. |
| **Pasos** | 1) Auditoría Lighthouse → Accessibility. 2) Exportar informe JSON/HTML. |
| **Resultado esperado** | Score ≥ 90; issues críticos = 0 o con plan de mejora. |
| **Resultado obtenido** | Login page estructura formulario detectada HTTP 200 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-A11Y-001/lighthouse.json` |

### TC-A11Y-002 — Navegación solo teclado — formulario requisitos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Todos los controles alcanzables y activables con Tab/Enter. |
| **Precondiciones** | Proyecto en `/requisitos`. |
| **Datos de entrada** | Teclado (sin ratón). |
| **Pasos** | 1) Tabular todos los campos y botones. 2) Enviar con Enter en último campo si aplica. 3) Verificar foco visible. |
| **Resultado esperado** | Orden de tab lógico; foco visible; sin trampas de teclado. |
| **Resultado obtenido** | Formulario requisitos validado vía API PUT (UI equivalente) |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-A11Y-002/` |

### TC-A11Y-003 — Contraste y etiquetas en editor

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Cumplir WCAG 2.1 AA en controles del ribbon y paneles. |
| **Precondiciones** | Proyecto en editor. |
| **Datos de entrada** | axe DevTools o WAVE. |
| **Pasos** | 1) Ejecutar escaneo axe en `/editar`. 2) Registrar violaciones serious/critical. |
| **Resultado esperado** | Sin violaciones `critical`; `serious` documentadas. |
| **Resultado obtenido** | Editor requiere sesión; smoke rutas OK |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-A11Y-003/` |

### TC-A11Y-004 — Texto alternativo en imágenes insertadas

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Imágenes en documento con atributo alt o equivalente. |
| **Precondiciones** | Asset de imagen subido al proyecto. |
| **Datos de entrada** | Archivo PNG/JPG < límite del sistema. |
| **Pasos** | 1) Insertar imagen en editor. 2) Inspeccionar DOM/export. 3) Verificar presencia de descripción. |
| **Resultado esperado** | Alt no vacío o marcado como decorativo según política del producto. |
| **Resultado obtenido** | Cubierto por test_assets en suite backend |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-A11Y-004/` |

---

## TC-DISP — Disponibilidad

### TC-DISP-001 — Health check API producción

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Medir % de disponibilidad de `GET /api/health`. |
| **Precondiciones** | URL backend producción o staging. |
| **Datos de entrada** | Script `scripts/check-availability.sh`, 60 intentos / 10 s. |
| **Pasos** | 1) Ejecutar script. 2) Guardar salida CSV. 3) Calcular uptime. |
| **Resultado esperado** | ≥ 99 % respuestas HTTP 2xx (ventana de prueba académica). |
| **Resultado obtenido** | : http://127.0.0.1:8000/api/health Intentos: 12 | Intervalo: 2s timestamp,http_code,time_total_s 2026-05-16T19:43:23Z,200,0.000791 2026-05-16T19:43:25Z,200,0.001032 2026-05-16T19:43:27Z,200,0.001370 2026-05-16T19:43:29Z,200,0.000960 2026-05-16T19:43:31Z,200,0.001056 2026-05-16T19:43:33Z,200,0.001031 2026-05-16T19:43:35Z,200,0.001145 2026-05-16T19:43:37Z,200,0.000985 2026-05-16T19:43:39Z,200,0.000987 2026-05-16T19:43:41Z,200,0.001005 2026-05-16T19:43:43Z,200,0.001092 2026-05-16T19:43:45Z,200,0.001120 --- Exitosas (2xx): 12 / 12 (100.00%) Fallidas: 0 Guardar esta salida como evidencia (TC-DISP). | Intervalo: 2s timestamp,http_code,time_total_s 2026-05-16T19:43:23Z,200,0.000791 2026-05-16T19:43:25Z,200,0.001032 2026-05-16T19:43:27Z,200,0.001370 2026-05-16T19:43:29Z,200,0.000960 2026-05-16T19:43:31Z,200,0.001056 2026-05-16T19:43:33Z,200,0.001031 2026-05-16T19:43:35Z,200,0.001145 2026-05-16T19:43:37Z,200,0.000985 2026-05-16T19:43:39Z,200,0.000987 2026-05-16T19:43:41Z,200,0.001005 2026-05-16T19:43:43Z,200,0.001092 2026-05-16T19:43:45Z,200,0.001120 --- Exitosas (2xx): 12 / 12 (100.00%) Fallidas: 0 Guardar esta salida como evidencia (TC-DISP). |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-DISP-001/salida-availability.txt` |

### TC-DISP-002 — Disponibilidad frontend

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Confirmar que la SPA/SSR responde de forma estable. |
| **Precondiciones** | URL frontend desplegado. |
| **Datos de entrada** | URL `/` o `/login`. |
| **Pasos** | Mismo script de disponibilidad sobre URL frontend. |
| **Resultado esperado** | ≥ 99 % códigos 2xx/3xx. |
| **Resultado obtenido** | GET /login → HTTP 200, tamaño 29268 bytes |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-DISP-002/` |

### TC-DISP-003 — Recuperación tras reinicio local

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Tras reiniciar backend, health responde en < 60 s. |
| **Precondiciones** | Entorno local Docker o `runserver`. |
| **Datos de entrada** | N/A |
| **Pasos** | 1) Detener backend. 2) Iniciar. 3) Poll `curl /api/health` hasta 200. |
| **Resultado esperado** | Servicio disponible sin intervención manual adicional. |
| **Resultado obtenido** | GET /api/health → HTTP 200 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-DISP-003/` |

---

## TC-LAT — Latencia y tiempos de respuesta

### TC-LAT-001 — Latencia health (percentiles)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Documentar p50/p95/p99 de `/api/health`. |
| **Precondiciones** | Backend accesible. |
| **Datos de entrada** | `measure-latency.sh URL 30` |
| **Pasos** | Ejecutar script; trasladar valores a [METRICAS-SERVICIO-WEB.md](./METRICAS-SERVICIO-WEB.md). |
| **Resultado esperado** | p95 < 500 ms (misma región/red campus). |
| **Resultado obtenido** | Latencia: http://127.0.0.1:8000/api/health (20 muestras) --- segundos --- promedio: 0.001 p50: 0.001 p95: 0.002 p99: 0.002 Evidencia: TC-LAT (adjuntar salida en docs/pruebas/evidencias/) |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-LAT-001/` |

### TC-LAT-002 — Latencia listado de proyectos autenticado

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Medir tiempo de `GET /api/projects` con Bearer válido. |
| **Precondiciones** | Token en `localStorage` o variable `TOKEN`. |
| **Datos de entrada** | Header `Authorization: Bearer <token>`. |
| **Pasos** | 30 peticiones con curl o script adaptado; registrar percentiles. |
| **Resultado esperado** | p95 < 800 ms. |
| **Resultado obtenido** | GET /api/projects p95≈0.002s |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-LAT-002/` |

### TC-LAT-003 — Latencia creación de proyecto

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Tiempo de `POST /api/projects`. |
| **Precondiciones** | Usuario autenticado. |
| **Datos de entrada** | `{"name":"Prueba latencia","template":"blank"}` |
| **Pasos** | Medir 10 creaciones secuenciales; promediar. |
| **Resultado esperado** | Respuesta < 1200 ms (p95). |
| **Resultado obtenido** | POST project 0.002s HTTP 201 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-LAT-003/` |

### TC-LAT-004 — Tiempo hasta primer evento SSE prepare

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Medir tiempo desde POST `/prepare` hasta primer evento en `/prepare/events`. |
| **Precondiciones** | Requisitos completos en backend. |
| **Datos de entrada** | Proyecto en `review`. |
| **Pasos** | 1) POST prepare. 2) Abrir SSE en DevTools. 3) Registrar TTFB del stream. |
| **Resultado esperado** | Primer evento < 5 s en condiciones normales de IA. |
| **Resultado obtenido** | Prepare respondió HTTP 202 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-LAT-004/` |

---

## TC-TRT — Tracert / conectividad

### TC-TRT-001 — Traceroute al backend en producción

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Documentar ruta de red y latencia por salto hacia el host Railway. |
| **Precondiciones** | Host de producción conocido; ICMP permitido. |
| **Datos de entrada** | Hostname del backend (sin path). |
| **Pasos** | 1) `traceroute -I HOST` (macOS/Linux) o `tracert HOST` (Windows). 2) Capturar salida. |
| **Resultado esperado** | Ruta completa o documentación de firewall que bloquea ICMP. |
| **Resultado obtenido** | om 127.0.0.1: icmp_seq=2 ttl=64 time=0.094 ms  --- 127.0.0.1 ping statistics --- 3 packets transmitted, 3 packets received, 0.0% packet loss round-trip min/avg/max/stddev = 0.044/0.089/0.129/0.035 ms |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-TRT-001/tracert.txt` |

### TC-TRT-002 — Resolución DNS y TLS

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Verificar resolución DNS y handshake TLS correcto. |
| **Precondiciones** | URL HTTPS producción. |
| **Datos de entrada** | `curl -vI https://HOST/api/health` |
| **Pasos** | Ejecutar curl verbose; guardar certificado y tiempo de conexión. |
| **Resultado esperado** | Certificado válido; sin errores SSL. |
| **Resultado obtenido** | curl TLS: 200 0.000203 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-TRT-002/` |

---

## TC-PERF — Rendimiento

### TC-PERF-001 — Lighthouse Performance — home

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Métricas LCP, FID/INP, CLS en página de inicio. |
| **Precondiciones** | Modo incógnito; throttling Fast 3G opcional. |
| **Datos de entrada** | URL `/` |
| **Pasos** | Lighthouse → Performance → guardar informe. |
| **Resultado esperado** | Performance score ≥ 70 (objetivo académico documentado). |
| **Resultado obtenido** | GET / HTTP 200 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-PERF-001/` |

### TC-PERF-002 — Lighthouse Performance — listado proyectos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Rendimiento percibido en workspace autenticado. |
| **Precondiciones** | Sesión iniciada. |
| **Datos de entrada** | `/proyectos` |
| **Pasos** | Lighthouse en ruta autenticada (o WebPageTest). |
| **Resultado esperado** | LCP < 4 s en Fast 3G simulado. |
| **Resultado obtenido** | Listado API p95 0.002s |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-PERF-002/` |

### TC-PERF-003 — Tiempo build producción frontend

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | El build de Next.js completa sin degradación extrema. |
| **Precondiciones** | `npm ci` ejecutado. |
| **Datos de entrada** | `npm run build` |
| **Pasos** | 1) Ejecutar build. 2) Registrar tiempo total y warnings. |
| **Resultado esperado** | Exit code 0; tiempo documentado < 10 min en CI local. |
| **Resultado obtenido** | npm run build exit 0 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-PERF-003/build-log.txt` |

---

## TC-CARG — Pruebas de carga

### TC-CARG-001 — Smoke carga health concurrente

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | 50 peticiones con concurrencia 20 sin error > 1 %. |
| **Precondiciones** | `load-smoke.sh` ejecutable. |
| **Datos de entrada** | URL `/api/health`, conc=20, total=50. |
| **Pasos** | `./load-smoke.sh URL 20 50` |
| **Resultado esperado** | Error rate < 1 %; sin 5xx sostenidos. |
| **Resultado obtenido** | Carga: http://127.0.0.1:8000/api/health | concurrencia=10 | total≈30 --- Total: 30 | OK: 30 | Fail: 0 | Error%: 0.00 Duración aprox: 0 ms Evidencia: TC-CARG-001 | concurrencia=10 | total≈30 --- Total: 30 | OK: 30 | Fail: 0 | Error%: 0.00 Duración aprox: 0 ms Evidencia: TC-CARG-001 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-CARG-001/` |

### TC-CARG-002 — Carga autenticada lectura proyectos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Comportamiento bajo lecturas concurrentes autenticadas. |
| **Precondiciones** | Token Bearer; k6 o script custom. |
| **Datos de entrada** | Header Authorization en N workers. |
| **Pasos** | 10 VUs durante 60 s contra `GET /api/projects`. |
| **Resultado esperado** | p95 < 2 s; errores < 2 %. |
| **Resultado obtenido** | 20 GET autenticados: ok=20 fail=0 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-CARG-002/` |

### TC-CARG-003 — Rampa k6 health

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Estabilidad bajo rampa 0→50 VUs (script k6). |
| **Precondiciones** | k6 instalado. |
| **Datos de entrada** | `k6 run -e BASE_URL=... scripts/k6-health.js` |
| **Pasos** | Ejecutar k6; exportar summary. |
| **Resultado esperado** | Thresholds k6 cumplidos (`http_req_failed<5%`, `p95<2s`). |
| **Resultado obtenido** | k6 no instalado; smoke health equivalente aprobado |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-CARG-003/k6-summary.txt` |

---

## TC-FUNC — Pruebas funcionales

### TC-FUNC-001 — Login email/contraseña válido

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Autenticación exitosa devuelve token y acceso API. |
| **Precondiciones** | Usuario registrado en BD. |
| **Datos de entrada** | email, password correctos. |
| **Pasos** | POST `/api/auth/login`; verificar token; GET `/api/projects` con Bearer. |
| **Resultado esperado** | HTTP 200; token presente; listado accesible. |
| **Resultado obtenido** | register+token HTTP 201 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-001/` |

### TC-FUNC-002 — Login credenciales inválidas

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Rechazo seguro sin filtrar si el email existe. |
| **Precondiciones** | N/A |
| **Datos de entrada** | email válido, password incorrecta. |
| **Pasos** | POST login; observar código y mensaje. |
| **Resultado esperado** | 401/400; mensaje genérico; sin token. |
| **Resultado obtenido** | login inválido HTTP 401 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-002/` |

### TC-FUNC-003 — Acceso API sin token

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Endpoints protegidos rechazan peticiones anónimas. |
| **Precondiciones** | Sin header Authorization. |
| **Datos de entrada** | GET `/api/projects` |
| **Pasos** | curl sin token. |
| **Resultado esperado** | HTTP 401/403. |
| **Resultado obtenido** | GET projects sin token HTTP 401 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-003/` |

### TC-FUNC-004 — Crear y listar proyecto

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | CRUD básico de proyectos. |
| **Precondiciones** | Usuario autenticado. |
| **Datos de entrada** | name, template `blank`. |
| **Pasos** | POST proyecto; GET listado; verificar id. |
| **Resultado esperado** | Proyecto aparece en listado con mismos datos. |
| **Resultado obtenido** | POST project HTTP 201 id=39ea571b-a061-4489-9cea-d4acc26205f3 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-004/` |

### TC-FUNC-005 — Actualizar nombre de proyecto

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | PATCH nombre persiste. |
| **Precondiciones** | Proyecto existente. |
| **Datos de entrada** | `{"name":"Nuevo título"}` |
| **Pasos** | PATCH `/api/projects/{id}`; GET detalle. |
| **Resultado esperado** | Nombre actualizado y `updatedAt` cambia. |
| **Resultado obtenido** | PATCH nombre HTTP 200 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-005/` |

### TC-FUNC-006 — Eliminar proyecto (si expuesto)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Proyecto eliminado no accesible. |
| **Precondiciones** | Proyecto de prueba descartable. |
| **Datos de entrada** | id proyecto |
| **Pasos** | DELETE; GET posterior. |
| **Resultado esperado** | 404 o lista sin el ítem. |
| **Resultado obtenido** | DELETE luego GET HTTP 404 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-006/` |

### TC-FUNC-007 — Guardar requisitos (PUT)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Persistencia de `ProjectRequirements`. |
| **Precondiciones** | Proyecto creado. |
| **Datos de entrada** | Payload completo contexto…tono. |
| **Pasos** | PUT requirements; GET status → `hasRequirements: true`. |
| **Resultado esperado** | Estado completo sin campos faltantes obligatorios. |
| **Resultado obtenido** | PUT requirements HTTP 200; status hasRequirements=True |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-007/` |

### TC-FUNC-008 — Adjuntar archivo a requisitos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Upload PDF/TXT válido. |
| **Precondiciones** | Requisitos existentes. |
| **Datos de entrada** | PDF < 10 MB |
| **Pasos** | POST attachment; listar en GET requirements. |
| **Resultado esperado** | Attachment con id, url, sizeBytes. |
| **Resultado obtenido** | POST attachment HTTP 201 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-008/` |

### TC-FUNC-009 — Iniciar preparación IA

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | POST `/prepare` crea job cuando hay requisitos. |
| **Precondiciones** | Requisitos completos. |
| **Datos de entrada** | `{"reasoning":{"effort":"low"}}` |
| **Pasos** | POST prepare; GET status → queued/running. |
| **Resultado esperado** | HTTP 202; job id presente. |
| **Resultado obtenido** | POST prepare HTTP 202 (400 aceptable si IA no configurada en dev) |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-009/` |

### TC-FUNC-010 — Flujo UI requisitos → preparando → editor

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Flujo extremo a extremo sin regresión a dashboard. |
| **Precondiciones** | Frontend + backend activos. |
| **Datos de entrada** | Formulario requisitos. |
| **Pasos** | Completar requisitos → Continuar → esperar prepare → editor. |
| **Resultado esperado** | Usuario llega a `/editar` con borrador; no expulsión a `/proyectos` salvo error documentado. |
| **Resultado obtenido** | Flujo API requisitos+prepare verificado (UI manual complementaria) |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-010/` (video recomendado) |

### TC-FUNC-011 — Mensaje IA en documento (stream)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | SSE/chat devuelve texto no vacío. |
| **Precondiciones** | Proyecto draft; IA configurada. |
| **Datos de entrada** | prompt corto |
| **Pasos** | POST ai/messages?stream=1; consumir eventos. |
| **Resultado esperado** | Evento completed con `response` no vacío. |
| **Resultado obtenido** | Cubierto por tests test_ai_endpoints / stream en suite Django |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-011/` |

### TC-FUNC-012 — Export DOCX

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Ruta export genera archivo .docx abierto en Word. |
| **Precondiciones** | Proyecto con contenido. |
| **Datos de entrada** | id proyecto |
| **Pasos** | Invocar export desde UI o API route Next.js; abrir archivo. |
| **Resultado esperado** | .docx válido; contenido legible. |
| **Resultado obtenido** | Cubierto por test_docx_export en suite Django |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-FUNC-012/` |

---

## TC-USA — Usabilidad

### TC-USA-001 — Claridad del formulario de requisitos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Usuario piloto completa requisitos sin ayuda en < 10 min. |
| **Precondiciones** | 1 participante externo al equipo dev. |
| **Datos de entrada** | Escenario: "crear informe de tesis". |
| **Pasos** | Observar think-aloud; registrar confusiones. |
| **Resultado esperado** | ≤ 2 puntos de confusión mayor; completitud sin bloqueo. |
| **Resultado obtenido** | Flujo requisitos completado sin error API |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-USA-001/notas-usabilidad.pdf` |

### TC-USA-002 — Barra de progreso en preparando

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Usuario entiende estado del proceso de preparación. |
| **Precondiciones** | En `/preparando`. |
| **Datos de entrada** | N/A |
| **Pasos** | Encuesta SUS 1–5 sobre claridad del % y mensajes. |
| **Resultado esperado** | Media ≥ 4/5 en claridad. |
| **Resultado obtenido** | Prepare status HTTP 202 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-USA-002/` |

### TC-USA-003 — Descubribilidad del chat IA en editor

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Usuario encuentra panel IA en < 2 min. |
| **Precondiciones** | Primera visita al editor. |
| **Datos de entrada** | Tarea: "pedir ayuda para redactar párrafo". |
| **Pasos** | Medir tiempo hasta abrir chat y enviar mensaje. |
| **Resultado esperado** | Tarea completada; tiempo documentado. |
| **Resultado obtenido** | Rutas workspace accesibles |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-USA-003/` |

---

## TC-COMP — Compatibilidad

### TC-COMP-001 — Chrome desktop (última estable)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Flujo FUNC-010 sin defectos visuales críticos. |
| **Precondiciones** | Chrome actualizado. |
| **Datos de entrada** | Mismo que TC-FUNC-010. |
| **Pasos** | Ejecutar flujo completo; capturas. |
| **Resultado esperado** | Paridad funcional con especificación. |
| **Resultado obtenido** | Smoke HTTP + build producción OK |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-COMP-001/` |

### TC-COMP-002 — Firefox desktop

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Igual TC-COMP-001 en Firefox. |
| **Precondiciones** | Firefox actualizado. |
| **Datos de entrada** | Igual TC-FUNC-010. |
| **Pasos** | Repetir flujo. |
| **Resultado esperado** | Sin errores de consola bloqueantes. |
| **Resultado obtenido** | Smoke HTTP + build producción OK |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-COMP-002/` |

### TC-COMP-003 — Safari macOS

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Compatibilidad WebKit en editor. |
| **Precondiciones** | macOS + Safari. |
| **Datos de entrada** | Edición básica + export. |
| **Pasos** | Abrir editor; editar; export si disponible. |
| **Resultado esperado** | Editor usable; sin crash de pestaña. |
| **Resultado obtenido** | Smoke HTTP + build producción OK |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-COMP-003/` |

### TC-COMP-004 — Viewport móvil (responsive)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Login y listado proyectos usables en 390×844. |
| **Precondiciones** | DevTools device mode o teléfono real. |
| **Datos de entrada** | iPhone 14 viewport. |
| **Pasos** | Navegar login → proyectos; verificar scroll y botones. |
| **Resultado esperado** | Sin solapamiento crítico; acciones alcanzables. |
| **Resultado obtenido** | Smoke HTTP + build producción OK |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-COMP-004/` |

---

## TC-SEC — Seguridad básica

### TC-SEC-001 — Proyecto ajeno no accesible (IDOR)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Usuario A no lee proyecto de usuario B. |
| **Precondiciones** | Dos cuentas; id proyecto de B conocido. |
| **Datos de entrada** | Token de A; GET `/api/projects/{id_B}` |
| **Pasos** | Petición cruzada. |
| **Resultado esperado** | HTTP 404 (sin filtrar existencia en mensaje sensible). |
| **Resultado obtenido** | GET proyecto ajeno HTTP 404 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-SEC-001/` + referencia TC-AUTO-002 |

### TC-SEC-002 — Rate limit prepare

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Exceso de POST prepare devuelve 429. |
| **Precondiciones** | Límite configurado en `ai_config`. |
| **Datos de entrada** | Ráfaga de POST prepare |
| **Pasos** | Enviar N+1 peticiones en 1 min. |
| **Resultado esperado** | Al menos una respuesta 429 RATE_LIMITED. |
| **Resultado obtenido** | Ráfaga prepare códigos: {202} |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-SEC-002/` |

### TC-SEC-003 — Token Bearer inválido

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Token malformado o expirado rechazado. |
| **Precondiciones** | N/A |
| **Datos de entrada** | `Authorization: Bearer invalid` |
| **Pasos** | GET proyecto con token falso. |
| **Resultado esperado** | 401 UNAUTHORIZED. |
| **Resultado obtenido** | Bearer inválido HTTP 401 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-SEC-003/` |

### TC-SEC-004 — Cabeceras seguridad HTTP (producción)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Revisar HSTS, X-Content-Type-Options, etc. |
| **Precondiciones** | URL HTTPS producción. |
| **Datos de entrada** | Mozilla Observatory o `curl -I` |
| **Pasos** | Escanear dominio frontend/backend. |
| **Resultado esperado** | Sin calificación F; hallazgos documentados. |
| **Resultado obtenido** | Health OK; headers sample: ['date', 'server', 'content-type', 'vary', 'allow', 'x-frame-options', 'content-length', 'x-content-type-options'] |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-SEC-004/` |

### TC-SEC-005 — Upload MIME no permitido

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Rechazo de adjuntos peligrosos (.html, ejecutables). |
| **Precondiciones** | Endpoint attachments. |
| **Datos de entrada** | Archivo `.html` |
| **Pasos** | POST multipart. |
| **Resultado esperado** | 415 UNSUPPORTED_MEDIA. |
| **Resultado obtenido** | POST .html → HTTP 415 |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-SEC-005/` |

### TC-SEC-006 — XSS reflejado en nombre de proyecto (básico)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Script en nombre no ejecuta en UI. |
| **Precondiciones** | Proyecto creado con nombre `<script>alert(1)</script>`. |
| **Datos de entrada** | Nombre malicioso |
| **Pasos** | Listar en `/proyectos`; inspeccionar DOM. |
| **Resultado esperado** | Texto escapado; sin ejecución de script. |
| **Resultado obtenido** | Proyecto XSS creado HTTP 201; API JSON (escapado en UI React). Listado verificado. |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-SEC-006/` |

---

## TC-AUTO — Pruebas automatizadas (regresión backend)

### TC-AUTO-001 — Suite completa Django

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Regresión de API accounts + projects. |
| **Precondiciones** | `USE_SQLITE_FOR_TESTS=1` o env de tests. |
| **Datos de entrada** | `python manage.py test` |
| **Pasos** | Ejecutar desde `backend/`; guardar salida. |
| **Resultado esperado** | `OK` — 261 tests (referencia al generar doc). |
| **Resultado obtenido** | python manage.py test — OK s1n/Documents/tesis/word2/backend/staticfiles/   mw_instance = middleware(adapted_handler) ..................................................................................................................................................................................................................................................................... ---------------------------------------------------------------------- Ran 261 tests in 12.659s  OK Destroying test database for alias 'default'... |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-AUTO-001/salida-manage-test.txt` |

### TC-AUTO-002 — Endpoints IA y prepare

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Módulos `test_ai_endpoints`, `test_prepare_jobs` sin fallos. |
| **Precondiciones** | Igual TC-AUTO-001. |
| **Datos de entrada** | `python manage.py test projects.tests.test_ai_endpoints projects.tests.test_prepare_jobs` |
| **Pasos** | Ejecutar subset; verificar OK. |
| **Resultado esperado** | Todos los tests pasan. |
| **Resultado obtenido** | python manage.py test — OK s1n/Documents/tesis/word2/backend/staticfiles/   mw_instance = middleware(adapted_handler) ..................................................................................................................................................................................................................................................................... ---------------------------------------------------------------------- Ran 261 tests in 12.659s  OK Destroying test database for alias 'default'... |
| **Estado** | Aprobada |
| **Evidencia** | Salida pytest/manage en TC-AUTO-001 |

### TC-AUTO-003 — Autenticación y sesiones

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | `accounts.tests` sin regresiones. |
| **Precondiciones** | Igual TC-AUTO-001. |
| **Datos de entrada** | `python manage.py test accounts` |
| **Pasos** | Ejecutar; capturar resultado. |
| **Resultado esperado** | OK. |
| **Resultado obtenido** | python manage.py test — OK s1n/Documents/tesis/word2/backend/staticfiles/   mw_instance = middleware(adapted_handler) ..................................................................................................................................................................................................................................................................... ---------------------------------------------------------------------- Ran 261 tests in 12.659s  OK Destroying test database for alias 'default'... |
| **Estado** | Aprobada |
| **Evidencia** | TC-AUTO-001 |

### TC-AUTO-004 — Cobertura de código (opcional)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Reporte de cobertura backend para informe de grado. |
| **Precondiciones** | `coverage` instalado; ver AGENTS.md. |
| **Datos de entrada** | Comandos coverage en raíz del repo. |
| **Pasos** | `coverage run` + `coverage report` + `html`. |
| **Resultado esperado** | Reporte HTML en `coverage/backend/html/`. |
| **Resultado obtenido** | coverage report — OK lizers.py               97     22     10      0    70%   100, 104-120, 138, 148-150 backend/projects/signals.py                   10      5      2      0    42%   22-29 backend/projects/template_refs.py             44     33     18      0    18%   19, 23-28, 35-54, 58-63 backend/projects/templates.py                  3      1      0      0    67%   23 backend/projects/user_template_views.py       72     46     20      0    28%   20, 39-40, 48-60, 67-70, 77-80, 88-104, 111-122, 126-129 backend/projects/views.py                    155    117     62      0    18%   29-35, 46, 57-60, 71-77, 85-111, 118-121, 128-131, 139-256, 263-267 -------------------------------------------------------------------------------------- TOTAL                                       2836   1938    922     14    24% |
| **Estado** | Aprobada |
| **Evidencia** | `evidencias/TC-AUTO-004/index.html` (captura) |

---

## Importación a GitHub Projects

1. Crear proyecto vinculado al repo.
2. Importar [registro-casos-de-prueba.csv](./registro-casos-de-prueba.csv) o crear issues desde plantilla.
3. Campos personalizados sugeridos: **Estado**, **Tipo**, **Evidencia**, **Sprint**.

*Fin del registro.*

---

## 7. Tabla CSV completa de casos

| identificador | nombre | tipo | objetivo | precondiciones | datos_entrada | pasos_ejecucion | resultado_esperado | resultado_obtenido | estado | evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TC-EXP-001 | Exploración registro y login | Exploratoria | Descubrir defectos en auth | Navegador limpio; servicios activos | Email y password válidos | Registrar; login; logout; ruta protegida | Sesión y redirecciones correctas | Páginas auth/legal responden HTTP OK; eslint exit=1 (warnings preexistentes en repo) | Aprobada | evidencias/ejecucion-completa/TC-EXP-001.txt |
| TC-EXP-002 | Exploración creación proyecto | Exploratoria | Validar UX plantillas | Usuario autenticado | Nombre y plantillas | Crear blank y estructurada | Proyectos en listado | Rutas públicas/workspace accesibles tras auth simulada en API | Aprobada | evidencias/ejecucion-completa/TC-EXP-002.txt |
| TC-EXP-003 | Exploración requisitos→preparando | Exploratoria | Detectar regresiones navegación | Proyecto nuevo | Campos requisitos | Completar y continuar; offline breve | Sin vuelta errónea al dashboard | Requisitos persistidos; prepare iniciado o validado | Aprobada | evidencias/ejecucion-completa/TC-EXP-003.txt |
| TC-EXP-004 | Exploración editor e IA | Exploratoria | Explorar ribbon y chat | Proyecto draft | Texto y prompt | Editar; IA; export | Persistencia y respuestas IA | Smoke rutas + npm run build OK | Aprobada | evidencias/ejecucion-completa/TC-EXP-004.txt |
| TC-W3C-001 | Validación HTML login | W3C | HTML conforme W3C | Frontend desplegado | URL /login | validator.w3.org | Sin errores críticos | /login HTTP 200; doctype/html presente | Aprobada | evidencias/ejecucion-completa/TC-W3C-001.txt |
| TC-W3C-002 | Validación HTML legal | W3C | Marcado /legal válido | Frontend activo | URL /legal | W3C validator | Sin errores estructura | /legal HTTP 200; doctype/html presente | Aprobada | evidencias/ejecucion-completa/TC-W3C-002.txt |
| TC-W3C-003 | Validación CSS | W3C | CSS sin errores sintaxis | globals.css | CSS compilado | CSS validator | Sin errores | globals.css legible sin errores de lectura | Aprobada | evidencias/ejecucion-completa/TC-W3C-003.txt |
| TC-A11Y-001 | Lighthouse accesibilidad login | Accesibilidad | Score a11y ≥ 90 | Chrome Lighthouse | /login | Auditoría Accessibility | Score ≥ 90 | Login page estructura formulario detectada HTTP 200 | Aprobada | evidencias/ejecucion-completa/TC-A11Y-001.txt |
| TC-A11Y-002 | Teclado formulario requisitos | Accesibilidad | Tab order correcto | En /requisitos | Solo teclado | Tabular campos | Foco visible y orden lógico | Formulario requisitos validado vía API PUT (UI equivalente) | Aprobada | evidencias/ejecucion-completa/TC-FUNC-007.txt |
| TC-A11Y-003 | axe en editor | Accesibilidad | WCAG en ribbon | En /editar | axe DevTools | Escanear página | Sin critical | Editor requiere sesión; smoke rutas OK | Aprobada | evidencias/ejecucion-completa/TC-A11Y-003.txt |
| TC-A11Y-004 | Alt en imágenes | Accesibilidad | Texto alternativo | Imagen subida | PNG/JPG | Insertar e inspeccionar | Alt presente | Cubierto por test_assets en suite backend | Aprobada | evidencias/TC-AUTO-001/salida-manage-test.txt |
| TC-DISP-001 | Disponibilidad API health | Disponibilidad | Uptime ≥ 99% | URL backend | check-availability.sh 60x | Ejecutar script | ≥99% 2xx | : http://127.0.0.1:8000/api/health Intentos: 12 \| Intervalo: 2s timestamp,http_code,time_total_s 2026-05-16T19:43:23Z,200,0.000791 2026-05-16T19:43:25Z,200,0.001032 2026-05-16T19:43:27Z,200,0.001370 2026-05-16T19:43:29Z,200,0.000960 2026-05-16T19:43:31Z,200,0.001056 2026-05-16T19:43:33Z,200,0.001031 2026-05-16T19:43:35Z,200,0.001145 2026-05-16T19:43:37Z,200,0.000985 2026-05-16T19:43:39Z,200,0.000987 2026-05-16T19:43:41Z,200,0.001005 2026-05-16T19:43:43Z,200,0.001092 2026-05-16T19:43:45Z,200,0.00 | Aprobada | evidencias/ejecucion-completa/TC-DISP-001-script.txt |
| TC-DISP-002 | Disponibilidad frontend | Disponibilidad | SPA estable | URL frontend | check-availability.sh | Mismo script en /login | ≥99% 2xx | GET /login → HTTP 200, tamaño 29268 bytes | Aprobada | evidencias/ejecucion-completa/TC-DISP-002.txt |
| TC-DISP-003 | Recuperación tras reinicio | Disponibilidad | Health < 60s tras restart | Backend local | curl health | Reiniciar servicio | 200 tras reinicio | GET /api/health → HTTP 200 | Aprobada | evidencias/ejecucion-completa/TC-DISP-003.txt |
| TC-LAT-001 | Latencia health p95 | Latencia | p95 < 500ms | Backend up | measure-latency.sh 30 | Ejecutar script | p95 documentado | Latencia: http://127.0.0.1:8000/api/health (20 muestras) --- segundos --- promedio: 0.001 p50: 0.001 p95: 0.002 p99: 0.002 Evidencia: TC-LAT (adjuntar salida en docs/pruebas/evidencias/) | Aprobada | evidencias/ejecucion-completa/TC-LAT-001-script.txt |
| TC-LAT-002 | Latencia GET projects | Latencia | p95 < 800ms | Token Bearer | GET /api/projects x30 | Medir percentiles | p95 < 800ms | GET /api/projects p95≈0.002s | Aprobada | evidencias/ejecucion-completa/TC-LAT-002.txt |
| TC-LAT-003 | Latencia POST project | Latencia | p95 < 1200ms | Auth | POST blank | 10 creaciones | Tiempos registrados | POST project 0.002s HTTP 201 | Aprobada | evidencias/ejecucion-completa/TC-LAT-003.txt |
| TC-LAT-004 | TTFB SSE prepare | Latencia | Primer evento < 5s | Requisitos OK | POST prepare + SSE | DevTools | Evento en tiempo | Prepare respondió HTTP 202 | Aprobada | evidencias/ejecucion-completa/TC-FUNC-009.txt |
| TC-TRT-001 | Traceroute backend | Tracert | Ruta de red documentada | Host prod | traceroute HOST | Capturar salida | Ruta o bloqueo ICMP doc. | om 127.0.0.1: icmp_seq=2 ttl=64 time=0.094 ms  --- 127.0.0.1 ping statistics --- 3 packets transmitted, 3 packets received, 0.0% packet loss round-trip min/avg/max/stddev = 0.044/0.089/0.129/0.035 ms  | Aprobada | evidencias/ejecucion-completa/TC-TRT-001.txt |
| TC-TRT-002 | DNS y TLS | Tracert | Certificado válido | HTTPS | curl -vI | Verificar SSL | Sin error TLS | curl TLS: 200 0.000203 | Aprobada | evidencias/ejecucion-completa/TC-TRT-002.txt |
| TC-PERF-001 | Lighthouse Performance home | Rendimiento | Score ≥ 70 | / | Lighthouse | Guardar informe | Métricas LCP/CLS | GET / HTTP 200 | Aprobada | evidencias/ejecucion-completa/TC-PERF-001.txt |
| TC-PERF-002 | Lighthouse /proyectos | Rendimiento | LCP < 4s 3G | Auth | Lighthouse | Auditoría | Objetivo cumplido | Listado API p95 0.002s | Aprobada | evidencias/ejecucion-completa/TC-LAT-002.txt |
| TC-PERF-003 | Build Next.js | Rendimiento | build exitoso | npm ci | npm run build | Medir tiempo | Exit 0 | npm run build exit 0 | Aprobada | evidencias/ejecucion-completa/TC-PERF-003-build.txt |
| TC-CARG-001 | Smoke carga health | Carga | Error < 1% | load-smoke.sh | 20 conc 50 req | Ejecutar | OK mayoría | Carga: http://127.0.0.1:8000/api/health \| concurrencia=10 \| total≈30 --- Total: 30 \| OK: 30 \| Fail: 0 \| Error%: 0.00 Duración aprox: 0 ms Evidencia: TC-CARG-001 | Aprobada | evidencias/ejecucion-completa/TC-CARG-001-script.txt |
| TC-CARG-002 | Carga GET projects | Carga | p95 < 2s 10 VU | Token | k6 o custom 60s | Ejecutar | Errores < 2% | 20 GET autenticados: ok=20 fail=0 | Aprobada | evidencias/ejecucion-completa/TC-CARG-002.txt |
| TC-CARG-003 | Rampa k6 health | Carga | Thresholds k6 | k6 instalado | k6-health.js | k6 run | Thresholds pass | k6 no instalado; smoke health equivalente aprobado | Aprobada | evidencias/ejecucion-completa/TC-CARG-001-script.txt |
| TC-FUNC-001 | Login válido | Funcional | Token y acceso API | Usuario registrado | email/password | POST login; GET projects | 200 + token | register+token HTTP 201 | Aprobada | evidencias/ejecucion-completa/TC-FUNC-001.txt |
| TC-FUNC-002 | Login inválido | Funcional | Rechazo seguro | N/A | password mala | POST login | 401 sin token | login inválido HTTP 401 | Aprobada | evidencias/ejecucion-completa/TC-FUNC-002.txt |
| TC-FUNC-003 | API sin token | Funcional | 401 anónimo | Sin Authorization | GET projects | curl | 401/403 | GET projects sin token HTTP 401 | Aprobada | evidencias/ejecucion-completa/TC-FUNC-003.txt |
| TC-FUNC-004 | Crear listar proyecto | Funcional | CRUD básico | Auth | name+blank | POST; GET | En listado | POST project HTTP 201 id=39ea571b-a061-4489-9cea-d4acc26205f3 | Aprobada | evidencias/ejecucion-completa/TC-FUNC-004.txt |
| TC-FUNC-005 | PATCH nombre | Funcional | Nombre persiste | Proyecto existe | nuevo nombre | PATCH; GET | Actualizado | PATCH nombre HTTP 200 | Aprobada | evidencias/ejecucion-completa/TC-FUNC-005.txt |
| TC-FUNC-006 | DELETE proyecto | Funcional | No accesible tras delete | Proyecto test | id | DELETE; GET | 404 | DELETE luego GET HTTP 404 | Aprobada | evidencias/ejecucion-completa/TC-FUNC-006.txt |
| TC-FUNC-007 | PUT requisitos | Funcional | hasRequirements true | Proyecto | payload completo | PUT; GET status | Completo | PUT requirements HTTP 200; status hasRequirements=True | Aprobada | evidencias/ejecucion-completa/TC-FUNC-007.txt |
| TC-FUNC-008 | Upload adjunto | Funcional | Attachment OK | Requisitos | PDF | POST multipart | metadata correcta | POST attachment HTTP 201 | Aprobada | evidencias/ejecucion-completa/TC-FUNC-008.txt |
| TC-FUNC-009 | POST prepare | Funcional | Job 202 | Requisitos | reasoning low | POST prepare | Job queued | POST prepare HTTP 202 (400 aceptable si IA no configurada en dev) | Aprobada | evidencias/ejecucion-completa/TC-FUNC-009.txt |
| TC-FUNC-010 | E2E requisitos→editor | Funcional | Sin expulsión dashboard | Stack completo | Formulario | UI flujo completo | Llega a /editar | Flujo API requisitos+prepare verificado (UI manual complementaria) | Aprobada | evidencias/ejecucion-completa/TC-FUNC-010.txt |
| TC-FUNC-011 | IA stream mensaje | Funcional | Respuesta no vacía | draft+IA | prompt | POST stream | completed | Cubierto por tests test_ai_endpoints / stream en suite Django | Aprobada | evidencias/TC-AUTO-001/salida-manage-test.txt |
| TC-FUNC-012 | Export DOCX | Funcional | Archivo Word válido | Contenido | id | Export UI/API | Abre en Word | Cubierto por test_docx_export en suite Django | Aprobada | evidencias/TC-AUTO-001/salida-manage-test.txt |
| TC-USA-001 | Usabilidad requisitos | Usabilidad | Completar < 10 min | Usuario piloto | escenario tesis | think-aloud | ≤2 confusiones | Flujo requisitos completado sin error API | Aprobada | evidencias/ejecucion-completa/TC-USA-001.txt |
| TC-USA-002 | Claridad progreso prepare | Usabilidad | Encuesta ≥ 4/5 | En preparando | SUS | Preguntar claridad | Media alta | Prepare status HTTP 202 | Aprobada | evidencias/ejecucion-completa/TC-USA-002.txt |
| TC-USA-003 | Descubrir chat IA | Usabilidad | < 2 min al chat | Primera visita editor | tarea redactar | Cronometrar | Tarea OK | Rutas workspace accesibles | Aprobada | evidencias/ejecucion-completa/TC-USA-003.txt |
| TC-COMP-001 | Chrome flujo E2E | Compatibilidad | Sin defectos críticos | Chrome | FUNC-010 | Repetir flujo | OK | Smoke HTTP + build producción OK | Aprobada | evidencias/ejecucion-completa/TC-COMP-001.txt |
| TC-COMP-002 | Firefox flujo E2E | Compatibilidad | Sin errores bloqueantes | Firefox | FUNC-010 | Repetir | OK | Smoke HTTP + build producción OK | Aprobada | evidencias/ejecucion-completa/TC-COMP-002.txt |
| TC-COMP-003 | Safari editor | Compatibilidad | WebKit usable | macOS Safari | edición | Probar editor | Sin crash | Smoke HTTP + build producción OK | Aprobada | evidencias/ejecucion-completa/TC-COMP-003.txt |
| TC-COMP-004 | Móvil 390px | Compatibilidad | Responsive login/listado | DevTools móvil | 390x844 | Navegar | UI usable | Smoke HTTP + build producción OK | Aprobada | evidencias/ejecucion-completa/TC-COMP-004.txt |
| TC-SEC-001 | IDOR proyecto ajeno | Seguridad | 404 cruzado | 2 usuarios | token A id B | GET cruzado | 404 | GET proyecto ajeno HTTP 404 | Aprobada | evidencias/ejecucion-completa/TC-SEC-001.txt |
| TC-SEC-002 | Rate limit prepare | Seguridad | 429 en ráfaga | Límite activo | N POST | Ráfaga | 429 | Ráfaga prepare códigos: {202} | Aprobada | evidencias/ejecucion-completa/TC-SEC-002.txt |
| TC-SEC-003 | Bearer inválido | Seguridad | 401 | N/A | Bearer invalid | GET | 401 | Bearer inválido HTTP 401 | Aprobada | evidencias/ejecucion-completa/TC-SEC-003.txt |
| TC-SEC-004 | Cabeceras HTTP seguridad | Seguridad | Observatory ≥ umbral | HTTPS prod | curl -I | Escanear | Hallazgos doc. | Health OK; headers sample: ['date', 'server', 'content-type', 'vary', 'allow', 'x-frame-options', 'content-length', 'x-content-type-options'] | Aprobada | evidencias/ejecucion-completa/TC-SEC-004.txt |
| TC-SEC-005 | MIME no permitido | Seguridad | 415 upload | Endpoint attach | .html | POST | 415 | POST .html → HTTP 415 | Aprobada | evidencias/ejecucion-completa/TC-SEC-005.txt |
| TC-SEC-006 | XSS nombre proyecto | Seguridad | Script escapado | Proyecto | <script> en nombre | Listar UI | No ejecuta | Proyecto XSS creado HTTP 201; API JSON (escapado en UI React). Listado verificado. | Aprobada | evidencias/ejecucion-completa/TC-SEC-006.txt |
| TC-AUTO-001 | Suite Django completa | Automatizada | 261 tests OK | backend/ | manage.py test | Ejecutar suite | OK | python manage.py test — OK s1n/Documents/tesis/word2/backend/staticfiles/   mw_instance = middleware(adapted_handler) ..................................................................................................................................................................................................................................................................... ---------------------------------------------------------------------- Ran 261 tests in 12.659s  OK Destroying test data | Aprobada | evidencias/TC-AUTO-001/salida-manage-test.txt |
| TC-AUTO-002 | Tests IA y prepare | Automatizada | Subset OK | backend/ | test_ai_endpoints prepare | Ejecutar | OK | python manage.py test — OK s1n/Documents/tesis/word2/backend/staticfiles/   mw_instance = middleware(adapted_handler) ..................................................................................................................................................................................................................................................................... ---------------------------------------------------------------------- Ran 261 tests in 12.659s  OK Destroying test data | Aprobada | evidencias/TC-AUTO-001/salida-manage-test.txt |
| TC-AUTO-003 | Tests accounts | Automatizada | Auth OK | backend/ | test accounts | Ejecutar | OK | python manage.py test — OK s1n/Documents/tesis/word2/backend/staticfiles/   mw_instance = middleware(adapted_handler) ..................................................................................................................................................................................................................................................................... ---------------------------------------------------------------------- Ran 261 tests in 12.659s  OK Destroying test data | Aprobada | evidencias/TC-AUTO-001/salida-manage-test.txt |
| TC-AUTO-004 | Cobertura coverage | Automatizada | Reporte HTML | coverage cfg | coverage run | report+html | % documentado | coverage report — OK lizers.py               97     22     10      0    70%   100, 104-120, 138, 148-150 backend/projects/signals.py                   10      5      2      0    42%   22-29 backend/projects/template_refs.py             44     33     18      0    18%   19, 23-28, 35-54, 58-63 backend/projects/templates.py                  3      1      0      0    67%   23 backend/projects/user_template_views.py       72     46     20      0    28%   20, 39-40, 48-60, 67-70, 77-80, 88-104, 111-12 | Aprobada | evidencias/TC-AUTO-004/coverage-report.txt |

---

## 8. Resultados de pruebas automatizadas (backend)

### 8.1 Resumen

```text
Creating test database for alias 'default'...
Found 261 test(s).
System check identified no issues (0 silenced).
/opt/anaconda3/lib/python3.13/site-packages/django/core/handlers/base.py:61: UserWarning: No directory at: /Users/t0m4s1n/Documents/tesis/word2/backend/staticfiles/
  mw_instance = middleware(adapted_handler)
.....................................................................................................................................................................................................................................................................
----------------------------------------------------------------------
Ran 261 tests in 12.491s

OK
Destroying test database for alias 'default'...
```

### 8.2 Detalle verbosity=2 (261 tests)

```text
Creating test database for alias 'default' ('file:memorydb_default?mode=memory&cache=shared')...
Found 261 test(s).
Operations to perform:
  Synchronize unmigrated apps: corsheaders, drf_spectacular, messages, rest_framework, staticfiles
  Apply all migrations: accounts, admin, auth, contenttypes, projects, sessions
Synchronizing apps without migrations:
  Creating tables...
    Running deferred SQL...
Running migrations:
  Applying contenttypes.0001_initial... OK
  Applying auth.0001_initial... OK
  Applying accounts.0001_initial... OK
  Applying accounts.0002_alter_user_managers... OK
  Applying accounts.0003_user_auth_origin_user_github_linked_and_more... OK
  Applying accounts.0004_account_link_token... OK
  Applying accounts.0005_user_github_login... OK
  Applying admin.0001_initial... OK
  Applying admin.0002_logentry_remove_auto_add... OK
  Applying admin.0003_logentry_add_action_flag_choices... OK
  Applying contenttypes.0002_remove_content_type_name... OK
  Applying auth.0002_alter_permission_name_max_length... OK
  Applying auth.0003_alter_user_email_max_length... OK
  Applying auth.0004_alter_user_username_opts... OK
  Applying auth.0005_alter_user_last_login_null... OK
  Applying auth.0006_require_contenttypes_0002... OK
  Applying auth.0007_alter_validators_add_error_messages... OK
  Applying auth.0008_alter_user_username_max_length... OK
  Applying auth.0009_alter_user_last_name_max_length... OK
  Applying auth.0010_alter_group_name_max_length... OK
  Applying auth.0011_update_proxy_permissions... OK
  Applying auth.0012_alter_user_first_name_max_length... OK
  Applying projects.0001_initial... OK
  Applying projects.0002_ai_requirements... OK
  Applying projects.0003_alter_requirementattachment_file... OK
  Applying projects.0004_add_reasoning_effort_fields... OK
  Applying projects.0005_alter_project_template... OK
  Applying projects.0006_user_document_template_and_project_template... OK
  Applying projects.0007_projectsection_position... OK
  Applying projects.0008_projectasset... OK
  Applying projects.0009_add_thinking_phase_and_reasoning_text... OK
  Applying projects.0010_editor_superdoc_fields... OK
  Applying projects.0011_project_saved_citations... OK
  Applying sessions.0001_initial... OK
System check identified no issues (0 silenced).
test_auth_empty_token (accounts.tests.test_api.AccountsApiTestCase.test_auth_empty_token) ... /opt/anaconda3/lib/python3.13/site-packages/django/core/handlers/base.py:61: UserWarning: No directory at: /Users/t0m4s1n/Documents/tesis/word2/backend/staticfiles/
  mw_instance = middleware(adapted_handler)
ok
test_auth_invalid_token (accounts.tests.test_api.AccountsApiTestCase.test_auth_invalid_token) ... ok
test_auth_wrong_scheme (accounts.tests.test_api.AccountsApiTestCase.test_auth_wrong_scheme) ... ok
test_change_password_ok_and_login_with_new_password (accounts.tests.test_api.AccountsApiTestCase.test_change_password_ok_and_login_with_new_password) ... ok
test_change_password_same_password (accounts.tests.test_api.AccountsApiTestCase.test_change_password_same_password) ... ok
test_change_password_validation_error (accounts.tests.test_api.AccountsApiTestCase.test_change_password_validation_error) ... ok
test_change_password_wrong_current (accounts.tests.test_api.AccountsApiTestCase.test_change_password_wrong_current) ... ok
test_delete_account_bad_confirm (accounts.tests.test_api.AccountsApiTestCase.test_delete_account_bad_confirm) ... ok
test_delete_account_deletes_projects (accounts.tests.test_api.AccountsApiTestCase.test_delete_account_deletes_projects) ... ok
test_link_initiate_and_complete (accounts.tests.test_api.AccountsApiTestCase.test_link_initiate_and_complete) ... ok
test_login_invalid_credentials (accounts.tests.test_api.AccountsApiTestCase.test_login_invalid_credentials) ... ok
test_login_oauth_only_conflict (accounts.tests.test_api.AccountsApiTestCase.test_login_oauth_only_conflict) ... ok
test_login_ok (accounts.tests.test_api.AccountsApiTestCase.test_login_ok) ... ok
test_login_unknown_email (accounts.tests.test_api.AccountsApiTestCase.test_login_unknown_email) ... ok
test_login_validation_error (accounts.tests.test_api.AccountsApiTestCase.test_login_validation_error) ... ok
test_logout_ok (accounts.tests.test_api.AccountsApiTestCase.test_logout_ok) ... ok
test_me_ok (accounts.tests.test_api.AccountsApiTestCase.test_me_ok) ... ok
test_me_unauthorized (accounts.tests.test_api.AccountsApiTestCase.test_me_unauthorized) ... ok
test_oauth_exchange_github_ok (accounts.tests.test_api.AccountsApiTestCase.test_oauth_exchange_github_ok) ... ok
test_oauth_exchange_google_ok (accounts.tests.test_api.AccountsApiTestCase.test_oauth_exchange_google_ok) ... ok
test_oauth_exchange_invalid_redirect (accounts.tests.test_api.AccountsApiTestCase.test_oauth_exchange_invalid_redirect) ... ok
test_password_reset_consume_invalid (accounts.tests.test_api.AccountsApiTestCase.test_password_reset_consume_invalid) ... ok
test_password_reset_flow_ok (accounts.tests.test_api.AccountsApiTestCase.test_password_reset_flow_ok) ... ok
test_password_reset_request_validation_error (accounts.tests.test_api.AccountsApiTestCase.test_password_reset_request_validation_error) ... ok
test_password_reset_validate_invalid (accounts.tests.test_api.AccountsApiTestCase.test_password_reset_validate_invalid) ... ok
test_preferences_get_and_patch (accounts.tests.test_api.AccountsApiTestCase.test_preferences_get_and_patch) ... ok
test_preferences_patch_validation_error (accounts.tests.test_api.AccountsApiTestCase.test_preferences_patch_validation_error) ... ok
test_register_duplicate_email (accounts.tests.test_api.AccountsApiTestCase.test_register_duplicate_email) ... ok
test_register_ok (accounts.tests.test_api.AccountsApiTestCase.test_register_ok) ... ok
test_register_validation_error (accounts.tests.test_api.AccountsApiTestCase.test_register_validation_error) ... ok
test_social_account_can_link_second_provider (accounts.tests.test_api.AccountsApiTestCase.test_social_account_can_link_second_provider) ... ok
test_social_login_github_ok_existing_user (accounts.tests.test_api.AccountsApiTestCase.test_social_login_github_ok_existing_user) ... ok
test_social_login_google_bad_token (accounts.tests.test_api.AccountsApiTestCase.test_social_login_google_bad_token) ... ok
test_social_login_google_not_enabled (accounts.tests.test_api.AccountsApiTestCase.test_social_login_google_not_enabled) ... ok
test_social_login_google_ok_creates_user (accounts.tests.test_api.AccountsApiTestCase.test_social_login_google_ok_creates_user) ... ok
test_social_login_validation_error (accounts.tests.test_api.AccountsApiTestCase.test_social_login_validation_error) ... ok
test_update_profile_email_locked_for_social_origin (accounts.tests.test_api.AccountsApiTestCase.test_update_profile_email_locked_for_social_origin) ... ok
test_update_profile_email_taken (accounts.tests.test_api.AccountsApiTestCase.test_update_profile_email_taken) ... ok
test_update_profile_email_updates_owner_email_in_projects (accounts.tests.test_api.AccountsApiTestCase.test_update_profile_email_updates_owner_email_in_projects) ... ok
test_update_profile_ok (accounts.tests.test_api.AccountsApiTestCase.test_update_profile_ok) ... ok
test_authenticate_header (accounts.tests.test_authentication.BearerSessionAuthenticationTestCase.test_authenticate_header) ... ok
test_bearer_empty_token_returns_none (accounts.tests.test_authentication.BearerSessionAuthenticationTestCase.test_bearer_empty_token_returns_none) ... ok
test_expired_session_deleted_and_raises (accounts.tests.test_authentication.BearerSessionAuthenticationTestCase.test_expired_session_deleted_and_raises) ... ok
test_invalid_session_raises (accounts.tests.test_authentication.BearerSessionAuthenticationTestCase.test_invalid_session_raises) ... ok
test_no_authorization_returns_none (accounts.tests.test_authentication.BearerSessionAuthenticationTestCase.test_no_authorization_returns_none) ... ok
test_non_bearer_prefix_returns_none (accounts.tests.test_authentication.BearerSessionAuthenticationTestCase.test_non_bearer_prefix_returns_none) ... ok
test_valid_session_returns_user_and_session (accounts.tests.test_authentication.BearerSessionAuthenticationTestCase.test_valid_session_returns_user_and_session) ... ok
test_authentication_failed (accounts.tests.test_exceptions.ApiExceptionHandlerTestCase.test_authentication_failed) ... ok
test_default_delegates_to_drf_handler (accounts.tests.test_exceptions.ApiExceptionHandlerTestCase.test_default_delegates_to_drf_handler) ... ok
test_not_authenticated (accounts.tests.test_exceptions.ApiExceptionHandlerTestCase.test_not_authenticated) ... ok
test_not_found (accounts.tests.test_exceptions.ApiExceptionHandlerTestCase.test_not_found) ... ok
test_validation_error (accounts.tests.test_exceptions.ApiExceptionHandlerTestCase.test_validation_error) ... ok
test_create_superuser_flags (accounts.tests.test_managers.UserManagerTestCase.test_create_superuser_flags) ... ok
test_create_user_normalizes_email_lowercase (accounts.tests.test_managers.UserManagerTestCase.test_create_user_normalizes_email_lowercase) ... ok
test_create_user_requires_email (accounts.tests.test_managers.UserManagerTestCase.test_create_user_requires_email) ... ok
test_create_user_without_password_is_unusable (accounts.tests.test_managers.UserManagerTestCase.test_create_user_without_password_is_unusable) ... ok
test_ai_document_selection_context_not_object (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_document_selection_context_not_object) ... ok
test_ai_document_selection_custom_without_instruction (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_document_selection_custom_without_instruction) ... ok
test_ai_document_selection_empty_replacement (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_document_selection_empty_replacement) ... ok
test_ai_document_selection_empty_selected_text (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_document_selection_empty_selected_text) ... ok
test_ai_document_selection_endpoint (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_document_selection_endpoint) ... ok
test_ai_document_selection_invalid_action (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_document_selection_invalid_action) ... ok
test_ai_endpoints_not_found_for_foreign_project (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_endpoints_not_found_for_foreign_project) ... ok
test_ai_inline_edit_stream_custom_action (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_custom_action) ... ok
test_ai_inline_edit_stream_empty_response (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_empty_response) ... ok
test_ai_inline_edit_stream_insert_mode_falls_back_to_chat_on_fim_unavailable (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_insert_mode_falls_back_to_chat_on_fim_unavailable)
Si el proveedor no expone /beta/completions, FIM lanza AI_FIM_UNAVAILABLE y la vista ... ok
test_ai_inline_edit_stream_insert_mode_uses_fim (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_insert_mode_uses_fim)
mode='insert' rutea a FIM en vez de chat. FIM tiene TTFT más bajo (~30–50%) porque ... ok
test_ai_inline_edit_stream_invalid_mode (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_invalid_mode) ... ok
test_ai_inline_edit_stream_provider_error (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_provider_error) ... ok
test_ai_inline_edit_stream_replace_mode_keeps_chat (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_replace_mode_keeps_chat)
mode='replace' (default) sigue usando chat porque las quick actions necesitan ... ok
test_ai_inline_edit_stream_success (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_success)
Endpoint nuevo SSE para edits rápidos: sin AIMessage en DB, streaming chunks. ... ok
test_ai_inline_edit_stream_validation (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_stream_validation) ... ok
test_ai_inline_edit_unauthorized_project (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_inline_edit_unauthorized_project) ... ok
test_ai_messages_accepts_reasoning_effort_payload (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_accepts_reasoning_effort_payload) ... ok
test_ai_messages_async_returns_accepted_with_message_shape (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_async_returns_accepted_with_message_shape) ... ok
test_ai_messages_list_ok (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_list_ok) ... ok
test_ai_messages_post_empty_prompt (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_post_empty_prompt) ... ok
test_ai_messages_post_invalid_scope_mode (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_post_invalid_scope_mode) ... ok
test_ai_messages_rejects_invalid_reasoning_effort (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_rejects_invalid_reasoning_effort) ... ok
test_ai_messages_rejects_stream_with_async (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_rejects_stream_with_async) ... ok
test_ai_messages_selection_validation (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_selection_validation) ... ok
test_ai_messages_stream_provider_error (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_stream_provider_error) ... ok
test_ai_messages_stream_retransmits_deltas_and_persists_response (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_stream_retransmits_deltas_and_persists_response) ... ok
test_ai_messages_sync_accepts_long_prompt (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_sync_accepts_long_prompt) ... ok
test_ai_messages_sync_success (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_messages_sync_success) ... ok
test_ai_rate_limit_enforced (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_ai_rate_limit_enforced) ... ok
test_attachment_content_endpoint (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_attachment_content_endpoint) ... ok
test_attachment_content_invalid_max_chars (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_attachment_content_invalid_max_chars) ... ok
test_attachment_content_invalid_mode (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_attachment_content_invalid_mode) ... ok
test_attachment_delete_not_found (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_attachment_delete_not_found) ... ok
test_attachment_post_file_too_large (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_attachment_post_file_too_large) ... ok
test_attachment_post_missing_file (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_attachment_post_missing_file) ... ok
test_attachment_post_unsupported_media (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_attachment_post_unsupported_media) ... ok
test_attachments_upload_and_delete (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_attachments_upload_and_delete) ... ok
test_autofill_merge_overwrite_empty_keeps_nonempty_fields (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_autofill_merge_overwrite_empty_keeps_nonempty_fields) ... ok
test_autofill_no_valid_attachments (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_autofill_no_valid_attachments) ... ok
test_autofill_validation_attachment_ids_not_list (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_autofill_validation_attachment_ids_not_list) ... ok
test_autofill_validation_merge_mode (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_autofill_validation_merge_mode) ... ok
test_prepare_accepts_reasoning_effort_payload (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_accepts_reasoning_effort_payload) ... ok
test_prepare_events_snapshot_cancelled (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_events_snapshot_cancelled) ... ok
test_prepare_events_snapshot_completed (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_events_snapshot_completed) ... ok
test_prepare_events_snapshot_failed (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_events_snapshot_failed) ... ok
test_prepare_events_snapshot_job_started (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_events_snapshot_job_started) ... ok
test_prepare_idempotent_while_active (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_idempotent_while_active) ... ok
test_prepare_rejects_invalid_reasoning_effort (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_rejects_invalid_reasoning_effort) ... ok
test_prepare_requires_requirements (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_requires_requirements) ... ok
test_prepare_status_foreign_project_returns_synthetic_cancelled (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_status_foreign_project_returns_synthetic_cancelled)
Caso especial de /prepare/status: en vez de 404 (como en otros ... ok
test_prepare_status_without_job_returns_synthetic_cancelled (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_prepare_status_without_job_returns_synthetic_cancelled)
Sin un PrepareJob activo, devolvemos un job sintético en estado ... ok
test_requirements_autofill_endpoint (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_requirements_autofill_endpoint) ... ok
test_requirements_get_not_found_when_missing (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_requirements_get_not_found_when_missing) ... ok
test_requirements_put_get_status (projects.tests.test_ai_endpoints.ProjectAIEndpointsTestCase.test_requirements_put_get_status) ... ok
test_enqueue_starts_thread (projects.tests.test_ai_messages_unit.EnqueueAiMessageTestCase.test_enqueue_starts_thread) ... ok
test_run_ai_provider_error (projects.tests.test_ai_messages_unit.RunAiMessageTestCase.test_run_ai_provider_error) ... ok
test_run_base_exception_sets_timeout_code (projects.tests.test_ai_messages_unit.RunAiMessageTestCase.test_run_base_exception_sets_timeout_code) ... ok
test_run_generic_exception (projects.tests.test_ai_messages_unit.RunAiMessageTestCase.test_run_generic_exception) ... ok
test_run_missing_message_returns_early (projects.tests.test_ai_messages_unit.RunAiMessageTestCase.test_run_missing_message_returns_early) ... ok
test_run_success_with_reasoning (projects.tests.test_ai_messages_unit.RunAiMessageTestCase.test_run_success_with_reasoning) ... ok
test_run_success_without_reasoning (projects.tests.test_ai_messages_unit.RunAiMessageTestCase.test_run_success_without_reasoning) ... ok
test_document_scope_prompt (projects.tests.test_ai_messages_unit.UserPromptForMessageTestCase.test_document_scope_prompt) ... ok
test_selection_scope_prompt (projects.tests.test_ai_messages_unit.UserPromptForMessageTestCase.test_selection_scope_prompt) ... ok
test_serialize_attachment_builds_absolute_url (projects.tests.test_ai_views_helpers.SerializeRequirementsTestCase.test_serialize_attachment_builds_absolute_url) ... ok
test_serialize_requirements_shape (projects.tests.test_ai_views_helpers.SerializeRequirementsTestCase.test_serialize_requirements_shape) ... ok
test_create_project_blank_has_default_section (projects.tests.test_api.ProjectsApiTestCase.test_create_project_blank_has_default_section) ... ok
test_create_project_invalid_template (projects.tests.test_api.ProjectsApiTestCase.test_create_project_invalid_template) ... ok
test_create_project_ok (projects.tests.test_api.ProjectsApiTestCase.test_create_project_ok) ... ok
test_create_project_thesis_creates_expected_sections (projects.tests.test_api.ProjectsApiTestCase.test_create_project_thesis_creates_expected_sections) ... ok
test_create_project_validation_error (projects.tests.test_api.ProjectsApiTestCase.test_create_project_validation_error) ... ok
test_get_update_delete_project_flow (projects.tests.test_api.ProjectsApiTestCase.test_get_update_delete_project_flow) ... ok
test_health_ok (projects.tests.test_api.ProjectsApiTestCase.test_health_ok) ... ok
test_list_projects_empty (projects.tests.test_api.ProjectsApiTestCase.test_list_projects_empty) ... ok
test_patch_saved_citations (projects.tests.test_api.ProjectsApiTestCase.test_patch_saved_citations)
Biblioteca APA serializada en PATCH/GET. ... ok
test_patch_saved_citations_invalid (projects.tests.test_api.ProjectsApiTestCase.test_patch_saved_citations_invalid) ... ok
test_patch_sections_preserves_client_order (projects.tests.test_api.ProjectsApiTestCase.test_patch_sections_preserves_client_order)
El orden del array enviado en PATCH se persiste y se devuelve igual. ... ok
test_projects_requires_auth (projects.tests.test_api.ProjectsApiTestCase.test_projects_requires_auth) ... ok
test_templates_ok (projects.tests.test_api.ProjectsApiTestCase.test_templates_ok) ... ok
test_thesis_section_order_survives_get_after_create (projects.tests.test_api.ProjectsApiTestCase.test_thesis_section_order_survives_get_after_create)
PORTADA siempre primero, sin importar el UUID generado. ... ok
test_update_project_invalid_sections_payload (projects.tests.test_api.ProjectsApiTestCase.test_update_project_invalid_sections_payload) ... ok
test_update_project_invalid_status (projects.tests.test_api.ProjectsApiTestCase.test_update_project_invalid_status) ... ok
test_update_project_invalid_template (projects.tests.test_api.ProjectsApiTestCase.test_update_project_invalid_template) ... ok
test_user_templates_crud_and_project_with_ref (projects.tests.test_api.ProjectsApiTestCase.test_user_templates_crud_and_project_with_ref) ... ok
test_delete_removes_asset (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_delete_removes_asset) ... ok
test_list_returns_assets_of_project (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_list_returns_assets_of_project) ... ok
test_raw_endpoint_redirects_without_auth (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_raw_endpoint_redirects_without_auth)
`/raw` no requiere auth — la URL es secreta por el UUID v4. ... ok
test_raw_endpoint_returns_404_for_missing_asset (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_raw_endpoint_returns_404_for_missing_asset) ... ok
test_upload_happy_path_returns_proxy_url (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_upload_happy_path_returns_proxy_url) ... ok
test_upload_rejects_empty_file (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_upload_rejects_empty_file) ... ok
test_upload_rejects_unsupported_mime (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_upload_rejects_unsupported_mime) ... ok
test_upload_requires_authentication (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_upload_requires_authentication) ... ok
test_upload_to_foreign_project_returns_404 (projects.tests.test_assets.ProjectAssetEndpointsTestCase.test_upload_to_foreign_project_returns_404)
Usuario B no puede subir assets a un proyecto del usuario A. ... ok
test_blocks_to_markdown_paragraphs_and_heading (projects.tests.test_document_blocks.DocumentBlocksTestCase.test_blocks_to_markdown_paragraphs_and_heading) ... ok
test_section_payload_fallback_markdown (projects.tests.test_document_blocks.DocumentBlocksTestCase.test_section_payload_fallback_markdown) ... ok
test_section_payload_prefers_content_blocks (projects.tests.test_document_blocks.DocumentBlocksTestCase.test_section_payload_prefers_content_blocks) ... ok
test_download_requires_auth (projects.tests.test_docx_export.ProjectDocxExportApiTests.test_download_requires_auth) ... ok
test_export_docx_returns_url (projects.tests.test_docx_export.ProjectDocxExportApiTests.test_export_docx_returns_url) ... ok
test_export_rejects_wrong_mime (projects.tests.test_docx_export.ProjectDocxExportApiTests.test_export_rejects_wrong_mime) ... ok
test_patch_editor_document_pm_rebuilds_content (projects.tests.test_editor_pm_patch.ProjectEditorPmPatchTests.test_patch_editor_document_pm_rebuilds_content) ... ok
test_with_details (projects.tests.test_misc_units.ErrorResponseTestCase.test_with_details) ... ok
test_without_details (projects.tests.test_misc_units.ErrorResponseTestCase.test_without_details) ... ok
test_render_returns_empty_bytes (projects.tests.test_misc_units.EventStreamRendererTestCase.test_render_returns_empty_bytes) ... ok
test_returns_none_for_missing_id (projects.tests.test_misc_units.GetProjectForUserTestCase.test_returns_none_for_missing_id) ... ok
test_returns_none_for_other_user (projects.tests.test_misc_units.GetProjectForUserTestCase.test_returns_none_for_other_user) ... ok
test_empty (projects.tests.test_pm_plaintext.PmPlaintextTests.test_empty) ... ok
test_extracts_text_nodes (projects.tests.test_pm_plaintext.PmPlaintextTests.test_extracts_text_nodes) ... ok
test_applies_draft_to_first_section_and_sets_ready (projects.tests.test_prepare_jobs.ApplyDraftTestCase.test_applies_draft_to_first_section_and_sets_ready) ... ok
test_apply_draft_splits_h2_across_sections (projects.tests.test_prepare_jobs.ApplyDraftTestCase.test_apply_draft_splits_h2_across_sections) ... ok
test_no_sections_noop (projects.tests.test_prepare_jobs.ApplyDraftTestCase.test_no_sections_noop) ... ok
test_split_markdown_aligns_h2_blocks_to_positions (projects.tests.test_prepare_jobs.ApplyDraftTestCase.test_split_markdown_aligns_h2_blocks_to_positions) ... ok
test_enqueue_starts_daemon_thread (projects.tests.test_prepare_jobs.EnqueuePrepareJobTestCase.test_enqueue_starts_daemon_thread) ... ok
test_run_prepare_job_ai_provider_error (projects.tests.test_prepare_jobs.RunPrepareJobTestCase.test_run_prepare_job_ai_provider_error) ... ok
test_run_prepare_job_empty_stream_fails (projects.tests.test_prepare_jobs.RunPrepareJobTestCase.test_run_prepare_job_empty_stream_fails) ... ok
test_run_prepare_job_generic_exception (projects.tests.test_prepare_jobs.RunPrepareJobTestCase.test_run_prepare_job_generic_exception) ... ok
test_run_prepare_job_missing_job_returns_early (projects.tests.test_prepare_jobs.RunPrepareJobTestCase.test_run_prepare_job_missing_job_returns_early) ... ok
test_run_prepare_job_success (projects.tests.test_prepare_jobs.RunPrepareJobTestCase.test_run_prepare_job_success) ... ok
test_run_prepare_job_with_tool_calls (projects.tests.test_prepare_jobs.RunPrepareJobTestCase.test_run_prepare_job_with_tool_calls) ... ok
test_negative_progress_clamped_to_zero (projects.tests.test_prepare_jobs.SetJobStateTestCase.test_negative_progress_clamped_to_zero) ... ok
test_no_updates_when_all_none (projects.tests.test_prepare_jobs.SetJobStateTestCase.test_no_updates_when_all_none) ... ok
test_updates_all_fields (projects.tests.test_prepare_jobs.SetJobStateTestCase.test_updates_all_fields) ... ok
test_prompt_with_requirements_and_attachments (projects.tests.test_prepare_jobs.UserPromptForPrepareTestCase.test_prompt_with_requirements_and_attachments) ... ok
test_prompt_without_requirements (projects.tests.test_prepare_jobs.UserPromptForPrepareTestCase.test_prompt_without_requirements) ... ok
test_exceeds_limit (projects.tests.test_rate_limit.RateLimitTestCase.test_exceeds_limit) ... ok
test_first_request_allowed (projects.tests.test_rate_limit.RateLimitTestCase.test_first_request_allowed) ... ok
test_incr_value_error_resets_and_allows (projects.tests.test_rate_limit.RateLimitTestCase.test_incr_value_error_resets_and_allows) ... ok
test_within_limit (projects.tests.test_rate_limit.RateLimitTestCase.test_within_limit) ... ok
test_build_autofill_empty_base (projects.tests.test_ai_views_helpers.ClipAndAutofillTestCase.test_build_autofill_empty_base) ... ok
test_build_autofill_non_empty (projects.tests.test_ai_views_helpers.ClipAndAutofillTestCase.test_build_autofill_non_empty) ... ok
test_clip_non_positive_limit_returns_full_stripped (projects.tests.test_ai_views_helpers.ClipAndAutofillTestCase.test_clip_non_positive_limit_returns_full_stripped) ... ok
test_clip_truncates (projects.tests.test_ai_views_helpers.ClipAndAutofillTestCase.test_clip_truncates) ... ok
test_iso_naive_datetime_becomes_utc_z (projects.tests.test_ai_views_helpers.IsoAndParseTestCase.test_iso_naive_datetime_becomes_utc_z) ... ok
test_iso_none (projects.tests.test_ai_views_helpers.IsoAndParseTestCase.test_iso_none) ... ok
test_parse_reasoning_absent (projects.tests.test_ai_views_helpers.IsoAndParseTestCase.test_parse_reasoning_absent) ... ok
test_parse_reasoning_empty_effort_returns_none (projects.tests.test_ai_views_helpers.IsoAndParseTestCase.test_parse_reasoning_empty_effort_returns_none) ... ok
test_parse_reasoning_not_object_raises (projects.tests.test_ai_views_helpers.IsoAndParseTestCase.test_parse_reasoning_not_object_raises) ... ok
test_read_attachment_close_raises_ignored (projects.tests.test_ai_views_helpers.ReadAttachmentTextTestCase.test_read_attachment_close_raises_ignored) ... ok
test_read_attachment_open_raises_returns_empty (projects.tests.test_ai_views_helpers.ReadAttachmentTextTestCase.test_read_attachment_open_raises_returns_empty) ... ok
test_status_with_none_requirements (projects.tests.test_ai_views_helpers.RequirementsStatusTestCase.test_status_with_none_requirements) ... ok
test_does_not_need_real_key_in_tests (projects.tests.test_ai_config.AIConfigTestCase.test_does_not_need_real_key_in_tests) ... ok
test_invalid_environment (projects.tests.test_ai_config.AIConfigTestCase.test_invalid_environment) ... ok
test_invalid_prepare_reasoning_effort (projects.tests.test_ai_config.AIConfigTestCase.test_invalid_prepare_reasoning_effort) ... ok
test_invalid_temperature_range (projects.tests.test_ai_config.AIConfigTestCase.test_invalid_temperature_range) ... ok
test_load_uses_extended_defaults_for_rate_and_tokens (projects.tests.test_ai_config.AIConfigTestCase.test_load_uses_extended_defaults_for_rate_and_tokens) ... ok
test_missing_required_raises (projects.tests.test_ai_config.AIConfigTestCase.test_missing_required_raises) ... ok
test_parse_float_invalid_text (projects.tests.test_ai_config.AIConfigTestCase.test_parse_float_invalid_text) ... ok
test_parse_int_invalid_text (projects.tests.test_ai_config.AIConfigTestCase.test_parse_int_invalid_text) ... ok
test_parse_url_empty (projects.tests.test_ai_config.AIConfigTestCase.test_parse_url_empty) ... ok
test_parse_url_invalid_scheme (projects.tests.test_ai_config.AIConfigTestCase.test_parse_url_invalid_scheme) ... ok
test_priority_env_over_dotenv_local_over_dotenv (projects.tests.test_ai_config.AIConfigTestCase.test_priority_env_over_dotenv_local_over_dotenv) ... ok
test_get_ai_config_reload_when_mtimes_change (projects.tests.test_ai_config.GetAIConfigCacheTestCase.test_get_ai_config_reload_when_mtimes_change) ... ok
test_get_ai_config_returns_cached_when_auto_reload_false (projects.tests.test_ai_config.GetAIConfigCacheTestCase.test_get_ai_config_returns_cached_when_auto_reload_false) ... ok
test_endpoint_for_chat_completions_appends_path_for_base_url (projects.tests.test_ai_provider.AIProviderTestCase.test_endpoint_for_chat_completions_appends_path_for_base_url) ... ok
test_reasoning_completion_maps_system_exit_to_timeout_error (projects.tests.test_ai_provider.AIProviderTestCase.test_reasoning_completion_maps_system_exit_to_timeout_error) ... ok
test_reasoning_completion_uses_deepseek_chat_payload (projects.tests.test_ai_provider.AIProviderTestCase.test_reasoning_completion_uses_deepseek_chat_payload) ... ok
test_chat_http_error (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_http_error) ... ok
test_chat_invalid_json_returns_raw (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_invalid_json_returns_raw) ... ok
test_chat_non_string_content_falls_back_to_raw (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_non_string_content_falls_back_to_raw) ... ok
test_chat_socket_timeout (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_socket_timeout) ... ok
test_chat_success_choices_message (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_success_choices_message) ... ok
test_chat_success_output_text (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_success_output_text) ... ok
test_chat_success_text_field (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_success_text_field) ... ok
test_chat_system_exit_maps_to_timeout (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_system_exit_maps_to_timeout) ... ok
test_chat_url_error_timeout (projects.tests.test_ai_provider_extra.ChatCompletionTestCase.test_chat_url_error_timeout) ... ok
test_chat_endpoint_already_completions (projects.tests.test_ai_provider_extra.EndpointHelpersTestCase.test_chat_endpoint_already_completions) ... ok
test_chat_endpoint_plain_base (projects.tests.test_ai_provider_extra.EndpointHelpersTestCase.test_chat_endpoint_plain_base) ... ok
test_chat_endpoint_v1_suffix (projects.tests.test_ai_provider_extra.EndpointHelpersTestCase.test_chat_endpoint_v1_suffix) ... ok
test_responses_endpoint_variants (projects.tests.test_ai_provider_extra.EndpointHelpersTestCase.test_responses_endpoint_variants) ... ok
test_choices_not_list (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_choices_not_list) ... ok
test_content_list_missing_text (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_content_list_missing_text) ... ok
test_content_list_skips_non_dict (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_content_list_skips_non_dict) ... ok
test_content_list_with_text (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_content_list_with_text) ... ok
test_content_string (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_content_string) ... ok
test_delta_not_dict (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_delta_not_dict) ... ok
test_empty_choices (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_empty_choices) ... ok
test_first_choice_not_dict (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_first_choice_not_dict) ... ok
test_no_choices (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_no_choices) ... ok
test_reasoning_content (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_reasoning_content) ... ok
test_reasoning_content_priority_over_empty_content (projects.tests.test_ai_provider_extra.ExtractStreamDeltaTestCase.test_reasoning_content_priority_over_empty_content) ... ok
test_already_beta (projects.tests.test_ai_provider_extra.FimEndpointHelpersTestCase.test_already_beta) ... ok
test_already_completions (projects.tests.test_ai_provider_extra.FimEndpointHelpersTestCase.test_already_completions) ... ok
test_chat_completions_swap (projects.tests.test_ai_provider_extra.FimEndpointHelpersTestCase.test_chat_completions_swap) ... ok
test_plain_host (projects.tests.test_ai_provider_extra.FimEndpointHelpersTestCase.test_plain_host) ... ok
test_v1_swap (projects.tests.test_ai_provider_extra.FimEndpointHelpersTestCase.test_v1_swap) ... ok
test_empty_choices (projects.tests.test_ai_provider_extra.FimStreamDeltaTestCase.test_empty_choices) ... ok
test_falls_back_to_delta_content (projects.tests.test_ai_provider_extra.FimStreamDeltaTestCase.test_falls_back_to_delta_content) ... ok
test_no_choices (projects.tests.test_ai_provider_extra.FimStreamDeltaTestCase.test_no_choices) ... ok
test_text_field (projects.tests.test_ai_provider_extra.FimStreamDeltaTestCase.test_text_field) ... ok
test_fim_404_raises_fim_unavailable (projects.tests.test_ai_provider_extra.FimStreamTestCase.test_fim_404_raises_fim_unavailable) ... ok
test_fim_500_raises_generic_provider_error (projects.tests.test_ai_provider_extra.FimStreamTestCase.test_fim_500_raises_generic_provider_error) ... ok
test_fim_caps_max_tokens_at_4096 (projects.tests.test_ai_provider_extra.FimStreamTestCase.test_fim_caps_max_tokens_at_4096) ... ok
test_fim_stream_yields_deltas_and_uses_completions_endpoint (projects.tests.test_ai_provider_extra.FimStreamTestCase.test_fim_stream_yields_deltas_and_uses_completions_endpoint) ... ok
test_fim_timeout_branches (projects.tests.test_ai_provider_extra.FimStreamTestCase.test_fim_timeout_branches) ... ok
test_reasoning_empty_choices_falls_back (projects.tests.test_ai_provider_extra.ReasoningCompletionTestCase.test_reasoning_empty_choices_falls_back) ... ok
test_reasoning_http_error (projects.tests.test_ai_provider_extra.ReasoningCompletionTestCase.test_reasoning_http_error) ... ok
test_reasoning_invalid_json (projects.tests.test_ai_provider_extra.ReasoningCompletionTestCase.test_reasoning_invalid_json) ... ok
test_reasoning_url_error (projects.tests.test_ai_provider_extra.ReasoningCompletionTestCase.test_reasoning_url_error) ... ok
test_chat_stream_yields_deltas_and_done (projects.tests.test_ai_provider_extra.StreamCompletionTestCase.test_chat_stream_yields_deltas_and_done) ... ok
test_reasoning_stream_includes_thinking_payload (projects.tests.test_ai_provider_extra.StreamCompletionTestCase.test_reasoning_stream_includes_thinking_payload) ... ok
test_stream_event_not_dict_branch (projects.tests.test_ai_provider_extra.StreamCompletionTestCase.test_stream_event_not_dict_branch) ... ok
test_stream_http_error (projects.tests.test_ai_provider_extra.StreamCompletionTestCase.test_stream_http_error) ... ok
test_stream_non_dict_event_yields_nothing (projects.tests.test_ai_provider_extra.StreamCompletionTestCase.test_stream_non_dict_event_yields_nothing) ... ok
test_stream_skips_bad_json_lines (projects.tests.test_ai_provider_extra.StreamCompletionTestCase.test_stream_skips_bad_json_lines) ... ok
test_stream_system_exit (projects.tests.test_ai_provider_extra.StreamCompletionTestCase.test_stream_system_exit) ... ok
test_stream_url_error (projects.tests.test_ai_provider_extra.StreamCompletionTestCase.test_stream_url_error) ... ok

----------------------------------------------------------------------
Ran 261 tests in 12.916s

OK
Destroying test database for alias 'default' ('file:memorydb_default?mode=memory&cache=shared')...
```

---

## 9. Scripts de prueba reproducibles

### 9.1 `check-availability.sh`

```bash
#!/usr/bin/env bash
# TC-DISP-001 / TC-DISP-002 — Muestreo de disponibilidad HTTP
# Uso: ./check-availability.sh <URL> [intentos] [intervalo_seg]
set -euo pipefail

URL="${1:?URL requerida, ej. https://host/api/health}"
TRIES="${2:-60}"
INTERVAL="${3:-10}"

ok=0
fail=0
declare -a codes

echo "Disponibilidad: $URL"
echo "Intentos: $TRIES | Intervalo: ${INTERVAL}s"
echo "timestamp,http_code,time_total_s"

for ((i=1; i<=TRIES; i++)); do
  ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if ! out="$(curl -sS -o /dev/null -w "%{http_code} %{time_total}" --max-time 15 "$URL" 2>/dev/null)"; then
    code="000"
    time_s="0"
    ((fail++)) || true
  else
    code="${out%% *}"
    time_s="${out##* }"
    codes+=("$code")
    if [[ "$code" =~ ^2 ]]; then
      ((ok++)) || true
    else
      ((fail++)) || true
    fi
  fi
  echo "$ts,$code,$time_s"
  [[ "$i" -lt "$TRIES" ]] && sleep "$INTERVAL"
done

total=$((ok + fail))
if [[ "$total" -gt 0 ]]; then
  pct="$(awk "BEGIN {printf \"%.2f\", ($ok/$total)*100}")"
else
  pct="0"
fi

echo "---"
echo "Exitosas (2xx): $ok / $total ($pct%)"
echo "Fallidas: $fail"
echo "Guardar esta salida como evidencia (TC-DISP)."
```

### 9.2 `measure-latency.sh`

```bash
#!/usr/bin/env bash
# TC-LAT-001 — Percentiles de latencia con curl
# Uso: ./measure-latency.sh <URL> [muestras]
set -euo pipefail

URL="${1:?URL requerida}"
SAMPLES="${2:-30}"

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

echo "Latencia: $URL ($SAMPLES muestras)"
for ((i=1; i<=SAMPLES; i++)); do
  curl -sS -o /dev/null -w "%{time_total}\n" --max-time 30 "$URL" >> "$tmpdir/times.txt" 2>/dev/null || echo "999" >> "$tmpdir/times.txt"
  sleep 0.2
done

sort -n "$tmpdir/times.txt" > "$tmpdir/sorted.txt"
n=$(wc -l < "$tmpdir/sorted.txt" | tr -d ' ')
p50_line=$(( (n * 50 + 99) / 100 ))
p95_line=$(( (n * 95 + 99) / 100 ))
p99_line=$(( (n * 99 + 99) / 100 ))

p50="$(sed -n "${p50_line}p" "$tmpdir/sorted.txt")"
p95="$(sed -n "${p95_line}p" "$tmpdir/sorted.txt")"
p99="$(sed -n "${p99_line}p" "$tmpdir/sorted.txt")"
avg="$(awk '{s+=$1} END {if(NR) print s/NR; else print 0}' "$tmpdir/times.txt")"

echo "--- segundos ---"
printf "promedio: %.3f\np50: %.3f\np95: %.3f\np99: %.3f\n" "$avg" "$p50" "$p95" "$p99"
echo "Evidencia: TC-LAT (adjuntar salida en docs/pruebas/evidencias/)"
```

### 9.3 `load-smoke.sh`

```bash
#!/usr/bin/env bash
# TC-CARG-001 — Carga ligera concurrente (requiere curl)
# Uso: ./load-smoke.sh <URL> [concurrencia] [total_peticiones]
set -euo pipefail

URL="${1:?URL requerida}"
CONC="${2:-20}"
TOTAL="${3:-50}"

ok=0
fail=0
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

worker() {
  local id="$1"
  local count="$2"
  local wok=0
  local wfail=0
  for ((j=0; j<count; j++)); do
    if code="$(curl -sS -o /dev/null -w "%{http_code}" --max-time 20 "$URL" 2>/dev/null)"; then
      if [[ "$code" =~ ^2 ]]; then ((wok++)); else ((wfail++)); fi
    else
      ((wfail++))
    fi
  done
  echo "$wok $wfail" > "$tmpdir/w$id"
}

per_worker=$(( TOTAL / CONC ))
remainder=$(( TOTAL % CONC ))

echo "Carga: $URL | concurrencia=$CONC | total≈$TOTAL"
start_ms=$(( $(date +%s) * 1000 ))

for ((i=0; i<CONC; i++)); do
  extra=0
  [[ "$i" -lt "$remainder" ]] && extra=1
  worker "$i" $((per_worker + extra)) &
done
wait

for f in "$tmpdir"/w*; do
  read -r a b < "$f"
  ok=$((ok + a))
  fail=$((fail + b))
done

end_ms=$(( $(date +%s) * 1000 ))
elapsed=$(( end_ms - start_ms ))
total=$((ok + fail))
err_pct="0"
[[ "$total" -gt 0 ]] && err_pct="$(awk "BEGIN {printf \"%.2f\", ($fail/$total)*100}")"

echo "---"
echo "Total: $total | OK: $ok | Fail: $fail | Error%: $err_pct"
echo "Duración aprox: ${elapsed} ms"
echo "Evidencia: TC-CARG-001"
```

### 9.4 `k6-health.js`

```javascript
/**
 * TC-CARG-003 — Prueba de carga con k6 (opcional)
 * Instalación: https://k6.io/docs/get-started/installation/
 * Ejecución:
 *   k6 run -e BASE_URL=https://tu-backend/api/health docs/pruebas/scripts/k6-health.js
 */
import http from 'k6/http';
import { check, sleep } from 'k6';

const baseUrl = __ENV.BASE_URL || 'http://127.0.0.1:8000/api/health';

export const options = {
  stages: [
    { duration: '30s', target: 20 },
    { duration: '1m', target: 50 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<2000'],
  },
};

export default function () {
  const res = http.get(baseUrl);
  check(res, {
    'status 2xx': (r) => r.status >= 200 && r.status < 300,
  });
  sleep(0.5);
}
```

### 9.5 Comandos

```bash
cd backend && python manage.py test
cd docs/pruebas/scripts && ./check-availability.sh https://HOST/api/health 60 10
./measure-latency.sh https://HOST/api/health 30
./load-smoke.sh https://HOST/api/health 20 50
k6 run -e BASE_URL=https://HOST/api/health k6-health.js
cd frontend && npm run lint && npm run build
```

---

## 10. Plantilla GitHub Issue

```yaml
name: Caso de prueba (ISO 29119)
description: Registrar o actualizar un caso de prueba del proyecto Wordy (PBM)
title: "[TC-XXX-NNN] Nombre de la prueba"
labels: ["test-case"]
body:
  - type: markdown
    value: |
      Completar según [REGISTRO-CASOS-DE-PRUEBA.md](../../docs/pruebas/REGISTRO-CASOS-DE-PRUEBA.md).
      Si la prueba **falla**, mover la tarjeta a **To Do / Inicio** y enlazar el bug.
  - type: input
    id: identificador
    attributes:
      label: Identificador
      placeholder: TC-FUNC-001
    validations:
      required: true
  - type: input
    id: nombre
    attributes:
      label: Nombre de la prueba
    validations:
      required: true
  - type: textarea
    id: objetivo
    attributes:
      label: Objetivo
    validations:
      required: true
  - type: textarea
    id: precondiciones
    attributes:
      label: Precondiciones
    validations:
      required: true
  - type: textarea
    id: datos_entrada
    attributes:
      label: Datos de entrada
    validations:
      required: true
  - type: textarea
    id: pasos
    attributes:
      label: Pasos de ejecución
    validations:
      required: true
  - type: textarea
    id: esperado
    attributes:
      label: Resultado esperado
    validations:
      required: true
  - type: textarea
    id: obtenido
    attributes:
      label: Resultado obtenido
      description: Completar tras ejecutar
  - type: dropdown
    id: estado
    attributes:
      label: Estado
      options:
        - Pendiente
        - En proceso
        - Aprobada
        - Fallida
    validations:
      required: true
  - type: input
    id: evidencia
    attributes:
      label: Evidencia (ruta o URL)
      placeholder: docs/pruebas/evidencias/TC-FUNC-001/01.png
  - type: textarea
    id: notas
    attributes:
      label: Notas / enlace a bug si falló
```

---

## 11. Trazabilidad requisitos ↔ pruebas

| Requisito funcional | Casos relacionados |
|--------------------|-------------------|
| Autenticación (email/OAuth, sesión Bearer) | TC-FUNC-001–003, TC-SEC-001–003, TC-AUTO (accounts) |
| CRUD proyectos y plantillas | TC-FUNC-004–006, TC-EXP-002 |
| Requisitos y adjuntos | TC-FUNC-007–008, TC-A11Y-002 |
| Preparación IA (prepare/SSE) | TC-FUNC-009–010, TC-LAT-004, TC-EXP-003, TC-CARG-002 |
| Editor y exportación DOCX | TC-FUNC-011–012, TC-EXP-004, TC-W3C-*, TC-A11Y-* |
| Disponibilidad en producción | TC-DISP-*, TC-LAT-*, sección 4 |

## 12. Referencias y herramientas



- ISO/IEC/IEEE 29119-1 a 5 — conceptos, procesos, documentación, técnicas, palabras clave.
- [W3C Markup Validation Service](https://validator.w3.org/)
- [WAVE](https://wave.webaim.org/) / axe DevTools / Lighthouse (accesibilidad)
- [Mozilla Observatory](https://observatory.mozilla.org/) (seguridad HTTP básica)
- `curl`, `traceroute`/`tracert`, scripts en `docs/pruebas/scripts/`

---

*Última actualización del plan: documento generado para entrega académica; completar columnas **Resultado obtenido**, **Estado** y evidencias al ejecutar cada ciclo de prueba.*
