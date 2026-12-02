import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import * as XLSX from 'xlsx';
import { Delegacion } from '../catalogos/entities/delegacion.entity';
import { Region } from '../catalogos/entities/region.entity';
import { Motivo } from '../motivos/entities/motivo.entity';
import { PreviewInfraccionesExcelDto } from './dto/preview-infracciones-excel.dto';
import { ConfirmarInfraccionesExcelDto } from './dto/confirmar-infracciones-excel.dto';
import { EXCEL_HEADERS, EXCEL_SHEET_NAME } from './utils/excel-infracciones-parser';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { FindManyOptions } from 'typeorm';

import {
  ImportacionInfracciones,
  ImportacionInfraccionesEstado,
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
          expect(actual[1]).toEqual(
            expect.objectContaining({
              distribucionTerritorial: expect.anything(),
            }),
          );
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
