import type { RetencionVehiculo } from '../encierros/entities/retencion-vehiculo.entity';
import type { SalidaVehiculo } from '../encierros/entities/salida-vehiculo.entity';
import type { LiberacionVehiculo } from '../liberaciones/entities/liberacion-vehiculo.entity';
import type { PagoInfraccion } from '../pagos/entities/pago-infraccion.entity';
import type { SolventacionSinPago } from '../pagos/entities/solventacion-sin-pago.entity';
import type { UsuarioPublicoDto } from '../usuarios/dto/usuario-publico.dto';
import { toUsuarioPublico } from '../usuarios/usuario-publico.mapper';
import type { InfraccionFlujoResponseDto } from './dto/infraccion-flujo-response.dto';
import type { InfraccionMovimiento } from './entities/infraccion-movimiento.entity';
import type { Infraccion } from './entities/infraccion.entity';

/** No convierte relaciones no cargadas en objetos ni cambia los nulos reales. */
function relation<T, R>(
  value: T | null | undefined,
  project: (value: T) => R,
): R | null | undefined {
  if (value === null) return null;
  if (value === undefined) return undefined;
  return project(value);
}

function fecha(value: Date | null | undefined): string | null | undefined {
  return value == null ? value : value.toISOString();
}

/** Lista explicita de campos, sin propagar entidades ni propiedades desconocidas. */
export function toInfraccionPublica(infraccion: Infraccion) {
  return {
    idInfraccion: infraccion.idInfraccion,
    folioInfraccion: infraccion.folioInfraccion,
    fechaInfraccion: infraccion.fechaInfraccion,
    horaInfraccion: infraccion.horaInfraccion,
    observaciones: infraccion.observaciones,
    clavePolicia: infraccion.clavePolicia,
    numParteInformativo: infraccion.numParteInformativo,
    tipoDocumentoReferencia: infraccion.tipoDocumentoReferencia,
    folioDocumentoReferencia: infraccion.folioDocumentoReferencia,
    usuarioCaptura: relation(infraccion.usuarioCaptura, toUsuarioPublico),
    infractor: relation(infraccion.infractor, (value) => ({
      idInfractor: value.idInfractor,
      nombre: value.nombre,
      apellidoPaterno: value.apellidoPaterno,
      apellidoMaterno: value.apellidoMaterno,
      licencia: value.licencia,
      curp: value.curp,
      sexo: relation(value.sexo, (sexo) => ({
        idSexo: sexo.idSexo,
        nombreSexo: sexo.nombreSexo,
      })),
    })),
    delegacion: relation(infraccion.delegacion, (value) => ({
      idDelegacion: value.idDelegacion,
      nombreDelegacion: value.nombreDelegacion,
      activo: value.activo,
      region: relation(value.region, (region) => ({
        idRegion: region.idRegion,
        nombreRegion: region.nombreRegion,
      })),
    })),
    vehiculo: relation(infraccion.vehiculo, (value) => ({
      idVehiculo: value.idVehiculo,
      anioModelo: value.anioModelo,
      sitioServicioPublico: value.sitioServicioPublico,
      color: value.color,
      placas: value.placas,
      estadoPlacas: value.estadoPlacas,
      serie: value.serie,
      motor: value.motor,
      claseVehiculo: relation(value.claseVehiculo, (clase) => ({
        idClaseVehiculo: clase.idClaseVehiculo,
        nombreClaseVehiculo: clase.nombreClaseVehiculo,
      })),
      lineaVehiculo: relation(value.lineaVehiculo, (linea) => ({
        idLineaVehiculo: linea.idLineaVehiculo,
        nombreLineaVehiculo: linea.nombreLineaVehiculo,
        marcaVehiculo: relation(linea.marcaVehiculo, (marca) => ({
          idMarcaVehiculo: marca.idMarcaVehiculo,
          nombreMarcaVehiculo: marca.nombreMarcaVehiculo,
        })),
      })),
      servicio: relation(value.servicio, (servicio) => ({
        idServicio: servicio.idServicio,
        nombreServicio: servicio.nombreServicio,
      })),
    })),
    lugarInfraccion: relation(infraccion.lugarInfraccion, (lugar) => ({
      idLugarInfraccion: lugar.idLugarInfraccion,
      nombreLugarInfraccion: lugar.nombreLugarInfraccion,
    })),
    tipoProcedimiento: relation(infraccion.tipoProcedimiento, (tipo) => ({
      idTipoProcedimiento: tipo.idTipoProcedimiento,
      claveTipoProcedimiento: tipo.claveTipoProcedimiento,
      nombreTipoProcedimiento: tipo.nombreTipoProcedimiento,
      esTipoExpediente: tipo.esTipoExpediente,
      requiereFolioInfraccion: tipo.requiereFolioInfraccion,
      requiereNumParteInformativo: tipo.requiereNumParteInformativo,
      requiereMotivos: tipo.requiereMotivos,
      permiteRetencion: tipo.permiteRetencion,
      activo: tipo.activo,
    })),
    operativo: relation(infraccion.operativo, (operativo) => ({
      idOperativo: operativo.idOperativo,
      nombreOperativo: operativo.nombreOperativo,
    })),
    encierro: relation(infraccion.encierro, (encierro) => ({
      idEncierro: encierro.idEncierro,
      nombreEncierro: encierro.nombreEncierro,
    })),
    estatusInfraccion: relation(infraccion.estatusInfraccion, (estatus) => ({
      idEstatusInfraccion: estatus.idEstatusInfraccion,
      nombreEstatus: estatus.nombreEstatus,
    })),
  };
}

export function toPagoPublico(pago: PagoInfraccion) {
  return {
    idPagoInfraccion: pago.idPagoInfraccion,
    infraccion: relation(pago.infraccion, toInfraccionPublica),
    usuarioRegistraPago: relation(pago.usuarioRegistraPago, toUsuarioPublico),
    folioLineaCaptura: pago.folioLineaCaptura,
    monto: pago.monto,
    montoInfraccion: pago.montoInfraccion,
    diasPisoCobrados: pago.diasPisoCobrados,
    montoDiasPiso: pago.montoDiasPiso,
    fechaPago: fecha(pago.fechaPago),
    observaciones: pago.observaciones,
    // El flujo actual no carga conceptos. Si se cargan, no se devuelve su
    // referencia inversa a pagos completos, que podria formar un ciclo.
    conceptos: pago.conceptos?.map((concepto) => ({
      idPagoConcepto: concepto.idPagoConcepto,
      monto: concepto.monto,
      orden: concepto.orden,
      conceptoPago: relation(concepto.conceptoPago, (catalogo) => ({
        idConceptoPago: catalogo.idConceptoPago,
        claveConcepto: catalogo.claveConcepto,
        activo: catalogo.activo,
      })),
    })),
  };
}

export function toSolventacionPublica(solventacion: SolventacionSinPago) {
  return {
    idSolventacionSinPago: solventacion.idSolventacionSinPago,
    infraccion: relation(solventacion.infraccion, toInfraccionPublica),
    usuarioRegistra: relation(solventacion.usuarioRegistra, toUsuarioPublico),
    motivo: solventacion.motivo,
    fechaSolventacion: fecha(solventacion.fechaSolventacion),
  };
}

export function toLiberacionPublica(liberacion: LiberacionVehiculo) {
  return {
    idLiberacionVehiculo: liberacion.idLiberacionVehiculo,
    infraccion: relation(liberacion.infraccion, toInfraccionPublica),
    pagoInfraccion: relation(liberacion.pagoInfraccion, toPagoPublico),
    solventacionSinPago: relation(
      liberacion.solventacionSinPago,
      toSolventacionPublica,
    ),
    usuarioLibera: relation(liberacion.usuarioLibera, toUsuarioPublico),
    folioLiberacion: liberacion.folioLiberacion,
    fechaLiberacion: fecha(liberacion.fechaLiberacion),
    liberadoPor: liberacion.liberadoPor,
    nombreRecibeLiberacion: liberacion.nombreRecibeLiberacion,
    observacion: liberacion.observacion,
  };
}

export function toRetencionPublica(retencion: RetencionVehiculo) {
  return {
    idRetencionVehiculo: retencion.idRetencionVehiculo,
    infraccion: relation(retencion.infraccion, toInfraccionPublica),
    encierro: relation(retencion.encierro, (encierro) => ({
      idEncierro: encierro.idEncierro,
      nombreEncierro: encierro.nombreEncierro,
    })),
    fechaIngreso: fecha(retencion.fechaIngreso),
    recibidoPor: retencion.recibidoPor,
    folioResguardo: retencion.folioResguardo,
    observacionesIngreso: retencion.observacionesIngreso,
    estadoIngreso: retencion.estadoIngreso,
  };
}

export function toSalidaPublica(
  salida: SalidaVehiculo,
  actor?: UsuarioPublicoDto,
) {
  return {
    idSalidaVehiculo: salida.idSalidaVehiculo,
    retencionVehiculo: relation(salida.retencionVehiculo, toRetencionPublica),
    liberacionVehiculo: relation(salida.liberacionVehiculo, toLiberacionPublica),
    usuarioValidaSalida: relation(actor ?? salida.usuarioValidaSalida, toUsuarioPublico),
    fechaSalida: fecha(salida.fechaSalida),
    validadoPor: salida.validadoPor,
    personaRecibeVehiculo: salida.personaRecibeVehiculo,
    observacionesSalida: salida.observacionesSalida,
    estadoSalida: salida.estadoSalida,
    modalidadSalida: salida.modalidadSalida,
    folioLiberacionPresentado: salida.folioLiberacionPresentado,
    placasCotejadas: salida.placasCotejadas,
    datosVehiculoCotejados: relation(salida.datosVehiculoCotejados, (datos) => ({
      placas: datos.placas,
      estadoPlacas: datos.estadoPlacas,
      marca: datos.marca,
      linea: datos.linea,
      clase: datos.clase,
      anioModelo: datos.anioModelo,
      color: datos.color,
      serie: datos.serie,
      motor: datos.motor,
    })),
    nombrePropietarioDeclarado: salida.nombrePropietarioDeclarado,
    autorizacionDocumentalVerificada: salida.autorizacionDocumentalVerificada,
    referenciaDocumentoLiberacion: salida.referenciaDocumentoLiberacion,
  };
}

export function toMovimientoPublico(
  movimiento: InfraccionMovimiento,
  actor?: UsuarioPublicoDto,
) {
  return {
    idInfraccionMovimiento: movimiento.idInfraccionMovimiento,
    infraccion: relation(movimiento.infraccion, toInfraccionPublica),
    estatusInfraccion: relation(movimiento.estatusInfraccion, (estatus) => ({
      idEstatusInfraccion: estatus.idEstatusInfraccion,
      nombreEstatus: estatus.nombreEstatus,
    })),
    // En una escritura el servicio devuelve una referencia de usuario por ID.
    usuario: relation(actor ?? movimiento.usuario, toUsuarioPublico),
    accion: movimiento.accion,
    observaciones: movimiento.observaciones,
    // El instante con zona horaria tiene prioridad; los historicos conservan su fecha.
    fechaMovimiento: fecha(
      movimiento.fechaMovimientoInstante ?? movimiento.fechaMovimiento,
    ),
    fechaMovimientoInstante: fecha(movimiento.fechaMovimientoInstante) ?? null,
    fechaRegistro: fecha(movimiento.fechaRegistro) ?? null,
  };
}

export function toFlujoPublico(flujo: InfraccionFlujoResponseDto) {
  return {
    infraccion: toInfraccionPublica(flujo.infraccion),
    motivos: flujo.motivos.map((item) => ({
      idInfraccionMotivo: item.idInfraccionMotivo,
      infraccion: relation(item.infraccion, toInfraccionPublica),
      motivo: relation(item.motivo, (motivo) => ({
        idMotivo: motivo.idMotivo,
        nombreMotivo: motivo.nombreMotivo,
        descripcionMotivo: motivo.descripcionMotivo,
      })),
    })),
    pagos: flujo.pagos.map(toPagoPublico),
    liberaciones: flujo.liberaciones.map(toLiberacionPublica),
    retenciones: flujo.retenciones.map(toRetencionPublica),
    salidas: flujo.salidas.map((salida) => toSalidaPublica(salida)),
    movimientos: flujo.movimientos.map((movimiento) =>
      toMovimientoPublico(movimiento),
    ),
  };
}
