import { describe, expect, it } from 'vitest';

import { NAV_ITEMS } from './navigation';
import {
  canAccessPageForRole,
  canPerformOperationForRole,
  getDefaultPageForRole,
  getVisibleNavigationItems,
} from './navigation-access';
import type { PageKey } from './app.types';

describe('navegacion para el rol ENCIERRO', () => {
  it('muestra exclusivamente los cuatro modulos autorizados', () => {
    expect(
      getVisibleNavigationItems(NAV_ITEMS, 'ENCIERRO').map((item) => item.key),
    ).toEqual([
      'infracciones',
      'reportes-infracciones',
      'flujo-operativo',
      'encierros-vehiculos',
    ]);
  });

  it('inicia en control operativo y conserva la salida como pagina interna', () => {
    expect(getDefaultPageForRole('ENCIERRO')).toBe('infracciones');
    expect(canAccessPageForRole('ENCIERRO', 'salida')).toBe(true);
    expect(getVisibleNavigationItems(NAV_ITEMS, 'ENCIERRO').some(
      (item) => item.key === 'salida',
    )).toBe(false);
  });

  it('bloquea la navegacion a paginas fuera del alcance', () => {
    const forbidden: PageKey[] = [
      'dashboard',
      'nueva-infraccion',
      'retencion',
      'pago',
      'liberacion',
      'importaciones',
      'catalogos',
      'usuarios',
      'admin-expedientes',
      'admin-operaciones',
    ];
    forbidden.forEach((page) => {
      expect(canAccessPageForRole('ENCIERRO', page)).toBe(false);
    });
  });

  it('mantiene las restricciones anteriores para INFRACCIONES y otros roles', () => {
    const infraccionesKeys = getVisibleNavigationItems(
      NAV_ITEMS,
      'INFRACCIONES',
    ).map((item) => item.key);
    expect(infraccionesKeys).not.toContain('encierros-vehiculos');
    expect(infraccionesKeys).not.toContain('catalogos');
    expect(infraccionesKeys).toContain('nueva-infraccion');

    const consultaKeys = getVisibleNavigationItems(
      NAV_ITEMS,
      'CONSULTA',
    ).map((item) => item.key);
    expect(consultaKeys).toContain('dashboard');
    expect(consultaKeys).not.toContain('usuarios');

    expect(getDefaultPageForRole('ADMIN')).toBe('dashboard');
    expect(getVisibleNavigationItems(NAV_ITEMS, 'ADMIN')).toEqual(NAV_ITEMS);
  });
});

describe('acceso a captura e importaciones según RBAC del servidor', () => {
  it.each([
    ['ADMIN', true, true],
    ['SECCION_PRIMERA', true, true],
    ['INFRACCIONES', true, false],
    ['LIBERACIONES', false, false],
    ['ENCIERRO', false, false],
    ['CONSULTA', false, false],
    ['OPERADOR', true, true],
    ['DESCONOCIDO', false, false],
    [undefined, false, false],
  ] as const)('restringe las páginas y el menú para %s', (role, capture, imports) => {
    expect(canAccessPageForRole(role, 'nueva-infraccion')).toBe(capture);
    expect(canAccessPageForRole(role, 'importaciones')).toBe(imports);
    const visible = getVisibleNavigationItems(NAV_ITEMS, role).map((item) => item.key);
    expect(visible.includes('nueva-infraccion')).toBe(capture);
    expect(visible.includes('importaciones')).toBe(imports);
  });
});

describe('permisos de operaciones conforme a los guards del backend', () => {
  it.each([
    ['ADMIN', true, true, true, true],
    ['SECCION_PRIMERA', false, false, false, false],
    ['INFRACCIONES', true, true, true, false],
    ['LIBERACIONES', false, false, true, false],
    ['ENCIERRO', false, false, false, true],
    ['CONSULTA', false, false, false, false],
    ['OPERADOR', true, true, true, true],
    ['DESCONOCIDO', false, false, false, false],
    [undefined, false, false, false, false],
  ] as const)('restringe páginas y acciones para %s', (role, entry, payment, release, exit) => {
    const operations = [
      ['retencion', entry], ['pago', payment], ['liberacion', release], ['salida', exit],
    ] as const;
    for (const [operation, expected] of operations) {
      expect(canPerformOperationForRole(role, operation)).toBe(expected);
      expect(canAccessPageForRole(role, operation)).toBe(expected);
    }
  });
});
