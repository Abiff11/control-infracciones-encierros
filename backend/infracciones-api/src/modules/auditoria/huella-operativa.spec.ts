import type { EntityManager } from 'typeorm';

import { auditarEventoMinimo } from './huella-operativa';

describe('auditarEventoMinimo', () => {
  const evento = {
    idUsuario: 25,
    accion: 'INFRACCION_IMPORTADA',
    entidad: 'infracciones',
    entidadId: 15,
  };

  function fixture() {
    const query = jest.fn<Promise<unknown>, [string, unknown[]]>()
      .mockResolvedValue([]);
    return { query, manager: { query } as unknown as EntityManager };
  }

  it('conserva los identificadores operativos y usa SQL parametrizado', async () => {
    const f = fixture();
    await auditarEventoMinimo(f.manager, {
      ...evento,
      detalle: { idImportacion: 4, idMovimiento: 71 },
    });
    expect(f.query).toHaveBeenCalledTimes(1);
    expect(f.query).toHaveBeenCalledWith(
      expect.stringContaining('VALUES ($1, $2, $3, $4, $5::jsonb)'),
      [25, 'INFRACCION_IMPORTADA', 'infracciones', '15',
        '{"idImportacion":4,"idMovimiento":71}'],
    );
  });

  it('sanea variantes de campos sensibles antes de persistir sin mutar el detalle', async () => {
    const f = fixture();
    const detalle = Object.freeze({
      idImportacion: 4,
      passwordHash: 'qa-password-hash',
      refresh_token_hash: 'qa-refresh-hash',
      'AUTH-SESSION-VERSION': 9,
      accessToken: 'qa-access',
      refreshToken: 'qa-refresh',
      authorization: 'qa-authorization',
      placas: 'QA123',
      lastLoginAt: null,
    });
    await auditarEventoMinimo(f.manager, { ...evento, detalle });
    const params = f.query.mock.calls[0]?.[1];
    expect(params?.[4]).toBe(JSON.stringify({
      idImportacion: 4,
      passwordHash: '[REDACTED]',
      refresh_token_hash: '[REDACTED]',
      'AUTH-SESSION-VERSION': '[REDACTED]',
      accessToken: '[REDACTED]',
      refreshToken: '[REDACTED]',
      authorization: '[REDACTED]',
      placas: '[REDACTED]',
      lastLoginAt: '[REDACTED]',
    }));
    expect(detalle.passwordHash).toBe('qa-password-hash');
    expect(detalle.refresh_token_hash).toBe('qa-refresh-hash');
  });

  it('conserva un detalle ausente como SQL NULL', async () => {
    const f = fixture();
    await auditarEventoMinimo(f.manager, evento);
    expect(f.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO auditoria'),
      [25, 'INFRACCION_IMPORTADA', 'infracciones', '15', null],
    );
  });

  it('propaga errores al propietario de la transaccion', async () => {
    const f = fixture();
    f.query.mockRejectedValueOnce(new Error('Auditoria QA no disponible'));
    await expect(auditarEventoMinimo(f.manager, evento)).rejects.toThrow(
      'Auditoria QA no disponible',
    );
    expect(f.query).toHaveBeenCalledTimes(1);
  });
});
