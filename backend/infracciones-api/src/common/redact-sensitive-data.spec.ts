import {
  redactOperationalSensitiveData,
  sanitizeAuditPayload,
} from './redact-sensitive-data';

describe('Saneamiento de datos sensibles', () => {
  const campos = [
    'password',
    'passwordHash',
    'password_hash',
    'refreshTokenHash',
    'refresh_token_hash',
    'authSessionVersion',
    'auth_session_version',
    'refreshTokenExpiresAt',
    'refresh_token_expires_at',
    'failedLoginAttempts',
    'failed_login_attempts',
    'lockedUntil',
    'locked_until',
    'passwordChangedAt',
    'password_changed_at',
    'lastLoginAt',
    'last_login_at',
    'accessToken',
    'access_token',
    'refreshToken',
    'refresh_token',
    'Authorization',
    'Cookie',
    'Set-Cookie',
    'licencia',
    'telefono',
    'domicilio',
    'curp',
    'rfc',
    'serie',
    'motor',
    'placas',
  ];

  it.each(campos)('redacta %s incluso en objetos anidados', (campo) => {
    const input = { items: [{ usuario: { [campo]: 'sintetico', idUsuario: 7 } }] };
    const expected = {
      items: [{ usuario: { [campo]: '[REDACTED]', idUsuario: 7 } }],
    };
    expect(sanitizeAuditPayload(input)).toStrictEqual(expected);
    expect(redactOperationalSensitiveData(input)).toStrictEqual(expected);
    expect(input.items[0].usuario[campo]).toBe('sintetico');
  });

  it('conserva datos de negocio, valores nulos y fechas serializables', () => {
    const fecha = new Date('2026-12-04T12:00:00.000Z');
    expect(sanitizeAuditPayload({ id: 7, activo: false, monto: '100.00', dato: null, fecha }))
      .toStrictEqual({
        id: 7, activo: false, monto: '100.00', dato: null,
        fecha: fecha.toISOString(),
      });
  });

  it('distingue ciclos reales de referencias compartidas', () => {
    const compartido = { refreshTokenHash: 'sintetico', idUsuario: 7 };
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const array: unknown[] = [];
    array.push(array);

    expect(sanitizeAuditPayload({
      antes: compartido, despues: compartido, circular, array,
    })).toStrictEqual({
      antes: { refreshTokenHash: '[REDACTED]', idUsuario: 7 },
      despues: { refreshTokenHash: '[REDACTED]', idUsuario: 7 },
      circular: { self: '[CIRCULAR]' },
      array: ['[CIRCULAR]'],
    });
  });
});
