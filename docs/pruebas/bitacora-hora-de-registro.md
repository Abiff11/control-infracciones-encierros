# Fecha y hora de cada movimiento

El detalle distingue dos datos que antes podían confundirse:
- **Registro:** hora en que PostgreSQL guardó el movimiento del usuario. Pago, liberación y salida generan cada uno su propio movimiento y no heredan una hora de los pasos anteriores. La auditoría general registra cada entrada con el reloj de PostgreSQL en su propia escritura.
- **Fecha de la operación:** momento operativo informado para el pago, liberación o salida. Puede ser anterior y no cambia el momento de registro.

El API entrega instantes con zona horaria y la vista usa hora de Oaxaca, en formato de 24 horas con segundos. La línea de tiempo usa el registro cuando se conoce y, para los movimientos antiguos, el orden aproximado disponible por fecha de operación. No se presume que la fecha operativa antigua sea la hora del registro.

## Preproducción

Aplicar primero la migración aditiva `2040000000000-AddMovementAuditInstants` tras el respaldo. No reescribe valores históricos de movimientos ni de auditoría. La reversión de esquema se protege si ya hay instantes nuevos: al volver a una versión anterior de la aplicación se conservan las columnas. No se modifican permisos ni reglas para registrar pagos, liberar o entregar vehículos. Verificar que el reloj de PostgreSQL esté sincronizado en el entorno de destino.

La prueba de esquema comprueba registros antiguos y la interpretación con otra zona horaria de sesión; el recorrido HTTP guarda pago, liberación y salida en una base desechable y verifica usuario, instantes independientes y respuesta del expediente.

## Cobertura ampliada

| Acción | Movimientos del expediente | Auditoría de usuarios |
| --- | --- | --- |
| Captura individual e importación por expediente | Sí | Sí, identifica el lote sin copiar datos del expediente |
| Ingreso a encierro | Sí | Sí; se registra el usuario autenticado, distinto de «Recibido por» |
| Pago, solventación sin pago, liberación y salida ordinaria o anticipada | Sí | Sí |
| Movimiento manual autorizado | Sí | Sí |
| Corrección o rechazo de observaciones, edición administrativa y retiro de una operación | Sí, sin mostrar motivos restringidos | Sí |
| Eliminación administrativa del expediente completo | No queda expediente para mostrar | Sí, incluso después de la eliminación |
| Altas, ediciones y desactivaciones de usuarios; altas y ediciones en catálogos editables | No aplica | Sí, con el usuario que hizo el cambio |
| Consultas y acciones sin escritura | No | No se duplican como eventos operativos. Los eventos de seguridad conservan su manejo independiente. |

Las operaciones listas arriba que generan movimiento y auditoría los guardan en la misma transacción de negocio, de modo que no se confirme un cambio si no se puede dejar su huella. La importación mantiene su modelo existente de resultados parciales: la captura de cada expediente y su rastro se guardan juntos; el resumen de lote sigue siendo separado. La auditoría general conserva su control de acceso y el filtro por usuario. No se agregan datos sensibles al historial de expediente ni se altera la regla de catálogos territoriales oficiales.
