#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/intranet/apps/control-infracciones-encierros}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.service.yml}"
ENV_FILE="${ENV_FILE:-.env}"
DB_ENV_FILE="${DB_ENV_FILE:-/opt/intranet/infra/security/control_infracciones.db.env}"
HEALTHCHECK_TIMEOUT="${HEALTHCHECK_TIMEOUT:-180}"

fail() { echo "ERROR rollback: $*" >&2; exit 1; }
[[ "${ROLLBACK_CONFIRMED:-}" == "yes" ]] || fail "Se requiere autorizacion expresa."
[[ "${ROLLBACK_SCHEMA_COMPATIBLE:-}" == "yes" ]] || fail "Verificar compatibilidad de esquema antes de recuperar imagenes."
for name in ROLLBACK_BACKEND_IMAGE ROLLBACK_FRONTEND_IMAGE ROLLBACK_BACKEND_IMAGE_ID ROLLBACK_FRONTEND_IMAGE_ID; do
  [[ -n "${!name:-}" ]] || fail "Falta $name."
done
[[ "$ROLLBACK_BACKEND_IMAGE_ID" =~ ^sha256:[0-9a-f]{64}$ ]] || fail "ID backend invalido."
[[ "$ROLLBACK_FRONTEND_IMAGE_ID" =~ ^sha256:[0-9a-f]{64}$ ]] || fail "ID frontend invalido."
[[ "$HEALTHCHECK_TIMEOUT" =~ ^[1-9][0-9]*$ ]] || fail "Timeout invalido."

cd "$APP_DIR"
test -f "$COMPOSE_FILE"
test -f "$ENV_FILE"
test -f "$DB_ENV_FILE"
command -v python3 >/dev/null || fail "Se requiere python3."

export BACKEND_IMAGE="$ROLLBACK_BACKEND_IMAGE"
export FRONTEND_IMAGE="$ROLLBACK_FRONTEND_IMAGE"
compose=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE")

check_image() {
  local image="$1" expected="$2" actual
  actual="$(docker image inspect --format '{{.Id}}' "$image")" || fail "Imagen no disponible localmente: $image."
  [[ "$actual" == "$expected" ]] || fail "La etiqueta $image no corresponde al ID aprobado."
}
check_image "$BACKEND_IMAGE" "$ROLLBACK_BACKEND_IMAGE_ID"
check_image "$FRONTEND_IMAGE" "$ROLLBACK_FRONTEND_IMAGE_ID"

# Validar configuracion efectiva sin imprimir secretos de Compose.
"${compose[@]}" config --format json | python3 -c '
import json, os, sys
services = json.load(sys.stdin)["services"]
if set(services) != {"backend", "frontend"}:
    sys.exit("Rollback: servicios inesperados")
for service, variable in (("backend", "BACKEND_IMAGE"), ("frontend", "FRONTEND_IMAGE")):
    if services[service].get("image") != os.environ[variable]:
        sys.exit("Rollback: imagen efectiva no coincide para " + service)
'

# Debe existir una ventana autorizada, acceso suspendido y conciliacion previa.
# No reconstruir, descargar imagenes, migrar, ejecutar seeds ni tocar PostgreSQL.
"${compose[@]}" up -d --no-build --pull never --wait --wait-timeout "$HEALTHCHECK_TIMEOUT" backend frontend

for service in backend frontend; do
  if [[ "$service" == backend ]]; then
    expected="$ROLLBACK_BACKEND_IMAGE_ID"
  else
    expected="$ROLLBACK_FRONTEND_IMAGE_ID"
  fi
  container_id="$("${compose[@]}" ps -q "$service")"
  [[ -n "$container_id" ]] || fail "Contenedor ausente: $service."
  actual="$(docker inspect --format '{{.Image}}' "$container_id")"
  [[ "$actual" == "$expected" ]] || fail "Imagen ejecutada incorrecta: $service."
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_id")"
  [[ "$status" == healthy ]] || fail "Servicio no saludable: $service ($status)."
  echo "$service: $actual healthy"
done
echo "Rollback de imagenes verificado. No se revirtieron migraciones. Mantener acceso restringido hasta conciliacion y autorizacion."
