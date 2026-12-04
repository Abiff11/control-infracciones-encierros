import { PagoConcepto } from '../pagos/entities/pago-concepto.entity';
import { RetencionVehiculo } from '../encierros/entities/retencion-vehiculo.entity';
import { SalidaVehiculo } from '../encierros/entities/salida-vehiculo.entity';
import { LiberacionVehiculo } from '../liberaciones/entities/liberacion-vehiculo.entity';
import { PagoInfraccion } from '../pagos/entities/pago-infraccion.entity';
import { SolventacionSinPago } from '../pagos/entities/solventacion-sin-pago.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { InfraccionMotivo } from './entities/infraccion-motivo.entity';
import { InfraccionMovimiento } from './entities/infraccion-movimiento.entity';
import { Infraccion } from './entities/infraccion.entity';
import {
  toFlujoPublico,
  toInfraccionPublica,
  toMovimientoPublico,
  toPagoPublico,
  toLiberacionPublica,
  toRetencionPublica,
  toSalidaPublica,
  toSolventacionPublica,
} from './infracciones-response.mapper';
import { redactOperationalSensitiveDataForConsulta } from './infracciones.visibility';

const instante = new Date('2026-12-04T15:30:45.000Z');
const identidad = { idUsuario: 7, nombreUsuario: 'Usuario QA' };

function buildUsuario() {
  return Object.assign(new Usuario(), {
    ...identidad,
    email: 'qa@example.test',
    activo: true,
    passwordHash: 'sintetico',
    refreshTokenHash: 'sintetico',
    authSessionVersion: 2,
    refreshTokenExpiresAt: instante,
    failedLoginAttempts: 0,
    lockedUntil: null,
    passwordChangedAt: instante,
    lastLoginAt: instante,
    rol: { idRol: 1, nombreRol: 'ADMIN' },
    password_hash: 'sintetico',
    futuro: { secreto: 'sintetico' },
  });
}

function buildFlujo() {
  const usuario = buildUsuario();
  const infraccion = Object.assign(new Infraccion(), {
    idInfraccion: 10,
    folioInfraccion: 'QA-10',
    fechaInfraccion: '2026-12-04',
    horaInfraccion: '09:30:00',
    usuarioCaptura: usuario,
    encierro: null,
    operativo: null,
    vehiculo: { idVehiculo: 8, placas: 'ABC1234', serie: 'QA-SERIE' },
    infractor: { idInfractor: 9, nombre: 'QA', licencia: 'QA-LICENCIA' },
  });
  const pago = Object.assign(new PagoInfraccion(), {
    idPagoInfraccion: 20,
    infraccion,
    usuarioRegistraPago: usuario,
    folioLineaCaptura: 'QA-LINEA',
    monto: '100.00',
    fechaPago: instante,
  });
  const solventacion = Object.assign(new SolventacionSinPago(), {
    idSolventacionSinPago: 30,
    infraccion,
    usuarioRegistra: usuario,
    fechaSolventacion: instante,
  });
  const liberacion: LiberacionVehiculo = Object.assign(new LiberacionVehiculo(), {
    idLiberacionVehiculo: 40,
    infraccion,
    pagoInfraccion: pago,
    solventacionSinPago: solventacion,
    usuarioLibera: usuario,
    fechaLiberacion: instante,
  });
  const retencion = Object.assign(new RetencionVehiculo(), {
    idRetencionVehiculo: 50,
    infraccion,
    fechaIngreso: instante,
  });
  const salida = Object.assign(new SalidaVehiculo(), {
    idSalidaVehiculo: 60,
    retencionVehiculo: retencion,
    liberacionVehiculo: liberacion,
    usuarioValidaSalida: usuario,
    fechaSalida: instante,
    modalidadSalida: 'ANTICIPADA',
    datosVehiculoCotejados: { placas: 'ABC1234', serie: 'QA-SERIE' },
  });
  const movimiento = Object.assign(new InfraccionMovimiento(), {
    idInfraccionMovimiento: 70,
    infraccion,
    usuario,
    accion: 'INFRACCION_CAPTURADA',
    fechaMovimiento: instante,
    observaciones: null,
  });
  const motivo = Object.assign(new InfraccionMotivo(), {
    idInfraccionMotivo: 80,
    infraccion,
    motivo: { idMotivo: 1, nombreMotivo: 'QA', descripcionMotivo: 'QA' },
  });
  return {
    infraccion,
    motivos: [motivo],
    pagos: [pago],
    liberaciones: [liberacion],
    retenciones: [retencion],
    salidas: [salida],
    movimientos: [movimiento],
  };
}

describe('Proyecciones HTTP de infracciones', () => {
  it('devuelve la identidad autorizada sin exponer la entidad completa', () => {
    const { infraccion } = buildFlujo();
    const result = toInfraccionPublica(infraccion);
    expect(result.usuarioCaptura).toStrictEqual(identidad);
    expect(result.folioInfraccion).toBe('QA-10');
    expect(result.encierro).toBeNull();
    expect(result.operativo).toBeNull();
    expect(infraccion.usuarioCaptura.passwordHash).toBe('sintetico');
  });

  it('protege todas las relaciones de usuario del flujo y sus relaciones anidadas', () => {
    const result = toFlujoPublico(buildFlujo());
    expect(result.infraccion.usuarioCaptura).toStrictEqual(identidad);
    expect(result.pagos[0].usuarioRegistraPago).toStrictEqual(identidad);
    expect(result.liberaciones[0].usuarioLibera).toStrictEqual(identidad);
    expect(result.salidas[0].usuarioValidaSalida).toStrictEqual(identidad);
    expect(result.movimientos[0].usuario).toStrictEqual(identidad);
    expect(result.motivos[0].infraccion?.usuarioCaptura).toStrictEqual(identidad);
    expect(result.retenciones[0].infraccion?.usuarioCaptura).toStrictEqual(identidad);
    expect(
      result.salidas[0].liberacionVehiculo?.pagoInfraccion?.usuarioRegistraPago,
    ).toStrictEqual(identidad);
    expect(
      result.liberaciones[0].solventacionSinPago?.usuarioRegistra,
    ).toStrictEqual(identidad);

    const json = JSON.stringify(result);
    for (const campo of [
      'passwordHash', 'refreshTokenHash', 'password_hash',
      'authSessionVersion', 'refreshTokenExpiresAt', 'failedLoginAttempts',
      'lockedUntil', 'passwordChangedAt', 'lastLoginAt', 'email', 'rol',
      'futuro', 'secreto',
    ]) {
      expect(json).not.toContain('"' + campo + '":');
    }
  });

  it('conserva fechas ISO, decimales, datos de salida y relaciones nulas', () => {
    const flujo = buildFlujo();
    flujo.liberaciones[0].pagoInfraccion = null;
    const result = toFlujoPublico(flujo);
    expect(result.pagos[0].fechaPago).toBe(instante.toISOString());
    expect(result.pagos[0].folioLineaCaptura).toBe('QA-LINEA');
    expect(result.pagos[0].monto).toBe('100.00');
    expect(result.liberaciones[0].pagoInfraccion).toBeNull();
    expect(result.retenciones[0].fechaIngreso).toBe(instante.toISOString());
    expect(result.salidas[0].modalidadSalida).toBe('ANTICIPADA');
    expect(result.salidas[0].datosVehiculoCotejados?.placas).toBe('ABC1234');
    expect(result.movimientos[0].fechaMovimiento).toBe(instante.toISOString());
    expect(result.movimientos[0].observaciones).toBeNull();
  });

  it('mantiene referencias parciales y no inventa relaciones no cargadas', () => {
    const movimiento = Object.assign(new InfraccionMovimiento(), {
      idInfraccionMovimiento: 70,
      infraccion: Object.assign(new Infraccion(), { idInfraccion: 10 }),
      usuario: Object.assign(new Usuario(), { idUsuario: 7 }),
      fechaMovimiento: instante,
    });
    const result = toMovimientoPublico(movimiento, identidad);
    expect(result.usuario).toStrictEqual(identidad);
    expect(result.infraccion?.idInfraccion).toBe(10);
    expect(result.infraccion?.usuarioCaptura).toBeUndefined();
    expect(JSON.stringify(result.infraccion)).toBe('{"idInfraccion":10}');
  });

  it('mantiene las restricciones CONSULTA sin perder fechas al serializar', () => {
    const result = redactOperationalSensitiveDataForConsulta(
      toFlujoPublico(buildFlujo()),
    );
    expect(result.infraccion.vehiculo?.placas).toBe('[REDACTED]1234');
    expect(result.infraccion.vehiculo?.serie).toBe('[REDACTED]');
    expect(result.infraccion.infractor?.licencia).toBe('[REDACTED]');
    expect(result.movimientos[0].fechaMovimiento).toBe(instante.toISOString());
    expect(result.movimientos[0].usuario).toStrictEqual(identidad);
  });

  it('conserva colecciones vacias sin modificar la entrada', () => {
    const flujo = buildFlujo();
    const empty = {
      infraccion: flujo.infraccion,
      motivos: [],
      pagos: [],
      liberaciones: [],
      retenciones: [],
      salidas: [],
      movimientos: [],
    };
    Object.freeze(empty);
    Object.freeze(flujo.infraccion.usuarioCaptura);
    const result = toFlujoPublico(empty);
    expect(result.movimientos).toEqual([]);
    expect(result.pagos).toEqual([]);
    expect(result.infraccion).not.toBe(flujo.infraccion);
    expect(flujo.infraccion.usuarioCaptura.passwordHash).toBe('sintetico');
  });
});

describe('Fechas publicas de bitacora', () => {
  const operacion = new Date('2026-12-04T09:30:45-06:00');
  const registro = new Date('2026-12-04T09:31:02.123-06:00');

  it('prioriza el instante real y conserva por separado la fecha de registro', () => {
    const movimiento = buildFlujo().movimientos[0];
    const fechaAnterior = new Date('2026-12-04T09:30:45.000Z');
    movimiento.fechaMovimiento = fechaAnterior;
    movimiento.fechaMovimientoInstante = operacion;
    movimiento.fechaRegistro = registro;
    Object.freeze(movimiento);

    const result = toMovimientoPublico(movimiento);

    expect(result.fechaMovimiento).toBe('2026-12-04T15:30:45.000Z');
    expect(result.fechaMovimientoInstante).toBe('2026-12-04T15:30:45.000Z');
    expect(result.fechaRegistro).toBe('2026-12-04T15:31:02.123Z');
    expect(result.usuario).toStrictEqual(identidad);
    expect(movimiento.fechaMovimiento).toBe(fechaAnterior);
    expect(movimiento.fechaRegistro).toBe(registro);
  });

  it('conserva la fecha historica sin inventar instantes ni registros', () => {
    const movimiento = buildFlujo().movimientos[0];
    movimiento.fechaMovimientoInstante = null;
    movimiento.fechaRegistro = null;

    const result = toMovimientoPublico(movimiento);

    expect(result.fechaMovimiento).toBe(instante.toISOString());
    expect(result.fechaMovimientoInstante).toBeNull();
    expect(result.fechaRegistro).toBeNull();
  });

  it('serializa como nulos los campos temporales no devueltos por el repositorio', () => {
    const movimiento = buildFlujo().movimientos[0];
    const result = toMovimientoPublico(movimiento);

    expect(result.fechaMovimientoInstante).toBeNull();
    expect(result.fechaRegistro).toBeNull();
    expect(JSON.stringify(result)).toContain('"fechaMovimientoInstante":null');
    expect(JSON.stringify(result)).toContain('"fechaRegistro":null');
  });

  it('mantiene las dos fechas independientes cuando solo existe fecha de registro', () => {
    const movimiento = buildFlujo().movimientos[0];
    movimiento.fechaMovimientoInstante = null;
    movimiento.fechaRegistro = registro;

    const result = toMovimientoPublico(movimiento);

    expect(result.fechaMovimiento).toBe(instante.toISOString());
    expect(result.fechaMovimientoInstante).toBeNull();
    expect(result.fechaRegistro).toBe(registro.toISOString());
  });

  it('preserva las fechas en el flujo y en la proyeccion CONSULTA sin ampliar al usuario', () => {
    const flujo = buildFlujo();
    flujo.movimientos[0].fechaMovimientoInstante = operacion;
    flujo.movimientos[0].fechaRegistro = registro;

    const publico = toFlujoPublico(flujo);
    const consulta = redactOperationalSensitiveDataForConsulta(publico);

    for (const result of [publico, consulta]) {
      expect(result.movimientos[0].fechaMovimientoInstante).toBe(
        operacion.toISOString(),
      );
      expect(result.movimientos[0].fechaRegistro).toBe(registro.toISOString());
      expect(result.movimientos[0].usuario).toStrictEqual(identidad);
      expect(JSON.stringify(result.movimientos[0])).not.toContain('passwordHash');
      expect(JSON.stringify(result.movimientos[0])).not.toContain('refreshTokenHash');
    }
  });

  it('preserva fechas y actor autenticado en la respuesta de movimiento manual', () => {
    const movimiento = Object.assign(new InfraccionMovimiento(), {
      idInfraccionMovimiento: 71,
      usuario: Object.assign(new Usuario(), { idUsuario: 7 }),
      fechaMovimiento: operacion,
      fechaMovimientoInstante: operacion,
      fechaRegistro: registro,
    });
    const actor = buildUsuario();
    const result = toMovimientoPublico(movimiento, actor);

    expect(result.usuario).toStrictEqual(identidad);
    expect(result.fechaMovimiento).toBe(operacion.toISOString());
    expect(result.fechaMovimientoInstante).toBe(operacion.toISOString());
    expect(result.fechaRegistro).toBe(registro.toISOString());
    expect(JSON.stringify(result)).not.toContain('passwordHash');
    expect(JSON.stringify(result)).not.toContain('refreshTokenHash');
  });
});

describe('Proyecciones HTTP de pagos y solventaciones', () => {
  it('preserva conceptos, orden y montos sin exponer el usuario ni relaciones inversas', () => {
    const flujo = buildFlujo();
    const pago = flujo.pagos[0];
    const concepto = Object.assign(new PagoConcepto(), {
      idPagoConcepto: 1,
      monto: '100.00',
      orden: 1,
      pagoInfraccion: pago,
      conceptoPago: { idConceptoPago: 2, claveConcepto: 'QA', activo: true },
    });
    pago.conceptos = [concepto];
    const result = toPagoPublico(pago);
    expect(result.usuarioRegistraPago).toStrictEqual(identidad);
    expect(result.infraccion?.usuarioCaptura).toStrictEqual(identidad);
    expect(result.conceptos).toStrictEqual([{
      idPagoConcepto: 1,
      monto: '100.00',
      orden: 1,
      conceptoPago: { idConceptoPago: 2, claveConcepto: 'QA', activo: true },
    }]);
    expect(result.monto).toBe('100.00');
    expect(JSON.stringify(result)).not.toContain('passwordHash');
    expect(JSON.stringify(result)).not.toContain('refreshTokenHash');
  });

  it('protege la solventacion y su infraccion conservando la fecha y el motivo', () => {
    const solventacion = buildFlujo().liberaciones[0].solventacionSinPago;
    if (!solventacion) throw new Error('Fixture sin solventacion');
    solventacion.motivo = 'Motivo QA';
    const result = toSolventacionPublica(solventacion);
    expect(result.usuarioRegistra).toStrictEqual(identidad);
    expect(result.infraccion?.usuarioCaptura).toStrictEqual(identidad);
    expect(result.fechaSolventacion).toBe(instante.toISOString());
    expect(result.motivo).toBe('Motivo QA');
    expect(JSON.stringify(result)).not.toContain('authSessionVersion');
  });
});

describe('Proyecciones HTTP de liberaciones', () => {
  it('protege al responsable, la infraccion y las operaciones vinculadas', () => {
    const liberacion = buildFlujo().liberaciones[0];
    liberacion.folioLiberacion = 'QA-LIB';
    liberacion.nombreRecibeLiberacion = null;
    const result = toLiberacionPublica(liberacion);
    expect(result.usuarioLibera).toStrictEqual(identidad);
    expect(result.infraccion?.usuarioCaptura).toStrictEqual(identidad);
    expect(result.pagoInfraccion?.usuarioRegistraPago).toStrictEqual(identidad);
    expect(result.solventacionSinPago?.usuarioRegistra).toStrictEqual(identidad);
    expect(result.folioLiberacion).toBe('QA-LIB');
    expect(result.fechaLiberacion).toBe(instante.toISOString());
    expect(result.nombreRecibeLiberacion).toBeNull();
    expect(JSON.stringify(result)).not.toContain('authSessionVersion');
  });

  it('conserva los nulos y omite relaciones no cargadas en listados', () => {
    const liberacion = Object.assign(new LiberacionVehiculo(), {
      idLiberacionVehiculo: 40,
      pagoInfraccion: null,
      solventacionSinPago: null,
    });
    const result = toLiberacionPublica(liberacion);
    expect(result.usuarioLibera).toBeUndefined();
    expect(result.pagoInfraccion).toBeNull();
    expect(result.solventacionSinPago).toBeNull();
    expect(JSON.parse(JSON.stringify(result))).toStrictEqual({
      idLiberacionVehiculo: 40,
      pagoInfraccion: null,
      solventacionSinPago: null,
    });
  });
});

describe('Proyecciones HTTP de encierros y salidas', () => {
  it('protege relaciones de una retencion y conserva los datos de ingreso', () => {
    const retencion = buildFlujo().retenciones[0];
    retencion.folioResguardo = 'QA-RESGUARDO';
    retencion.estadoIngreso = null;
    const result = toRetencionPublica(retencion);
    expect(result.infraccion?.usuarioCaptura).toStrictEqual(identidad);
    expect(result.fechaIngreso).toBe(instante.toISOString());
    expect(result.folioResguardo).toBe('QA-RESGUARDO');
    expect(result.estadoIngreso).toBeNull();
    expect(JSON.stringify(result)).not.toContain('passwordHash');
  });

  it('protege la salida y sus relaciones sin modificar los datos de cotejo', () => {
    const salida = buildFlujo().salidas[0];
    const result = toSalidaPublica(salida);
    expect(result.usuarioValidaSalida).toStrictEqual(identidad);
    expect(result.retencionVehiculo?.infraccion?.usuarioCaptura).toStrictEqual(
      identidad,
    );
    expect(result.liberacionVehiculo?.usuarioLibera).toStrictEqual(identidad);
    expect(result.modalidadSalida).toBe('ANTICIPADA');
    expect(result.datosVehiculoCotejados?.serie).toBe('QA-SERIE');
    expect(JSON.stringify(result)).not.toContain('authSessionVersion');
  });

  it('representa al actor autenticado en la respuesta de escritura parcial', () => {
    const salida = Object.assign(new SalidaVehiculo(), {
      idSalidaVehiculo: 60,
      usuarioValidaSalida: Object.assign(new Usuario(), { idUsuario: 7 }),
      liberacionVehiculo: null,
      fechaSalida: instante,
    });
    const result = toSalidaPublica(salida, identidad);
    expect(result.usuarioValidaSalida).toStrictEqual(identidad);
    expect(result.liberacionVehiculo).toBeNull();
    expect(result.retencionVehiculo).toBeUndefined();
    expect(result.fechaSalida).toBe(instante.toISOString());
  });
});
