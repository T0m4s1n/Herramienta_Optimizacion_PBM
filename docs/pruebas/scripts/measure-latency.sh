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
