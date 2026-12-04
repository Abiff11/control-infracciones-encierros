import type { Repository } from 'typeorm';

import { AuditoriaService } from './auditoria.service';
import { Auditoria } from './entities/auditoria.entity';

describe('AuditoriaService saneamiento de credenciales', () => {
  it('sanea los datos antes de persistir el evento', async () => {
    const repo = {
      create: jest.fn((data: Partial<Auditoria>) =>
        Object.assign(new Auditoria(), data),
      ),
      save: jest.fn((item: Auditoria) => Promise.resolve(item)),
    };
    const service = new AuditoriaService(repo as unknown as Repository<Auditoria>);
    const input = {
      usuario: { idUsuario: 7, refreshTokenHash: 'sintetico', lockedUntil: null },
    };
    const result = await service.registrar({
      accion: 'QA',
      entidad: 'usuarios',
      antesJson: input,
      despuesJson: { password_hash: 'sintetico', auth_session_version: 1 },
    });

    expect(result.antesJson).toStrictEqual({
      usuario: { idUsuario: 7, refreshTokenHash: '[REDACTED]', lockedUntil: '[REDACTED]' },
    });
    expect(result.despuesJson).toStrictEqual({
      password_hash: '[REDACTED]',
      auth_session_version: '[REDACTED]',
    });
    expect(repo.save).toHaveBeenCalledWith(result);
    expect(input.usuario.refreshTokenHash).toBe('sintetico');
  });

  it('sanea cargas historicas al leer sin modificar ni guardar el registro', async () => {
    const item = Object.assign(new Auditoria(), {
      idAuditoria: 1,
      idUsuario: 7,
      accion: 'QA',
      createdAt: new Date('2026-12-04T12:00:00.000Z'),
      antesJson: { refresh_token_hash: 'sintetico' },
      despuesJson: { usuarios: [{ passwordHash: 'sintetico', idUsuario: 7 }] },
    });
    const builder = {
      orderBy: jest.fn(),
      skip: jest.fn(),
      take: jest.fn(),
      getManyAndCount: jest.fn().mockResolvedValue([[item], 1]),
    };
    builder.orderBy.mockReturnValue(builder);
    builder.skip.mockReturnValue(builder);
    builder.take.mockReturnValue(builder);
    const repo = { createQueryBuilder: jest.fn().mockReturnValue(builder), save: jest.fn() };
    const service = new AuditoriaService(repo as unknown as Repository<Auditoria>);
    const result = await service.findAll({});

    expect(result.items[0].antesJson).toStrictEqual({ refresh_token_hash: '[REDACTED]' });
    expect(result.items[0].despuesJson).toStrictEqual({
      usuarios: [{ passwordHash: '[REDACTED]', idUsuario: 7 }],
    });
    expect(result.items[0].createdAt).toBe(item.createdAt);
    expect(item.antesJson.refresh_token_hash).toBe('sintetico');
    expect(repo.save).not.toHaveBeenCalled();
    expect(result.meta.total).toBe(1);
  });
});
