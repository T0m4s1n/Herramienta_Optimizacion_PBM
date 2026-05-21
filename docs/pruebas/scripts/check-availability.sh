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
