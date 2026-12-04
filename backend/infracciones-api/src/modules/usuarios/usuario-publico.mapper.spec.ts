import { Rol } from '../roles/entities/rol.entity';
import { Usuario } from './entities/usuario.entity';
import { toUsuarioPublico } from './usuario-publico.mapper';

describe('toUsuarioPublico', () => {
  const identidad = { idUsuario: 7, nombreUsuario: 'Usuario QA' };

  function buildUsuario(): Usuario {
    return Object.assign(new Usuario(), {
      ...identidad,
      email: 'usuario@example.test',
      rol: Object.assign(new Rol(), { idRol: 1, nombreRol: 'ADMIN' }),
      activo: true,
      passwordHash: 'hash-sintetico-no-real',
      refreshTokenHash: 'refresh-hash-sintetico-no-real',
      authSessionVersion: 3,
      refreshTokenExpiresAt: new Date('2026-12-04T18:00:00.000Z'),
      failedLoginAttempts: 2,
      lockedUntil: null,
      lastLoginAt: new Date('2026-12-04T15:00:00.000Z'),
      passwordChangedAt: new Date('2026-12-01T15:00:00.000Z'),
    });
  }

  it('proyecta una entidad completa a la identidad operativa permitida', () => {
    const usuario = buildUsuario();

    expect(toUsuarioPublico(usuario)).toStrictEqual(identidad);
  });

  it('acepta una consulta que selecciono exclusivamente ID y nombre', () => {
    expect(toUsuarioPublico(identidad)).toStrictEqual(identidad);
  });

  it('omite ambos hashes aunque se hayan seleccionado explicitamente', () => {
    const resultado = toUsuarioPublico(buildUsuario());

    expect(resultado).not.toHaveProperty('passwordHash');
    expect(resultado).not.toHaveProperty('refreshTokenHash');
    expect(resultado).toStrictEqual(identidad);
  });

  it('omite metadatos internos de autenticacion, correo, rol y estado', () => {
    const resultado = toUsuarioPublico(buildUsuario());

    for (const campo of [
      'authSessionVersion',
      'refreshTokenExpiresAt',
      'failedLoginAttempts',
      'lockedUntil',
      'lastLoginAt',
      'passwordChangedAt',
      'email',
      'rol',
      'activo',
    ]) {
      expect(resultado).not.toHaveProperty(campo);
    }
    expect(resultado).toStrictEqual(identidad);
  });

  it('excluye propiedades adicionales incluso si contienen datos anidados', () => {
    const usuario = {
      ...buildUsuario(),
      password_hash: 'sintetico',
      refresh_token_hash: 'sintetico',
      atributoFuturo: { secreto: 'sintetico' },
    };

    expect(toUsuarioPublico(usuario)).toStrictEqual(identidad);
  });

  it('no modifica la entidad original y devuelve un objeto independiente', () => {
    const usuario = buildUsuario();
    const original = { ...usuario };
    Object.freeze(usuario);

    const resultado = toUsuarioPublico(usuario);
    resultado.nombreUsuario = 'Otro nombre';

    expect(resultado).not.toBe(usuario);
    expect({ ...usuario }).toStrictEqual(original);
    expect(usuario.nombreUsuario).toBe(identidad.nombreUsuario);
  });

  it('serializa exclusivamente las dos propiedades autorizadas', () => {
    const resultado = toUsuarioPublico(buildUsuario());

    expect(JSON.stringify(resultado)).toBe(JSON.stringify(identidad));
    expect(Object.keys(resultado).sort()).toEqual([
      'idUsuario',
      'nombreUsuario',
    ]);
  });
});
