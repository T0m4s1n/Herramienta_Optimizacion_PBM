#!/usr/bin/env bash
# Corre `manage.py migrate` como tarea ECS de un solo uso.
#
# Clona la task definition actual del backend (mismas variables, secretos, red y
# roles), le cambia la imagen por IMAGE_URI y el comando por "migrate", y la
# registra en la familia <proyecto>-<env>-migrate. Así las migraciones corren con
# el código NUEVO antes de que el servicio lo despliegue.
#
# Uso: migrate.sh <stack-name> [image-uri]   (sin image-uri usa la imagen actual)
set -euo pipefail

command -v jq >/dev/null || { echo "Falta jq en el PATH (en Windows: winget install jqlang.jq)" >&2; exit 1; }

STACK="$1"
IMAGE_URI="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

TD_ARN="$(aws cloudformation describe-stacks --stack-name "$STACK" \
  --query "Stacks[0].Outputs[?OutputKey=='BackendTaskDefinitionArn'].OutputValue" --output text)"

WORK="$(mktemp -d)"
aws ecs describe-task-definition --task-definition "$TD_ARN" --query taskDefinition > "$WORK/td.json"

jq --arg img "$IMAGE_URI" '
  {
    family: (.family | sub("-backend$"; "-migrate")),
    taskRoleArn, executionRoleArn, networkMode, requiresCompatibilities,
    cpu, memory, runtimePlatform,
    containerDefinitions: (.containerDefinitions | map(
      (if $img != "" then .image = $img else . end)
      | .command = ["migrate"]
      | del(.portMappings)
    ))
  } | with_entries(select(.value != null))
' "$WORK/td.json" > "$WORK/migrate-td.json"

echo "▶ Imagen: $(jq -r '.containerDefinitions[0].image' "$WORK/migrate-td.json")"
MIGRATE_TD="$(aws ecs register-task-definition --cli-input-json "file://$WORK/migrate-td.json" \
  --query 'taskDefinition.taskDefinitionArn' --output text)"
echo "  task definition: $MIGRATE_TD"

bash "$SCRIPT_DIR/ecs-run-task.sh" "$STACK" "$MIGRATE_TD" "github-migrate"
