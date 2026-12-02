# Despliegue en produccion con Docker

## Prerrequisitos

- Docker y Docker Compose instalados.
- Acceso al repositorio.
- Variables de entorno definidas para produccion.
- Migraciones definitivas aplicadas antes del primer despliegue productivo.
- En instalaciones nuevas, ejecutar migraciones y el seed inicial con el entorno de herramientas de desarrollo autorizado; la imagen productiva no incluye npm. En bases existentes no ejecutar seeds sin autorizacion independiente.

## Preparar variables

1. Copiar `.env.production.example` a `.env.production`.
2. Ajustar credenciales y dominios reales.
3. Mantener `DB_SYNCHRONIZE=false` en produccion.

## Build

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production build
```

## Migraciones y seed

En una ventana de mantenimiento autorizada, verificar primero el destino, la lista de migraciones pendientes y el respaldo restaurable. En pveserver usar el Compose de servicio real y mantener backend/frontend detenidos. Consultar la puerta de liberacion de `checklist-produccion.md` antes de ejecutar:

```bash
./scripts/migrate.sh
```

El seed inicial carga:

- el catalogo territorial se establece mediante migraciones: 10 regiones y 46 delegaciones oficiales activas
- el seed comprueba ese catalogo antes de escribir otros catalogos; no crea CENTRO sinteticos ni reactiva historicos
- motivos oficiales de infraccion
- catalogos base para pruebas y produccion

## Levantar servicios

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d
```

## Estado

```bash
docker compose -f docker-compose.prod.yml ps
```

## Logs

```bash
docker compose -f docker-compose.prod.yml logs -f infracciones_api
```

## Health check basico

- Backend: desde la red de Docker, `GET /api/health` responde JSON con `status: ok`.
- Frontend/Nginx: abrir `http://127.0.0.1:${WEB_PORT:-8088}/healthz` y confirmar `ok`.
- SPA: abrir `http://127.0.0.1:${WEB_PORT:-8088}/`.

## Rollback basico

1. Suspender el acceso y detener solo los servicios de infracciones, sin detener PostgreSQL compartido.
2. Identificar SHA, imagen y esquema reales; determinar si la version anterior es compatible con las migraciones aplicadas.
3. Usar las imagenes de rollback verificadas solo si son compatibles. La restauracion de datos o reversion de migraciones requiere autorizacion separada y evidencia de integridad.
4. Verificar datos, salud y permisos antes de reabrir el acceso.

## Notas

- PostgreSQL no se expone publicamente.
- El frontend se sirve por Nginx no privilegiado en el puerto interno `8080`; el host usa `WEB_BIND_ADDRESS` y `WEB_PORT`.
- Produccion usa el `Dockerfile` raiz multi-stage. Los Dockerfiles internos de backend/frontend no forman parte de la estrategia productiva.
- Los secretos no deben quedar versionados.
- `descripcion_motivo` esta persistido para guardar la descripcion real del catalogo oficial.

Para H-05 no utilizar `deploy-with-migrations.sh` como ejecucion desatendida: seguir la secuencia de mantenimiento, respaldo final, migracion, conciliacion y arranque descrita en `checklist-produccion.md`.
