import { type ParsedInfraccionesExcelRow } from './excel-infracciones-parser';
import {
  isVehiculoDetenido,
  mapInfraccionesExcelRow,
  mapInfraccionesExcelRows,
  resolveClasificacionOperativa,
  RowIssueType,
} from './infracciones-excel-mapper';

function buildRow(
  clasificacion: unknown,
  encierro: unknown = null,
  numeroFila = 3,
): ParsedInfraccionesExcelRow {
  const values = new Array<unknown>(36).fill(null);
  values[0] = 'CENTRO';
  values[1] = 'QA-C02-' + String(numeroFila);
  values[2] = 1;
  values[3] = 6;
  values[4] = 2026;
  values[29] = clasificacion;
  values[30] = encierro;

  return { numeroFila, values, rawRow: {} };
}

describe('resolveClasificacionOperativa', () => {
  it.each(['SOLO INFRACCION', '  sólo   infracción  ', 'SOLO\tINFRACCION'])(
    'clasifica %s sin retencion',
    (value) => {
      expect(resolveClasificacionOperativa(value, '  ')).toEqual({
        claveTipoProcedimiento: 'INFRACCION_SIN_RETENCION',
        debeRegistrarRetencion: false,
        issue: null,
      });
    },
  );

  it.each([
    'VEH. DETENIDO',
    'VEHICULO DETENIDO',
    '  vehículo   detenido  ',
    'veh.\tdetenido',
  ])('clasifica %s con retencion', (value) => {
    expect(resolveClasificacionOperativa(value, 'ENCIERRO QA')).toEqual({
      claveTipoProcedimiento: 'INFRACCION',
      debeRegistrarRetencion: true,
      issue: null,
    });
  });

  it.each([null, undefined, '', '   ', '\t'])(
    'rechaza la clasificacion vacia %s',
    (value) => {
      const { issue, ...classification } = resolveClasificacionOperativa(
        value,
        null,
      );
      const { mensaje, ...issueDetails } = issue ?? {};

      expect({ ...classification, issue: issueDetails }).toEqual({
        claveTipoProcedimiento: null,
        debeRegistrarRetencion: null,
        issue: {
          tipo: RowIssueType.ERROR,
          campo: 'soloInfraccionOVehiculoDetenido',
          valor: null,
        },
      });
      expect(mensaje).toContain('obligatoria');
    },
  );

  it.each(['DESCONOCIDA', 'NO APLICA', 'SOLO', 123, false])(
    'rechaza la clasificacion desconocida %s',
    (value) => {
      const { issue, ...classification } = resolveClasificacionOperativa(
        value,
        null,
      );
      const { mensaje, ...issueDetails } = issue ?? {};

      expect({ ...classification, issue: issueDetails }).toEqual({
        claveTipoProcedimiento: null,
        debeRegistrarRetencion: null,
        issue: {
          tipo: RowIssueType.ERROR,
          campo: 'soloInfraccionOVehiculoDetenido',
          valor: String(value).toUpperCase(),
        },
      });
      expect(mensaje).toContain('desconocida');
    },
  );

  it('rechaza solo infraccion con encierro indicado', () => {
    const { issue, ...classification } = resolveClasificacionOperativa(
      'SOLO INFRACCION',
      ' encierro qa ',
    );
    const { mensaje, ...issueDetails } = issue ?? {};

    expect({ ...classification, issue: issueDetails }).toEqual({
      claveTipoProcedimiento: null,
      debeRegistrarRetencion: null,
      issue: {
        tipo: RowIssueType.ERROR,
        campo: 'encierro',
        valor: 'ENCIERRO QA',
      },
    });
    expect(mensaje).toContain('solo infraccion');
  });

  it('mantiene valido el detenido sin encierro para su advertencia en el servicio', () => {
    expect(resolveClasificacionOperativa('VEH. DETENIDO', null)).toEqual({
      claveTipoProcedimiento: 'INFRACCION',
      debeRegistrarRetencion: true,
      issue: null,
    });
  });

  it('mantiene compatible isVehiculoDetenido con la clasificacion compartida', () => {
    expect(isVehiculoDetenido('VEH. DETENIDO')).toBe(true);
    expect(isVehiculoDetenido('  vehículo   detenido  ')).toBe(true);
    expect(isVehiculoDetenido('SOLO INFRACCION')).toBe(false);
    expect(isVehiculoDetenido('DESCONOCIDA')).toBe(false);
    expect(isVehiculoDetenido(null)).toBe(false);
  });
});

describe('mapInfraccionesExcelRow clasificacion operativa', () => {
  it('normaliza AD y AE sin modificar la estructura de la fila', () => {
    const row = mapInfraccionesExcelRow(
      buildRow('  vehículo   detenido  ', ' encierro qa '),
      2026,
    );

    expect(row.soloInfraccionOVehiculoDetenido).toBe('VEHICULO DETENIDO');
    expect(row.encierro).toBe('ENCIERRO QA');
    expect(
      row.issues.filter((issue) => issue.tipo === RowIssueType.ERROR),
    ).toEqual([]);
  });

  it('mantiene la clasificacion correcta y los errores por fila en un archivo mixto', () => {
    const rows = mapInfraccionesExcelRows(
      [
        buildRow('SOLO INFRACCION', null, 3),
        buildRow('VEH. DETENIDO', 'ENCIERRO QA', 4),
        buildRow(null, null, 5),
        buildRow('DESCONOCIDA', null, 6),
        buildRow('SOLO INFRACCION', 'ENCIERRO QA', 7),
        buildRow('VEHICULO DETENIDO', null, 8),
      ],
      2026,
    );

    expect(
      rows.map((row) => ({
        numeroFila: row.numeroFila,
        errores: row.issues
          .filter((issue) => issue.tipo === RowIssueType.ERROR)
          .map((issue) => issue.campo),
      })),
    ).toEqual([
      { numeroFila: 3, errores: [] },
      { numeroFila: 4, errores: [] },
      { numeroFila: 5, errores: ['soloInfraccionOVehiculoDetenido'] },
      { numeroFila: 6, errores: ['soloInfraccionOVehiculoDetenido'] },
      { numeroFila: 7, errores: ['encierro'] },
      { numeroFila: 8, errores: [] },
    ]);
  });
});
