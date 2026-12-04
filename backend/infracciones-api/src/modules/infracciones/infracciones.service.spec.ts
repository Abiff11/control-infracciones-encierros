import { BadRequestException } from '@nestjs/common';

import { Delegacion } from '../catalogos/entities/delegacion.entity';
import { Operativo } from '../catalogos/entities/operativo.entity';
import { TipoProcedimiento } from '../catalogos/entities/tipo-procedimiento.entity';
import { Encierro } from '../encierros/entities/encierro.entity';
import { Infractor } from '../infractores/entities/infractor.entity';
import { LugarInfraccion } from '../catalogos/entities/lugar-infraccion.entity';
import { Vehiculo } from '../vehiculos/entities/vehiculo.entity';
import { CreateInfraccionCompletaDto } from './dto/create-infraccion-completa.dto';
import { InfraccionMotivo } from './entities/infraccion-motivo.entity';
import { InfraccionMovimiento } from './entities/infraccion-movimiento.entity';
import { Infraccion } from './entities/infraccion.entity';
import { InfraccionesService } from './infracciones.service';

type RepositoryMock = {
  create: jest.Mock;
  find: jest.Mock;
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  save: jest.Mock;
};

type CreateInfraccionCompletaOverrides = {
  [K in keyof CreateInfraccionCompletaDto]?: Partial<CreateInfraccionCompletaDto[K]>;
};

interface ServiceContext {
  service: InfraccionesService;
  repositories: {
    infraccionRepo: RepositoryMock;
    encierroRepo: RepositoryMock;
    delegacionRepo: RepositoryMock;
  };
}

interface ServiceInternals {
  findEstatusByIdOrFail: (
    manager: unknown,
    idEstatusInfraccion: number,
  ) => Promise<unknown>;
  findFlujoByInfraccion: (folioInfraccion: string) => Promise<unknown>;
  findMotivosByIdsOrFail: (
    manager: unknown,
    motivosIds: number[],
  ) => Promise<unknown[]>;
  findTipoProcedimientoByIdOrFail: (
    manager: unknown,
    idTipoProcedimiento: number,
  ) => Promise<TipoProcedimiento>;
  findUsuarioByIdOrFail: (
    manager: unknown,
    idUsuario: number,
  ) => Promise<unknown>;
}

function createRepositoryMock(): RepositoryMock {
  return {
    create: jest.fn((value: Record<string, unknown>) => value),
    find: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    save: jest.fn((value: unknown) => Promise.resolve(value)),
  };
}

function createBaseDto(
  overrides?: CreateInfraccionCompletaOverrides,
): CreateInfraccionCompletaDto {
  const baseDto: CreateInfraccionCompletaDto = {
    infractor: {
      idSexo: 1,
      nombre: 'Juan',
      apellidoPaterno: 'Perez',
      apellidoMaterno: 'Lopez',
      licencia: 'LIC-1',
      curp: 'CURP123',
    },
    vehiculo: {
      idClaseVehiculo: 1,
      idLineaVehiculo: 2,
      idServicio: 3,
      anioModelo: 2020,
      sitioServicioPublico: 'Sitio',
      color: 'Rojo',
      placas: 'ABC123',
      estadoPlacas: 'OAX',
      serie: 'SERIE1',
      motor: 'MOTOR1',
    },
    lugarInfraccion: {
      municipio: 'Oaxaca',
      colonia: 'Centro',
      calle: 'Primera',
      numero: '10',
    },
    infraccion: {
      idDelegacion: 1,
      idTipoProcedimiento: 1,
      idEstatusInfraccion: 1,
      idOperativo: null,
      idEncierro: null,
      folioInfraccion: 'FOL-1',
      fechaInfraccion: '2026-08-07',
      horaInfraccion: '10:30',
      observaciones: 'Observacion',
      clavePolicia: 'POL-1',
      numParteInformativo: null,
      motivos: [1, 2],
    },
  };

  if (!overrides) {
    return baseDto;
  }

  return {
    ...baseDto,
    ...overrides,
    infractor: {
      ...baseDto.infractor,
      ...overrides.infractor,
    },
    vehiculo: {
      ...baseDto.vehiculo,
      ...overrides.vehiculo,
    },
    lugarInfraccion: {
      ...baseDto.lugarInfraccion,
      ...overrides.lugarInfraccion,
    },
    infraccion: {
      ...baseDto.infraccion,
      ...overrides.infraccion,
    },
  };
}

function createServiceContext(
  tipoProcedimiento: Partial<TipoProcedimiento>,
): ServiceContext {
  const infraccionRepo = createRepositoryMock();
  const infractorRepo = createRepositoryMock();
  const vehiculoRepo = createRepositoryMock();
  const lugarRepo = createRepositoryMock();
  const infraccionMotivoRepo = createRepositoryMock();
  const movimientoRepo = createRepositoryMock();
  const operativoRepo = createRepositoryMock();
  const encierroRepo = createRepositoryMock();
  const delegacionRepo = createRepositoryMock();
  delegacionRepo.findOne.mockResolvedValue({
    idDelegacion: 1,
    nombreDelegacion: 'CENTRO',
    activo: true,
    region: { idRegion: 1, nombreRegion: 'PLAZA' },
  });

  const repositories = new Map<unknown, RepositoryMock>([
    [Infraccion, infraccionRepo],
    [Infractor, infractorRepo],
    [Vehiculo, vehiculoRepo],
    [LugarInfraccion, lugarRepo],
    [InfraccionMotivo, infraccionMotivoRepo],
    [InfraccionMovimiento, movimientoRepo],
    [Operativo, operativoRepo],
    [Encierro, encierroRepo],
    [Delegacion, delegacionRepo],
  ]);

  lugarRepo.findOneBy.mockResolvedValue(null);
  encierroRepo.findOneBy.mockImplementation(
    ({ idEncierro }: { idEncierro: number }) =>
      Promise.resolve({
        idEncierro,
        nombreEncierro: `Encierro ${String(idEncierro)}`,
      }),
  );
  infraccionRepo.findOneBy.mockResolvedValue(null);
  infraccionRepo.save.mockImplementation((value: Record<string, unknown>) =>
    Promise.resolve({
      ...value,
      idInfraccion: 99,
    }),
  );

  const dataSource = {
    transaction: jest.fn(
      async (
        callback: (manager: {
          getRepository: (entity: unknown) => RepositoryMock;
          query: jest.Mock;
        }) => Promise<void>,
      ) =>
        callback({
          query: jest.fn().mockResolvedValue([]),
          getRepository: (entity: unknown) => {
            const repository = repositories.get(entity);

            if (!repository) {
              throw new Error(
                `Repository mock not found for ${String(entity)}`,
              );
            }

            return repository;
          },
        }),
    ),
  };

  const sharedRepo = createRepositoryMock();
  const service = new InfraccionesService(
    dataSource as never,
    sharedRepo as never,
    sharedRepo as never,
    sharedRepo as never,
    sharedRepo as never,
    sharedRepo as never,
    sharedRepo as never,
    sharedRepo as never,
    sharedRepo as never,
  );
  const internals = service as unknown as ServiceInternals;
  const resolvedTipoProcedimiento: TipoProcedimiento = {
    idTipoProcedimiento: 1,
    claveTipoProcedimiento: 'INFRACCION',
    nombreTipoProcedimiento: 'INFRACCION',
    esTipoExpediente: true,
    requiereFolioInfraccion: true,
    requiereNumParteInformativo: false,
    requiereMotivos: true,
    permiteRetencion: true,
    activo: true,
    ...tipoProcedimiento,
  };

  jest
    .spyOn(internals, 'findTipoProcedimientoByIdOrFail')
    .mockResolvedValue(resolvedTipoProcedimiento);
  jest
    .spyOn(internals, 'findEstatusByIdOrFail')
    .mockResolvedValue({ idEstatusInfraccion: 1 });
  jest.spyOn(internals, 'findUsuarioByIdOrFail').mockResolvedValue({
    idUsuario: 5,
  });
  jest
    .spyOn(internals, 'findMotivosByIdsOrFail')
    .mockImplementation((_manager, motivosIds) =>
      Promise.resolve(motivosIds.map((idMotivo) => ({ idMotivo }))),
    );
  jest.spyOn(internals, 'findFlujoByInfraccion').mockResolvedValue({
    ok: true,
  });

  return {
    service,
    repositories: {
      infraccionRepo,
      encierroRepo,
      delegacionRepo,
    },
  };
}

describe('InfraccionesService crearInfraccionCompleta', () => {
  it.each([
    null,
    {
      idDelegacion: 1, activo: false, nombreDelegacion: 'CENTRO',
      region: { idRegion: 1, nombreRegion: 'PLAZA' },
    },
    {
      idDelegacion: 1, activo: true, nombreDelegacion: 'CENTRO',
      region: { idRegion: 10, nombreRegion: 'CUENCA' },
    },
  ])('rechaza delegaciones no operativas: %j', async (delegacion) => {
    const context = createServiceContext({});
    context.repositories.delegacionRepo.findOne.mockResolvedValue(delegacion);
    await expect(
      context.service.crearInfraccionCompleta(createBaseDto(), 5),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(context.repositories.infraccionRepo.save).not.toHaveBeenCalled();
  });

  it('crea una INFRACCION valida con folio manual', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'INFRACCION',
      nombreTipoProcedimiento: 'INFRACCION',
      requiereFolioInfraccion: true,
      requiereMotivos: true,
      requiereNumParteInformativo: false,
      permiteRetencion: true,
    });

    await context.service.crearInfraccionCompleta(createBaseDto(), 5);

    expect(context.repositories.infraccionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        folioInfraccion: 'FOL-1',
        encierro: null,
      }),
    );
  });

  it('guarda el encierro seleccionado cuando el tipo permite retencion', async () => {
    const context = createServiceContext({ permiteRetencion: true });

    await context.service.crearInfraccionCompleta(
      createBaseDto({
        infraccion: {
          idEncierro: 7,
        },
      }),
      5,
    );

    expect(context.repositories.encierroRepo.findOneBy).toHaveBeenCalledWith({
      idEncierro: 7,
    });
    expect(context.repositories.infraccionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        encierro: {
          idEncierro: 7,
          nombreEncierro: 'Encierro 7',
        },
      }),
    );
  });

  it('rechaza encierro cuando el tipo no permite retencion', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'INFRACCION_SIN_RETENCION',
      nombreTipoProcedimiento: 'INFRACCION SIN RETENCION',
      permiteRetencion: false,
    });

    await expect(
      context.service.crearInfraccionCompleta(
        createBaseDto({
          infraccion: {
            idEncierro: 7,
          },
        }),
        5,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza INFRACCION sin folio cuando el tipo lo requiere', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'INFRACCION',
      nombreTipoProcedimiento: 'INFRACCION',
      requiereFolioInfraccion: true,
      requiereMotivos: true,
    });

    await expect(
      context.service.crearInfraccionCompleta(
        createBaseDto({
          infraccion: {
            folioInfraccion: ' ',
          },
        }),
        5,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza INFRACCION sin motivos cuando el tipo los requiere', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'INFRACCION',
      nombreTipoProcedimiento: 'INFRACCION',
      requiereFolioInfraccion: true,
      requiereMotivos: true,
    });

    await expect(
      context.service.crearInfraccionCompleta(
        createBaseDto({
          infraccion: {
            motivos: [],
          },
        }),
        5,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('crea una INFRACCION_SIN_RETENCION valida', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'INFRACCION_SIN_RETENCION',
      nombreTipoProcedimiento: 'INFRACCION SIN RETENCION',
      requiereFolioInfraccion: true,
      requiereMotivos: true,
      permiteRetencion: false,
    });

    await context.service.crearInfraccionCompleta(createBaseDto(), 5);

    expect(context.repositories.infraccionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        folioInfraccion: 'FOL-1',
      }),
    );
  });

  it('genera PI-12345 para VEHICULO_SIN_INFRACCION con parte informativo', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'VEHICULO_SIN_INFRACCION',
      nombreTipoProcedimiento: 'VEHICULO SIN INFRACCION',
      requiereFolioInfraccion: false,
      requiereNumParteInformativo: true,
      requiereMotivos: false,
      permiteRetencion: true,
    });

    await context.service.crearInfraccionCompleta(
      createBaseDto({
        infraccion: {
          folioInfraccion: '',
          idEncierro: 7,
          tipoDocumentoReferencia: 'PARTE_INFORMATIVO',
          numParteInformativo: '12345',
          motivos: [],
        },
      }),
      5,
    );

    expect(context.repositories.infraccionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        folioInfraccion: 'PI-12345',
      }),
    );
  });

  it('usa el folio de liberacion sin prefijo PI- para VEHICULO_SIN_INFRACCION', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'VEHICULO_SIN_INFRACCION',
      nombreTipoProcedimiento: 'VEHICULO SIN INFRACCION',
      requiereFolioInfraccion: false,
      requiereNumParteInformativo: true,
      requiereMotivos: false,
      permiteRetencion: true,
    });

    await context.service.crearInfraccionCompleta(
      createBaseDto({
        infraccion: {
          folioInfraccion: 'PI-LEGACY',
          idEncierro: 7,
          tipoDocumentoReferencia: 'FOLIO_LIBERACION',
          numParteInformativo: 'FL-ABC-456',
          motivos: [],
        },
      }),
      5,
    );

    expect(context.repositories.infraccionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        folioInfraccion: 'ABC-456',
      }),
    );
  });

  it('no duplica PI- al recibir un numero de parte con el prefijo', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'VEHICULO_SIN_INFRACCION',
      nombreTipoProcedimiento: 'VEHICULO SIN INFRACCION',
      requiereFolioInfraccion: false,
      requiereNumParteInformativo: true,
      requiereMotivos: false,
      permiteRetencion: true,
    });

    await context.service.crearInfraccionCompleta(
      createBaseDto({
        infraccion: {
          folioInfraccion: '',
          idEncierro: 7,
          tipoDocumentoReferencia: 'PARTE_INFORMATIVO',
          numParteInformativo: 'PI-12345',
          motivos: [],
        },
      }),
      5,
    );

    expect(context.repositories.infraccionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        folioInfraccion: 'PI-12345',
      }),
    );
  });

  it('rechaza VEHICULO_SIN_INFRACCION sin numero de parte', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'VEHICULO_SIN_INFRACCION',
      nombreTipoProcedimiento: 'VEHICULO SIN INFRACCION',
      requiereFolioInfraccion: false,
      requiereNumParteInformativo: true,
      requiereMotivos: false,
      permiteRetencion: true,
    });

    await expect(
      context.service.crearInfraccionCompleta(
        createBaseDto({
          infraccion: {
            folioInfraccion: '',
            idEncierro: 7,
            tipoDocumentoReferencia: 'PARTE_INFORMATIVO',
            numParteInformativo: ' ',
            motivos: [],
          },
        }),
        5,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza VEHICULO_SIN_INFRACCION sin tipo de documento', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'VEHICULO_SIN_INFRACCION',
      nombreTipoProcedimiento: 'VEHICULO SIN INFRACCION',
      requiereFolioInfraccion: false,
      requiereNumParteInformativo: true,
      requiereMotivos: false,
      permiteRetencion: true,
    });

    await expect(
      context.service.crearInfraccionCompleta(
        createBaseDto({
          infraccion: {
            folioInfraccion: '',
            idEncierro: 7,
            numParteInformativo: '12345',
            motivos: [],
          },
        }),
        5,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza VEHICULO_SIN_INFRACCION sin encierro', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'VEHICULO_SIN_INFRACCION',
      nombreTipoProcedimiento: 'VEHICULO SIN INFRACCION',
      requiereFolioInfraccion: false,
      requiereNumParteInformativo: true,
      requiereMotivos: false,
      permiteRetencion: true,
    });

    await expect(
      context.service.crearInfraccionCompleta(
        createBaseDto({
          infraccion: {
            folioInfraccion: '',
            tipoDocumentoReferencia: 'PARTE_INFORMATIVO',
            numParteInformativo: '12345',
            motivos: [],
          },
        }),
        5,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza tipo inactivo', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'INFRACCION',
      nombreTipoProcedimiento: 'INFRACCION',
      activo: false,
    });

    await expect(
      context.service.crearInfraccionCompleta(createBaseDto(), 5),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza tipo que no es expediente', async () => {
    const context = createServiceContext({
      claveTipoProcedimiento: 'RETENCION',
      nombreTipoProcedimiento: 'RETENCION',
      esTipoExpediente: false,
      requiereFolioInfraccion: false,
      requiereMotivos: false,
    });

    await expect(
      context.service.crearInfraccionCompleta(createBaseDto(), 5),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('InfraccionesService actualizacion posterior a salida', () => {
  function buildFixture(hasSalida: boolean) {
    const infraccion = {
      idInfraccion: 15,
      estatusInfraccion: { idEstatusInfraccion: 1, nombreEstatus: 'VEHICULO_ENTREGADO' },
    };
    const infraccionesRepository = {
      save: jest.fn((value: unknown) => Promise.resolve(value)),
    };
    const salidasRepository = {
      exists: jest.fn().mockResolvedValue(hasSalida),
    };
    const estatusRepository = {
      findOne: jest.fn(({ where }: { where: { nombreEstatus: string } }) =>
        Promise.resolve({
          idEstatusInfraccion: where.nombreEstatus === 'VEHICULO_ENTREGADO' ? 5 : 3,
          nombreEstatus: where.nombreEstatus,
        }),
      ),
    };
    const movimientosRepository = {
      create: jest.fn((value: unknown) => value),
      save: jest.fn((value: unknown) => Promise.resolve(value)),
    };
    const fallbackRepo = createRepositoryMock();
    const service = new InfraccionesService(
      {} as never,
      infraccionesRepository as never,
      fallbackRepo as never,
      movimientosRepository as never,
      estatusRepository as never,
      fallbackRepo as never,
      fallbackRepo as never,
      fallbackRepo as never,
      salidasRepository as never,
    );
    jest.spyOn(service, 'findByIdOrFail').mockResolvedValue(infraccion as Infraccion);
    return { service, infraccionesRepository, salidasRepository, estatusRepository, movimientosRepository };
  }

  it('mantiene VEHICULO_ENTREGADO al registrar un pago posterior', async () => {
    const f = buildFixture(true);
    await f.service.actualizarEstatusYRegistrarMovimiento({
      idInfraccion: 15,
      nombreEstatus: 'PAGADA',
      accion: 'PAGO_REGISTRADO',
      idUsuario: 7,
    });

    expect(f.salidasRepository.exists).toHaveBeenCalledWith({
      where: { retencionVehiculo: { infraccion: { idInfraccion: 15 } } },
    });
    expect(f.estatusRepository.findOne).toHaveBeenCalledWith({
      where: { nombreEstatus: 'VEHICULO_ENTREGADO' },
    });
    expect(f.movimientosRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'PAGO_REGISTRADO' }),
    );
  });

  it('conserva el estatus solicitado en expedientes sin salida', async () => {
    const f = buildFixture(false);
    await f.service.actualizarEstatusYRegistrarMovimiento({
      idInfraccion: 15,
      nombreEstatus: 'LIBERACION_GENERADA',
      accion: 'LIBERACION_GENERADA',
      idUsuario: 7,
    });

    expect(f.estatusRepository.findOne).toHaveBeenCalledWith({
      where: { nombreEstatus: 'LIBERACION_GENERADA' },
    });
  });
});

describe('InfraccionesService registrarMovimientoManual', () => {
  const params = {
    idInfraccion: 15,
    idEstatusInfraccion: 3,
    idUsuario: 25,
    accion: 'QA',
    fechaMovimiento: '2026-12-04T09:00:00-06:00',
  };

  function fixture() {
    const repo = createRepositoryMock();
    const outside = createRepositoryMock();
    const movimiento = Object.assign(new InfraccionMovimiento(), {
      idInfraccionMovimiento: 71,
      fechaRegistro: new Date('2026-12-04T15:00:02.123Z'),
    });
    repo.save.mockResolvedValue(movimiento);
    const manager = {
      getRepository: jest.fn(() => repo),
      query: jest.fn().mockResolvedValue([]),
    };
    const dataSource = {
      transaction: jest.fn(
        (fn: (m: typeof manager) => Promise<InfraccionMovimiento>) => fn(manager),
      ),
    };
    const service = new InfraccionesService(
      dataSource as never,
      outside as never,
      outside as never,
      outside as never,
      outside as never,
      outside as never,
      outside as never,
      outside as never,
      outside as never,
    );

    return { service, dataSource, manager, repo, outside, movimiento };
  }

  it('guarda movimiento y auditoria con el mismo manager y actor', async () => {
    const f = fixture();
    await expect(f.service.registrarMovimientoManual(params)).resolves.toBe(
      f.movimiento,
    );
    expect(f.dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(f.manager.getRepository).toHaveBeenCalledWith(InfraccionMovimiento);
    expect(f.repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        usuario: { idUsuario: 25 },
        infraccion: { idInfraccion: 15 },
        estatusInfraccion: { idEstatusInfraccion: 3 },
        fechaMovimiento: new Date(params.fechaMovimiento),
        fechaMovimientoInstante: new Date(params.fechaMovimiento),
      }),
    );
    expect(f.repo.save).toHaveBeenCalledTimes(1);
    expect(f.manager.query).toHaveBeenCalledTimes(1);
    expect(f.manager.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO auditoria'),
      [25, 'MOVIMIENTO_MANUAL_REGISTRADO', 'infracciones', '15', '{"idMovimiento":71}'],
    );
    expect(f.outside.save).not.toHaveBeenCalled();
  });

  it('propaga un fallo de auditoria para abortar la transaccion', async () => {
    const f = fixture();
    f.manager.query.mockRejectedValue(new Error('Auditoria QA no disponible'));
    await expect(f.service.registrarMovimientoManual(params)).rejects.toThrow(
      'Auditoria QA no disponible',
    );
    expect(f.dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(f.repo.save).toHaveBeenCalledTimes(1);
    expect(f.outside.save).not.toHaveBeenCalled();
  });

  it('no registra auditoria cuando falla la escritura del movimiento', async () => {
    const f = fixture();
    f.repo.save.mockRejectedValue(new Error('Movimiento QA no guardado'));
    await expect(f.service.registrarMovimientoManual(params)).rejects.toThrow(
      'Movimiento QA no guardado',
    );
    expect(f.manager.query).not.toHaveBeenCalled();
    expect(f.outside.save).not.toHaveBeenCalled();
  });
});
