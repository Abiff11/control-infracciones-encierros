import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { getMetadataArgsStorage, Repository, type FindOneOptions } from 'typeorm';

import { AuthService } from './auth.service';
import { AuthLoginAttempt } from './entities/auth-login-attempt.entity';
import { Rol } from '../roles/entities/rol.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';

function buildUsuario(overrides: Partial<Usuario> = {}): Usuario {
  const rol = Object.assign(new Rol(), {
    idRol: 1,
    nombreRol: 'ADMIN',
  });

  return Object.assign(new Usuario(), {
    idUsuario: 1,
    nombreUsuario: 'Admin',
    email: 'admin@example.com',
    passwordHash: 'hash',
    activo: true,
    authSessionVersion: 2,
    refreshTokenHash: null,
    refreshTokenExpiresAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastLoginAt: null,
    passwordChangedAt: null,
    rol,
    ...overrides,
  });
}

describe('AuthService session revocation', () => {
  const usuariosRepositoryMock = {
    findOne: jest.fn<Promise<Usuario | null>, [FindOneOptions<Usuario>]>(),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const loginQueryBuilder = {
    leftJoinAndSelect: jest.fn(),
    addSelect: jest.fn(),
    where: jest.fn(),
    getOne: jest.fn<Promise<Usuario | null>, []>(),
  };
  const loginAttemptsRepositoryMock = {
    create: jest.fn((value: Partial<AuthLoginAttempt>) => value),
    save: jest.fn(),
  };
  const jwtServiceMock = {
    signAsync: jest.fn(),
  };
  const configServiceMock = {
    get: jest.fn((key: string, fallback?: string): string | undefined => {
      if (key === 'ACCESS_TOKEN_EXPIRES_IN') {
        return '15m';
      }
      if (key === 'REFRESH_TOKEN_EXPIRES_IN_MINUTES') {
        return '60';
      }
      return fallback;
    }),
  };

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    jwtServiceMock.signAsync.mockResolvedValue('access-token');
    loginQueryBuilder.leftJoinAndSelect.mockReturnValue(loginQueryBuilder);
    loginQueryBuilder.addSelect.mockReturnValue(loginQueryBuilder);
    loginQueryBuilder.where.mockReturnValue(loginQueryBuilder);
    usuariosRepositoryMock.createQueryBuilder.mockReturnValue(loginQueryBuilder);

    service = new AuthService(
      usuariosRepositoryMock as unknown as Repository<Usuario>,
      loginAttemptsRepositoryMock as unknown as Repository<AuthLoginAttempt>,
      jwtServiceMock as unknown as JwtService,
      configServiceMock as unknown as ConfigService,
    );
  });

  it('inicia un login con una nueva version de sesion incluida en el JWT', async () => {
    const usuario = buildUsuario({ authSessionVersion: 7 });
    jest.spyOn(service, 'validateUsuario').mockResolvedValue(usuario);
    usuariosRepositoryMock.save.mockResolvedValue(usuario);

    const session = await service.login({
      email: usuario.email,
      password: 'Password123!',
    });

    expect(usuario.authSessionVersion).toBe(8);
    expect(jwtServiceMock.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 1, sv: 8 }),
      expect.objectContaining({ expiresIn: '15m' }),
    );
    expect(session.accessToken).toBe('access-token');
    expect(usuario.refreshTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(usuario.refreshTokenExpiresAt).toBeInstanceOf(Date);
  });

  it('rehash de bcrypt a Argon2id tras autenticacion correcta sin cambiar passwordChangedAt', async () => {
    const password = 'contraseña heredada suficientemente larga';
    const passwordChangedAt = new Date('2026-01-01T00:00:00.000Z');
    const usuario = buildUsuario({
      passwordHash: await bcrypt.hash(password, 10),
      passwordChangedAt,
    });
    loginQueryBuilder.getOne.mockResolvedValue(usuario);
    usuariosRepositoryMock.save.mockResolvedValue(usuario);
    loginAttemptsRepositoryMock.save.mockResolvedValue({});

    const validated = await service.validateUsuario(usuario.email, password);

    expect(validated.passwordHash).toMatch(/^\$argon2id\$/);
    expect(validated.passwordChangedAt).toBe(passwordChangedAt);
    expect(validated.failedLoginAttempts).toBe(0);
    expect(validated.lockedUntil).toBeNull();
  });

  it('excluye ambos hashes de la seleccion ordinaria en los metadatos TypeORM', () => {
    const columns = getMetadataArgsStorage().columns.filter(
      (column) => column.target === Usuario,
    );

    for (const propertyName of ['passwordHash', 'refreshTokenHash']) {
      const column = columns.find((item) => item.propertyName === propertyName);
      expect(column?.options.select).toBe(false);
    }
  });

  it('selecciona explicitamente solo el hash necesario al verificar credenciales', async () => {
    const password = 'frase sintetica de acceso QA';
    const usuario = buildUsuario({
      passwordHash: await bcrypt.hash(password, 4),
    });
    Reflect.deleteProperty(usuario, 'refreshTokenHash');
    loginQueryBuilder.getOne.mockResolvedValue(usuario);
    usuariosRepositoryMock.save.mockResolvedValue(usuario);
    loginAttemptsRepositoryMock.save.mockResolvedValue({});

    const session = await service.login({
      email: '  ADMIN@example.com  ',
      password,
    });

    expect(usuariosRepositoryMock.createQueryBuilder).toHaveBeenCalledWith(
      'usuario',
    );
    expect(loginQueryBuilder.leftJoinAndSelect).toHaveBeenCalledWith(
      'usuario.rol',
      'rol',
    );
    expect(loginQueryBuilder.addSelect.mock.calls).toEqual([
      ['usuario.passwordHash'],
    ]);
    expect(loginQueryBuilder.where).toHaveBeenCalledWith(
      'usuario.email = :email',
      { email: 'admin@example.com' },
    );
    expect(usuariosRepositoryMock.findOne).not.toHaveBeenCalled();
    expect(session.usuario).toEqual({
      idUsuario: 1,
      nombreUsuario: 'Admin',
      email: 'admin@example.com',
      activo: true,
      rol: { idRol: 1, nombreRol: 'ADMIN' },
    });
    expect(usuario.refreshTokenHash).toBe(
      createHash('sha256').update(session.refreshToken).digest('hex'),
    );
  });

  it('conserva el rechazo de credenciales incorrectas y el bloqueo por intentos', async () => {
    const usuario = buildUsuario({
      passwordHash: await bcrypt.hash('frase sintetica de acceso QA', 4),
      failedLoginAttempts: 4,
    });
    Reflect.deleteProperty(usuario, 'refreshTokenHash');
    loginQueryBuilder.getOne.mockResolvedValue(usuario);
    usuariosRepositoryMock.save.mockResolvedValue(usuario);
    loginAttemptsRepositoryMock.save.mockResolvedValue({});

    await expect(
      service.login({ email: usuario.email, password: 'incorrecta' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(usuario.failedLoginAttempts).toBe(5);
    expect(usuario.lockedUntil).toBeInstanceOf(Date);
    expect(usuariosRepositoryMock.save).toHaveBeenCalledWith(usuario);
    expect(usuario.refreshTokenHash).toBeUndefined();
    expect(jwtServiceMock.signAsync).not.toHaveBeenCalled();
  });

  it('rechaza al usuario inexistente sin modificar el contrato de login', async () => {
    loginQueryBuilder.getOne.mockResolvedValue(null);
    loginAttemptsRepositoryMock.save.mockResolvedValue({});

    await expect(
      service.login({ email: 'inexistente@example.test', password: 'incorrecta' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(usuariosRepositoryMock.save).not.toHaveBeenCalled();
    expect(jwtServiceMock.signAsync).not.toHaveBeenCalled();
  });

  it('rota el refresh usando el hash como filtro sin recuperar hashes ocultos', async () => {
    const tokenAnterior = 'refresh-sintetico-qa';
    const usuario = buildUsuario();
    Reflect.deleteProperty(usuario, 'passwordHash');
    Reflect.deleteProperty(usuario, 'refreshTokenHash');
    usuariosRepositoryMock.findOne.mockResolvedValue(usuario);
    usuariosRepositoryMock.save.mockResolvedValue(usuario);

    const session = await service.refreshSession(tokenAnterior);

    const options = usuariosRepositoryMock.findOne.mock.calls[0]?.[0];
    expect(options?.where).toHaveProperty(
      'refreshTokenHash',
      createHash('sha256').update(tokenAnterior).digest('hex'),
    );
    expect(options?.select).toBeUndefined();
    expect(usuariosRepositoryMock.createQueryBuilder).not.toHaveBeenCalled();
    expect(usuario.passwordHash).toBeUndefined();
    expect(session.refreshToken).not.toBe(tokenAnterior);
    expect(usuario.refreshTokenHash).toBe(
      createHash('sha256').update(session.refreshToken).digest('hex'),
    );
    expect(usuariosRepositoryMock.save).toHaveBeenCalledWith(usuario);
    expect(session.usuario).not.toHaveProperty('passwordHash');
    expect(session.usuario).not.toHaveProperty('refreshTokenHash');
  });

  it('rechaza un access token cuya version ya fue revocada', async () => {
    usuariosRepositoryMock.findOne.mockResolvedValue(
      buildUsuario({ authSessionVersion: 5 }),
    );

    await expect(
      service.findActiveUsuarioByIdOrFail(1, 4),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('acepta la version de sesion vigente para un usuario activo', async () => {
    const usuario = buildUsuario({ authSessionVersion: 5 });
    Reflect.deleteProperty(usuario, 'passwordHash');
    Reflect.deleteProperty(usuario, 'refreshTokenHash');
    usuariosRepositoryMock.findOne.mockResolvedValue(usuario);

    await expect(service.findActiveUsuarioByIdOrFail(1, 5)).resolves.toBe(
      usuario,
    );
    expect(usuariosRepositoryMock.findOne).toHaveBeenCalledWith({
      where: { idUsuario: 1 },
      relations: { rol: true },
    });
    expect(usuariosRepositoryMock.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('logout ejecuta la revocacion persistente de la sesion', async () => {
    const queryBuilder = {
      update: jest.fn(),
      set: jest.fn(),
      where: jest.fn(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    queryBuilder.update.mockReturnValue(queryBuilder);
    queryBuilder.set.mockReturnValue(queryBuilder);
    queryBuilder.where.mockReturnValue(queryBuilder);
    usuariosRepositoryMock.createQueryBuilder.mockReturnValue(queryBuilder);

    await service.logoutByUserId(1);

    expect(queryBuilder.update).toHaveBeenCalledWith(Usuario);
    expect(queryBuilder.set).toHaveBeenCalledTimes(1);
    expect(queryBuilder.where).toHaveBeenCalledWith('id_usuario = :idUsuario', {
      idUsuario: 1,
    });
    expect(queryBuilder.execute).toHaveBeenCalledTimes(1);
  });

  it('revoca la sesion por refresh sin recuperar el hash', async () => {
    const usuario = buildUsuario();
    Reflect.deleteProperty(usuario, 'passwordHash');
    Reflect.deleteProperty(usuario, 'refreshTokenHash');
    usuariosRepositoryMock.findOne.mockResolvedValue(usuario);
    const queryBuilder = {
      update: jest.fn(),
      set: jest.fn(),
      where: jest.fn(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    queryBuilder.update.mockReturnValue(queryBuilder);
    queryBuilder.set.mockReturnValue(queryBuilder);
    queryBuilder.where.mockReturnValue(queryBuilder);
    usuariosRepositoryMock.createQueryBuilder.mockReturnValue(queryBuilder);

    await service.logoutByRefreshToken('refresh-sintetico-qa');

    expect(usuariosRepositoryMock.findOne).toHaveBeenCalledWith({
      where: {
        refreshTokenHash: createHash('sha256')
          .update('refresh-sintetico-qa')
          .digest('hex'),
      },
      relations: { rol: true },
    });
    expect(queryBuilder.set).toHaveBeenCalledWith(
      expect.objectContaining({
        refreshTokenHash: null,
        refreshTokenExpiresAt: null,
      }),
    );
    expect(queryBuilder.execute).toHaveBeenCalledTimes(1);
  });
});
