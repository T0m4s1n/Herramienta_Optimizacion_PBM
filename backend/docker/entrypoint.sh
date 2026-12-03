#!/bin/sh
# Entrypoint del contenedor backend.
#   web      → gunicorn (default)
#   migrate  → python manage.py migrate (lo usa la tarea ECS de migraciones)
#   <otro>   → se ejecuta tal cual (p. ej. "python manage.py shell")
set -e

case "${1:-web}" in
  web)
    if [ "${RUN_MIGRATIONS_ON_START:-0}" = "1" ]; then
      python manage.py migrate --noinput
    fi
    exec gunicorn backend.wsgi:application \
      --bind "0.0.0.0:${PORT:-8000}" \
      --worker-class gthread \
      --workers "${GUNICORN_WORKERS:-2}" \
      --threads "${GUNICORN_THREADS:-4}" \
      --timeout "${GUNICORN_TIMEOUT:-180}" \
      --graceful-timeout "${GUNICORN_GRACEFUL_TIMEOUT:-30}" \
      --keep-alive "${GUNICORN_KEEPALIVE:-75}" \
      --access-logfile - \
      --error-logfile -
    ;;
  migrate)
    python manage.py migrate --noinput
    python manage.py showmigrations --plan | tail -n 5
    ;;
  *)
    exec "$@"
    ;;
esac
