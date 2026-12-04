import type { EntityManager } from 'typeorm';

import { sanitizeAuditPayload } from '../../common/redact-sensitive-data';

interface EventoMinimo {
  idUsuario: number;
  accion: string;
  entidad: string;
  entidadId: number | string;
  detalle?: Record<string, number | string | null>;
}

/** Sin copiar expedientes, credenciales ni motivos internos a eventos nuevos. */
export async function auditarEventoMinimo(manager: EntityManager, evento: EventoMinimo): Promise<void> {
  await manager.query(
    `INSERT INTO auditoria (id_usuario, accion, entidad, entidad_id, despues_json)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [evento.idUsuario, evento.accion, evento.entidad, String(evento.entidadId),
      evento.detalle ? JSON.stringify(sanitizeAuditPayload(evento.detalle)) : null],
  );
}

/** Huella de una corrección, sin simular un cambio de estatus ni exponer sus datos. */
export async function registrarHuellaExpediente(
  manager: EntityManager,
  idInfraccion: number,
  idUsuario: number,
  accion: string,
): Promise<void> {
  const filas = await manager.query<Array<{ id: number }>>(
    `WITH reloj AS MATERIALIZED (SELECT clock_timestamp() AS ahora)
     INSERT INTO infraccion_movimiento
       (id_infraccion, id_estatus_infraccion, id_usuario, accion,
        fecha_movimiento, fecha_movimiento_instante, fecha_registro)
     SELECT i.id_infraccion, i.id_estatus_infraccion, $2, $3,
       reloj.ahora AT TIME ZONE 'UTC', reloj.ahora, reloj.ahora
     FROM infracciones i CROSS JOIN reloj WHERE i.id_infraccion = $1
     RETURNING id_infraccion_movimiento AS id`,
    [idInfraccion, idUsuario, accion],
  );
  if (filas.length !== 1) throw new Error('No se pudo registrar la huella del expediente.');
}
