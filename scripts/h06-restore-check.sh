#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
die() { echo "$*" >&2; exit 1; }
[[ "${H06_RESTORE_CONFIRMED:-}" == yes && ( $# == 3 || $# == 4 ) ]] ||
  die 'Uso: H06_RESTORE_CONFIRMED=yes bash scripts/h06-restore-check.sh DUMP SHA256 DIRECTORIO_NUEVO [HUELLAS_ORIGEN]'
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
dump="$(realpath -e "$1")"
expected="$2"
evidence="$(realpath -m "$3")"
manifest=''
[[ -f "$dump" && -s "$dump" && "$expected" =~ ^[0-9a-f]{64}$ ]] || die 'Archivo o SHA256 invalido'
[[ "$evidence" != "$ROOT" && "$evidence" != "$ROOT/"* ]] || die 'Evidencias fuera del repositorio'
[[ "$dump" != "$ROOT/"* ]] || die 'Respaldo fuera del repositorio'
if [[ $# == 4 ]]; then
  manifest="$(realpath -e "$4")"
  [[ -f "$manifest" && -s "$manifest" && "$manifest" != "$ROOT/"* ]] || die 'Huellas de origen invalidas'
fi
[[ ! -e "$evidence" ]] || die 'El directorio de evidencias ya existe'
[[ "$(sha256sum < "$dump" | cut -d' ' -f1)" == "$expected" ]] || die 'SHA256 no coincide'
image="${H06_POSTGRES_IMAGE:-postgres:16-alpine}"
# La imagen debe estar previamente disponible; nunca descargar durante el ensayo.
image_id="$(docker image inspect --format '{{.Id}}' "$image")"
[[ "$image_id" =~ ^sha256:[0-9a-f]{64}$ ]] || die 'Imagen PostgreSQL invalida'
mkdir -m 700 "$evidence"
printf '%s\n' "$expected" > "$evidence/backup.sha256"
printf '%s\n' "$image_id" > "$evidence/postgres-image-id.txt"
docker context show > "$evidence/docker-context.txt"
cid=''
passed=no
cleanup() {
  if [[ -n "$cid" ]]; then
    if [[ "$passed" == yes && "${H06_KEEP_RESTORE:-no}" == yes ]]; then
      echo "Copia aislada conservada: $cid"
    else
      docker rm -fv "$cid" >/dev/null || echo "No se pudo retirar el contenedor propio: $cid" >&2
    fi
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export POSTGRES_PASSWORD
POSTGRES_PASSWORD="$(openssl rand -hex 32)"
cid="$(docker run -d --pull never --network none --label h06.purpose=restore-validation \
  --env POSTGRES_PASSWORD --env POSTGRES_DB=h06_restore_validation "$image_id")"
unset POSTGRES_PASSWORD
printf '%s\n' "$cid" > "$evidence/container-id.txt"
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$cid")" == none ]] || die 'Red no aislada'
[[ -z "$(docker port "$cid")" ]] || die 'Puerto publicado inesperado'
for ((i=0;i<90;i++)); do
  if docker exec "$cid" pg_isready -q -h 127.0.0.1 -U postgres -d h06_restore_validation; then break; fi
  sleep 1
done
docker exec "$cid" pg_isready -q -h 127.0.0.1 -U postgres -d h06_restore_validation || die 'PostgreSQL no disponible'
major="$(docker exec "$cid" psql -XqAt -w -U postgres -d h06_restore_validation -c 'SHOW server_version_num')"
[[ "$major" =~ ^16[0-9]{4}$ ]] || die 'Se requiere PostgreSQL 16'
[[ "$(docker exec "$cid" psql -XqAt -w -U postgres -d h06_restore_validation -c 'SELECT current_database()')" == h06_restore_validation ]] || die 'Base inesperada'
printf '%s\n' "$major" > "$evidence/postgres-version.txt"
# Se admiten archivos pg_dump custom, sin restaurar propietarios ni ACL ni CREATE DATABASE.
[[ "$(head -c5 "$dump")" == PGDMP ]] || die 'Se requiere un pg_dump formato custom'
docker exec -i "$cid" pg_restore --list < "$dump" > "$evidence/archive-list.txt" 2> "$evidence/restore.log" ||
  die 'Archivo no legible; revisar log protegido'
docker exec -i "$cid" pg_restore --exit-on-error --single-transaction --no-owner --no-privileges \
  -U postgres -d h06_restore_validation < "$dump" >> "$evidence/restore.log" 2>&1 ||
  die 'Restauracion fallida; revisar log protegido'
H06_FINGERPRINT_CONFIRMED=yes bash "$ROOT/scripts/h06-db-fingerprint.sh" "$cid" h06_restore_validation postgres \
  > "$evidence/restored.manifest"
grep -q '^TABLE|' "$evidence/restored.manifest" || die 'No se encontraron tablas publicas'
if [[ -n "$manifest" ]]; then
  cmp -s "$manifest" "$evidence/restored.manifest" || die 'Huellas diferentes; no aprobar restauracion'
  echo H06_RESTORE_MATCH_PASS
else
  echo H06_RESTORE_READABLE_ONLY
  echo 'Sin huellas del origen: no se acredita igualdad con la base original.'
fi
passed=yes
