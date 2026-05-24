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
