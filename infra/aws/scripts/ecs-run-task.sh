#!/usr/bin/env bash
# Ejecuta una tarea ECS de un solo uso (migraciones, importación de DB...), espera
# a que termine, imprime sus logs y sale con el exit code del contenedor.
#
# Uso: ecs-run-task.sh <stack-name> <task-definition-arn> [started-by]
set -euo pipefail

# Falla antes de lanzar nada si falta jq (en Windows: winget install jqlang.jq).
command -v jq >/dev/null || { echo "Falta jq en el PATH" >&2; exit 1; }

STACK="$1"
TASK_DEF="$2"
STARTED_BY="${3:-github-actions}"

out() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

CLUSTER="$(out ClusterName)"
SUBNETS="$(out TaskSubnets)"
SG="$(out BackendSecurityGroupId)"

echo "▶ Lanzando $TASK_DEF en $CLUSTER"
TASK_ARN="$(aws ecs run-task \
  --cluster "$CLUSTER" \
  --launch-type FARGATE \
  --task-definition "$TASK_DEF" \
  --started-by "$STARTED_BY" \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$SG],assignPublicIp=ENABLED}" \
  --query 'tasks[0].taskArn' --output text)"

if [[ -z "$TASK_ARN" || "$TASK_ARN" == "None" ]]; then
  echo "::error::ECS no pudo lanzar la tarea"
  exit 1
fi
echo "  task: $TASK_ARN"

# El waiter corta a los 10 min; lo repetimos para trabajos largos (máx. ~60 min).
for _ in 1 2 3 4 5 6; do
  if aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK_ARN"; then
    break
  fi
  echo "  …sigue corriendo"
done

DESC="$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" --query 'tasks[0]')"
LAST_STATUS="$(jq -r '.lastStatus' <<<"$DESC")"
EXIT_CODE="$(jq -r '.containers[0].exitCode // "null"' <<<"$DESC")"
STOP_REASON="$(jq -r '.stoppedReason // ""' <<<"$DESC")"
CONTAINER_REASON="$(jq -r '.containers[0].reason // ""' <<<"$DESC")"

# Logs del contenedor (awslogs: <prefix>/<container>/<task-id>).
TD_JSON="$(aws ecs describe-task-definition --task-definition "$(jq -r '.taskDefinitionArn' <<<"$DESC")" --query 'taskDefinition.containerDefinitions[0]')"
LOG_GROUP="$(jq -r '.logConfiguration.options["awslogs-group"]' <<<"$TD_JSON")"
LOG_PREFIX="$(jq -r '.logConfiguration.options["awslogs-stream-prefix"]' <<<"$TD_JSON")"
CONTAINER="$(jq -r '.name' <<<"$TD_JSON")"
TASK_ID="${TASK_ARN##*/}"
echo "──────── logs ($LOG_GROUP) ────────"
aws logs get-log-events --log-group-name "$LOG_GROUP" \
  --log-stream-name "$LOG_PREFIX/$CONTAINER/$TASK_ID" \
  --start-from-head --query 'events[].message' --output text 2>/dev/null | tr '\t' '\n' || echo "(sin logs)"
echo "───────────────────────────────────"

echo "status=$LAST_STATUS exitCode=$EXIT_CODE ${STOP_REASON:+stoppedReason=\"$STOP_REASON\"} ${CONTAINER_REASON:+reason=\"$CONTAINER_REASON\"}"
if [[ "$LAST_STATUS" != "STOPPED" ]]; then
  echo "::error::La tarea no terminó a tiempo ($TASK_ARN)"
  exit 1
fi
if [[ "$EXIT_CODE" != "0" ]]; then
  echo "::error::La tarea falló (exit $EXIT_CODE)"
  exit 1
fi
echo "✔ Tarea completada"
