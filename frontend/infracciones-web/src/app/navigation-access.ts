import type { PageKey } from './app.types';
import type { NavigationItem } from './navigation';

const ADMIN_ONLY_PAGES = new Set<PageKey>([
  'usuarios',
  'admin-expedientes',
  'admin-operaciones',
]);

const INFRACCIONES_HIDDEN_PAGES = new Set<PageKey>([
  'encierros-vehiculos',
  'importaciones',
  'catalogos',
  ...ADMIN_ONLY_PAGES,
]);

// Mantener estas listas alineadas con CAPTURE_ROLES e IMPORT_ROLES del backend.
const CAPTURE_ROLES = new Set(['ADMIN', 'SECCION_PRIMERA', 'INFRACCIONES', 'OPERADOR']);
const IMPORT_ROLES = new Set(['ADMIN', 'SECCION_PRIMERA', 'OPERADOR']);
// PAYMENT_ROLES, RELEASE_ROLES, YARD_ENTRY_ROLES y YARD_ROLES del backend.
const OPERATION_ROLES: Record<OperacionOperativa, ReadonlySet<string>> = {
  retencion: new Set(['ADMIN', 'INFRACCIONES', 'OPERADOR']),
  pago: new Set(['ADMIN', 'INFRACCIONES', 'OPERADOR']),
  liberacion: new Set(['ADMIN', 'INFRACCIONES', 'LIBERACIONES', 'OPERADOR']),
  salida: new Set(['ADMIN', 'ENCIERRO', 'OPERADOR']),
};

const ENCIERRO_NAVIGATION_PAGES = new Set<PageKey>([
  'infracciones',
  'reportes-infracciones',
  'flujo-operativo',
  'encierros-vehiculos',
]);

// "salida" no aparece en el menu: se abre desde una accion del flujo.
const ENCIERRO_ALLOWED_PAGES = new Set<PageKey>([
  ...ENCIERRO_NAVIGATION_PAGES,
  'salida',
]);

export function getDefaultPageForRole(roleName?: string | null): PageKey {
  return roleName?.toUpperCase() === 'ENCIERRO' ? 'infracciones' : 'dashboard';
}

export function canAccessPageForRole(
  roleName: string | null | undefined,
  page: PageKey,
): boolean {
  const role = roleName?.toUpperCase();

  if (role === 'ADMIN') {
    return true;
  }

  if (role === 'ENCIERRO') {
    return ENCIERRO_ALLOWED_PAGES.has(page);
  }

  if (page === 'retencion' || page === 'pago' || page === 'liberacion' || page === 'salida') {
    return canPerformOperationForRole(role, page);
  }

  if (role === 'INFRACCIONES') {
    return !INFRACCIONES_HIDDEN_PAGES.has(page);
  }

  if (page === 'nueva-infraccion') return CAPTURE_ROLES.has(role ?? '');
  if (page === 'importaciones') return IMPORT_ROLES.has(role ?? '');

  return !ADMIN_ONLY_PAGES.has(page);
}

export function getVisibleNavigationItems(
  items: NavigationItem[],
  roleName?: string | null,
): NavigationItem[] {
  if (roleName?.toUpperCase() === 'ENCIERRO') {
    return items.filter((item) => ENCIERRO_NAVIGATION_PAGES.has(item.key));
  }

  return items.filter((item) => canAccessPageForRole(roleName, item.key));
}

export type OperacionOperativa = 'retencion' | 'pago' | 'liberacion' | 'salida';

export function canPerformOperationForRole(
  roleName: string | undefined,
  type: OperacionOperativa,
): boolean {
  return OPERATION_ROLES[type].has(roleName?.toUpperCase() ?? '');
}
