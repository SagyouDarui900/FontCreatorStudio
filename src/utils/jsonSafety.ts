const DANGEROUS_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export const MAX_PROJECT_JSON_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_SETTINGS_JSON_FILE_BYTES = 5 * 1024 * 1024;

export function isDangerousObjectKey(key: string): boolean {
  return DANGEROUS_KEYS.has(key);
}

/**
 * Recursively copy plain objects and arrays while dropping `__proto__`,
 * `constructor`, and `prototype` keys so untrusted JSON cannot trigger
 * prototype pollution or overwrite Object.prototype properties.
 */
export function stripPrototypePollutionKeys<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => stripPrototypePollutionKeys(item)) as unknown as T;
  }

  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }

  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (isDangerousObjectKey(key)) continue;
    const child = (value as Record<string, unknown>)[key];
    Object.defineProperty(out, key, {
      value: stripPrototypePollutionKeys(child),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out as T;
}

/**
 * Shallow-copy own enumerable properties of a plain object while excluding
 * prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
 */
export function copySafeOwnProperties(
  source: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    if (isDangerousObjectKey(key)) continue;
    Object.defineProperty(out, key, {
      value: source[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

export function parseJsonSafe(rawText: string): unknown {
  const parsed = JSON.parse(rawText);
  return stripPrototypePollutionKeys(parsed);
}
