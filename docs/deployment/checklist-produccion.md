# Checklist de produccion

## Antes de desplegar

- [ ] Copiar `.env.production.example` a `.env.production`.
- [ ] Revisar secretos, dominios y credenciales reales.
- [ ] Confirmar `DB_SYNCHRONIZE=false`.
- [ ] Identificar SHA, imagen, esquema y migraciones reales de la base destino.
- [ ] Ejecutar el diagnostico territorial de solo lectura y aprobar discrepancias antes de escribir.
- [ ] Verificar respaldo y restauracion en una copia aislada; ensayar migraciones y rollback.
- [ ] Suspender escrituras y aplicar migraciones solo con autorizacion explicita.
- [ ] No ejecutar seeds contra produccion existente sin una autorizacion especifica; en instalaciones nuevas, ejecutar primero migraciones y luego el seed vigente.
- [ ] Verificar que `/health` responde `status: ok`.

## Build

- [ ] `docker compose -f docker-compose.prod.yml --env-file .env.production build`
- [ ] Confirmar que la imagen del backend termina en `node dist/main.js`.
- [ ] Confirmar que el frontend se sirve con Nginx.

## Arranque

- [ ] `docker compose -f docker-compose.prod.yml --env-file .env.production up -d`
- [ ] `docker compose -f docker-compose.prod.yml ps`
- [ ] `docker compose -f docker-compose.prod.yml logs -f infracciones_api`

## Verificacion funcional

- [ ] Abrir `GET /health`.
- [ ] Abrir la SPA en el puerto publicado.
- [ ] Confirmar acceso a catálogos.
- [ ] Confirmar las 46 delegaciones oficiales activas; CENTRO solo en PLAZA como activa.
- [ ] Conservar las delegaciones historicas inactivas y sus relaciones en consultas, reportes y dashboard.
- [ ] Comparar conteos, folios, importes, claves foraneas e historial de importaciones con la evidencia previa.

## Cierre

- [ ] Registrar versión o tag desplegado.
- [ ] Guardar evidencias de migraciones y seed.
- [ ] Dejar nota de rollback con el commit anterior.

## Regularizacion territorial v1 (Q5.2c)

- Migracion 2020000000000: requiere la columna activo de 2010000000000.
- La migracion identifica por nombres, no por IDs de desarrollo. No modifica
  las FK de infracciones o importaciones ni reasigna expedientes de prueba.
- EL RETIRO de PLAZA se convierte en RETIRO de VALLES CENTRALES ZONA NORTE
  conservando su ID. Si existen colisiones, nombres regionales no canonicos,
  asociaciones incompatibles o importaciones contradictorias, detener y
  resolver mediante una decision aprobada antes de repetir.
- Las filas no oficiales se conservan inactivas; las regiones adicionales no se
  eliminan. La cantidad fisica de filas depende del inventario real.
- La tabla tecnica regularizacion_territorial_v1 guarda el estado previo y
  posterior y referencias de delegaciones modificadas. No editarla ni borrarla.
- El down solo procede si el catalogo y las referencias relevantes permanecen
  compatibles con el estado registrado. No usa CASCADE ni reinicia secuencias.
  Si se bloquea, no forzar ni alterar manualmente la bitacora: evaluar rollback
  de codigo compatible y restauracion del respaldo bajo mantenimiento.
- La prueba CI de diez reversiones conserva la cobertura previa; las
  reversiones de migraciones historicas sin down de datos no sustituyen el backup.
- No desplegar Q5.2c aisladamente: el seed de Q5.3 y las restricciones operativas Q5.4 deben estar incluidos en la version candidata validada.
- La reasignacion de seis expedientes de prueba es una operacion local
  separada (Q5.2d); no replicarla en produccion.
- Validar efectos regionales historicos de RETIRO y conservar importes y
  referencias. Registrar evidencias y reabrir escrituras solo tras QA y aprobacion.

### Seed territorial (Q5.3)

Ejecutar migraciones antes de `seed:initial`. El seed valida el conjunto oficial activo (46 pares) antes de escribir otros catalogos; no crea CENTRO sinteticos, no reactiva historicos ni corrige discrepancias. Un catalogo inconsistente requiere diagnostico autorizado. El workflow de concurrencia ejecuta el seed dos veces en una base desechable.

### Importaciones territoriales (Q5.4)

- Migracion 2030000000000: permite region de alcance nula y agrega distribucion_territorial JSONB nullable. Los lotes legados conservan sus valores y quedan con distribucion nula; no se fabrican historicos.
- Un lote automatico resuelve cada delegacion por el catalogo oficial y registra la distribucion de filas efectivamente importadas. Una region seleccionada es una restriccion, no un mecanismo de reasignacion. Delegaciones vacias, desconocidas, inactivas o incompatibles generan errores por fila. No se permite crear delegaciones ni usar un default.
- La reversion de 2030000000000 se bloquea cuando existe historial nuevo. No forzar la perdida de la distribucion territorial. Al comparar el historial con el respaldo anterior, excluir exclusivamente la columna nueva (debe ser nula para lotes legados).
- Catalogos territoriales de solo lectura en API y UI; nuevas asignaciones deben ser oficiales y activas. Las consultas historicas mantienen todas las delegaciones.
- Antes del merge y del despliegue: QA de captura, importacion multirregional, conflictos, historial, filtros y exportaciones, migraciones y recuperacion sobre una copia desechable del esquema real. Registrar SHA y resultados; no aplicar la reasignacion local de seis expedientes en produccion.

## Puerta de liberacion H-05

- No usar `deploy.sh` para un cambio con migraciones pendientes.
- No ejecutar `deploy-with-migrations.sh` como procedimiento de un solo paso para H-05: su backup ocurre antes de comprobar que cesaron las escrituras y su arranque ocurre antes de la conciliacion de datos. Aplicar el procedimiento supervisado de abajo. No usar git reset/clean para resolver un checkout productivo con cambios.
- Requerir el SHA exacto aprobado y todos los checks de CI obligatorios en verde, incluida auditoria HIGH/CRITICAL de dependencias y escaneo de ambas imagenes. No desactivar controles.
- Revisar la configuracion real de pveserver, identificar los servicios de este proyecto y la base especifica. No detener PostgreSQL compartido, el proxy ni otras aplicaciones. No copiar ni exponer secretos.
- Inventariar migraciones reales. Para un esquema con 33 migraciones y sin cambios adicionales, la secuencia candidata es 2010000000000, 2020000000000 y 2030000000000; si ya estan las dos primeras, solo 2030000000000. No asumir que produccion coincide con desarrollo. Si hay otras pendientes, revisar y autorizar su alcance antes de ejecutar.
- Construir y probar las imagenes exactas, preservar las imagenes y el SHA actualmente desplegados con etiquetas de rollback verificadas. Ensayar todo sobre copia aislada del esquema y datos productivos, con red y credenciales independientes.
- En la ventana autorizada, suspender el acceso operativo y detener exclusivamente backend/frontend de infracciones. Verificar ausencia de otros escritores. Tomar el respaldo final consistente, calcular SHA-256, acreditar restauracion y comparar inventario y huellas.
- Con la aplicacion detenida, aplicar solo las migraciones autorizadas mediante el CLI de TypeORM incluido en la imagen. No ejecutar seeds, no ejecutar reversiones automaticas ni reasignar expedientes locales. El modo --transaction none puede dejar migraciones previas aplicadas si una posterior falla; conciliar esquema e historial antes de decidir la recuperacion.
- Antes de arrancar: verificar historial de migraciones, 46 pares oficiales activos, registros historicos conservados, bitacora territorial, ausencia de referencias huerfanas y equivalencia de conteos y huellas operativas. Para comparar importaciones legadas excluir solo distribucion_territorial, que debe ser nula; conservar todos sus campos originales.
- Validar arranque, autenticacion, permisos, capturas, importaciones, reportes, pagos, liberaciones, salidas y disponibilidad Excel sobre el entorno de ensayo. En produccion mantener acceso restringido durante el healthcheck y validaciones sin insertar datos de prueba, y reabrir solo con autorizacion explicita.
- Si hay un fallo, mantener servicios y acceso suspendidos, registrar el estado real y decidir recuperacion bajo autorizacion independiente. No forzar down ni restaurar sobre escrituras posteriores; el rollback de imagen no revierte el esquema ni garantiza compatibilidad.

## Compatibilidad H-06 — legado CENTRO

- El diagnóstico de producción del 2 de diciembre de 2026 encontró una región histórica CENTRO y dos delegaciones: CENTRO (29,334 expedientes) y EL RETIRO (75). Cuatro lotes legados: dos con delegación CENTRO y dos sin delegación predeterminada. Son conteos del diagnóstico, no límites operativos ni IDs a codificar.
- Para este par histórico exacto CENTRO / EL RETIRO, la migración 2020000000000 conserva nombre, región, ID y referencias; crea RETIRO oficial por separado. La delegación histórica CENTRO se conserva igualmente. Ambas quedan inactivas para nuevas asignaciones. El caso PLAZA / EL RETIRO mantiene la regla previamente validada. Otras asociaciones incompatibles siguen bloqueadas.
- El ensayo de CI usa datos exclusivamente sintéticos, con 29,409 expedientes y cuatro lotes, comprueba 11 regiones físicas, 48 delegaciones físicas, 46 oficiales activas y dos históricas inactivas, igualdad de filas operativas, idempotencia y reversión. No sustituye el ensayo sobre una copia protegida del estado real. No repetir la migración en bases que ya la registraron como aplicada.
- No ejecutar migraciones, seeds, reclasificaciones ni despliegue productivo sin autorización específica y conciliación de respaldo restaurado.

### Rollback de imágenes H-06

- El Compose de servicio admite BACKEND_IMAGE y FRONTEND_IMAGE con los valores :local anteriores como defaults. Preservar etiquetas únicas e IDs SHA-256 antes de construir; no reutilizar las etiquetas de rollback.
- No arrancar imágenes anteriores sobre un esquema incompatible. Con acceso suspendido y servicios de infracciones detenidos, verificar el esquema y obtener autorización independiente de recuperación. El script no suspende el acceso, no revierte datos ni decide compatibilidad.
- Para ejecutar scripts/rollback.sh se requieren ROLLBACK_CONFIRMED=yes, ROLLBACK_SCHEMA_COMPATIBLE=yes, ROLLBACK_BACKEND_IMAGE, ROLLBACK_FRONTEND_IMAGE, ROLLBACK_BACKEND_IMAGE_ID y ROLLBACK_FRONTEND_IMAGE_ID. Verifica las imágenes locales y la configuración efectiva antes de arrancar, usa --no-build --pull never, espera salud y coteja IDs de los contenedores. No publicar secretos del Compose.
- El ensayo CI usa imágenes sintéticas, una red desechable y ningún PostgreSQL. El script no se ejecutará en producción hasta autorización específica. Si falla, mantener acceso suspendido; no forzar restauración de base ni migraciones down.
