#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/intranet/apps/control-infracciones-encierros"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.service.yml}"
ENV_FILE="${ENV_FILE:-.env}"
MIGRATION_CMD="${MIGRATION_CMD:-node ./node_modules/typeorm/cli.js -d dist/database/data-source.js migration:run --transaction none}"
DB_ENV_FILE="${DB_ENV_FILE:-/opt/intranet/infra/security/control_infracciones.db.env}"

cd "$APP_DIR"

test -f "$COMPOSE_FILE"
test -f "$ENV_FILE"
test -f "$DB_ENV_FILE"

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" run --rm --no-deps backend sh -lc "$MIGRATION_CMD"
