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
