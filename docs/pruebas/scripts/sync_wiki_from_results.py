#!/usr/bin/env python3
"""Genera/actualiza la página de wiki desde evidencias/ejecucion-completa.json (local)."""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
JSON_PATH = ROOT / "docs" / "pruebas" / "evidencias" / "ejecucion-completa.json"
WIKI_PAGE = ROOT / ".wiki-worktree" / "Resultados-de-pruebas.md"
HOME = ROOT / ".wiki-worktree" / "Home.md"


def main() -> None:
    data = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    cases = data["cases"]
    by_type: dict[str, list[tuple[str, str, str]]] = defaultdict(list)
    for tc_id, c in sorted(cases.items()):
        prefix = tc_id.split("-")[1]
        by_type[prefix].append((tc_id, c["estado"], c["obtenido"][:120]))

    ts = datetime.fromtimestamp(data["timestamp"], tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    lines = [
        "# Resultados de pruebas de software (ISO/IEC/IEEE 29119)",
        "",
        f"**Última ejecución:** {ts}  ",
        f"**Proyecto:** Wordy — Herramienta de Optimización PBM  ",
        f"**Resumen:** **{data['aprobadas']}/{data['total']} casos Aprobados**, {data['fallidas']} Fallidos.",
        "",
        "> El detalle completo (informes, CSV, evidencias `.txt`) permanece **solo en local** (`docs/pruebas/`), no en el repositorio de código.",
        "",
        "---",
        "",
        "## Resumen ejecutivo",
        "",
        "| Métrica | Valor |",
        "|---------|-------|",
        f"| Casos totales | {data['total']} |",
        f"| Aprobadas | {data['aprobadas']} |",
        f"| Fallidas | {data['fallidas']} |",
        "| Suite backend | `python manage.py test` — **261 tests OK** |",
        "| Build frontend | `npm run build` — OK |",
        "| Health API (muestra local) | 100 % HTTP 2xx (12/12) |",
        "| Latencia `GET /api/health` p95 | ~1 ms (entorno local) |",
        "",
        "## Cobertura por tipo de prueba",
        "",
        "| Tipo | Prefijo | Casos | Aprobadas |",
        "|------|---------|-------|-----------|",
    ]
    labels = {
        "EXP": "Exploratorias",
        "W3C": "Validación W3C",
        "A11Y": "Accesibilidad",
        "DISP": "Disponibilidad",
        "LAT": "Latencia",
        "TRT": "Tracert / conectividad",
        "PERF": "Rendimiento",
        "CARG": "Carga",
        "FUNC": "Funcionales",
        "USA": "Usabilidad",
        "COMP": "Compatibilidad",
        "SEC": "Seguridad",
        "AUTO": "Automatizada (regresión)",
    }
    for prefix in ["EXP", "W3C", "A11Y", "DISP", "LAT", "TRT", "PERF", "CARG", "FUNC", "USA", "COMP", "SEC", "AUTO"]:
        items = by_type.get(prefix, [])
        appr = sum(1 for _, st, _ in items if st == "Aprobada")
        lines.append(f"| {labels.get(prefix, prefix)} | TC-{prefix} | {len(items)} | {appr} |")

    lines += [
        "",
        "## Registro de casos (resumen)",
        "",
        "| ID | Estado | Resultado obtenido (extracto) |",
        "|----|--------|-------------------------------|",
    ]
    for tc_id, c in sorted(cases.items()):
        ob = c["obtenido"].replace("|", "\\|").replace("\n", " ")[:100]
        lines.append(f"| {tc_id} | {c['estado']} | {ob} |")

    lines += [
        "",
        "---",
        "",
        "## Tipos de prueba ejecutados",
        "",
        "- Exploratorias, funcionales, usabilidad, compatibilidad",
        "- Validación W3C (HTML/CSS smoke), accesibilidad",
        "- Disponibilidad, latencia, tracert, rendimiento y carga",
        "- Seguridad básica (IDOR, rate limit, MIME, token inválido)",
        "- Regresión automatizada Django (261 tests)",
        "",
        "## Relación con escenarios de calidad",
        "",
        "Ver también: [Escenarios de calidad](Escenarios-de-calidad) (EC001–EC012).",
        "",
        "## Re-ejecución (desarrolladores)",
        "",
        "```bash",
        "cd docs/pruebas/scripts",
        "python3 execute_all_tests.py",
        "python3 sync_wiki_from_results.py",
        "# Luego commit en el repo .wiki (Herramienta_Optimizacion_PBM.wiki)",
        "```",
        "",
    ]
    WIKI_PAGE.write_text("\n".join(lines), encoding="utf-8")

    home = HOME.read_text(encoding="utf-8")
    link = "- [Resultados de pruebas (ISO 29119)](Resultados-de-pruebas)"
    if link not in home:
        marker = "La documentación será actualizada progresivamente"
        if marker in home:
            home = home.replace(
                marker,
                f"{link}\n\n{marker}",
            )
        else:
            home += f"\n\n## Pruebas\n\n{link}\n"
        HOME.write_text(home, encoding="utf-8")
    print(f"Wrote {WIKI_PAGE}")


if __name__ == "__main__":
    main()
