# Matriz de correspondencia — DER 4B.2 y esquema físico H-06

**Corte físico:** 2026-12-03 11:52:19 (UTC−06:00). **Commit:** `aef24a9d59a149b4f76b19e7c0730182eb61903e`. **Fuente:** `schema-h06.json`, SHA-256 `3c777c9d72721dc2be78bfbb518444a6bfb05c1ee4fa6e013890cf3c07f41ef1`.

Esta matriz complementa y actualiza la [matriz histórica 4B.1](https://github.com/Abiff11/control-infracciones-encierros/blob/aef24a9d59a149b4f76b19e7c0730182eb61903e/docs/DER/matriz-correspondencia-der-vigente.md), que permanece accesible en el historial Git. Se preservan sin cambios el PDF y el Excel históricos. El PDF histórico tiene 24 entidades, 116 renglones de atributos visibles y 30 FK rotuladas según 4B.1; el diccionario histórico tiene 118 campos. No se confunden ambos conteos ni se deducen renombrados físicos sin una migración que los pruebe.

## 1. Conciliación cuantitativa

| Indicador | 4B.2 | TypeORM H-06 | PostgreSQL H-06 |
| --- | ---: | ---: | ---: |
| Tablas o entidades | 32 | 32 | 34 |
| Columnas | 218 | 220 | 227 |
| Relaciones FK | 44 | No auditadas exhaustivamente | 44 |
| Migraciones | No inventariadas | 36 archivos | 36 registros |
| Restricciones | No comparable | No auditadas exhaustivamente | 109 |
| Índices | No inventariados exhaustivamente | No auditados exhaustivamente | 175 |

Los 218 campos de 4B.2 se localizaron por nombre de tabla y campo; los tipos son equivalentes al normalizar alias PostgreSQL (`int`/`integer`, `decimal`/`numeric`, `varchar`/`character varying`, `timestamp`/`timestamp without time zone`, `timestamptz`/`timestamp with time zone`, `time`/`time without time zone`). Solo `importacion_infracciones.id_region` cambia de obligatoriedad. Se cotejaron los 44 pares FK de origen/destino y los nombres de las 36 migraciones registradas. La revisión de los 32 archivos de entidades comprueba sus nombres de tablas y 220 columnas mapeadas; no sustituye la comparación exhaustiva de todos los decoradores, restricciones y reglas del ORM.

## 2. Tablas por dominio

| Tabla física | 4B.2 | PostgreSQL | FK salientes | Observación |
| --- | ---: | ---: | ---: | --- |
| `infracciones` | 18 | 18 | 9 | Nombres y tipos de campos anteriores conservados. |
| `infractor` | 7 | 7 | 1 | Nombres y tipos de campos anteriores conservados. |
| `infraccion_motivo` | 3 | 3 | 2 | Nombres y tipos de campos anteriores conservados. |
| `motivo` | 3 | 3 | 0 | Nombres y tipos de campos anteriores conservados. |
| `infraccion_movimiento` | 7 | 7 | 3 | Nombres y tipos de campos anteriores conservados. |
| `tipo_procedimiento` | 9 | 9 | 0 | Nombres y tipos de campos anteriores conservados. |
| `lugar_infraccion` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `operativo` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `estatus_infraccion` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `vehiculo` | 11 | 11 | 3 | Nombres y tipos de campos anteriores conservados. |
| `clase_vehiculo` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `marca_vehiculo` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `linea_vehiculo` | 3 | 3 | 1 | Nombres y tipos de campos anteriores conservados. |
| `servicio` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `region` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `delegacion` | 3 | 4 | 1 | Añade `activo`. |
| `sexo` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `encierro` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `retencion_vehiculo` | 8 | 8 | 2 | Nombres y tipos de campos anteriores conservados. |
| `salida_vehiculo` | 16 | 16 | 3 | Nombres y tipos de campos anteriores conservados. |
| `observacion_expediente` | 14 | 14 | 4 | Nombres y tipos de campos anteriores conservados. |
| `pago_infraccion` | 10 | 10 | 2 | Nombres y tipos de campos anteriores conservados. |
| `liberacion_vehiculo` | 10 | 10 | 4 | Nombres y tipos de campos anteriores conservados. |
| `solventacion_sin_pago` | 5 | 5 | 2 | Cardinalidad R43 corregida por índice único. |
| `concepto_pago` | 3 | 3 | 0 | Nombres y tipos de campos anteriores conservados. |
| `pago_concepto` | 5 | 5 | 2 | Nombres y tipos de campos anteriores conservados. |
| `importacion_infracciones` | 19 | 20 | 3 | Añade `distribucion_territorial`; `id_region` admite NULL. |
| `importacion_infraccion_error` | 9 | 9 | 1 | Nombres y tipos de campos anteriores conservados. |
| `rol` | 2 | 2 | 0 | Nombres y tipos de campos anteriores conservados. |
| `usuarios` | 13 | 13 | 1 | Nombres y tipos de campos anteriores conservados. |
| `auditoria` | 14 | 14 | 0 | Nombres y tipos de campos anteriores conservados. |
| `auth_login_attempts` | 8 | 8 | 0 | Nombres y tipos de campos anteriores conservados. |
| `migrations` | 0 | 3 | 0 | Tabla técnica de TypeORM ya existente, antes no documentada. |
| `regularizacion_territorial_v1` | 0 | 4 | 0 | Tabla técnica creada por migración 35. |
| **Total** | **218** | **227** | **44** | **+9 columnas documentadas** |

## 3. Cambios físicos y cobertura técnica

| Origen | Objeto | Definición / motivo |
| --- | --- | --- |
| 2010000000000 | `delegacion.activo` | boolean NOT NULL DEFAULT true; selección de delegaciones activas sin borrar historia. |
| 2020000000000 | `regularizacion_territorial_v1` | `id integer` PK con CHECK (id = 1); `previo`, `posterior`, `referencias` JSONB NOT NULL; bitácora técnica de regularización. |
| 2030000000000 | `importacion_infracciones.id_region` | integer nullable; FK opcional, admite importación multirregional. |
| 2030000000000 | `importacion_infracciones.distribucion_territorial` | jsonb nullable; resumen territorial, no añade FK física dentro del JSON. |
| TypeORM | `migrations` | `id integer` PK con secuencia; `timestamp bigint`, `name character varying`, ambos NOT NULL; no es creación de H-06. |

## 4. Relaciones y cardinalidad

No se agregan ni eliminan FK respecto a 4B.2. R38 (`region` → `importacion_infracciones`) cambia de `1 / 0..N` a `0..1 / 0..N`. R43 (`infracciones` → `solventacion_sin_pago`) se corrige de `1 / 0..N` a `1 / 0..1`. R18 y R26 conservan `1 / 0..1` respaldado por índices únicos globales. El mínimo de hijos es cero; las reglas de negocio adicionales no se deducen de las FK.

`auditoria.id_usuario` y `auth_login_attempts.id_usuario` carecen de FK física. Las tablas técnicas no incorporan FK. Los 44 enlaces y sus acciones referenciales están en el modelo JSON y en el índice de relaciones del DER.

## 5. Restricciones, índices y límites

Las 109 restricciones físicas se desglosan en 34 PK, 44 FK, 21 UNIQUE y 10 CHECK. Existen seis índices únicos independientes de restricciones PK/UNIQUE, identificados por comparación de nombre y tabla con el catálogo de restricciones:

- `liberacion_vehiculo.uq_liberacion_vehiculo_folio_liberacion`.
- `observacion_expediente.uq_observacion_salida_campo`.
- `pago_infraccion.uq_pago_infraccion_folio_linea_captura`.
- `retencion_vehiculo.uq_retencion_vehiculo_id_infraccion`.
- `salida_vehiculo.uq_salida_folio_liberacion_presentado`.
- `salida_vehiculo.uq_salida_vehiculo_id_retencion_vehiculo`.

La unicidad de `solventacion_sin_pago.id_infraccion` está respaldada por una restricción UNIQUE con índice asociado, no se cuenta de nuevo como índice único independiente.

Se detectaron 17 pares de índices con definición visible equivalente (5 en `infracciones`, 5 en `infractor`, 6 en `vehiculo`, 1 en `infraccion_motivo`). Son candidatos a revisión, no una autorización para eliminarlos: faltan análisis de dependencias, uso, tamaño y rendimiento. No se alteró el esquema.

La extracción contiene 33 secuencias, sin vistas ni triggers propios. No certifica propiedad `OWNED BY`, permisos ni comportamiento de aplicación más allá de los metadatos registrados. No incluye filas de datos operativos.

## 6. Validación e integración

La versión M-09.2 aprobada se entrega en PDF, Drawio y JSON sin modificar bytes; esta matriz y el README documentan la transición. El diccionario H-06 y la memoria técnica se integran en bloques posteriores de M-09.5. La revisión del PR y sus checks sigue pendiente; no se autoriza merge ni despliegue con este documento.
