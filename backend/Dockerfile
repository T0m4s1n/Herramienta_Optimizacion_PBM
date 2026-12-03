# Backend Django (Wordy) — imagen de producción para AWS ECS Fargate.
#
# - collectstatic corre en build (Whitenoise sirve /static desde la imagen).
# - Las migraciones NO corren al arrancar: el pipeline las ejecuta como una
#   tarea ECS aparte antes de desplegar (ver .github/workflows/deploy-aws.yml).
#   Para el comportamiento de Railway (migrar al arrancar) usa RUN_MIGRATIONS_ON_START=1.

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PORT=8000

WORKDIR /app

RUN useradd --create-home --uid 1000 app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

# ai_config valida estrictamente al importar settings: valores dummy solo para el build.
RUN DJANGO_ENV=production ENVIRONMENT=production SECRET_KEY=build-only \
    AI_API_KEY=build-only AI_API_URL=https://example.com/v1 AI_MODEL_NAME=build-only \
    AI_TIMEOUT=60000 AI_RATE_LIMIT=60 AI_MAX_TOKENS=1024 AI_TEMPERATURE=0.2 \
    python manage.py collectstatic --noinput \
    && chmod +x docker/entrypoint.sh \
    && chown -R app:app /app

USER app
EXPOSE 8000

ENTRYPOINT ["/app/docker/entrypoint.sh"]
CMD ["web"]
