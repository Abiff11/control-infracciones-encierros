# H06.5 — respaldo y restauración aislada

No es un despliegue. No usar scripts/deploy-with-migrations.sh ni scripts/migrate.sh
para esta etapa. No detener servicios, acceder a la base productiva ni generar un
nuevo respaldo sin autorización independiente. No subir datos reales, dumps, logs
de restauración ni manifiestos reales a GitHub o a servicios externos.

## Insumos

- SHA candidato y controles CI aprobados.
- Respaldo lógico **custom** de la base específica de infracciones (pg_dump -Fc),
  obtenido de una fuente institucional autorizada; SHA-256 registrado al generarlo.
- Para certificar igualdad con el origen, manifiesto de tablas públicas y secuencias
  del mismo estado consistente del respaldo. Si no existe, la restauración solo
  acredita legibilidad: no fabricar una línea base ni comparar contra una base viva
  que cambió desde el respaldo.
- PostgreSQL 16 local disponible, con suficiente almacenamiento para restaurar.
  Verificar versión original, extensiones y compatibilidad del archivo antes de usar.
- Directorio protegido fuera de cualquier checkout. Los logs pueden contener datos.

## Ejecución de ensayo (host de pruebas, no pveserver productivo)

El script crea un contenedor nuevo sin red (network none), sin puertos, sin
montajes del host y con contraseña efímera. Nunca recibe un contenedor destino.
No utiliza env de producción. No se aplica ninguna migración ni seed.

    H06_RESTORE_CONFIRMED=yes H06_KEEP_RESTORE=yes bash scripts/h06-restore-check.sh \
      /ruta/protegida/infracciones.dump SHA256_ORIGINAL \
      /ruta/protegida/evidencia-h06 \
      /ruta/protegida/origen.manifest

El cuarto argumento es opcional: sin él el marcador es H06_RESTORE_READABLE_ONLY.
Con coincidencia exacta se emite H06_RESTORE_MATCH_PASS. Ante error o si no se
solicita conservar la copia, se retira solo el contenedor creado por el script.
Si se conserva, registrar su ID y mantenerlo aislado hasta H06.6.

Las huellas se obtienen mediante una transacción REPEATABLE READ READ ONLY:

    H06_FINGERPRINT_CONFIRMED=yes bash scripts/h06-db-fingerprint.sh \
      CONTENEDOR_AUTORIZADO BASE USUARIO > /ruta/protegida/origen.manifest

Este comando de lectura no autoriza por sí mismo acceder a producción. Las huellas
de origen y el dump deben proceder de un estado sin escritores o de una copia
estable consistente. Las secuencias no obedecen al snapshot MVCC; no usar esta
comparación para afirmar igualdad con un origen sujeto a escrituras concurrentes.
El manifiesto compara conteos, SHA-256 de todas las filas, columnas, restricciones,
índices y estado de secuencias públicas. No incluye filas legibles. No certifica
roles, propietarios, ACL, objetos fuera del esquema public, archivos externos,
ni toda la configuración de instancia: revisar estos puntos por separado.
La restauración omite propietarios y ACL intencionalmente en la copia.

## Puertas de aceptación

1. Verificar SHA-256 contra el valor registrado en origen.
2. Confirmar restauración sin errores, conteos y huellas esperados.
3. Revisar inventario de migraciones y catálogo real antes de cualquier cambio.
4. Autorizar por separado H06.6: migrar únicamente una copia restaurada e
   independiente. Comparar todas las tablas operativas, columnas legadas de
   importaciones, IDs y relaciones territoriales; admitir solo cambios previstos.
5. Una prueba sintética en CI demuestra el procedimiento, no la preservación
   efectiva de una copia real. No fusionar ni desplegar automáticamente.
