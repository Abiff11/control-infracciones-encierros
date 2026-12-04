import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { verifyPassword } from '../../common/security/password-hasher';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Rol } from '../roles/entities/rol.entity';
import type { UsuarioResponseDto } from './dto/usuario-response.dto';
import { Usuario } from './entities/usuario.entity';
import { UsuariosService } from './usuarios.service';

describe('UsuariosService con hashes excluidos de consultas ordinarias', () => {
  const rol = Object.assign(new Rol(), {
    idRol: 3,
    nombreRol: 'CONSULTA',
  });
  const actorId = 25;
  const transactionalRepo = {
    save: jest.fn<Promise<Usuario>, [Usuario]>(),
  };
  const manager = {
    withRepository: jest.fn(() => transactionalRepo),
  };
  const transaction = jest.fn(
    (callback: (m: typeof manager) => Promise<UsuarioResponseDto>) =>
      callback(manager),
  );
  const usuariosRepo = {
    manager: { transaction },
    findOne: jest.fn(),
    create: jest.fn((data: Partial<Usuario>) =>
      Object.assign(new Usuario(), data),
    ),
    save: jest.fn<Promise<Usuario>, [Usuario]>(),
  };
  const rolesRepo = { findOne: jest.fn() };
  const auditoria = {
    registrar: jest.fn<
      Promise<unknown>,
      [Parameters<AuditoriaService['registrar']>[0], unknown?]
    >(),
  };
  let service: UsuariosService;

  function buildUsuario(): Usuario {
    const usuario = Object.assign(new Usuario(), {
      idUsuario: 7,
      nombreUsuario: 'Usuario QA',
      email: 'usuario@example.test',
      rol,
      activo: true,
      authSessionVersion: 2,
      refreshTokenExpiresAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      passwordChangedAt: null,
    });
    Reflect.deleteProperty(usuario, 'passwordHash');
    Reflect.deleteProperty(usuario, 'refreshTokenHash');
    return usuario;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    rolesRepo.findOne.mockResolvedValue(rol);
    transactionalRepo.save.mockReset();
    transactionalRepo.save.mockImplementation((usuario) => Promise.resolve(usuario));
    auditoria.registrar.mockResolvedValue(undefined);
    service = new UsuariosService(
      usuariosRepo as unknown as Repository<Usuario>,
      rolesRepo as unknown as Repository<Rol>,
      auditoria as unknown as AuditoriaService,
    );
  });

  function assertAudit(
    accion: string,
    response: UsuarioResponseDto,
    before: UsuarioResponseDto | null,
  ) {
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(manager.withRepository).toHaveBeenCalledWith(usuariosRepo);
    expect(transactionalRepo.save).toHaveBeenCalledTimes(1);
    expect(usuariosRepo.save).not.toHaveBeenCalled();
    expect(auditoria.registrar).toHaveBeenCalledTimes(1);
    expect(auditoria.registrar).toHaveBeenCalledWith({
      idUsuario: actorId,
      accion,
      entidad: 'usuarios',
      entidadId: response.idUsuario,
      antesJson: before,
      despuesJson: response,
    }, manager);
    const serialized = JSON.stringify(auditoria.registrar.mock.calls[0]?.[0]);
    expect(serialized).not.toMatch(
      /"(password|passwordHash|refreshTokenHash|authSessionVersion|refreshTokenExpiresAt|failedLoginAttempts|lockedUntil|passwordChangedAt|lastLoginAt)"\s*:/u,
    );
  }

  function publicSnapshot(usuario: Usuario): UsuarioResponseDto {
    return {
      idUsuario: usuario.idUsuario,
      nombreUsuario: usuario.nombreUsuario,
      email: usuario.email,
      activo: usuario.activo,
      rol: { idRol: usuario.rol.idRol, nombreRol: usuario.rol.nombreRol },
    };
  }

  it('crea un usuario con hash persistido sin devolverlo en el DTO', async () => {
    const usuario = buildUsuario();
    usuariosRepo.findOne.mockResolvedValueOnce(null).mockResolvedValue(usuario);
    transactionalRepo.save.mockImplementation((item) =>
      Promise.resolve(Object.assign(item, { idUsuario: 7 })),
    );
    const password = 'frase sintetica de acceso QA';

    const response = await service.create({
      nombreUsuario: usuario.nombreUsuario,
      email: usuario.email,
      idRol: rol.idRol,
      password,
    }, actorId);

    const saved = transactionalRepo.save.mock.calls[0]?.[0];
    expect(saved?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(saved?.passwordHash ?? '', password)).toBe(true);
    expect(response).not.toHaveProperty('passwordHash');
    expect(response).not.toHaveProperty('refreshTokenHash');
    assertAudit('CREAR_USUARIO', response, null);
  });

  it('edita el nombre sin asignar ni borrar los hashes no seleccionados', async () => {
    const usuario = buildUsuario();
    const before = publicSnapshot(usuario);
    const expiration = usuario.refreshTokenExpiresAt;
    usuariosRepo.findOne.mockResolvedValue(usuario);

    const response = await service.update(7, { nombreUsuario: 'QA editado' }, actorId);

    const saved = transactionalRepo.save.mock.calls[0]?.[0];
    expect(saved?.nombreUsuario).toBe('QA editado');
    expect(saved?.passwordHash).toBeUndefined();
    expect(saved?.refreshTokenHash).toBeUndefined();
    expect(saved?.authSessionVersion).toBe(2);
    expect(saved?.refreshTokenExpiresAt).toBe(expiration);
    expect(saved?.passwordChangedAt).toBeNull();
    expect(response.nombreUsuario).toBe('QA editado');
    expect(response).not.toHaveProperty('passwordHash');
    expect(response).not.toHaveProperty('refreshTokenHash');
    assertAudit('EDITAR_USUARIO', response, before);
  });

  it('cambia la contraseña y revoca la sesion aunque los hashes no se hayan seleccionado', async () => {
    const usuario = buildUsuario();
    const before = publicSnapshot(usuario);
    usuariosRepo.findOne.mockResolvedValue(usuario);
    const password = 'otra frase sintetica segura QA';

    const response = await service.update(7, { password }, actorId);

    const saved = transactionalRepo.save.mock.calls[0]?.[0];
    expect(saved?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(saved?.passwordHash ?? '', password)).toBe(true);
    expect(saved?.passwordChangedAt).toBeInstanceOf(Date);
    expect(saved?.authSessionVersion).toBe(3);
    expect(saved?.refreshTokenHash).toBeNull();
    expect(saved?.refreshTokenExpiresAt).toBeNull();
    expect(response).not.toHaveProperty('passwordHash');
    expect(response).not.toHaveProperty('refreshTokenHash');
    assertAudit('EDITAR_USUARIO', response, before);
  });

  it('revoca la sesion al cambiar el correo sin cargar ni borrar la contraseña', async () => {
    const usuario = buildUsuario();
    const before = publicSnapshot(usuario);
    usuariosRepo.findOne.mockResolvedValueOnce(usuario).mockResolvedValueOnce(null);

    const response = await service.update(7, { email: 'nuevo@example.test' }, actorId);

    const saved = transactionalRepo.save.mock.calls[0]?.[0];
    expect(saved?.email).toBe('nuevo@example.test');
    expect(saved?.passwordHash).toBeUndefined();
    expect(saved?.authSessionVersion).toBe(3);
    expect(saved?.refreshTokenHash).toBeNull();
    expect(saved?.refreshTokenExpiresAt).toBeNull();
    assertAudit('EDITAR_USUARIO', response, before);
  });

  it('desactiva y revoca la sesion sin modificar la contraseña', async () => {
    const usuario = buildUsuario();
    const before = publicSnapshot(usuario);
    usuariosRepo.findOne.mockResolvedValue(usuario);

    const response = await service.deactivate(7, actorId);

    const saved = transactionalRepo.save.mock.calls[0]?.[0];
    expect(saved?.activo).toBe(false);
    expect(saved?.passwordHash).toBeUndefined();
    expect(saved?.authSessionVersion).toBe(3);
    expect(saved?.refreshTokenHash).toBeNull();
    expect(saved?.refreshTokenExpiresAt).toBeNull();
    assertAudit('DESACTIVAR_USUARIO', response, before);
  });

  it('impide la autodesactivacion sin iniciar una transaccion', async () => {
    usuariosRepo.findOne.mockResolvedValue(buildUsuario());
    await expect(service.deactivate(7, 7)).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction).not.toHaveBeenCalled();
    expect(transactionalRepo.save).not.toHaveBeenCalled();
    expect(auditoria.registrar).not.toHaveBeenCalled();
  });

  it('propaga el fallo de auditoria para abortar la modificacion del usuario', async () => {
    usuariosRepo.findOne.mockResolvedValue(buildUsuario());
    auditoria.registrar.mockRejectedValueOnce(new Error('Auditoria QA no disponible'));

    await expect(
      service.update(7, { nombreUsuario: 'QA editado' }, actorId),
    ).rejects.toThrow('Auditoria QA no disponible');

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transactionalRepo.save).toHaveBeenCalledTimes(1);
    expect(auditoria.registrar).toHaveBeenCalledTimes(1);
    expect(usuariosRepo.save).not.toHaveBeenCalled();
  });

  it('no registra auditoria si falla la persistencia del usuario', async () => {
    usuariosRepo.findOne.mockResolvedValue(buildUsuario());
    transactionalRepo.save.mockRejectedValueOnce(new Error('Usuario QA no guardado'));

    await expect(service.deactivate(7, actorId)).rejects.toThrow(
      'Usuario QA no guardado',
    );
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(auditoria.registrar).not.toHaveBeenCalled();
    expect(usuariosRepo.save).not.toHaveBeenCalled();
  });
});
