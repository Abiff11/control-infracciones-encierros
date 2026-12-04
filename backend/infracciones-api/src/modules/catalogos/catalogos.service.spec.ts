import { BadRequestException, ConflictException } from '@nestjs/common';

import { CatalogosService } from './catalogos.service';

type CatalogQuery = jest.Mock<Promise<unknown[]>, [string, unknown[]?]>;

type MockTransactionManager = {
  withRepository: () => RepositoryMock;
  query: CatalogQuery;
};

type TransactionCallback = (manager: MockTransactionManager) => unknown;

type RepositoryMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  getId: jest.Mock<number, []>;
  metadata: { tableName: string };
  query: CatalogQuery;
  manager: { transaction: jest.Mock<unknown, [TransactionCallback]> };
};

function createRepositoryMock(): RepositoryMock {
  const repo: RepositoryMock = {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    create: jest.fn((value: Record<string, unknown>) => value),
    save: jest.fn((value: Record<string, unknown>) => Promise.resolve(value)),
    getId: jest.fn(() => 3),
    metadata: { tableName: 'tipo_procedimiento' },
    query: jest.fn<Promise<unknown[]>, [string, unknown[]?]>(() =>
      Promise.resolve([]),
    ),
    manager: {
      transaction: jest.fn<unknown, [TransactionCallback]>((callback) =>
        callback({ withRepository: () => repo, query: repo.query }),
      ),
    },
  };
  return repo;
}

function createService(tiposProcedimientoRepository: RepositoryMock) {
  const stubRepository = createRepositoryMock();

  return new CatalogosService(
    stubRepository as never,
    stubRepository as never,
    stubRepository as never,
    stubRepository as never,
    stubRepository as never,
    stubRepository as never,
    stubRepository as never,
    tiposProcedimientoRepository as never,
    stubRepository as never,
    stubRepository as never,
    stubRepository as never,
    stubRepository as never,
    stubRepository as never,
  );
}

describe('CatalogosService tipo procedimiento', () => {
  it('crea un tipo de procedimiento con clave normalizada', async () => {
    const repository = createRepositoryMock();
    repository.findOne.mockResolvedValue(null);
    const service = createService(repository);

    const result = await service.createTipoProcedimiento({
      claveTipoProcedimiento: 'infraccion sin retencion',
      nombreTipoProcedimiento: 'Infraccion sin retencion',
      esTipoExpediente: true,
      requiereFolioInfraccion: true,
      requiereNumParteInformativo: false,
      requiereMotivos: true,
      permiteRetencion: false,
      activo: true,
    }, 9);

    expect(repository.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO auditoria'),
      [9, 'CATALOGO_CREADO', 'tipo_procedimiento', '3', null],
    );
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        claveTipoProcedimiento: 'INFRACCION_SIN_RETENCION',
        nombreTipoProcedimiento: 'INFRACCION SIN RETENCION',
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        claveTipoProcedimiento: 'INFRACCION_SIN_RETENCION',
      }),
    );
  });

  it('rechaza duplicado por clave', async () => {
    const repository = createRepositoryMock();
    repository.findOne.mockResolvedValueOnce({
      idTipoProcedimiento: 1,
    });
    const service = createService(repository);

    await expect(
      service.createTipoProcedimiento({
        claveTipoProcedimiento: 'INFRACCION',
        nombreTipoProcedimiento: 'Infraccion nueva',
        esTipoExpediente: true,
        requiereFolioInfraccion: true,
        requiereNumParteInformativo: false,
        requiereMotivos: true,
        permiteRetencion: true,
        activo: true,
      }, 9),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rechaza duplicado por nombre', async () => {
    const repository = createRepositoryMock();
    repository.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ idTipoProcedimiento: 2 });
    const service = createService(repository);

    await expect(
      service.createTipoProcedimiento({
        claveTipoProcedimiento: 'INFRACCION_NUEVA',
        nombreTipoProcedimiento: 'Infraccion',
        esTipoExpediente: true,
        requiereFolioInfraccion: true,
        requiereNumParteInformativo: false,
        requiereMotivos: true,
        permiteRetencion: true,
        activo: true,
      }, 9),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('actualiza sin modificar la clave tecnica', async () => {
    const repository = createRepositoryMock();
    repository.findOne.mockImplementation(({ where }: { where: object }) => {
      if (
        'idTipoProcedimiento' in where &&
        !('nombreTipoProcedimiento' in where)
      ) {
        return {
          idTipoProcedimiento: 3,
          claveTipoProcedimiento: 'INFRACCION',
          nombreTipoProcedimiento: 'INFRACCION',
          esTipoExpediente: true,
          requiereFolioInfraccion: true,
          requiereNumParteInformativo: false,
          requiereMotivos: true,
          permiteRetencion: true,
          activo: true,
        };
      }

      return null;
    });
    const service = createService(repository);

    const result = await service.updateTipoProcedimiento(3, {
      nombreTipoProcedimiento: 'Infraccion actualizada',
      permiteRetencion: false,
    }, 9);

    expect(result).toEqual(
      expect.objectContaining({
        claveTipoProcedimiento: 'INFRACCION',
        nombreTipoProcedimiento: 'INFRACCION ACTUALIZADA',
        permiteRetencion: false,
      }),
    );
  });

  it('rechaza un tipo de expediente sin forma de generar folio', async () => {
    const repository = createRepositoryMock();
    const service = createService(repository);

    await expect(
      service.createTipoProcedimiento({
        claveTipoProcedimiento: 'SIN_FOLIO',
        nombreTipoProcedimiento: 'Sin folio',
        esTipoExpediente: true,
        requiereFolioInfraccion: false,
        requiereNumParteInformativo: false,
        requiereMotivos: false,
        permiteRetencion: false,
        activo: true,
      }, 9),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
