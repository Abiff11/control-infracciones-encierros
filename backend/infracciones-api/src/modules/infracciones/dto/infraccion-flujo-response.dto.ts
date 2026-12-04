import type { RetencionVehiculo } from '../../encierros/entities/retencion-vehiculo.entity';
import type { SalidaVehiculo } from '../../encierros/entities/salida-vehiculo.entity';
import type { LiberacionVehiculo } from '../../liberaciones/entities/liberacion-vehiculo.entity';
import type { PagoInfraccion } from '../../pagos/entities/pago-infraccion.entity';
import type { InfraccionMotivo } from '../entities/infraccion-motivo.entity';
import type { InfraccionMovimiento } from '../entities/infraccion-movimiento.entity';
import type { Infraccion } from '../entities/infraccion.entity';
import type {
  toFlujoPublico,
  toInfraccionPublica,
  toMovimientoPublico,
} from '../infracciones-response.mapper';

/** Contrato interno: las entidades no se deben devolver directamente por HTTP. */
export interface InfraccionFlujoResponseDto {
  infraccion: Infraccion;
  motivos: InfraccionMotivo[];
  pagos: PagoInfraccion[];
  liberaciones: LiberacionVehiculo[];
  retenciones: RetencionVehiculo[];
  salidas: SalidaVehiculo[];
  movimientos: InfraccionMovimiento[];
}

/** Los contratos HTTP se derivan de las proyecciones permitidas del mapper. */
export type InfraccionPublicaResponseDto = ReturnType<typeof toInfraccionPublica>;
export type InfraccionFlujoPublicoResponseDto = ReturnType<typeof toFlujoPublico>;
export type MovimientoPublicoResponseDto = ReturnType<typeof toMovimientoPublico>;
