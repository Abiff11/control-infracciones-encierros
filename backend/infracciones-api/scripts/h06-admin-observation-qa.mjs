// Casos complementarios de administración y observaciones. Solo datos sintéticos.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export async function runAdminObservationQa({check,rows,counts,tables,request,json,base,output}) {
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.DB_DATABASE,'h06_functional_qa');
  assert.equal(base,'http://127.0.0.1:3000/api');
  const password=randomBytes(32).toString('hex');
  const accounts={};
  let yard, reader;
  async function login(email,pw,expected) {
    const preflight=await fetch(base+'/auth/token-check');
    assert.equal(preflight.status,200);
    const cookie=preflight.headers.getSetCookie().find(x=>x.startsWith('cie_csrf_token='));
    assert(cookie);
    const csrf=decodeURIComponent(cookie.split(';')[0].slice('cie_csrf_token='.length));
    const response=await fetch(base+'/auth/login',{method:'POST',headers:{'content-type':'application/json',cookie:'cie_csrf_token='+encodeURIComponent(csrf),'x-csrf-token':csrf},body:JSON.stringify({email,password:pw})});
    assert.equal(response.status,expected,'login de cuenta sintetica');
    if(expected!==201) return null;
    const data=await response.json();
    assert(typeof data.accessToken==='string');
    return {token:data.accessToken,csrf,role:data.usuario.rol.nombreRol};
  }
  async function actorRequest(actor,path,method='GET',body,expected=200) {
    const headers={authorization:'Bearer '+actor.token,cookie:'cie_csrf_token='+encodeURIComponent(actor.csrf),'x-csrf-token':actor.csrf};
    if(body!==undefined) headers['content-type']='application/json';
    const response=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
    assert.equal(response.status,expected,method+' '+path);
    return response;
  }
  await check('QA-01 y QA-11 administracion de cuentas y rechazo de credenciales',async()=>{
    const roles=await rows("SELECT id_rol,nombre_rol FROM rol WHERE nombre_rol IN ('ENCIERRO','CONSULTA')");
    assert.equal(roles.length,2);
    for(const role of roles) {
      const email='h06-extra-'+role.nombre_rol.toLowerCase()+'@example.test';
      const data={nombreUsuario:'QA '+role.nombre_rol,email,password,idRol:role.id_rol,activo:true};
      const user=await json('/usuarios','POST',data,201);
      assert.equal(user.rol.nombreRol,role.nombre_rol);
      assert.equal(user.activo,true);
      assert(!JSON.stringify(user).includes(password));
      assert(!Object.hasOwn(user,'passwordHash'));
      accounts[role.nombre_rol]={email,id:user.idUsuario,roleId:role.id_rol};
      if(role.nombre_rol==='CONSULTA') await request('/usuarios','POST',data,409);
    }
    const admin=(await rows('SELECT id_usuario FROM usuarios WHERE email=$1',[process.env.ADMIN_EMAIL]))[0];
    await request('/usuarios/'+admin.id_usuario,'DELETE',undefined,403);
    await request('/usuarios/'+admin.id_usuario,'PATCH',{idRol:accounts.CONSULTA.roleId},403);
    await login(accounts.CONSULTA.email,randomBytes(32).toString('hex'),401);
    const failed=await rows("SELECT reason FROM auth_login_attempts WHERE email=$1 AND success=false ORDER BY created_at DESC LIMIT 1",[accounts.CONSULTA.email]);
    assert.equal(failed[0].reason,'PASSWORD_INVALID');
    reader=await login(accounts.CONSULTA.email,password,201);
    yard=await login(accounts.ENCIERRO.email,password,201);
    assert.equal(reader.role,'CONSULTA');
    assert.equal(yard.role,'ENCIERRO');
    await actorRequest(reader,'/usuarios','GET',undefined,403);
    await actorRequest(yard,'/usuarios','GET',undefined,403);
    const edited=await json('/usuarios/'+accounts.CONSULTA.id,'PATCH',{nombreUsuario:'QA CONSULTA EDITADA'});
    assert.equal(edited.nombreUsuario,'QA CONSULTA EDITADA');
    const deactivated=await json('/usuarios/'+accounts.CONSULTA.id,'DELETE');
    assert.equal(deactivated.activo,false);
    await actorRequest(reader,'/infracciones/resumen/estatus','GET',undefined,401);
    await login(accounts.CONSULTA.email,password,401);
    const status=await rows('SELECT email,activo FROM usuarios ORDER BY email');
    assert.equal(status.length,3);
    assert.equal(status.filter(u=>u.activo).length,2);
    const audit=await rows("SELECT accion FROM auditoria WHERE entidad='usuarios' AND entidad_id=$1",[String(accounts.CONSULTA.id)]);
    for(const action of ['CREAR_USUARIO','EDITAR_USUARIO','DESACTIVAR_USUARIO']) assert(audit.some(a=>a.accion===action));
    return {created:2,duplicate:409,selfDeactivate:403,lastAdmin:403,badPassword:401,revoked:401,roles:status};
  });
  await check('QA-10 observaciones de salida anticipada y permisos efectivos',async()=>{
    const fixture=(await rows("SELECT i.id_infraccion,v.id_vehiculo,v.color,v.placas FROM infracciones i JOIN vehiculo v ON v.id_vehiculo=i.id_vehiculo WHERE i.folio_infraccion='H06-QA-001'"))[0];
    assert.equal(fixture.color,'BLANCO');
    const encierro=(await rows('SELECT id_encierro FROM encierro ORDER BY id_encierro LIMIT 1'))[0];
    const retencion=await json('/encierros/retenciones','POST',{idInfraccion:fixture.id_infraccion,idEncierro:encierro.id_encierro,recibidoPor:'QA H06',fechaIngreso:'2026-11-23T11:00:00'},201);
    const payload={idRetencionVehiculo:retencion.idRetencionVehiculo,folioLiberacionPresentado:'H06-QA-DOC-001',placasCotejadas:'H06-QA-ALT',datosVehiculoCotejados:{color:'AZUL'},autorizacionDocumentalVerificada:true,nombrePropietarioDeclarado:'PROPIETARIO SINTETICO',validadoPor:'QA ENCIERRO',personaRecibeVehiculo:'RECEPTOR SINTETICO',fechaSalida:'2026-11-23T12:00:00'};
    await request('/encierros/salidas/anticipadas','POST',payload,403);
    const before=await counts(['salida_vehiculo','observacion_expediente']);
    await actorRequest(yard,'/encierros/salidas/anticipadas','POST',payload,400);
    assert.deepEqual(await counts(['salida_vehiculo','observacion_expediente']),before);
    const result=await actorRequest(yard,'/encierros/salidas/anticipadas','POST',{...payload,discrepanciaMenor:{motivo:'Diferencias sinteticas para QA',referenciaEvidencia:'EVIDENCIA-QA-001'}},201);
    const salida=await result.json();
    assert(Number(salida.idSalidaVehiculo)>0);
    const pending=await json('/encierros/observaciones/pendientes?idInfraccion='+fixture.id_infraccion);
    assert.equal(pending.meta.total,2);
    const color=pending.data.find(x=>x.campoObservado==='COLOR');
    const plates=pending.data.find(x=>x.campoObservado==='PLACAS');
    assert(color&&plates);
    assert.equal(color.valorOriginal,'BLANCO');
    assert.equal(color.valorReportado,'AZUL');
    assert.equal((await rows('SELECT color FROM vehiculo WHERE id_vehiculo=$1',[fixture.id_vehiculo]))[0].color,'BLANCO');
    const resolution={decision:'CORREGIR',resolucion:'Correccion verificada con evidencia sintetica'};
    await actorRequest(yard,'/encierros/observaciones/'+color.idObservacion,'PATCH',resolution,403);
    await request('/encierros/observaciones/'+plates.idObservacion,'PATCH',resolution,400);
    const corrected=await json('/encierros/observaciones/'+color.idObservacion,'PATCH',resolution);
    assert.equal(corrected.estatus,'CORREGIDA');
    const rejected=await json('/encierros/observaciones/'+plates.idObservacion,'PATCH',{decision:'RECHAZAR',resolucion:'No se modifica la placa sin autorizacion administrativa'});
    assert.equal(rejected.estatus,'RECHAZADA');
    await request('/encierros/observaciones/'+color.idObservacion,'PATCH',resolution,409);
    assert.equal((await json('/encierros/observaciones/pendientes?idInfraccion='+fixture.id_infraccion)).meta.total,0);
    const vehicle=(await rows('SELECT color,placas FROM vehiculo WHERE id_vehiculo=$1',[fixture.id_vehiculo]))[0];
    assert.equal(vehicle.color,'AZUL');
    assert.equal(vehicle.placas,fixture.placas);
    const obs=await rows('SELECT campo_observado,estatus,id_salida_vehiculo FROM observacion_expediente WHERE id_infraccion=$1 ORDER BY campo_observado',[fixture.id_infraccion]);
    assert.deepEqual(obs.map(x=>[x.campo_observado,x.estatus]),[['COLOR','CORREGIDA'],['PLACAS','RECHAZADA']]);
    assert(obs.every(x=>x.id_salida_vehiculo===salida.idSalidaVehiculo));
    const audit=await rows("SELECT accion FROM auditoria WHERE entidad='observacion_expediente' AND entidad_id=ANY($1::text[])",[[String(color.idObservacion),String(plates.idObservacion)]]);
    assert(audit.some(a=>a.accion==='OBSERVACION_EXPEDIENTE_CORREGIDA'));
    assert(audit.some(a=>a.accion==='OBSERVACION_EXPEDIENTE_RECHAZADA'));
    return {salida:salida.idSalidaVehiculo,observaciones:obs,vehicle,unauthorized:403,unsupportedCorrection:400,duplicateResolution:409};
  });
  await check('QA-07 administracion de expediente y version optimista',async()=>{
    const fixture=(await rows("SELECT id_infraccion FROM infracciones WHERE folio_infraccion='H06-QA-006'"))[0];
    const path='/infracciones/'+fixture.id_infraccion;
    await actorRequest(yard,path+'/admin','GET',undefined,403);
    const original=await json(path+'/admin');
    const change={versionExpediente:original.versionExpediente,motivoEdicion:'Validacion de control optimista H06',infraccion:{observaciones:'QA H06 EDICION ADMIN'}};
    const updated=await json(path,'PATCH',change);
    assert.notEqual(updated.versionExpediente,original.versionExpediente);
    await request(path,'PATCH',change,409);
    assert.equal((await rows('SELECT observaciones FROM infracciones WHERE id_infraccion=$1',[fixture.id_infraccion]))[0].observaciones,'QA H06 EDICION ADMIN');
    const audit=await rows("SELECT accion FROM auditoria WHERE entidad_id=$1 AND accion='INFRACCION_EDITADA_ADMIN'",[String(fixture.id_infraccion)]);
    assert.equal(audit.length,1);
    return {id:fixture.id_infraccion,update:200,staleVersion:409,forbidden:403};
  });
  await check('QA-12 conciliacion final con usuarios y observaciones',async()=>{
    const final=await counts(await tables());
    const expected={infracciones:4,infractor:4,vehiculo:4,retencion_vehiculo:1,pago_infraccion:0,liberacion_vehiculo:0,salida_vehiculo:1,observacion_expediente:2,importacion_infracciones:4,usuarios:3,migrations:36};
    for(const [t,n] of Object.entries(expected))assert.equal(final[t],n,t);
    const duplicates=await rows('SELECT folio_infraccion FROM infracciones GROUP BY folio_infraccion HAVING COUNT(*)>1');
    assert.equal(duplicates.length,0);
    const orphan=await rows('SELECT COUNT(*)::int AS n FROM observacion_expediente o LEFT JOIN salida_vehiculo s ON s.id_salida_vehiculo=o.id_salida_vehiculo LEFT JOIN infracciones i ON i.id_infraccion=o.id_infraccion LEFT JOIN retencion_vehiculo r ON r.id_retencion_vehiculo=s.id_retencion_vehiculo WHERE s.id_salida_vehiculo IS NULL OR i.id_infraccion IS NULL OR r.id_infraccion IS DISTINCT FROM o.id_infraccion');
    assert.equal(orphan[0].n,0);
    const catalog=await rows('SELECT count(*)::int AS n FROM delegacion WHERE activo');
    assert.equal(catalog[0].n,46);
    writeFileSync(join(output,'final-extended.json'),JSON.stringify(final,null,2));
    return {counts:final,duplicates:0,orphanObservations:0,activeDelegations:46};
  });
}
