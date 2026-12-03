// Aceptacion funcional H06: solo runner desechable, sin datos reales.
import assert from 'node:assert/strict';
import { runAdminObservationQa } from './h06-admin-observation-qa.mjs';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import XLSX from 'xlsx';
const require = createRequire(import.meta.url);
const { EXCEL_HEADERS, EXCEL_SHEET_NAME } = require('../dist/modules/importaciones/utils/excel-infracciones-parser.js');
const { CATALOGO_TERRITORIAL_OFICIAL } = require('../dist/modules/catalogos/constants/catalogo-territorial.constants.js');
assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DB_HOST, '127.0.0.1');
assert.equal(process.env.DB_DATABASE, 'h06_functional_qa');
assert.equal(process.env.DB_SYNCHRONIZE, 'false');
assert.equal(process.env.QA_ROLE, 'ADMIN');
const output = process.env.QA_EVIDENCE;
assert(output && process.env.ADMIN_PASSWORD && process.env.ADMIN_EMAIL && process.env.QA_PLAYWRIGHT_DIR);
mkdirSync(output, { recursive: true });
const { chromium } = createRequire(join(process.env.QA_PLAYWRIGHT_DIR, 'package.json'))('playwright');
const db = new pg.Client({host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: process.env.DB_DATABASE, user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD});
const web = 'http://127.0.0.1:5173';
const base = 'http://127.0.0.1:3000/api';
const route = '/importaciones/infracciones';
const results = [];
let browser, context, page, token, csrf;
const rows = async (sql, params=[]) => (await db.query(sql, params)).rows;
const operational = ['infracciones','infractor','vehiculo','retencion_vehiculo','pago_infraccion','liberacion_vehiculo','salida_vehiculo'];
async function counts(tables = operational) {
  const result = {};
  for (const table of tables) result[table] = Number((await rows('SELECT count(*) AS n FROM public.' + '"' + table.replaceAll('"','""') + '"'))[0].n);
  return result;
}
async function check(id, run) {
  try {
    const evidence = await run();
    results.push({id, status:'PASS', evidence});
    console.log(id, 'PASS');
    return evidence;
  } catch (error) {
    results.push({id, status:'FAIL', error: error.message});
    console.log(id, 'FAIL', error.message);
    throw error;
  }
}
async function request(path, method='GET', body, expected=200, omitCsrf=false) {
  const headers = {authorization:'Bearer '+token};
  if (!omitCsrf) {
    headers.cookie = 'cie_csrf_token='+encodeURIComponent(csrf);
    headers['x-csrf-token'] = csrf;
  }
  if (body && !(body instanceof FormData)) {
    headers['content-type']='application/json';
    body=JSON.stringify(body);
  }
  const response = await fetch(base+path,{method,headers,body});
  assert.equal(response.status, expected, method+' '+path+' HTTP '+response.status);
  return response;
}
const json = async (...args) => (await request(...args)).json();
function workbook(name, data) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['CONTROL DE INFRACCIONES'],[...EXCEL_HEADERS],...data]),EXCEL_SHEET_NAME);
  const bytes = XLSX.write(book,{type:'buffer',bookType:'xlsx'});
  writeFileSync(join(output,name),bytes);
  return bytes;
}
function form(bytes,name,extra={}) {
  const f = new FormData();
  for (const [k,v] of Object.entries({anio:'2026',crearCatalogosFaltantes:'false',crearDelegacionesFaltantes:'false',...extra})) f.set(k,String(v));
  f.set('file',new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name);
  return f;
}
const tables = async () => (await rows("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name")).map(x=>x.table_name);
try {
  await db.connect();
  await check('A-01 entorno aislado', async()=>{
    const identity = (await rows('SELECT current_database() AS db,current_user AS usuario'))[0];
    assert.equal(identity.db,'h06_functional_qa');
    const list=await tables();
    assert.equal(list.length,34);
    const before=await counts(list);
    assert.equal(before.migrations,36);
    for(const t of operational) assert.equal(before[t],0,t);
    assert.equal(before.importacion_infracciones,0);
    writeFileSync(join(output,'baseline.json'),JSON.stringify(before,null,2));
    return {identity, tables:list.length, migrations:before.migrations};
  });
  await check('QA-01 acceso ADMIN Chromium',async()=>{
    browser=await chromium.launch({headless:true});
    context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
    page=await context.newPage();
    await page.goto(web);
    await page.locator('#login-email').fill(process.env.ADMIN_EMAIL);
    await page.locator('#login-password').fill(process.env.ADMIN_PASSWORD);
    const response=page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    const login=await response;
    assert.equal(login.status(),201);
    const data=await login.json();
    assert.equal(data.usuario.rol.nombreRol,'ADMIN');
    token=data.accessToken;
    csrf=(await context.cookies()).find(c=>c.name==='cie_csrf_token')?.value;
    assert(token&&csrf);
    await page.locator('.institutional-sidebar').waitFor({state:'visible',timeout:30000});
    await page.screenshot({path:join(output,'admin.png'),fullPage:true});
    await request('/infracciones/resumen/estatus');
    return {login:201,protected:200,role:'ADMIN'};
  });
  await check('QA-01 recuperacion de sesion en Chromium',async()=>{
    const refreshed=page.waitForResponse(r=>r.url().endsWith('/api/auth/refresh')&&r.request().method()==='POST');
    await page.reload();
    const response=await refreshed;
    assert.equal(response.status(),201);
    const payload=await response.json();
    assert.equal(payload.usuario.rol.nombreRol,'ADMIN');
    token=payload.accessToken;
    csrf=(await context.cookies()).find(c=>c.name==='cie_csrf_token')?.value;
    assert(token&&csrf);
    await page.locator('.institutional-sidebar').waitFor({state:'visible'});
    await request('/infracciones/resumen/estatus');
    return {refresh:201,protected:200};
  });
  async function navigate(label) {
    await page.locator('.institutional-sidebar').hover({position:{x:20,y:20}});
    await page.getByRole('navigation',{name:'Menu principal'}).getByRole('button',{name:label,exact:true}).click();
  }
  let regions, delegation;
  await check('QA-03 catalogo SQL y API exacto',async()=>{
    const expected=CATALOGO_TERRITORIAL_OFICIAL.flatMap(r=>r.delegaciones.map(d=>r.nombreRegion+' / '+d)).sort();
    regions=await json('/catalogos/regiones');
    delegation=await json('/catalogos/delegaciones');
    assert.equal(regions.length,10);
    assert.equal(delegation.length,46);
    assert.deepEqual(delegation.filter(d=>d.activo).map(d=>d.region.nombreRegion+' / '+d.nombreDelegacion).sort(),expected);
    const sql=await rows('SELECT r.nombre_region AS region,d.nombre_delegacion AS delegacion,d.id_delegacion AS id FROM delegacion d JOIN region r ON r.id_region=d.id_region WHERE d.activo');
    assert.deepEqual(sql.map(x=>x.region+' / '+x.delegacion).sort(),expected);
    assert.deepEqual(sql.map(x=>x.id).sort((a,b)=>a-b),delegation.map(x=>x.idDelegacion).sort((a,b)=>a-b));
    return {regions:regions.length,delegaciones:sql};
  });
  const plaza=regions.find(r=>r.nombreRegion==='PLAZA').idRegion;
  const cuenca=regions.find(r=>r.nombreRegion==='CUENCA').idRegion;
  const norte=regions.find(r=>r.nombreRegion==='VALLES CENTRALES ZONA NORTE').idRegion;
  await check('QA-04 filtros de delegacion por region API',async()=>{
    const a=await json('/catalogos/delegaciones?idRegion='+cuenca);
    const b=await json('/catalogos/delegaciones?idRegion='+plaza);
    assert.equal(a.length,7);
    assert(a.every(d=>d.region.idRegion===cuenca));
    assert.deepEqual(b.map(d=>d.nombreDelegacion),['CENTRO']);
    return {cuenca:a.map(d=>d.nombreDelegacion),plaza:b.map(d=>d.nombreDelegacion)};
  });
  await check('QA-04 selector dependiente en Chromium',async()=>{
    await navigate('Nueva infraccion');
    const region=page.locator('#infraccion-region');
    const deleg=page.locator('#infraccion-delegacion');
    await region.waitFor();
    assert(await deleg.isDisabled());
    await region.selectOption(String(cuenca));
    assert.deepEqual((await deleg.locator('option').allTextContents()).slice(1).sort(),delegation.filter(d=>d.region.idRegion===cuenca).map(d=>d.nombreDelegacion).sort());
    await deleg.selectOption({label:'TUXTEPEC'});
    assert.notEqual(await deleg.inputValue(),'');
    await region.selectOption(String(plaza));
    assert.equal(await deleg.inputValue(),'');
    assert.deepEqual((await deleg.locator('option').allTextContents()).slice(1),['CENTRO']);
    await page.screenshot({path:join(output,'selector-territorial.png'),fullPage:true});
    return {cuenca:7,plaza:1,cleared:true};
  });
  const motivo=(await rows("SELECT nombre_motivo FROM motivo WHERE nombre_motivo <> '0' ORDER BY id_motivo LIMIT 1"))[0].nombre_motivo;
  function row(name,folio,override={}) {
    const r=Array(EXCEL_HEADERS.length).fill(null);
    Object.assign(r,{0:name,1:folio,2:23,3:11,4:2026,5:'PRUEBA',7:'QA H06',8:'MASCULINO',10:'PARTICULAR',11:'AUTOMOVIL',12:'TSURU',13:'NISSAN',14:2020,15:'BLANCO',16:folio,20:'MUNICIPIO QA',23:'10:00:00',24:motivo,29:'SOLO INFRACCION',...override});
    return r;
  }
  const multi=workbook('multi.xlsx',[row('CENTRO','H06-QA-001'),row('TUXTEPEC','H06-QA-002'),row('EL RETIRO','H06-QA-003')]);
  let batchId;
  await check('QA-09 preview multirregional sin escrituras',async()=>{
    const before=await counts([...operational,'importacion_infracciones']);
    const preview=await json(route+'/preview','POST',form(multi,'multi.xlsx'),201);
    assert.equal(preview.totalFilas,3);
    assert.deepEqual(preview.primeras10Filas.map(x=>[x.regionResuelta,x.delegacionResuelta]),[['PLAZA','CENTRO'],['CUENCA','TUXTEPEC'],['VALLES CENTRALES ZONA NORTE','RETIRO']]);
    assert.equal(preview.erroresPreliminares.filter(x=>x.tipo==='ERROR').length,0);
    assert.deepEqual(await counts([...operational,'importacion_infracciones']),before);
    return {total:preview.totalFilas,territorios:preview.primeras10Filas.map(x=>[x.regionResuelta,x.delegacionResuelta])};
  });
  await check('QA-09 confirmar multirregional y persistencia',async()=>{
    const {importacion:b}=await json(route+'/confirmar','POST',form(multi,'multi.xlsx',{modoDuplicados:'ERROR'}),201);
    assert.equal(b.totalFilas,3);
    assert.equal(b.filasImportadas,3);
    assert.equal(b.filasConError,0);
    assert.equal(b.filasOmitidas,0);
    assert.equal(b.estado,'IMPORTADA');
    assert.equal(b.region,null);
    assert.equal(b.distribucionTerritorial.length,3);
    assert.equal(b.distribucionTerritorial.reduce((sum,x)=>sum+x.filasImportadas,0),3);
    batchId=b.idImportacionInfracciones;
    const actual=await rows('SELECT i.folio_infraccion AS folio,r.nombre_region AS region,d.nombre_delegacion AS delegacion FROM infracciones i JOIN delegacion d ON d.id_delegacion=i.id_delegacion JOIN region r ON r.id_region=d.id_region ORDER BY folio');
    assert.deepEqual(actual,[{folio:'H06-QA-001',region:'PLAZA',delegacion:'CENTRO'},{folio:'H06-QA-002',region:'CUENCA',delegacion:'TUXTEPEC'},{folio:'H06-QA-003',region:'VALLES CENTRALES ZONA NORTE',delegacion:'RETIRO'}]);
    return {batchId,distribucion:b.distribucionTerritorial,actual};
  });
  await check('QA-09 historial por region y delegacion',async()=>{
    for(const id of [plaza,cuenca,norte]) {
      const list=await json(route+'?idRegion='+id);
      assert(list.some(x=>x.idImportacionInfracciones===batchId));
    }
    const d=delegation.find(x=>x.nombreDelegacion==='CENTRO');
    const list=await json(route+'?idRegion='+plaza+'&idDelegacion='+d.idDelegacion);
    assert(list.some(x=>x.idImportacionInfracciones===batchId));
    const wrong=await json(route+'?idRegion='+cuenca+'&idDelegacion='+d.idDelegacion);
    assert(!wrong.some(x=>x.idImportacionInfracciones===batchId));
    await request(route+'/'+batchId+'/resumen');
    await request(route+'/'+batchId+'/lista-errores');
    return {batchId,regions:3,wrongAssociationExcluded:true};
  });
  await check('QA-09 omitir duplicados sin escrituras operativas',async()=>{
    const before=await counts();
    const {importacion:b}=await json(route+'/confirmar','POST',form(multi,'multi.xlsx',{modoDuplicados:'OMITIR'}),201);
    assert.equal(b.filasOmitidas,3);
    assert.equal(b.filasImportadas,0);
    assert.deepEqual(await counts(),before);
    return {id:b.idImportacionInfracciones,omitidas:b.filasOmitidas};
  });
  await check('QA-09 errores de fila y asociacion regional',async()=>{
    const bad=workbook('invalid.xlsx',[row('CENTRO','H06-QA-004'),row('TUXTEPEC','H06-QA-005',{13:'MARCA QA INEXISTENTE'}),row('TUXTEPEC',null),row('TUXTEPEC','H06-QA-002')]);
    const before=await counts();
    const {importacion:b,errores}=await json(route+'/confirmar','POST',form(bad,'invalid.xlsx',{modoDuplicados:'ERROR',idRegion:cuenca}),201);
    assert.equal(b.filasImportadas,0);
    assert.equal(b.filasConError,4);
    assert.equal(b.estado,'FALLIDA');
    assert(errores.length>=4);
    assert.deepEqual(await counts(),before);
    return {id:b.idImportacionInfracciones,errores:b.filasConError};
  });
  await check('QA-09 importacion valida de una region',async()=>{
    const single=workbook('single.xlsx',[row('TUXTEPEC','H06-QA-006')]);
    assert(single.length>0);
    await navigate('Importaciones');
    await page.locator('#importacion-anio').fill('2026');
    await page.locator('#importacion-region').selectOption(String(cuenca));
    await page.locator('#importacion-modo').selectOption('ERROR');
    await page.getByRole('checkbox',{name:/Crear catálogos faltantes/}).uncheck();
    const confirm=page.getByRole('button',{name:'Confirmar importación',exact:true});
    assert(await confirm.isDisabled());
    await page.locator('#importacion-file').setInputFiles(join(output,'single.xlsx'));
    const before=await counts([...operational,'importacion_infracciones']);
    const preview=page.waitForResponse(r=>r.url().endsWith('/api/importaciones/infracciones/preview')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Previsualizar',exact:true}).click();
    const previewResponse=await preview;
    assert.equal(previewResponse.status(),201);
    assert.equal((await previewResponse.json()).totalFilas,1);
    await page.getByRole('cell',{name:'CUENCA — TUXTEPEC',exact:true}).waitFor();
    assert.deepEqual(await counts([...operational,'importacion_infracciones']),before);
    await page.screenshot({path:join(output,'import-preview.png'),fullPage:true});
    const confirmed=page.waitForResponse(r=>r.url().endsWith('/api/importaciones/infracciones/confirmar')&&r.request().method()==='POST');
    await confirm.click();
    const response=await confirmed;
    assert.equal(response.status(),201);
    const {importacion:b}=await response.json();
    assert.equal(b.filasImportadas,1);
    assert.equal(b.filasConError,0);
    assert.equal(b.distribucionTerritorial[0].idRegion,cuenca);
    await page.getByRole('heading',{name:'single.xlsx',exact:true}).waitFor();
    await page.screenshot({path:join(output,'import-confirmed.png'),fullPage:true});
    return {id:b.idImportacionInfracciones,importadas:b.filasImportadas,channel:'Chromium'};

  });
  await check('QA-09 archivo invalido y CSRF',async()=>{
    const before=await counts([...operational,'importacion_infracciones']);
    await request(route+'/preview','POST',form(Buffer.from('not an excel'),'invalid-format.xlsx'),400);
    await request(route+'/preview','POST',form(multi,'multi.xlsx'),403,true);
    assert.deepEqual(await counts([...operational,'importacion_infracciones']),before);
    return {invalid:400,csrf:403};
  });
  await check('QA-06 y QA-08 filtros y contenido XLSX',async()=>{
    await request('/infracciones?fechaInicio=2026-12-01&fechaFin=2026-11-01','GET',undefined,400);
    const result=await request('/infracciones/reportes/excel','POST',{idRegion:cuenca,campos:['folioInfraccion','nombreRegion','nombreDelegacion']});
    const bytes=Buffer.from(await result.arrayBuffer());
    writeFileSync(join(output,'export-cuenca.xlsx'),bytes);
    const book=XLSX.read(bytes,{type:'buffer'});
    const data=XLSX.utils.sheet_to_json(book.Sheets.Infracciones,{header:1});
    assert.deepEqual(data[0],['Folio infraccion','Region','Delegacion']);
    assert.deepEqual(data.slice(1).sort((a,b)=>a[0].localeCompare(b[0])),[['H06-QA-002','CUENCA','TUXTEPEC'],['H06-QA-006','CUENCA','TUXTEPEC']]);
    return {filas:data.length-1,datos:data};
  });
  await check('QA-07 y QA-08 descarga Excel seleccionada desde navegador',async()=>{
    await navigate('Reportes de infracciones');
    await page.getByRole('checkbox',{name:'Seleccionar H06-QA-006',exact:true}).check();
    await page.getByRole('button',{name:'Generar reporte',exact:true}).click();
    const modal=page.locator('.report-modal-shell');
    await modal.getByRole('button',{name:/^Seleccionadas/}).click();
    await modal.getByRole('tab',{name:'Vista previa',exact:true}).click();
    const preview=modal.locator('#report-tabpanel-preview');
    await preview.getByRole('cell',{name:'H06-QA-006',exact:true}).first().waitFor();
    const headers=await preview.locator('thead th').allTextContents();
    const folioIndex=headers.indexOf('Folio infraccion');
    assert(folioIndex>=0);
    assert.equal(await preview.locator('tbody tr').count(),1);
    assert.equal(await preview.locator('tbody tr').first().locator('td').nth(folioIndex).innerText(),'H06-QA-006');
    await page.screenshot({path:join(output,'reporte-preview.png'),fullPage:true});
    const pending=page.waitForEvent('download');
    await modal.getByRole('button',{name:'Exportar Excel',exact:true}).click();
    const download=await pending;
    const filename=join(output,'export-seleccion.xlsx');
    await download.saveAs(filename);
    assert.equal(await download.failure(),null);
    const bytes=readFileSync(filename);
    assert(bytes.length>0,'Descarga XLSX vacia');
    const book=XLSX.read(bytes,{type:'buffer'});
    const data=XLSX.utils.sheet_to_json(book.Sheets.Infracciones,{header:1});
    assert.equal(data.length,2);
    const folio=data[0].indexOf('Folio infraccion');
    assert(folio>=0);
    assert.equal(data[1][folio],'H06-QA-006');
    return {rows:1,folio:'H06-QA-006'};
  });
  await check('QA-02 y QA-12 conciliacion posterior a importaciones',async()=>{
    const final=await counts(await tables());
    assert.equal(final.infracciones,4);
    assert.equal(final.infractor,4);
    assert.equal(final.vehiculo,4);
    assert.equal(final.importacion_infracciones,4);
    assert.equal(final.retencion_vehiculo,0);
    assert.equal(final.pago_infraccion,0);
    assert.equal(final.liberacion_vehiculo,0);
    assert.equal(final.salida_vehiculo,0);
    assert.equal(final.migrations,36);
    const dash=await json('/dashboard/resumen');
    assert.equal(dash.resumen.totalInfracciones,4);
    assert.equal(dash.resumen.totalSinRetencion,4);
    assert.equal(dash.resumen.totalVehiculosRetenidos,0);
    assert.equal(dash.ingresos.totalIngresos,0);
    writeFileSync(join(output,'final.json'),JSON.stringify(final,null,2));
    return {counts:final,dashboard:dash.resumen};
  });
  await runAdminObservationQa({check,rows,counts,tables,request,json,base,output});
  await check('QA-01 cierre visual e invalidacion de sesion',async()=>{
    const modal=page.locator('.report-modal-shell');
    const cancel=modal.getByRole('button',{name:'Cancelar',exact:true});
    if(await cancel.isVisible()) await cancel.click();
    await page.locator('.institutional-sidebar').hover({position:{x:20,y:20}});
    await page.getByRole('button',{name:'Cerrar sesión',exact:true}).click();
    await page.locator('#login-email').waitFor({state:'visible'});
    await request('/infracciones/resumen/estatus','GET',undefined,401);
    return {logout:true,revoked:401};
  });
} finally {
  writeFileSync(join(output,'results.json'),JSON.stringify(results,null,2));
  await browser?.close();
  await db.end().catch(()=>{});
}
console.log('H06_FUNCTIONAL_PASS',results.length);
