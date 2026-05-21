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
