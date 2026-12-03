# H-06 — Resumen técnico de cierre documental

**Corte:** 3 de diciembre de 2026.
**Alcance:** versión pública derivada de la memoria técnica integral M-09.4, aprobada por el responsable.
**Dictamen funcional:** APROBADO CON OBSERVACIONES.
**Estado documental:** integración M-09.5; el cierre de GitHub se confirma tras el PR y sus checks.

## Cambios y trazabilidad

- [PR #103](https://github.com/Abiff11/control-infracciones-encierros/pull/103): preservación histórica, regularización territorial e importaciones multirregionales. Merge `3bb3238d31e4bba10551a40af57bc50665352489`.
- [PR #104](https://github.com/Abiff11/control-infracciones-encierros/pull/104): permisos de los recursos estáticos del frontend. Merge y referencia productiva `aef24a9d59a149b4f76b19e7c0730182eb61903e`.
- El procedimiento incluyó respaldo cifrado, restauración aislada, migraciones, conciliación histórica, validación funcional y limpieza selectiva. Los resultados de infraestructura corresponden a la certificación histórica de M-09.0.D, no a una nueva inspección.

## Aceptación funcional

| Clasificación | Casos |
|---|---:|
| PASS | 122 |
| FAIL | 0 |
| Observación | 3 |
| Bloqueada | 13 |
| No aplica | 7 |
| Total | 145 |

Cobertura ejecutada: 125/145 (86.21 %). Tasa PASS/FAIL: 122/122 (100 %). Los bloqueos y observaciones no equivalen a pruebas aprobadas. La aceptación no certifica cobertura absoluta ni rendimiento integral.

## Modelo físico certificado

34 tablas, 227 columnas, 44 FK, 109 restricciones (34 PK, 44 FK, 21 UNIQUE, 10 CHECK), 175 índices, 33 secuencias y 36 migraciones. Se conservaron las relaciones históricas y se documentó la nulabilidad de región en importaciones, la actividad de delegaciones y las tablas técnicas. No se incluyeron registros operativos en la extracción del esquema.

- [DER PDF](../DER/DER_INFRACCIONES_VIGENTE.pdf), [Drawio editable](../DER/DER_INFRACCIONES_VIGENTE.drawio), [JSON](../DER/der-vigente.schema.json).
- [Metodología DER](../DER/README_DER_VIGENTE.md) y [matriz de correspondencia](../DER/matriz-correspondencia-der-vigente.md).
- [Diccionario vigente Excel](../diccionario-datos/diccionario_datos_infracciones_vigente.xlsx).
- Los documentos históricos permanecen sin modificación.

## Seguimiento y custodia

Persisten verificaciones complementarias de QA, ajustes de usabilidad, revisión de rendimiento e índices candidatos a optimización, y mejoras al proceso de mantenimiento. No se autorizan cambios funcionales o de infraestructura mediante este cierre documental.

La memoria M-09.4 integral, sus evidencias operativas, rutas de custodia, detalles de recuperación y resultados desglosados se conservan bajo control interno y no se publican en este repositorio público. Este resumen no sustituye el expediente técnico integral ni implica una nueva certificación de producción. El PR documental no requiere desplegar, migrar o reiniciar servicios.
