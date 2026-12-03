#!/usr/bin/env bash
set -Eeuo pipefail
# Huellas sin filas, contrasenas ni valores de negocio. Solo lectura.
[[ "${H06_FINGERPRINT_CONFIRMED:-}" == yes && $# == 3 ]] || {
  echo 'Uso autorizado: H06_FINGERPRINT_CONFIRMED=yes bash scripts/h06-db-fingerprint.sh CONTENEDOR BASE USUARIO' >&2
  exit 2
}
container=$1 database=$2 db_user=$3
[[ "$container" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ &&
   "$database" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ &&
   "$db_user" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]] || exit 2
docker exec -i "$container" psql -X -qAt -w -v ON_ERROR_STOP=1 -U "$db_user" -d "$database" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL timezone = 'UTC';
SET LOCAL datestyle = 'ISO, YMD';
SET LOCAL intervalstyle = 'iso_8601';
SET LOCAL extra_float_digits = 3;
SET LOCAL bytea_output = 'hex';
SET LOCAL statement_timeout = '5min';
SET LOCAL lock_timeout = '5s';
SELECT 'FORMAT|h06-public-v1';
SELECT 'COLUMNS|' || encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(c) ORDER BY table_name COLLATE "C", ordinal_position)::text,'[]'),'UTF8')),'hex')
FROM (
  SELECT table_name, ordinal_position, column_name, data_type, udt_schema, udt_name,
    is_nullable, column_default, character_maximum_length, numeric_precision,
    numeric_scale, datetime_precision, is_identity, identity_generation,
    is_generated, generation_expression, collation_name
  FROM information_schema.columns WHERE table_schema='public'
) c;
SELECT 'CONSTRAINTS|' || encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(c) ORDER BY tabla COLLATE "C", nombre COLLATE "C")::text,'[]'),'UTF8')),'hex')
FROM (
  SELECT cl.relname AS tabla, co.conname AS nombre, co.contype AS tipo,
    pg_get_constraintdef(co.oid) AS definicion, co.convalidated AS validada
  FROM pg_constraint co JOIN pg_class cl ON cl.oid=co.conrelid
    JOIN pg_namespace n ON n.oid=cl.relnamespace WHERE n.nspname='public'
) c;
SELECT 'INDEXES|' || encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(i) ORDER BY tablename COLLATE "C", indexname COLLATE "C")::text,'[]'),'UTF8')),'hex')
FROM (SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public') i;
SELECT format($fmt$
SELECT 'TABLE|' || %L || '|' || count(*)::text || '|' ||
  encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex')
FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') AS h FROM %I.%I t) digests
$fmt$, c.relname,n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relispartition
ORDER BY c.relname COLLATE "C"
\gexec
SELECT format($fmt$
SELECT 'SEQUENCE|' || %L || '|' || last_value::text || '|' || is_called::text FROM %I.%I
$fmt$,c.relname,n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind='S'
ORDER BY c.relname COLLATE "C"
\gexec
COMMIT;
SQL
