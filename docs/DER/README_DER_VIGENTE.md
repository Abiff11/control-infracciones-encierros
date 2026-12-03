# DER físico vigente — Control de infracciones y encierros (H-06)

**Versión:** H-06 / M-09.2. **Corte:** 3 de diciembre de 2026. Modelo documental aprobado para integración en M-09.5; su publicación en `main` está sujeta a revisión de PR y autorización de merge.

El diagrama representa el esquema físico `public` de PostgreSQL 16.14 de `control_infracciones_db`, extraído el 3 de diciembre de 2026 a las 11:52:19 (UTC−06:00). No modifica código ni base de datos. No incluye filas operativas.

## Archivos y fuentes

| Archivo | Uso |
| --- | --- |
| [DER_INFRACCIONES_VIGENTE.drawio](./DER_INFRACCIONES_VIGENTE.drawio) | Fuente gráfica vectorial editable en diagrams.net. |
| [DER_INFRACCIONES_VIGENTE.pdf](./DER_INFRACCIONES_VIGENTE.pdf) | Consulta digital: nueve páginas horizontales amplias. |
| [der-vigente.schema.json](./der-vigente.schema.json) | Instantánea física, dominios y relaciones; fuente estructurada común. |
| [matriz-correspondencia-der-vigente.md](./matriz-correspondencia-der-vigente.md) | Conciliación 4B.2 → H-06. |
| [INFRACCIONES.pdf](./INFRACCIONES.pdf) | DER histórico original, sin modificación. |

- Commit productivo de referencia: `aef24a9d59a149b4f76b19e7c0730182eb61903e`.
- SHA-256 del archivo original `schema-h06.json`: `3c777c9d72721dc2be78bfbb518444a6bfb05c1ee4fa6e013890cf3c07f41ef1`. El objeto `physical_schema` del nuevo JSON coincide íntegramente con los metadatos originales; el hash corresponde al archivo original, no a su representación reserializada.
- [Entidades TypeORM y migraciones](https://github.com/Abiff11/control-infracciones-encierros/tree/aef24a9d59a149b4f76b19e7c0730182eb61903e/backend/infracciones-api/src): referencia del código certificado.
- [DER 4B.2 anterior](https://github.com/Abiff11/control-infracciones-encierros/blob/aef24a9d59a149b4f76b19e7c0730182eb61903e/docs/DER/DER_INFRACCIONES_VIGENTE.pdf), [modelo JSON anterior](https://github.com/Abiff11/control-infracciones-encierros/blob/aef24a9d59a149b4f76b19e7c0730182eb61903e/docs/DER/der-vigente.schema.json) y [matriz 4B.1](https://github.com/Abiff11/control-infracciones-encierros/blob/aef24a9d59a149b4f76b19e7c0730182eb61903e/docs/DER/matriz-correspondencia-der-vigente.md): conservados en el historial de Git.
- [Diccionario histórico](../diccionario-datos/diccionario_datos_der_infracciones.xlsx): permanece intacto. La versión vigente H-06 del [diccionario Excel](../diccionario-datos/diccionario_datos_infracciones_vigente.xlsx) se integra en M-09.5.B; hasta ese bloque, el archivo de esa ruta sigue siendo la versión anterior. La fuente de verdad del presente DER es PostgreSQL, no ese Excel anterior.

## Cobertura y navegación

34 tablas físicas (32 entidades de aplicación y dos tablas técnicas), 227 columnas, 44 claves foráneas, 109 restricciones (34 PK, 44 FK, 21 UNIQUE y 10 CHECK), 175 índices, 33 secuencias y 36 migraciones registradas. No hay vistas ni triggers propios en la extracción. Todas las restricciones e índices están marcados como validados y válidos, respectivamente.

| Página | Dominio | Tablas | Columnas | FK salientes |
| --- | --- | ---: | ---: | ---: |
| 1 | Mapa general | — | — | — |
| 2 | Registro y seguimiento | 9 | 53 | 15 |
| 3 | Vehículos y catálogos | 8 | 28 | 5 |
| 4 | Encierros y salidas | 4 | 40 | 9 |
| 5 | Pagos y liberaciones | 5 | 33 | 10 |
| 6 | Importaciones | 2 | 29 | 4 |
| 7 | Usuarios y auditoría | 4 | 37 | 1 |
| 8 | Control técnico y migraciones | 2 | 7 | 0 |
| 9 | Índice de relaciones | — | — | — |
| | **Total** | **34** | **227** | **44** |

Cada tabla se detalla una sola vez en su dominio; las referencias externas no aumentan el inventario. Se conservan los identificadores R01–R44. Los tipos y la nulabilidad proceden del catálogo PostgreSQL. Las cardinalidades representan restricciones físicas, no la totalidad de las reglas de negocio. Los índices únicos globales sobre una FK pueden limitar la cardinalidad de hijos aunque no exista una restricción `UNIQUE` con ese nombre. Las columnas `auditoria.id_usuario` y `auth_login_attempts.id_usuario` no tienen FK física; no se dibujan enlaces adicionales.

## Compatibilidad y revisión

El JSON H-06 cambia el formato 4B.2: las tablas, columnas, índices, restricciones, secuencias, migraciones y FK están dentro de `physical_schema`; `groups` y `relations` son colecciones de presentación. Los identificadores de relación son cadenas `R01`–`R44`, y `child_fields` / `parent_fields` son listas. No se garantiza compatibilidad con lectores antiguos. La búsqueda por nombre del JSON en GitHub al corte de integración solo devolvió el README; no demuestra ausencia de consumidores externos o referencias indirectas.

Los tres archivos aprobados en M-09.2 se integran sin alterar sus bytes. Se verificó la estructura XML, las nueve páginas del PDF, la igualdad del objeto `physical_schema` con la extracción y los totales. El estado interno de candidato del JSON se conserva como parte del artefacto aprobado. La apertura interactiva en diagrams.net quedó pendiente de revisión humana; no se afirma haberla ejecutado. No se certifica una equivalencia exhaustiva de todos los decoradores TypeORM, ni reglas no capturadas por la extracción.

No ejecutar migraciones, despliegues ni modificaciones productivas por esta actualización documental.
