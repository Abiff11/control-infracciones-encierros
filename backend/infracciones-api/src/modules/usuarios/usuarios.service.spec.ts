import { Repository } from 'typeorm';

import { verifyPassword } from '../../common/security/password-hasher';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Rol } from '../roles/entities/rol.entity';
import { Usuario } from './entities/usuario.entity';
import { UsuariosService } from './usuarios.service';

describe('UsuariosService con hashes excluidos de consultas ordinarias', () => {
  const rol = Object.assign(new Rol(), {
    idRol: 3,
    nombreRol: 'CONSULTA',
  });
  const usuariosRepo = {
    findOne: jest.fn(),
    create: jest.fn((data: Partial<Usuario>) =>
      Object.assign(new Usuario(), data),
    ),
    save: jest.fn<Promise<Usuario>, [Usuario]>(),
  };
  const rolesRepo = { findOne: jest.fn() };
  const auditoria = { registrar: jest.fn() };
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
    usuariosRepo.save.mockImplementation((usuario) => Promise.resolve(usuario));
    auditoria.registrar.mockResolvedValue(undefined);
    service = new UsuariosService(
      usuariosRepo as unknown as Repository<Usuario>,
      rolesRepo as unknown as Repository<Rol>,
      auditoria as unknown as AuditoriaService,
    );
  });

  it('crea un usuario con hash persistido sin devolverlo en el DTO', async () => {
    const usuario = buildUsuario();
    usuariosRepo.findOne.mockResolvedValueOnce(null).mockResolvedValue(usuario);
    usuariosRepo.save.mockImplementation((item) =>
      Promise.resolve(Object.assign(item, { idUsuario: 7 })),
    );
    const password = 'frase sintetica de acceso QA';

    const response = await service.create({
      nombreUsuario: usuario.nombreUsuario,
      email: usuario.email,
      idRol: rol.idRol,
      password,
    });

    const saved = usuariosRepo.save.mock.calls[0]?.[0];
    expect(saved?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(saved?.passwordHash ?? '', password)).toBe(true);
    expect(response).not.toHaveProperty('passwordHash');
    expect(response).not.toHaveProperty('refreshTokenHash');
  });

  it('edita el nombre sin asignar ni borrar los hashes no seleccionados', async () => {
    const usuario = buildUsuario();
    usuariosRepo.findOne.mockResolvedValue(usuario);

    const response = await service.update(7, { nombreUsuario: 'QA editado' });

    const saved = usuariosRepo.save.mock.calls[0]?.[0];
    expect(saved?.nombreUsuario).toBe('QA editado');
    expect(saved?.passwordHash).toBeUndefined();
    expect(saved?.refreshTokenHash).toBeUndefined();
    expect(saved?.authSessionVersion).toBe(2);
    expect(response.nombreUsuario).toBe('QA editado');
    expect(response).not.toHaveProperty('passwordHash');
    expect(response).not.toHaveProperty('refreshTokenHash');
  });

  it('cambia la contraseña y revoca la sesion aunque los hashes no se hayan seleccionado', async () => {
    const usuario = buildUsuario();
    usuariosRepo.findOne.mockResolvedValue(usuario);
    const password = 'otra frase sintetica segura QA';

    const response = await service.update(7, { password });

    const saved = usuariosRepo.save.mock.calls[0]?.[0];
    expect(saved?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(saved?.passwordHash ?? '', password)).toBe(true);
    expect(saved?.passwordChangedAt).toBeInstanceOf(Date);
    expect(saved?.authSessionVersion).toBe(3);
    expect(saved?.refreshTokenHash).toBeNull();
    expect(saved?.refreshTokenExpiresAt).toBeNull();
    expect(response).not.toHaveProperty('passwordHash');
    expect(response).not.toHaveProperty('refreshTokenHash');
  });
});
