const REDACTED_VALUE = '[REDACTED]';

// Las claves se normalizan antes de compararlas: camelCase, snake_case
// y otras variantes de separadores comparten la misma regla.
const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'accesstoken',
  'refreshtoken',
  'refreshtokenhash',
  'refreshtokenexpiresat',
  'authsessionversion',
  'failedloginattempts',
  'lockeduntil',
  'passwordchangedat',
  'lastloginat',
  'authorization',
  'cookie',
  'setcookie',
  'licencia',
  'telefono',
  'domicilio',
  'curp',
  'rfc',
  'serie',
  'motor',
  'placas',
]);

export function sanitizeAuditPayload<T>(value: T): T {
  return redactKeys(value, new WeakSet<object>()) as T;
}

export function redactOperationalSensitiveData<T>(value: T): T {
  return redactKeys(value, new WeakSet<object>()) as T;
}

function redactKeys(value: unknown, seen: WeakSet<object>): unknown {
  if (!value || typeof value !== 'object') {
    return value;
  }

  if (value instanceof Date) {
    return value.toJSON();
  }

  if (seen.has(value)) {
    return '[CIRCULAR]';
  }

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item: unknown) => redactKeys(item, seen));
    }

    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(
        ([key, nestedValue]) => [
          key,
          isSensitiveKey(key) ? REDACTED_VALUE : redactKeys(nestedValue, seen),
        ],
      ),
    );
  } finally {
    seen.delete(value);
  }
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/gu, '');
  return SENSITIVE_KEYS.has(normalized);
}
