# Plan y gestión de pruebas — Wordy (PBM)

Documentación de pruebas del proyecto de grado **Herramienta de Optimización PBM (Wordy)**: editor web de documentos con IA, autenticación, flujo requisitos → preparación → edición y API REST/SSE en Django + Next.js.

Alineación normativa: **ISO/IEC/IEEE 29119** (procesos, documentación y diseño/ejecución/reporte de pruebas).

---

## URLs de producción

| Servicio | URL |
|----------|-----|
| **Frontend** | `https://herramientaoptimizacionpbm-production.up.railway.app` |
| **Backend API** | `https://impartial-cooperation-production-3e2b.up.railway.app` |
| **Health check** | `GET /api/health` → `{"ok":true}` |

---

## Gestión en GitHub Projects (Kanban)

Los casos de prueba se gestionan como **Issues** en el repositorio y se mueven en el tablero **GitHub Projects (Kanban)**.

### Tablero Kanban — columnas

| Columna | Significado |
|---------|-------------|
| **To Do / Inicio** | Caso pendiente de ejecución o reabierto por fallo |
| **En proceso** | Ejecución en curso |
| **En revisión** | Evidencia cargada, pendiente de veredicto |
| **Aprobada ✅** | Criterio de aceptación cumplido |
| **Fallida ❌** | Bug confirmado → mover a To Do y crear/enlazar bug |

### Cómo crear un nuevo caso de prueba

1. Ir a **Issues → New issue → Caso de Prueba ISO 29119** (plantilla automática en `.github/ISSUE_TEMPLATE/caso-de-prueba.yml`).
2. Completar todos los campos y asignar el label correspondiente.
3. En GitHub Projects, mover la tarjeta a **To Do**.
4. Al ejecutar, mover a **En proceso** y actualizar el campo *Resultado obtenido*.
5. Adjuntar captura/salida de herramienta y mover a **En revisión** → **Aprobada** o **Fallida**.

### Issues de prueba ya creados (2026-05-20)

| Issue | ID | Tipo | Estado |
|-------|-----|------|--------|
| [#77](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/77) | TC-EXP-01 | Exploratoria | ✅ Aprobada |
| [#78](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/78) | TC-W3C-01 | W3C /login | ✅ Aprobada |
| [#79](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/79) | TC-W3C-02 | W3C / (home) | ⚠️ 2 errores |
| [#80](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/80) | TC-A11Y-01 | axe-core WCAG | ⚠️ 2 violaciones |
| [#81](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/81) | TC-A11Y-02 | Lighthouse Accessibility | ✅ 86/100 |
| [#82](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/82) | TC-DISP-01 | Disponibilidad 60 iters. | ✅ 100% |
| [#83](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/83) | TC-LAT-01 | Latencia p50/p95/p99 | ✅ p95=431ms |
| [#84](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/84) | TC-TRT-01 | traceroute Colombia→Railway | ✅ 12 saltos, 0% pérdida |
| [#85](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/85) | TC-PERF-01 | Lighthouse Performance | ✅ 96/100 |
| [#86](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/86) | TC-CARG-01 | JMeter 20VU × 100 req | ✅ 100/100 OK |
| [#87](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/87) | TC-CARG-02 | JMeter Frontend 10VU | ✅ 30/30 OK |
| [#88](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/88) | TC-FUNC-01 | Django 298 tests | ✅ 298/298 OK |
| [#89](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/89) | TC-FUNC-02 | API funcional manual | ✅ 9/9 OK |
| [#90](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/90) | TC-USA-01 | Usabilidad Nielsen | ✅ 7/7 heurísticas |
| [#91](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/91) | TC-COMP-01 | Compatibilidad Desktop+Mobile | ✅ OK |
| [#92](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/92) | TC-SEC-01 | Seguridad 10 controles | ✅ 10/10 OK |
| [#93](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/93) | TC-CARG-03 | JMeter Auth Security | ✅ 15/15 HTTP 401 |

### Labels disponibles

`test-case`, `exploratoria`, `funcional`, `seguridad`, `rendimiento`, `accesibilidad`,
`w3c`, `compatibilidad`, `usabilidad`, `disponibilidad`, `carga`, `latencia`,
`aprobada`, `pendiente`

---

## Herramientas de prueba y evidencias reales (2026-05-20)

### JMeter 5.6.3

Plan de prueba: [`evidencias/jmeter/wordy_load_test.jmx`](evidencias/jmeter/wordy_load_test.jmx)

Escenarios configurados:
- **TC-DISP-01:** 20 VU × 5 loops → 100 peticiones a `/api/health`
- **TC-SEC-01:** 5 VU × 3 loops → 15 peticiones sin auth a `/api/projects`
- **TC-CARG-02:** 10 VU × 3 loops → 30 peticiones a `/` (frontend)

```bash
# Ejecutar el plan JMeter en modo headless:
~/Downloads/apache-jmeter-5.6.3/bin/jmeter -n \
  -t docs/pruebas/evidencias/jmeter/wordy_load_test.jmx \
  -l /tmp/jmeter_results.jtl \
  -e -o /tmp/jmeter_report
```

Resultados (`statistics_2026-05-20.json`):

| Transacción | n | OK | Fail | avg | p50 | p95 | Throughput |
|---|---|---|---|---|---|---|---|
| GET /api/health | 100 | 100 | 0 | 223 ms | 128 ms | 563 ms | — |
| GET / landing | 30 | 30 | 0 | 365 ms | 171 ms | 1382 ms | — |
| GET /api/projects (sin auth) | 15 | 0* | 0 | 229 ms | 195 ms | 571 ms | — |
| **Total** | **145** | **130** | **15*** | **253 ms** | **139 ms** | — | **21.75 req/s** |

> \* Los 15 "errores" son HTTP 401 **esperados** en la prueba de seguridad. JMeter marca 4xx como fallo por defecto, pero la aserción verifica correctamente que el código sea 401.

### Apache Bench (ab)

```bash
ab -n 200 -c 20 -r -s 15 \
   -H "Accept: application/json" \
   https://impartial-cooperation-production-3e2b.up.railway.app/api/health
```

Resultados (2026-05-20):

```
Complete requests:      200
Failed requests:        0
Requests per second:    41.10 req/s
Time per request:       486.6 ms (mean)
p50=422ms  p66=438ms  p75=445ms  p90=465ms  p95=502ms  p99=696ms  max=703ms
TLS: TLSv1.2, ECDHE-ECDSA-CHACHA20-POLY1305
```

### Google Lighthouse 13.3.0

```bash
npx lighthouse@13.3.0 \
  "https://herramientaoptimizacionpbm-production.up.railway.app/login" \
  --output=json \
  --chrome-flags="--headless --no-sandbox" \
  --only-categories=performance,accessibility,best-practices,seo
```

Scores: **Performance 96** | Accessibility 86 | **Best Practices 100** | **SEO 100**

Core Web Vitals: FCP 0.9s ✅ | LCP 2.7s ⚠️ | TBT 100ms ✅ | CLS 0 ✅ | TTI 3.5s ✅

### axe-core 4.9.1 (WCAG 2.1 AA)

```python
# Inyección en Playwright:
axe_js = urllib.request.urlopen(
    'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.9.1/axe.min.js'
).read().decode()
await page.evaluate(axe_js)
results = await page.evaluate('async () => await axe.run()')
```

Resultados en `/login`: 35 reglas OK | 1 incompleta | 2 violaciones (button-name CRITICAL, color-contrast SERIOUS)

### W3C Nu HTML Validator

```bash
curl -s "https://herramientaoptimizacionpbm-production.up.railway.app/login" \
  | curl -s -X POST -H "Content-Type: text/html; charset=utf-8" \
         --data-binary @- \
         "https://validator.w3.org/nu/?out=json"
```

Resultados: `/login` 0 errores ✅ | `/` 2 errores (div en button, skip heading) ⚠️

### traceroute + ping

```bash
traceroute -m 20 herramientaoptimizacionpbm-production.up.railway.app
ping -c 5 herramientaoptimizacionpbm-production.up.railway.app
```

12 saltos visibles | RTT avg 103.6ms | 0% pérdida de paquetes | Ruta: Colombia → Liberty Networks → Telia → Railway us-east4

---

## Alcance del sistema bajo prueba (SUT)

| Capa | Tecnología | Componentes críticos |
|------|------------|----------------------|
| Frontend | Next.js 16, React, Tailwind | Login, proyectos, requisitos, `/preparando`, editor SuperDoc, export DOCX |
| Backend | Django 5.1 + DRF | `/api/health`, auth Bearer, proyectos, requisitos, prepare (SSE), IA, assets |
| Despliegue | Railway (us-east4) | Backend Gunicorn, frontend SSR/static, R2 opcional |

## Roles (ISO 29119-2)

| Rol | Responsabilidad |
|-----|-----------------|
| Líder de pruebas | Mantener registro, priorizar incidencias, reportar métricas |
| Desarrollador | Corregir fallos; re-ejecutar casos tras fix |
| Ejecutor / QA | Ejecutar casos manuales/exploratorios; adjuntar evidencias |
| Cliente académico | Validar cumplimiento de rúbrica y cobertura mínima |

## Artefactos en este repositorio

| Artefacto | Ubicación |
|-----------|-----------|
| Informe completo (entrega académica) | [INFORME-COMPLETO-PRUEBAS.md](./INFORME-COMPLETO-PRUEBAS.md) |
| Registro maestro de casos | [REGISTRO-CASOS-DE-PRUEBA.md](./REGISTRO-CASOS-DE-PRUEBA.md) |
| Export CSV | [registro-casos-de-prueba.csv](./registro-casos-de-prueba.csv) |
| Métricas web | [METRICAS-SERVICIO-WEB.md](./METRICAS-SERVICIO-WEB.md) |
| Scripts reproducibles | [scripts/](./scripts/) |
| Plan JMeter (.jmx) | [evidencias/jmeter/wordy_load_test.jmx](evidencias/jmeter/wordy_load_test.jmx) |
| Resultados JMeter (.jtl) | [evidencias/jmeter/results_2026-05-20.jtl](evidencias/jmeter/results_2026-05-20.jtl) |
| Estadísticas JMeter (JSON) | [evidencias/jmeter/statistics_2026-05-20.json](evidencias/jmeter/statistics_2026-05-20.json) |
| Plantilla GitHub Issue | [../../.github/ISSUE_TEMPLATE/caso-de-prueba.yml](../../.github/ISSUE_TEMPLATE/caso-de-prueba.yml) |

## Tipos de prueba ejecutados (cobertura)

| Tipo | Issues | Herramienta real usada | Estado |
|------|--------|------------------------|--------|
| Exploratorias | [#77](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/77) | Python Playwright 1.60 | ✅ |
| Validación W3C | [#78](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/78) [#79](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/79) | W3C Nu Validator API | ⚠️ 2 errores en home |
| Accesibilidad | [#80](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/80) [#81](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/81) | axe-core 4.9.1 + Lighthouse | ⚠️ WCAG menores |
| Disponibilidad | [#82](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/82) | curl 60 iters. | ✅ 100% |
| Latencia | [#83](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/83) | curl 30 muestras / ab | ✅ p95=431ms |
| Conectividad traceroute | [#84](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/84) | traceroute + ping | ✅ 12 saltos |
| Rendimiento | [#85](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/85) | Lighthouse 13.3 | ✅ 96/100 |
| Carga | [#86](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/86) [#87](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/87) [#93](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/93) | **Apache JMeter 5.6.3 + ab** | ✅ 0% error |
| Funcionales | [#88](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/88) [#89](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/89) | Django test suite | ✅ 298/298 |
| Usabilidad | [#90](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/90) | Playwright + Nielsen | ✅ |
| Compatibilidad | [#91](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/91) | Playwright multi-viewport | ✅ |
| Seguridad básica | [#92](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/92) | curl 10 escenarios | ✅ 10/10 |

## Ejecución rápida de pruebas automatizadas

```bash
# Backend (SQLite en tests; no requiere PostgreSQL)
cd backend
python manage.py test                        # 298 tests

# JMeter (headless)
~/Downloads/apache-jmeter-5.6.3/bin/jmeter -n \
  -t docs/pruebas/evidencias/jmeter/wordy_load_test.jmx \
  -l /tmp/jmeter_results.jtl \
  -e -o /tmp/jmeter_report

# Apache Bench
BACKEND="https://impartial-cooperation-production-3e2b.up.railway.app"
ab -n 200 -c 20 -r -s 15 -H "Accept: application/json" "$BACKEND/api/health"

# Lighthouse
npx lighthouse@13.3.0 \
  "https://herramientaoptimizacionpbm-production.up.railway.app/login" \
  --chrome-flags="--headless --no-sandbox" \
  --only-categories=performance,accessibility,best-practices,seo

# Disponibilidad + latencia
cd docs/pruebas/scripts
./check-availability.sh "$BACKEND/api/health" 60
./measure-latency.sh "$BACKEND/api/health" 30

# axe-core via Playwright
python3 -c "
import asyncio, urllib.request
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page()
        await page.goto('https://herramientaoptimizacionpbm-production.up.railway.app/login', wait_until='networkidle')
        axe = urllib.request.urlopen('https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.9.1/axe.min.js').read().decode()
        await page.evaluate(axe)
        r = await page.evaluate('async () => { const r = await axe.run(); return { violations: r.violations.length, passes: r.passes.length }; }')
        print(r)
asyncio.run(main())
"

# W3C Nu Validator
curl -s "https://herramientaoptimizacionpbm-production.up.railway.app/login" \
  | curl -s -X POST -H "Content-Type: text/html; charset=utf-8" \
         --data-binary @- \
         "https://validator.w3.org/nu/?out=json" \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print(f'Errores: {len([m for m in d[\"messages\"] if m[\"type\"]==\"error\"])}')"
```

## Flujo ante fallo (obligatorio académico)

```mermaid
flowchart LR
  A[Ejecutar TC] --> B{¿Pasa?}
  B -->|Sí| C[Aprobada + evidencia → mover a Aprobada en Kanban]
  B -->|No| D[Fallida + evidencia → mover a Fallida en Kanban]
  D --> E[Crear bug issue + vincular]
  E --> F[Dev corrige]
  F --> G[Re-ejecución TC]
  G --> B
```

1. Registrar **resultado obtenido** con salida real de herramienta (curl, JMeter, Lighthouse, ab).
2. Adjuntar captura o log en `docs/pruebas/evidencias/<ID>/`.
3. En el issue de GitHub: actualizar estado y mover tarjeta en el Kanban.
4. Si falla: asignar desarrollador y crear issue de bug vinculado.

## Convención de evidencias

Ruta: `docs/pruebas/evidencias/<ID-CASO>/`

- `01-descripcion.png` — captura del paso clave
- `resultado.txt` — salida de herramienta (curl, ab, jmeter)
- `lighthouse_report.json` — para TC-PERF / TC-A11Y
- `jmeter_results.jtl` — para TC-CARG

## Trazabilidad con requisitos del proyecto

| Requisito funcional | Issues relacionados |
|--------------------|---------------------|
| Autenticación (email/OAuth, sesión Bearer) | [#88](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/88) [#89](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/89) [#92](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/92) |
| CRUD proyectos y plantillas | [#88](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/88) [#89](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/89) |
| Preparación IA (prepare/SSE) | [#88](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/88) |
| 2FA TOTP | [#88](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/88) |
| Disponibilidad en producción | [#82](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/82) [#83](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/83) [#84](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/84) |
| Rendimiento percibido | [#85](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/85) |
| Compatibilidad multi-dispositivo | [#91](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/91) |
| Seguridad HTTP y TLS | [#92](https://github.com/T0m4s1n/Herramienta_Optimizacion_PBM/issues/92) |
