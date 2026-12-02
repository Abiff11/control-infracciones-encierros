#!/usr/bin/env bash
set -Eeuo pipefail

# Exclusivamente runner desechable: no ejecutar en pveserver.
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == Linux ]] || { echo "Solo CI desechable"; exit 1; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
project="h06-rollback-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
export APP_DIR="$tmp"
export ENV_FILE=.env
export DB_ENV_FILE="$tmp/db.env"
export COMPOSE_FILE=compose.yml
export ROLLBACK_CONFIRMED=yes ROLLBACK_SCHEMA_COMPATIBLE=yes
export ROLLBACK_BACKEND_IMAGE="$project-backend:old"
export ROLLBACK_FRONTEND_IMAGE="$project-frontend:old"
export BACKEND_IMAGE="$project-backend:new"
export FRONTEND_IMAGE="$project-frontend:new"
export HEALTHCHECK_TIMEOUT=60
cleanup() {
  docker compose -p "$project" --env-file "$tmp/.env" -f "$tmp/compose.yml" down >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT
export COMPOSE_PROJECT_NAME="$project"
printf 'TRUST_PROXY=127.0.0.1\n' > "$tmp/.env"
: > "$DB_ENV_FILE"

# La configuracion de servicio real utiliza un archivo externo de credenciales.
# Solo en runner efimero se crea un archivo vacio, nunca secretos productivos.
sudo mkdir -p /opt/intranet/infra/security
sudo touch /opt/intranet/infra/security/control_infracciones.db.env
# Resolver el env_file relativo a .env usando una copia del Compose real.
cp "$ROOT/docker-compose.service.yml" "$tmp/production-compose.yml"
docker compose --env-file "$tmp/.env" -f "$tmp/production-compose.yml" config --format json | python3 -c '
import json, os, sys
services = json.load(sys.stdin)["services"]
assert services["backend"]["image"] == os.environ["BACKEND_IMAGE"]
assert services["frontend"]["image"] == os.environ["FRONTEND_IMAGE"]
assert services["backend"]["environment"]["DB_SYNCHRONIZE"] == "false"
'
env -u BACKEND_IMAGE -u FRONTEND_IMAGE docker compose --env-file "$tmp/.env" -f "$tmp/production-compose.yml" config --format json | python3 -c '
import json, sys
services = json.load(sys.stdin)["services"]
assert services["backend"]["image"] == "control-infracciones-backend:local"
assert services["frontend"]["image"] == "control-infracciones-frontend:local"
'

# Servicios desechables, sin PostgreSQL ni red externa; cuatro imagenes distintas.
cat > "$tmp/Dockerfile" <<'DOCKER'
FROM busybox:1.37
ARG MARKER
RUN echo "$MARKER" > /marker
CMD ["sleep","3600"]
DOCKER
for image in "$ROLLBACK_BACKEND_IMAGE" "$ROLLBACK_FRONTEND_IMAGE" "$BACKEND_IMAGE" "$FRONTEND_IMAGE"; do
  docker build -q --build-arg "MARKER=$image" -t "$image" "$tmp" >/dev/null
done
export ROLLBACK_BACKEND_IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$ROLLBACK_BACKEND_IMAGE")"
export ROLLBACK_FRONTEND_IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$ROLLBACK_FRONTEND_IMAGE")"
cat > "$tmp/compose.yml" <<'YAML'
services:
  backend:
    image: ${BACKEND_IMAGE:?}
    healthcheck:
      test: ["CMD", "test", "-s", "/marker"]
      interval: 1s
      timeout: 2s
      retries: 5
  frontend:
    image: ${FRONTEND_IMAGE:?}
    depends_on:
      backend:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "test", "-s", "/marker"]
      interval: 1s
      timeout: 2s
      retries: 5
YAML
docker compose --env-file "$tmp/.env" -f "$tmp/compose.yml" up -d --no-build --pull never --wait
ids() {
  local service
  for service in backend frontend; do
    docker inspect --format '{{.Image}}' "$(docker compose --env-file "$tmp/.env" -f "$tmp/compose.yml" ps -q "$service")"
  done
}
before="$(ids)"
reject() {
  if "$@" > "$tmp/rejected.log" 2>&1; then
    echo "Se esperaba rechazo" >&2; exit 1
  fi
  [[ "$(ids)" == "$before" ]] || { echo "El rechazo altero contenedores" >&2; exit 1; }
}
reject env ROLLBACK_CONFIRMED=no bash "$ROOT/scripts/rollback.sh"
reject env ROLLBACK_SCHEMA_COMPATIBLE=no bash "$ROOT/scripts/rollback.sh"
reject env ROLLBACK_BACKEND_IMAGE_ID="$ROLLBACK_FRONTEND_IMAGE_ID" bash "$ROOT/scripts/rollback.sh"
reject env ROLLBACK_BACKEND_IMAGE="$project:absent" bash "$ROOT/scripts/rollback.sh"
# La configuracion literal debe rechazarse aunque las dos imagenes existan.
sed 's/image: .*/image: busybox:1.37/' "$tmp/compose.yml" > "$tmp/wrong.yml"
reject env COMPOSE_FILE=wrong.yml bash "$ROOT/scripts/rollback.sh"

bash "$ROOT/scripts/rollback.sh"
[[ "$(ids)" == "$(printf '%s\n%s' "$ROLLBACK_BACKEND_IMAGE_ID" "$ROLLBACK_FRONTEND_IMAGE_ID")" ]]
echo "H06_ROLLBACK_PASS: defaults, overrides, cinco rechazos sin cambios, dos IDs recuperados y healthchecks"
