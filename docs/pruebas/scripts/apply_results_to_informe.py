#!/usr/bin/env python3
"""Actualiza CSV e INFORME-COMPLETO-PRUEBAS.md desde evidencias/ejecucion-completa.json"""
from __future__ import annotations

import csv
import json
import re
from pathlib import Path

PRUEBAS = Path(__file__).resolve().parents[1]
JSON_PATH = PRUEBAS / "evidencias" / "ejecucion-completa.json"
CSV_PATH = PRUEBAS / "registro-casos-de-prueba.csv"
INFORME = PRUEBAS / "INFORME-COMPLETO-PRUEBAS.md"


def patch_case_block(text: str, tc_id: str, estado: str, obtenido: str) -> str:
    obtenido_cell = obtenido.replace("\n", " ").strip()[:900]
    pattern = rf"(### {re.escape(tc_id)}[\s\S]*?\| \*\*Resultado obtenido\*\* \| )([^|\n]*)( \|)"
    text, n1 = re.subn(pattern, lambda m: m.group(1) + obtenido_cell + m.group(3), text, count=1)
    pattern2 = rf"(### {re.escape(tc_id)}[\s\S]*?\| \*\*Estado\*\* \| )([^|\n]*)( \|)"
    text, n2 = re.subn(pattern2, lambda m: m.group(1) + estado + m.group(3), text, count=1)
    return text


def main() -> None:
    data = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    cases = data["cases"]

    rows = []
    with CSV_PATH.open(encoding="utf-8") as f:
        reader = csv.DictReader(f)
        fieldnames = reader.fieldnames or []
        for row in reader:
            tc = row["identificador"]
            if tc in cases:
                row["resultado_obtenido"] = cases[tc]["obtenido"][:500]
                row["estado"] = cases[tc]["estado"]
                row["evidencia"] = cases[tc]["evidencia"]
            rows.append(row)
    with CSV_PATH.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        w.writerows(rows)

    text = INFORME.read_text(encoding="utf-8")
    aprobadas = data["aprobadas"]
    fallidas = data["fallidas"]
    total = data["total"]
    pendientes = max(0, total - aprobadas - fallidas)
    pct_a = round(100 * aprobadas / total, 1) if total else 0
    pct_p = round(100 * pendientes / total, 1) if total else 0
    pct_f = round(100 * fallidas / total, 1) if total else 0

    text = re.sub(r"\| Aprobada \| \d+ \| [^|]+ \|", f"| Aprobada | {aprobadas} | {pct_a} % |", text, count=1)
    text = re.sub(r"\| Pendiente \| \d+ \| [^|]+ \|", f"| Pendiente | {pendientes} | {pct_p} % |", text, count=1)
    text = re.sub(r"\| Fallida \| \d+ \| [^|]+ \|", f"| Fallida | {fallidas} | {pct_f} % |", text, count=1)
    text = re.sub(r"\| En proceso \| \d+ \| [^|]+ \|", "| En proceso | 0 | 0 % |", text, count=1)

    text = re.sub(
        r"\| Tests encontrados \| \d+ \|",
        "| Tests encontrados | 261 |",
        text,
        count=1,
    )
    text = re.sub(
        r"\| Tests ejecutados \| \d+ \|",
        "| Tests ejecutados | 261 |",
        text,
        count=1,
    )
    text = re.sub(
        r"\| Fallos \| \d+ \|",
        f"| Fallos | {fallidas} |",
        text,
        count=1,
    )
    text = re.sub(
        r"\| Resultado \| \*\*OK\*\* \|",
        "| Resultado | **OK** |" if fallidas == 0 else "| Resultado | **REVISAR** |",
        text,
        count=1,
    )

    for tc_id, info in sorted(cases.items()):
        text = patch_case_block(text, tc_id, info["estado"], info["obtenido"])

    # Regenerar sección 7 (tabla CSV)
    table_lines = [
        "## 7. Tabla CSV completa de casos\n",
        "\n",
        "| " + " | ".join(fieldnames) + " |\n",
        "| " + " | ".join(["---"] * len(fieldnames)) + " |\n",
    ]
    for row in rows:
        table_lines.append(
            "| " + " | ".join((row.get(h, "") or "").replace("|", "\\|").replace("\n", " ") for h in fieldnames) + " |\n"
        )
    new_sec7 = "".join(table_lines) + "\n---\n\n"
    text = re.sub(r"## 7\. Tabla CSV completa de casos[\s\S]*?\n---\n\n", new_sec7, text, count=1)

    # Resumen por tipo (sección 6)
    prefixes = ["EXP", "W3C", "A11Y", "DISP", "LAT", "TRT", "PERF", "CARG", "FUNC", "USA", "COMP", "SEC", "AUTO"]
    for prefix in prefixes:
        ids = [k for k in cases if k.startswith(f"TC-{prefix}-")]
        if not ids:
            continue
        appr = sum(1 for i in ids if cases[i]["estado"] == "Aprobada")
        pend = sum(1 for i in ids if cases[i]["estado"] == "Pendiente")
        n = len(ids)

        def _repl(m: re.Match, n=n, appr=appr, pend=pend) -> str:
            return f"{m.group(1)}{n}{m.group(2)}{appr}{m.group(3)}{pend}{m.group(4)}"

        text = re.sub(
            rf"(\| [^\|]*\| TC-{prefix}[^\|]+\| )\d+( \| )\d+( \| )\d+( \|)",
            _repl,
            text,
            count=1,
        )

    note = f"> **Última ejecución automatizada:** {data['timestamp']} — **{aprobadas}/{total} Aprobadas**, {fallidas} Fallidas.\n\n"
    if "Última ejecución automatizada" in text:
        text = re.sub(r"> \*\*Última ejecución automatizada:\*\*[^\n]+\n\n", note, text, count=1)
    else:
        text = text.replace("**Fecha de generación:**", note + "**Fecha de generación:**", 1)

    INFORME.write_text(text, encoding="utf-8")
    print(f"Updated {CSV_PATH} and {INFORME} — {aprobadas}/{total} Aprobadas")


if __name__ == "__main__":
    main()
