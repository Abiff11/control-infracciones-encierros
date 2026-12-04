import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ClaseVehiculo } from '../catalogos/entities/clase-vehiculo.entity';
import { EstatusInfraccion } from '../catalogos/entities/estatus-infraccion.entity';
import { LineaVehiculo } from '../catalogos/entities/linea-vehiculo.entity';
import { MarcaVehiculo } from '../catalogos/entities/marca-vehiculo.entity';
import { Operativo } from '../catalogos/entities/operativo.entity';
import { Servicio } from '../catalogos/entities/servicio.entity';
import { Sexo } from '../catalogos/entities/sexo.entity';
import { TipoProcedimiento } from '../catalogos/entities/tipo-procedimiento.entity';
import { Encierro } from '../encierros/entities/encierro.entity';
import { EncierrosService } from '../encierros/encierros.service';
import { Infraccion } from '../infracciones/entities/infraccion.entity';
import { InfraccionesService } from '../infracciones/infracciones.service';
import { Usuario } from '../usuarios/entities/usuario.entity';
import {
  ImportacionInfraccionError,
  ImportacionInfraccionErrorTipo,
} from './entities/importacion-infraccion-error.entity';
import { Delegacion } from '../catalogos/entities/delegacion.entity';
import { Region } from '../catalogos/entities/region.entity';
import { Motivo } from '../motivos/entities/motivo.entity';
import { PreviewInfraccionesExcelDto } from './dto/preview-infracciones-excel.dto';
import { ConfirmarInfraccionesExcelDto } from './dto/confirmar-infracciones-excel.dto';
import { EXCEL_HEADERS, EXCEL_SHEET_NAME } from './utils/excel-infracciones-parser';
import { RowIssueType } from './utils/infracciones-excel-mapper';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { FindManyOptions } from 'typeorm';

import {
  ImportacionInfracciones,
  ImportacionInfraccionesEstado,
  ImportacionInfraccionesModoDuplicados,
} from './entities/importacion-infracciones.entity';
import { ImportacionesService } from './importaciones.service';

describe('ImportacionesService.findAll', () => {
  it.each([
    { query: {}, expectedWhere: {} },
    { query: { idRegion: 2 }, expectedWhere: { region: { idRegion: 2 } } },
    {
      query: {
        anio: 2026,
        idRegion: 2,
        idDelegacion: 3,
        estado: ImportacionInfraccionesEstado.IMPORTADA,
      },
      expectedWhere: {
        anio: 2026,
        region: { idRegion: 2 },
        delegacionDefault: { idDelegacion: 3 },
        estado: ImportacionInfraccionesEstado.IMPORTADA,
      },
    },
  ])(
    'uses only the requested filters: $query',
    async ({ query, expectedWhere }) => {
      const find = jest
        .fn<
          Promise<ImportacionInfracciones[]>,
          [FindManyOptions<ImportacionInfracciones>]
        >()
        .mockResolvedValue([]);
      const repositoryToken = getRepositoryToken(ImportacionInfracciones);
      const module = await Test.createTestingModule({
        providers: [ImportacionesService],
      })
        .useMocker((token) => (token === repositoryToken ? { find } : {}))
        .compile();

      try {
        const service = module.get(ImportacionesService);
        await expect(service.findAll(query)).resolves.toEqual([]);
        const actual = find.mock.calls[0]?.[0].where;
        if ('idRegion' in query || 'idDelegacion' in query) {
          if (!Array.isArray(actual)) throw new Error('Falta filtro territorial');
          expect(actual[0]).toStrictEqual(expectedWhere);
          expect(actual[1]?.distribucionTerritorial).toBeDefined();
        } else {
          expect(actual).toStrictEqual(expectedWhere);
        }
      } finally {
        await module.close();
      }
    },
  );
});

describe('ImportacionesService preview territorial', () => {
  function buildFile() {
    const names = ['CENTRO', 'EL RETIRO', 'TUXTEPEC', 'DESCONOCIDA', '', 'ETLA'];
    const rows = names.map((name, index) => {
      const row = new Array<unknown>(EXCEL_HEADERS.length).fill(null);
      row[0] = name;
      row[1] = 'Q54-' + String(index);
      row[2] = 1;
      row[3] = 1;
      row[4] = 2026;
      return row;
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['CONTROL DE INFRACCIONES'], [...EXCEL_HEADERS], ...rows,
    ]), EXCEL_SHEET_NAME);
    const buffer = XLSX.write(workbook, {
      type: 'buffer', bookType: 'xlsx', compression: true,
    }) as Buffer;
    return { buffer, originalname: 'territorial.xlsx', size: buffer.length };
  }

  async function createContext() {
    const catalog = [
      { idDelegacion: 1, activo: true, nombreDelegacion: 'CENTRO',
        region: { idRegion: 1, nombreRegion: 'PLAZA' } },
      { idDelegacion: 11, activo: true, nombreDelegacion: 'RETIRO',
        region: { idRegion: 2, nombreRegion: 'VALLES CENTRALES ZONA NORTE' } },
      { idDelegacion: 50, activo: true, nombreDelegacion: 'TUXTEPEC',
        region: { idRegion: 10, nombreRegion: 'CUENCA' } },
    ];
    const findOne = jest.fn((options: { where: { nombreDelegacion: string; activo: boolean; region: { nombreRegion: string } } }) =>
      Promise.resolve(catalog.find((item) =>
        item.nombreDelegacion === options.where.nombreDelegacion &&
        item.region.nombreRegion === options.where.region.nombreRegion &&
        item.activo === options.where.activo,
      ) ?? null),
    );
    const save = jest.fn();
    const module = await Test.createTestingModule({ providers: [ImportacionesService] })
      .useMocker((token) => {
        if (token === getRepositoryToken(Delegacion)) return { findOne, save };
        if (token === getRepositoryToken(Region)) return {
          findOne: jest.fn().mockResolvedValue({ idRegion: 1, nombreRegion: 'PLAZA' }),
        };
        if (token === getRepositoryToken(Motivo)) return {
          find: jest.fn().mockResolvedValue([]),
        };
        return {};
      }).compile();
    return { module, service: module.get(ImportacionesService), findOne, save };
  }

  it('resuelve varias regiones, alias y rechaza desconocidas, vacias o no disponibles sin crear catalogos', async () => {
    const { module, service, save } = await createContext();
    try {
      const preview = await service.preview(buildFile(), { anio: 2026,
        crearCatalogosFaltantes: false, crearDelegacionesFaltantes: false });
      expect(preview.primeras10Filas.map((row) => [
        row.regionResuelta, row.delegacionResuelta,
      ])).toEqual([
        ['PLAZA', 'CENTRO'],
        ['VALLES CENTRALES ZONA NORTE', 'RETIRO'],
        ['CUENCA', 'TUXTEPEC'],
        [null, null], [null, null], [null, null],
      ]);
      expect(preview.erroresPreliminares.filter((item) => item.campo === 'delegacion')).toHaveLength(3);
      expect(save).not.toHaveBeenCalled();
    } finally { await module.close(); }
  });

  it('rechaza filas fuera de la region seleccionada y opciones de fallback', async () => {
    const { module, service, save } = await createContext();
    try {
      const dto = { anio: 2026, idRegion: 1,
        crearCatalogosFaltantes: false, crearDelegacionesFaltantes: false };
      const preview = await service.preview(buildFile(), dto);
      expect(preview.primeras10Filas[0]?.regionResuelta).toBe('PLAZA');
      expect(preview.primeras10Filas[1]?.regionResuelta).toBeNull();
      await expect(service.preview(buildFile(), { ...dto, idDelegacionDefault: 1 })).rejects.toThrow('No se permite');
      await expect(service.preview(buildFile(), { ...dto, crearDelegacionesFaltantes: true })).rejects.toThrow('No se permite');
      expect(save).not.toHaveBeenCalled();
    } finally { await module.close(); }
  });

  it('acepta formularios sin idRegion y distingue false de true', async () => {
    const input = { anio: '2026', crearCatalogosFaltantes: 'false',
      crearDelegacionesFaltantes: 'false' };
    const preview = plainToInstance(PreviewInfraccionesExcelDto, input);
    const confirm = plainToInstance(ConfirmarInfraccionesExcelDto, {
      ...input, modoDuplicados: 'OMITIR',
    });
    expect(await validate(preview)).toHaveLength(0);
    expect(await validate(confirm)).toHaveLength(0);
    expect(preview.crearDelegacionesFaltantes).toBe(false);
    expect(confirm.crearDelegacionesFaltantes).toBe(false);
    expect(preview.idRegion).toBeUndefined();
    expect(confirm.idRegion).toBeUndefined();
    expect(plainToInstance(PreviewInfraccionesExcelDto, {
      ...input, crearDelegacionesFaltantes: 'true',
    }).crearDelegacionesFaltantes).toBe(true);
  });
});

describe('ImportacionesService clasificacion operativa', () => {
  type TestRow = {
    folio: string;
    clasificacion: string | null;
    encierro?: string | null;
  };

  function buildFile(data: TestRow[]) {
    const rows = data.map(({ folio, clasificacion, encierro }) => {
      const row = new Array<unknown>(EXCEL_HEADERS.length).fill(null);
      row[0] = 'CENTRO';
      row[1] = folio;
      row[2] = 1;
      row[3] = 6;
      row[4] = 2026;
      row[5] = 'PRUEBA';
      row[7] = 'PERSONA QA';
      row[8] = 'NO ESPECIFICADO';
      row[10] = 'PARTICULAR';
      row[11] = 'AUTOMOVIL';
      row[12] = 'JETTA';
      row[13] = 'VOLKSWAGEN';
      row[20] = 'OAXACA DE JUAREZ';
      row[23] = '10:30';
      row[24] = 'QA-MOTIVO';
      row[29] = clasificacion;
      row[30] = encierro ?? null;
      row[34] = 'OPERATIVO GENERAL';
      return row;
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ['CONTROL DE INFRACCIONES'],
        [...EXCEL_HEADERS],
        ...rows,
      ]),
      EXCEL_SHEET_NAME,
    );
    const buffer = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
      compression: true,
    }) as Buffer;
    return { buffer, originalname: 'clasificacion.xlsx', size: buffer.length };
  }

  function buildTipo(
    clave: string,
    id: number,
    permiteRetencion: boolean,
    overrides: Partial<TipoProcedimiento> = {},
  ): TipoProcedimiento {
    return Object.assign(new TipoProcedimiento(), {
      idTipoProcedimiento: id,
      claveTipoProcedimiento: clave,
      nombreTipoProcedimiento: 'NOMBRE DE CATALOGO QA ' + clave,
      activo: true,
      esTipoExpediente: true,
      requiereFolioInfraccion: true,
      requiereMotivos: true,
      requiereNumParteInformativo: false,
      permiteRetencion,
      ...overrides,
    });
  }

  const dto: ConfirmarInfraccionesExcelDto = {
    anio: 2026,
    modoDuplicados: ImportacionInfraccionesModoDuplicados.OMITIR,
    crearCatalogosFaltantes: true,
    crearDelegacionesFaltantes: false,
  };

  async function createContext(
    tipos: TipoProcedimiento[],
    existingFolios: string[] = [],
  ) {
    const findTipo = jest.fn(
      (options: { where: { claveTipoProcedimiento: string } }) =>
        Promise.resolve(
          tipos.find(
            (tipo) =>
              tipo.claveTipoProcedimiento === options.where.claveTipoProcedimiento,
          ) ?? null,
        ),
    );
    const createTipo = jest.fn();
    const saveTipo = jest.fn();
    const findSexo = jest.fn().mockResolvedValue({ idSexo: 1 });
    const findEncierro = jest.fn().mockResolvedValue({ idEncierro: 81 });
    const crearInfraccionCompleta = jest
      .fn<
        Promise<{ infraccion: { idInfraccion: number } }>,
        Parameters<InfraccionesService['crearInfraccionCompleta']>
      >()
      .mockResolvedValue({ infraccion: { idInfraccion: 900 } });
    const registrarRetencion = jest
      .fn<Promise<void>, Parameters<EncierrosService['registrarRetencion']>>()
      .mockResolvedValue(undefined);
    const errores: ImportacionInfraccionError[] = [];
    let savedImportacion: ImportacionInfracciones | null = null;
    const importacionesRepo = {
      create: (data: Partial<ImportacionInfracciones>) =>
        Object.assign(new ImportacionInfracciones(), data, {
          idImportacionInfracciones: 1,
        }),
      save: (item: ImportacionInfracciones) => {
        savedImportacion = item;
        return Promise.resolve(item);
      },
      findOne: () =>
        Promise.resolve(
          savedImportacion
            ? Object.assign(savedImportacion, { errores: [...errores] })
            : null,
        ),
    };
    const erroresRepo = {
      create: (data: Partial<ImportacionInfraccionError>) =>
        Object.assign(new ImportacionInfraccionError(), data),
      save: (items: ImportacionInfraccionError[]) => {
        errores.push(...items);
        return Promise.resolve(items);
      },
    };
    const module = await Test.createTestingModule({
      providers: [ImportacionesService],
    })
      .useMocker((token) => {
        if (token === getRepositoryToken(TipoProcedimiento)) {
          return { findOne: findTipo, create: createTipo, save: saveTipo };
        }
        if (token === getRepositoryToken(ImportacionInfracciones)) {
          return importacionesRepo;
        }
        if (token === getRepositoryToken(ImportacionInfraccionError)) {
          return erroresRepo;
        }
        if (token === getRepositoryToken(Usuario)) {
          return {
            findOne: jest.fn().mockResolvedValue({
              idUsuario: 7,
              nombreUsuario: 'QA',
              email: 'qa@example.test',
            }),
          };
        }
        if (token === getRepositoryToken(Delegacion)) {
          return {
            findOne: jest.fn().mockResolvedValue({
              idDelegacion: 11,
              nombreDelegacion: 'CENTRO',
              activo: true,
              region: { idRegion: 1, nombreRegion: 'PLAZA' },
            }),
          };
        }
        if (token === getRepositoryToken(Motivo)) {
          return {
            find: jest.fn().mockResolvedValue([
              { idMotivo: 12, nombreMotivo: 'QA-MOTIVO' },
            ]),
          };
        }
        if (token === getRepositoryToken(Infraccion)) {
          return {
            createQueryBuilder: () => ({
              select: () => ({
                where: () => ({
                  getRawMany: () =>
                    Promise.resolve(
                      existingFolios.map((folioInfraccion) => ({
                        folioInfraccion,
                      })),
                    ),
                }),
              }),
            }),
          };
        }
        if (token === getRepositoryToken(Sexo)) return { findOne: findSexo };
        if (token === getRepositoryToken(Servicio)) {
          return { findOne: jest.fn().mockResolvedValue({ idServicio: 2 }) };
        }
        if (token === getRepositoryToken(ClaseVehiculo)) {
          return {
            findOne: jest.fn().mockResolvedValue({ idClaseVehiculo: 3 }),
          };
        }
        if (token === getRepositoryToken(MarcaVehiculo)) {
          return {
            findOne: jest.fn().mockResolvedValue({ idMarcaVehiculo: 4 }),
          };
        }
        if (token === getRepositoryToken(LineaVehiculo)) {
          return {
            findOne: jest.fn().mockResolvedValue({ idLineaVehiculo: 5 }),
          };
        }
        if (token === getRepositoryToken(EstatusInfraccion)) {
          return {
            findOne: jest.fn().mockResolvedValue({ idEstatusInfraccion: 6 }),
          };
        }
        if (token === getRepositoryToken(Operativo)) {
          return { findOne: jest.fn().mockResolvedValue({ idOperativo: 7 }) };
        }
        if (token === getRepositoryToken(Encierro)) {
          return { findOne: findEncierro };
        }
        if (token === InfraccionesService) return { crearInfraccionCompleta };
        if (token === EncierrosService) return { registrarRetencion };
        if (token === AuditoriaService) {
          return { registrar: jest.fn().mockResolvedValue(undefined) };
        }
        return {};
      })
      .compile();

    return {
      module,
      service: module.get(ImportacionesService),
      findTipo,
      createTipo,
      saveTipo,
      findSexo,
      findEncierro,
      crearInfraccionCompleta,
      registrarRetencion,
    };
  }

  it('importa filas mixtas por clave canonica, sin IDs fijos ni ingresos indebidos', async () => {
    const ctx = await createContext([
      buildTipo('INFRACCION_SIN_RETENCION', 47, false),
      buildTipo('INFRACCION', 83, true),
    ], ['EXISTENTE']);
    try {
      const file = buildFile([
        { folio: 'SIN-1', clasificacion: '  sólo infracción  ' },
        { folio: 'CON-1', clasificacion: 'VEH. DETENIDO', encierro: 'QA' },
        { folio: 'CON-2', clasificacion: 'VEHICULO DETENIDO' },
        { folio: 'SIN-2', clasificacion: 'SOLO INFRACCION' },
        { folio: 'INVALIDA-1', clasificacion: null },
        { folio: 'INVALIDA-2', clasificacion: 'DESCONOCIDA' },
        { folio: 'INVALIDA-3', clasificacion: 'SOLO INFRACCION', encierro: 'QA' },
        { folio: 'EXISTENTE', clasificacion: 'SOLO INFRACCION' },
        { folio: 'SIN-1', clasificacion: 'SOLO INFRACCION' },
      ]);
      const preview = await ctx.service.preview(file, dto);
      expect(
        preview.erroresPreliminares
          .filter((issue) => issue.tipo === RowIssueType.ERROR)
          .map((issue) => issue.numeroFila),
      ).toEqual([7, 8, 9]);
      expect(ctx.crearInfraccionCompleta).not.toHaveBeenCalled();
      expect(ctx.registrarRetencion).not.toHaveBeenCalled();
      ctx.findTipo.mockClear();

      const result = await ctx.service.confirmar(file, dto, 7);

      expect(result.importacion.filasImportadas).toBe(4);
      expect(result.importacion.filasConError).toBe(3);
      expect(result.importacion.filasOmitidas).toBe(2);
      expect(result.importacion.estado).toBe(
        ImportacionInfraccionesEstado.IMPORTADA_CON_ERRORES,
      );
      expect(
        ctx.crearInfraccionCompleta.mock.calls.map(([input]) => [
          input.infraccion.folioInfraccion,
          input.infraccion.idTipoProcedimiento,
          input.infraccion.idEstatusInfraccion,
        ]),
      ).toEqual([
        ['SIN-1', 47, 6],
        ['CON-1', 83, 6],
        ['CON-2', 83, 6],
        ['SIN-2', 47, 6],
      ]);
      expect(ctx.findTipo.mock.calls).toEqual([
        [{ where: { claveTipoProcedimiento: 'INFRACCION_SIN_RETENCION' } }],
        [{ where: { claveTipoProcedimiento: 'INFRACCION' } }],
      ]);
      expect(
        ctx.crearInfraccionCompleta.mock.calls.map(([, usuario, lote]) => [
          usuario,
          lote,
        ]),
      ).toEqual(Array.from({ length: 4 }, () => [7, 1]));
      expect(ctx.findEncierro).toHaveBeenCalledTimes(1);
      expect(ctx.registrarRetencion).toHaveBeenCalledTimes(1);
      expect(ctx.registrarRetencion.mock.calls[0]?.[0].idUsuarioRegistra).toBe(7);
      expect(ctx.registrarRetencion.mock.calls[0]?.[0].idEncierro).toBe(81);
      expect(ctx.registrarRetencion.mock.calls[0]?.[0].idInfraccion).toBe(900);
      expect(
        result.errores.some(
          (issue) =>
            issue.numeroFila === 5 &&
            issue.campo === 'encierro' &&
            issue.tipo === ImportacionInfraccionErrorTipo.ADVERTENCIA,
        ),
      ).toBe(true);
      expect(ctx.createTipo).not.toHaveBeenCalled();
      expect(ctx.saveTipo).not.toHaveBeenCalled();
    } finally {
      await ctx.module.close();
    }
  });

  it.each([
    { caso: 'ausente', overrides: null, mensaje: 'no existe' },
    { caso: 'inactivo', overrides: { activo: false }, mensaje: 'inactivo' },
    { caso: 'permite retencion', overrides: { permiteRetencion: true }, mensaje: 'incompatibles' },
    { caso: 'no es expediente', overrides: { esTipoExpediente: false }, mensaje: 'incompatibles' },
    { caso: 'no requiere folio', overrides: { requiereFolioInfraccion: false }, mensaje: 'incompatibles' },
    { caso: 'no requiere motivos', overrides: { requiereMotivos: false }, mensaje: 'incompatibles' },
    { caso: 'requiere parte', overrides: { requiereNumParteInformativo: true }, mensaje: 'incompatibles' },
  ])('rechaza un tipo canonico $caso sin crearlo automaticamente', async ({ overrides, mensaje }) => {
    const ctx = await createContext(
      overrides === null
        ? [buildTipo('INFRACCION_SIN_DETENCION_DE_VEHICULO', 3, false)]
        : [buildTipo('INFRACCION_SIN_RETENCION', 47, false, overrides)],
    );
    try {
      const file = buildFile([
        { folio: 'QA-1', clasificacion: 'SOLO INFRACCION' },
        { folio: 'QA-2', clasificacion: 'SOLO INFRACCION' },
      ]);
      const preview = await ctx.service.preview(file, dto);
      const previewErrors = preview.erroresPreliminares.filter(
        (issue) => issue.campo === 'claveTipoProcedimiento',
      );
      expect(previewErrors).toHaveLength(2);
      expect(previewErrors[0]?.mensaje).toContain(mensaje);
      expect(ctx.findTipo).toHaveBeenCalledTimes(1);
      ctx.findTipo.mockClear();

      const result = await ctx.service.confirmar(file, dto, 7);
      expect(result.importacion.filasImportadas).toBe(0);
      expect(result.importacion.filasConError).toBe(2);
      expect(result.importacion.estado).toBe(
        ImportacionInfraccionesEstado.FALLIDA,
      );
      expect(
        result.errores
          .filter((issue) => issue.campo === 'claveTipoProcedimiento')
          .map((issue) => issue.mensaje),
      ).toEqual(previewErrors.map((issue) => issue.mensaje));
      expect(ctx.findTipo).toHaveBeenCalledTimes(1);
      expect(ctx.findSexo).not.toHaveBeenCalled();
      expect(ctx.crearInfraccionCompleta).not.toHaveBeenCalled();
      expect(ctx.registrarRetencion).not.toHaveBeenCalled();
      expect(ctx.createTipo).not.toHaveBeenCalled();
      expect(ctx.saveTipo).not.toHaveBeenCalled();
    } finally {
      await ctx.module.close();
    }
  });

  it('rechaza el tipo con retencion si el catalogo no permite ingresos', async () => {
    const ctx = await createContext([buildTipo('INFRACCION', 83, false)]);
    try {
      const result = await ctx.service.confirmar(
        buildFile([{ folio: 'QA-1', clasificacion: 'VEH. DETENIDO', encierro: 'QA' }]),
        dto,
        7,
      );
      expect(result.importacion.filasConError).toBe(1);
      expect(result.importacion.filasImportadas).toBe(0);
      expect(ctx.crearInfraccionCompleta).not.toHaveBeenCalled();
      expect(ctx.registrarRetencion).not.toHaveBeenCalled();
    } finally {
      await ctx.module.close();
    }
  });
});
