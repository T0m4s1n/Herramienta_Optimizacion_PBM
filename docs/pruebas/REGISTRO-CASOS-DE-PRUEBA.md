# Registro de casos de prueba — Wordy (PBM)

**Norma de referencia:** ISO/IEC/IEEE 29119-3 (documentación de pruebas).  
**Versión del registro:** 1.0  
**Gestión:** Issues GitHub + tablero Projects (ver [README](./README.md)).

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
| Exploratoria | TC-EXP-001…004 | 4 | 0 | 4 |
| W3C | TC-W3C-001…003 | 3 | 0 | 3 |
| Accesibilidad | TC-A11Y-001…004 | 4 | 0 | 4 |
| Disponibilidad | TC-DISP-001…003 | 3 | 0 | 3 |
| Latencia | TC-LAT-001…004 | 4 | 0 | 4 |
| Tracert | TC-TRT-001…002 | 2 | 0 | 2 |
| Rendimiento | TC-PERF-001…003 | 3 | 0 | 3 |
| Carga | TC-CARG-001…003 | 3 | 0 | 3 |
| Funcional | TC-FUNC-001…012 | 12 | 0 | 12 |
| Usabilidad | TC-USA-001…003 | 3 | 0 | 3 |
| Compatibilidad | TC-COMP-001…004 | 4 | 0 | 4 |
| Seguridad | TC-SEC-001…006 | 6 | 0 | 6 |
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
| **Resultado obtenido** | _Pendiente de ejecución_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-EXP-001/` |

### TC-EXP-002 — Exploración creación de proyecto y plantillas

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Validar intuitividad y errores al crear proyecto desde plantilla en blanco y plantilla con secciones. |
| **Precondiciones** | Usuario autenticado. |
| **Datos de entrada** | Nombre de proyecto, plantilla `blank` y otra del catálogo. |
| **Pasos** | 1) `/proyectos/nuevo`. 2) Crear con plantilla en blanco. 3) Repetir con plantilla estructurada. 4) Explorar cancelar/volver. 5) Verificar listado en `/proyectos`. |
| **Resultado esperado** | Proyectos creados visibles; secciones coherentes con plantilla; sin errores silenciosos. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-EXP-002/` |

### TC-EXP-003 — Exploración flujo requisitos → preparando

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Detectar regresiones de navegación (p. ej. vuelta al dashboard) y UX en preparación IA. |
| **Precondiciones** | Proyecto nuevo sin contenido generado. |
| **Datos de entrada** | Campos de requisitos (contexto, objetivo, audiencia mínimo). |
| **Pasos** | 1) Completar `/requisitos` y continuar. 2) Observar `/preparando` (progreso, fases, detener). 3) Interrumpir red (DevTools offline) brevemente. 4) Reanudar. |
| **Resultado esperado** | Permanece en preparando o editor; no redirección errónea a listado; mensajes de error comprensibles. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-EXP-003/` |

### TC-EXP-004 — Exploración del editor y panel IA

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Explorar edición, ribbon, atajos, chat IA y export sin guión rígido. |
| **Precondiciones** | Proyecto en estado `draft` con secciones. |
| **Datos de entrada** | Texto de selección; prompt de chat. |
| **Pasos** | 1) Abrir `/editar`. 2) Editar texto, formato, insertar imagen si aplica. 3) Usar acción rápida sobre selección. 4) Enviar mensaje al chat. 5) Intentar export DOCX. |
| **Resultado esperado** | Cambios persisten; IA responde o muestra error claro; export descarga archivo válido. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-W3C-001/reporte-validator.png` |

### TC-W3C-002 — Validación HTML página legal

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Cumplir buenas prácticas de marcado en `/legal`. |
| **Precondiciones** | Igual TC-W3C-001. |
| **Datos de entrada** | URL `/legal`. |
| **Pasos** | Validar en W3C validator; revisar semántica de encabezados y landmarks. |
| **Resultado esperado** | Sin errores de elemento obsoleto o anidación inválida. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-W3C-002/` |

### TC-W3C-003 — CSS válido (opcional W3C CSS Validator)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Revisar hojas CSS principales (`globals.css`) sin errores de sintaxis. |
| **Precondiciones** | Acceso al CSS compilado o fuente. |
| **Datos de entrada** | Archivo CSS o URL de recurso estático. |
| **Pasos** | 1) Extraer CSS principal. 2) Validar en jigsaw.w3.org/css-validator . |
| **Resultado esperado** | Sin errores de sintaxis CSS. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-A11Y-001/lighthouse.json` |

### TC-A11Y-002 — Navegación solo teclado — formulario requisitos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Todos los controles alcanzables y activables con Tab/Enter. |
| **Precondiciones** | Proyecto en `/requisitos`. |
| **Datos de entrada** | Teclado (sin ratón). |
| **Pasos** | 1) Tabular todos los campos y botones. 2) Enviar con Enter en último campo si aplica. 3) Verificar foco visible. |
| **Resultado esperado** | Orden de tab lógico; foco visible; sin trampas de teclado. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-A11Y-002/` |

### TC-A11Y-003 — Contraste y etiquetas en editor

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Cumplir WCAG 2.1 AA en controles del ribbon y paneles. |
| **Precondiciones** | Proyecto en editor. |
| **Datos de entrada** | axe DevTools o WAVE. |
| **Pasos** | 1) Ejecutar escaneo axe en `/editar`. 2) Registrar violaciones serious/critical. |
| **Resultado esperado** | Sin violaciones `critical`; `serious` documentadas. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-A11Y-003/` |

### TC-A11Y-004 — Texto alternativo en imágenes insertadas

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Imágenes en documento con atributo alt o equivalente. |
| **Precondiciones** | Asset de imagen subido al proyecto. |
| **Datos de entrada** | Archivo PNG/JPG < límite del sistema. |
| **Pasos** | 1) Insertar imagen en editor. 2) Inspeccionar DOM/export. 3) Verificar presencia de descripción. |
| **Resultado esperado** | Alt no vacío o marcado como decorativo según política del producto. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-DISP-001/salida-availability.txt` |

### TC-DISP-002 — Disponibilidad frontend

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Confirmar que la SPA/SSR responde de forma estable. |
| **Precondiciones** | URL frontend desplegado. |
| **Datos de entrada** | URL `/` o `/login`. |
| **Pasos** | Mismo script de disponibilidad sobre URL frontend. |
| **Resultado esperado** | ≥ 99 % códigos 2xx/3xx. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-DISP-002/` |

### TC-DISP-003 — Recuperación tras reinicio local

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Tras reiniciar backend, health responde en < 60 s. |
| **Precondiciones** | Entorno local Docker o `runserver`. |
| **Datos de entrada** | N/A |
| **Pasos** | 1) Detener backend. 2) Iniciar. 3) Poll `curl /api/health` hasta 200. |
| **Resultado esperado** | Servicio disponible sin intervención manual adicional. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-LAT-001/` |

### TC-LAT-002 — Latencia listado de proyectos autenticado

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Medir tiempo de `GET /api/projects` con Bearer válido. |
| **Precondiciones** | Token en `localStorage` o variable `TOKEN`. |
| **Datos de entrada** | Header `Authorization: Bearer <token>`. |
| **Pasos** | 30 peticiones con curl o script adaptado; registrar percentiles. |
| **Resultado esperado** | p95 < 800 ms. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-LAT-002/` |

### TC-LAT-003 — Latencia creación de proyecto

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Tiempo de `POST /api/projects`. |
| **Precondiciones** | Usuario autenticado. |
| **Datos de entrada** | `{"name":"Prueba latencia","template":"blank"}` |
| **Pasos** | Medir 10 creaciones secuenciales; promediar. |
| **Resultado esperado** | Respuesta < 1200 ms (p95). |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-LAT-003/` |

### TC-LAT-004 — Tiempo hasta primer evento SSE prepare

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Medir tiempo desde POST `/prepare` hasta primer evento en `/prepare/events`. |
| **Precondiciones** | Requisitos completos en backend. |
| **Datos de entrada** | Proyecto en `review`. |
| **Pasos** | 1) POST prepare. 2) Abrir SSE en DevTools. 3) Registrar TTFB del stream. |
| **Resultado esperado** | Primer evento < 5 s en condiciones normales de IA. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-TRT-001/tracert.txt` |

### TC-TRT-002 — Resolución DNS y TLS

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Verificar resolución DNS y handshake TLS correcto. |
| **Precondiciones** | URL HTTPS producción. |
| **Datos de entrada** | `curl -vI https://HOST/api/health` |
| **Pasos** | Ejecutar curl verbose; guardar certificado y tiempo de conexión. |
| **Resultado esperado** | Certificado válido; sin errores SSL. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-PERF-001/` |

### TC-PERF-002 — Lighthouse Performance — listado proyectos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Rendimiento percibido en workspace autenticado. |
| **Precondiciones** | Sesión iniciada. |
| **Datos de entrada** | `/proyectos` |
| **Pasos** | Lighthouse en ruta autenticada (o WebPageTest). |
| **Resultado esperado** | LCP < 4 s en Fast 3G simulado. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-PERF-002/` |

### TC-PERF-003 — Tiempo build producción frontend

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | El build de Next.js completa sin degradación extrema. |
| **Precondiciones** | `npm ci` ejecutado. |
| **Datos de entrada** | `npm run build` |
| **Pasos** | 1) Ejecutar build. 2) Registrar tiempo total y warnings. |
| **Resultado esperado** | Exit code 0; tiempo documentado < 10 min en CI local. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-CARG-001/` |

### TC-CARG-002 — Carga autenticada lectura proyectos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Comportamiento bajo lecturas concurrentes autenticadas. |
| **Precondiciones** | Token Bearer; k6 o script custom. |
| **Datos de entrada** | Header Authorization en N workers. |
| **Pasos** | 10 VUs durante 60 s contra `GET /api/projects`. |
| **Resultado esperado** | p95 < 2 s; errores < 2 %. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-CARG-002/` |

### TC-CARG-003 — Rampa k6 health

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Estabilidad bajo rampa 0→50 VUs (script k6). |
| **Precondiciones** | k6 instalado. |
| **Datos de entrada** | `k6 run -e BASE_URL=... scripts/k6-health.js` |
| **Pasos** | Ejecutar k6; exportar summary. |
| **Resultado esperado** | Thresholds k6 cumplidos (`http_req_failed<5%`, `p95<2s`). |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-001/` |

### TC-FUNC-002 — Login credenciales inválidas

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Rechazo seguro sin filtrar si el email existe. |
| **Precondiciones** | N/A |
| **Datos de entrada** | email válido, password incorrecta. |
| **Pasos** | POST login; observar código y mensaje. |
| **Resultado esperado** | 401/400; mensaje genérico; sin token. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-002/` |

### TC-FUNC-003 — Acceso API sin token

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Endpoints protegidos rechazan peticiones anónimas. |
| **Precondiciones** | Sin header Authorization. |
| **Datos de entrada** | GET `/api/projects` |
| **Pasos** | curl sin token. |
| **Resultado esperado** | HTTP 401/403. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-003/` |

### TC-FUNC-004 — Crear y listar proyecto

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | CRUD básico de proyectos. |
| **Precondiciones** | Usuario autenticado. |
| **Datos de entrada** | name, template `blank`. |
| **Pasos** | POST proyecto; GET listado; verificar id. |
| **Resultado esperado** | Proyecto aparece en listado con mismos datos. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-004/` |

### TC-FUNC-005 — Actualizar nombre de proyecto

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | PATCH nombre persiste. |
| **Precondiciones** | Proyecto existente. |
| **Datos de entrada** | `{"name":"Nuevo título"}` |
| **Pasos** | PATCH `/api/projects/{id}`; GET detalle. |
| **Resultado esperado** | Nombre actualizado y `updatedAt` cambia. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-005/` |

### TC-FUNC-006 — Eliminar proyecto (si expuesto)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Proyecto eliminado no accesible. |
| **Precondiciones** | Proyecto de prueba descartable. |
| **Datos de entrada** | id proyecto |
| **Pasos** | DELETE; GET posterior. |
| **Resultado esperado** | 404 o lista sin el ítem. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-006/` |

### TC-FUNC-007 — Guardar requisitos (PUT)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Persistencia de `ProjectRequirements`. |
| **Precondiciones** | Proyecto creado. |
| **Datos de entrada** | Payload completo contexto…tono. |
| **Pasos** | PUT requirements; GET status → `hasRequirements: true`. |
| **Resultado esperado** | Estado completo sin campos faltantes obligatorios. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-007/` |

### TC-FUNC-008 — Adjuntar archivo a requisitos

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Upload PDF/TXT válido. |
| **Precondiciones** | Requisitos existentes. |
| **Datos de entrada** | PDF < 10 MB |
| **Pasos** | POST attachment; listar en GET requirements. |
| **Resultado esperado** | Attachment con id, url, sizeBytes. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-008/` |

### TC-FUNC-009 — Iniciar preparación IA

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | POST `/prepare` crea job cuando hay requisitos. |
| **Precondiciones** | Requisitos completos. |
| **Datos de entrada** | `{"reasoning":{"effort":"low"}}` |
| **Pasos** | POST prepare; GET status → queued/running. |
| **Resultado esperado** | HTTP 202; job id presente. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-009/` |

### TC-FUNC-010 — Flujo UI requisitos → preparando → editor

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Flujo extremo a extremo sin regresión a dashboard. |
| **Precondiciones** | Frontend + backend activos. |
| **Datos de entrada** | Formulario requisitos. |
| **Pasos** | Completar requisitos → Continuar → esperar prepare → editor. |
| **Resultado esperado** | Usuario llega a `/editar` con borrador; no expulsión a `/proyectos` salvo error documentado. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-010/` (video recomendado) |

### TC-FUNC-011 — Mensaje IA en documento (stream)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | SSE/chat devuelve texto no vacío. |
| **Precondiciones** | Proyecto draft; IA configurada. |
| **Datos de entrada** | prompt corto |
| **Pasos** | POST ai/messages?stream=1; consumir eventos. |
| **Resultado esperado** | Evento completed con `response` no vacío. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-FUNC-011/` |

### TC-FUNC-012 — Export DOCX

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Ruta export genera archivo .docx abierto en Word. |
| **Precondiciones** | Proyecto con contenido. |
| **Datos de entrada** | id proyecto |
| **Pasos** | Invocar export desde UI o API route Next.js; abrir archivo. |
| **Resultado esperado** | .docx válido; contenido legible. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-USA-001/notas-usabilidad.pdf` |

### TC-USA-002 — Barra de progreso en preparando

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Usuario entiende estado del proceso de preparación. |
| **Precondiciones** | En `/preparando`. |
| **Datos de entrada** | N/A |
| **Pasos** | Encuesta SUS 1–5 sobre claridad del % y mensajes. |
| **Resultado esperado** | Media ≥ 4/5 en claridad. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-USA-002/` |

### TC-USA-003 — Descubribilidad del chat IA en editor

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Usuario encuentra panel IA en < 2 min. |
| **Precondiciones** | Primera visita al editor. |
| **Datos de entrada** | Tarea: "pedir ayuda para redactar párrafo". |
| **Pasos** | Medir tiempo hasta abrir chat y enviar mensaje. |
| **Resultado esperado** | Tarea completada; tiempo documentado. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-COMP-001/` |

### TC-COMP-002 — Firefox desktop

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Igual TC-COMP-001 en Firefox. |
| **Precondiciones** | Firefox actualizado. |
| **Datos de entrada** | Igual TC-FUNC-010. |
| **Pasos** | Repetir flujo. |
| **Resultado esperado** | Sin errores de consola bloqueantes. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-COMP-002/` |

### TC-COMP-003 — Safari macOS

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Compatibilidad WebKit en editor. |
| **Precondiciones** | macOS + Safari. |
| **Datos de entrada** | Edición básica + export. |
| **Pasos** | Abrir editor; editar; export si disponible. |
| **Resultado esperado** | Editor usable; sin crash de pestaña. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-COMP-003/` |

### TC-COMP-004 — Viewport móvil (responsive)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Login y listado proyectos usables en 390×844. |
| **Precondiciones** | DevTools device mode o teléfono real. |
| **Datos de entrada** | iPhone 14 viewport. |
| **Pasos** | Navegar login → proyectos; verificar scroll y botones. |
| **Resultado esperado** | Sin solapamiento crítico; acciones alcanzables. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | _Pendiente_ (cubierto por tests automatizados `test_ai_endpoints`) |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-SEC-001/` + referencia TC-AUTO-002 |

### TC-SEC-002 — Rate limit prepare

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Exceso de POST prepare devuelve 429. |
| **Precondiciones** | Límite configurado en `ai_config`. |
| **Datos de entrada** | Ráfaga de POST prepare |
| **Pasos** | Enviar N+1 peticiones en 1 min. |
| **Resultado esperado** | Al menos una respuesta 429 RATE_LIMITED. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-SEC-002/` |

### TC-SEC-003 — Token Bearer inválido

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Token malformado o expirado rechazado. |
| **Precondiciones** | N/A |
| **Datos de entrada** | `Authorization: Bearer invalid` |
| **Pasos** | GET proyecto con token falso. |
| **Resultado esperado** | 401 UNAUTHORIZED. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-SEC-003/` |

### TC-SEC-004 — Cabeceras seguridad HTTP (producción)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Revisar HSTS, X-Content-Type-Options, etc. |
| **Precondiciones** | URL HTTPS producción. |
| **Datos de entrada** | Mozilla Observatory o `curl -I` |
| **Pasos** | Escanear dominio frontend/backend. |
| **Resultado esperado** | Sin calificación F; hallazgos documentados. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-SEC-004/` |

### TC-SEC-005 — Upload MIME no permitido

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Rechazo de adjuntos peligrosos (.html, ejecutables). |
| **Precondiciones** | Endpoint attachments. |
| **Datos de entrada** | Archivo `.html` |
| **Pasos** | POST multipart. |
| **Resultado esperado** | 415 UNSUPPORTED_MEDIA. |
| **Resultado obtenido** | _Pendiente_ (test backend `test_attachment_post_unsupported_media`) |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-SEC-005/` |

### TC-SEC-006 — XSS reflejado en nombre de proyecto (básico)

| Campo | Contenido |
|-------|-----------|
| **Objetivo** | Script en nombre no ejecuta en UI. |
| **Precondiciones** | Proyecto creado con nombre `<script>alert(1)</script>`. |
| **Datos de entrada** | Nombre malicioso |
| **Pasos** | Listar en `/proyectos`; inspeccionar DOM. |
| **Resultado esperado** | Texto escapado; sin ejecución de script. |
| **Resultado obtenido** | _Pendiente_ |
| **Estado** | Pendiente |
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
| **Resultado obtenido** | Ran 261 tests in ~12s — OK |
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
| **Resultado obtenido** | OK (incluido en suite completa) |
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
| **Resultado obtenido** | OK (incluido en suite completa) |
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
| **Resultado obtenido** | _Pendiente de ejecutar y adjuntar %_ |
| **Estado** | Pendiente |
| **Evidencia** | `evidencias/TC-AUTO-004/index.html` (captura) |

---

## Importación a GitHub Projects

1. Crear proyecto vinculado al repo.
2. Importar [registro-casos-de-prueba.csv](./registro-casos-de-prueba.csv) o crear issues desde plantilla.
3. Campos personalizados sugeridos: **Estado**, **Tipo**, **Evidencia**, **Sprint**.

*Fin del registro.*
