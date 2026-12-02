// Cobertura complementaria Fase B: navegador real y API real, sin datos operativos.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import pg from 'pg';

const role = process.env.QA_ROLE;
const roles = ['ADMIN', 'SECCION_PRIMERA', 'INFRACCIONES', 'LIBERACIONES', 'ENCIERRO', 'CONSULTA', 'OPERADOR'];
assert(process.env.GITHUB_ACTIONS === 'true' && process.env.NODE_ENV === 'test');
assert(process.env.DB_HOST === '127.0.0.1' && process.env.DB_DATABASE === 'h05_role_qa');
assert(roles.includes(role));
const output = process.env.QA_EVIDENCE;
const password = process.env.ADMIN_PASSWORD;
const email = process.env.ADMIN_EMAIL;
assert(output && password && email && process.env.QA_PLAYWRIGHT_DIR);
mkdirSync(output, { recursive: true });
const require = createRequire(join(process.env.QA_PLAYWRIGHT_DIR, 'package.json'));
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:3000';
const web = 'http://127.0.0.1:5173';
const evidence = [];
const capture = ['ADMIN', 'SECCION_PRIMERA', 'INFRACCIONES', 'OPERADOR'];
const imports = ['ADMIN', 'SECCION_PRIMERA', 'OPERADOR'];
const payment = ['ADMIN', 'INFRACCIONES', 'OPERADOR'];
const release = ['ADMIN', 'INFRACCIONES', 'LIBERACIONES', 'OPERADOR'];
const yard = ['ADMIN', 'ENCIERRO', 'OPERADOR'];
const inventory = roles.filter((r) => r !== 'INFRACCIONES');

function record(id, expected, actual, channel) {
  const status = expected === actual ? 'PASS' : 'FAIL';
  evidence.push({ id, role, channel, expected, actual, status });
  console.log('RBAC', role, id, status, 'expected=' + expected, 'actual=' + actual);
}
const client = new pg.Client({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  database: process.env.DB_DATABASE, user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD,
});
const tables = ['infracciones', 'infractor', 'vehiculo', 'retencion_vehiculo', 'pago_infraccion', 'liberacion_vehiculo', 'salida_vehiculo'];
async function counts() {
  const result = {};
  for (const table of tables) result[table] = Number((await client.query('SELECT count(*) AS total FROM ' + table)).rows[0].total);
  return result;
}
let browser;
try {
  await client.connect();
  const before = await counts();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto(web);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  const loginResult = page.waitForResponse((r) => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const login = await loginResult;
  record('login', 201, login.status(), 'browser');
  assert(login.ok(), 'No se pudo autenticar cuenta sintetica');
  const payload = await login.json();
  record('rol autenticado', role, payload.usuario?.rol?.nombreRol, 'browser');
  assert(typeof payload.accessToken === 'string', 'Sin access token');
  let visualReady = false;
  try {
    const sidebar = page.locator('.institutional-sidebar');
    await sidebar.waitFor({ state: 'visible', timeout: 30000 });
    await sidebar.hover({ position: { x: 20, y: 20 } });
    const nav = page.getByRole('navigation', { name: 'Menu principal' });
    await nav.waitFor({ state: 'visible', timeout: 30000 });
    const expectedNav = [
      ['Dashboard', role !== 'ENCIERRO'],
      ['Control operativo', true],
      ['Reportes de infracciones', true],
      ['Flujo operativo', true],
      ['Nueva infraccion', capture.includes(role)],
      ['Inventario de encierros', inventory.includes(role)],
      ['Importaciones', imports.includes(role)],
      ['Usuarios', role === 'ADMIN'],
      ['Administrar expedientes', role === 'ADMIN'],
      ['Corregir operaciones', role === 'ADMIN'],
    ];
    for (const [label, expected] of expectedNav) {
      record('menu ' + label, expected, await nav.getByRole('button', { name: label, exact: true }).isVisible(), 'browser');
    }
    await page.screenshot({ path: join(output, 'menu.png'), fullPage: true });
    visualReady = true;
  } catch (error) {
    evidence.push({ id: 'menu visual', role, channel: 'browser', status: 'BLOCKED', reason: error.name });
    console.log('RBAC', role, 'menu visual BLOCKED', error.name);
    console.log('DOM_STATE', JSON.stringify({
      sidebar: await page.locator('.institutional-sidebar').count(),
      nav: await page.locator('.sidebar-nav').count(),
      login: await page.locator('.login-access-form').count(),
    }));
    await page.screenshot({ path: join(output, 'menu-blocked.png'), mask: [page.locator('#login-password')] }).catch(() => {});
  }
  const csrf = (await context.cookies()).find((cookie) => cookie.name === 'cie_csrf_token')?.value;
  assert(csrf, 'No se obtuvo CSRF de la sesion de navegador');
  const token = payload.accessToken;
  async function call(id, method, path, expected, form = false) {
    const headers = {
      authorization: 'Bearer ' + token,
      cookie: 'cie_csrf_token=' + encodeURIComponent(csrf),
      'x-csrf-token': csrf,
    };
    const options = { method, headers };
    if (method === 'POST') {
      if (form) {
        options.body = new FormData();
        options.body.set('anio', '2026');
      } else {
        headers['content-type'] = 'application/json';
        options.body = '{}';
      }
    }
    const response = await fetch(base + path, options);
    record(id, expected, response.status, 'http');
    await response.arrayBuffer();
  }
  await call('lectura infracciones', 'GET', '/api/infracciones/resumen/estatus', 200);
  await call('inventario', 'GET', '/api/encierros/vehiculos', inventory.includes(role) ? 200 : 403);
  await call('usuarios', 'GET', '/api/usuarios', role === 'ADMIN' ? 200 : 403);
  await call('auditoria', 'GET', '/api/auditoria', role === 'ADMIN' ? 200 : 403);
  await call('historial importaciones', 'GET', '/api/importaciones/infracciones', imports.includes(role) ? 200 : 403);
  await call('captura invalida', 'POST', '/api/infracciones', capture.includes(role) ? 400 : 403);
  await call('retencion invalida', 'POST', '/api/encierros/retenciones', payment.includes(role) ? 400 : 403);
  await call('pago invalido', 'POST', '/api/pagos', payment.includes(role) ? 400 : 403);
  await call('liberacion invalida', 'POST', '/api/liberaciones', release.includes(role) ? 400 : 403);
  await call('salida invalida', 'POST', '/api/encierros/salidas', yard.includes(role) ? 400 : 403);
  await call('salida anticipada invalida', 'POST', '/api/encierros/salidas/anticipadas', role === 'ENCIERRO' ? 400 : 403);
  await call('preview sin archivo', 'POST', '/api/importaciones/infracciones/preview', imports.includes(role) ? 400 : 403, true);
  record('integridad solicitudes invalidas', JSON.stringify(before), JSON.stringify(await counts()), 'sql');
  if (visualReady) {
    try {
      await page.locator('.institutional-sidebar').hover({ position: { x: 20, y: 20 } });
      await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
      await page.locator('#login-email').waitFor({ state: 'visible', timeout: 30000 });
      record('logout visual', true, true, 'browser');
    } catch (error) {
      evidence.push({ id: 'logout visual', role, channel: 'browser', status: 'BLOCKED', reason: error.name });
      await call('logout API', 'POST', '/api/auth/logout', 201);
    }
  } else {
    await call('logout API', 'POST', '/api/auth/logout', 201);
  }
  await call('token revocado', 'GET', '/api/infracciones/resumen/estatus', 401);
} catch (error) {
  // No volcar respuestas de login, secretos, cookies ni trazas de red.
  evidence.push({ id: 'harness', role, status: 'BLOCKED', reason: error.name });
  console.error('QA interrumpido para el rol', role, error.name);
} finally {
  await browser?.close();
  await client.end().catch(() => {});
  writeFileSync(join(output, 'results.json'), JSON.stringify(evidence, null, 2));
}
assert(evidence.length && evidence.every((item) => item.status === 'PASS'), 'Existen casos RBAC fallidos o bloqueados');
