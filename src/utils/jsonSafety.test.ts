import { describe, expect, it } from 'vitest';
import { copySafeOwnProperties, parseJsonSafe, stripPrototypePollutionKeys } from './jsonSafety';
import { validateStoredFontProjectWithReport } from './font/validation';

describe('jsonSafety & prototype-pollution resistance', () => {
  it('strips __proto__, constructor, and prototype keys recursively from parsed JSON', () => {
    const raw =
      '{"name":"Safe","__proto__":{"polluted":true},"nested":{"constructor":{"prototype":{"evil":1}},"ok":42},"arr":[{"prototype":"bad","val":1}]}';
    const parsed = parseJsonSafe(raw) as Record<string, any>;

    expect(parsed.name).toBe('Safe');
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(false);
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(parsed.nested.ok).toBe(42);
    expect(Object.prototype.hasOwnProperty.call(parsed.nested, 'constructor')).toBe(false);
    expect(parsed.arr[0].val).toBe(1);
    expect(Object.prototype.hasOwnProperty.call(parsed.arr[0], 'prototype')).toBe(false);
  });

  it('copySafeOwnProperties drops dangerous own keys while keeping normal fields', () => {
    const src = JSON.parse('{"a":1,"__proto__":{"x":2},"constructor":"bad","prototype":"bad"}');
    const copied = copySafeOwnProperties(src);

    expect(copied.a).toBe(1);
    expect(Object.prototype.hasOwnProperty.call(copied, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(copied, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(copied, 'prototype')).toBe(false);
    expect(stripPrototypePollutionKeys('plain')).toBe('plain');
  });

  it('validateStoredFontProjectWithReport drops __proto__ in kerning and internalGlyphs', () => {
    const malicious = JSON.parse(
      JSON.stringify({
        id: 'p1',
        name: 'Test',
        metadata: {
          unitsPerEm: 1000,
          ascender: 800,
          descender: -200,
          capHeight: 700,
          xHeight: 500,
          lineGap: 100,
          familyName: 'Test',
          styleName: 'Regular',
          designer: '',
          copyright: '',
          version: '1.0',
        },
        glyphs: {},
      })
    );
    Object.defineProperty(malicious.metadata, '__proto__', {
      value: { evilMeta: true },
      enumerable: true,
      configurable: true,
    });
    malicious.kerning = Object.defineProperty({ '65,66': -10 }, '__proto__', {
      value: 99,
      enumerable: true,
      configurable: true,
    });
    malicious.internalGlyphs = Object.defineProperty({}, '__proto__', {
      value: { unicode: 0, char: '', name: 'bad', advanceWidth: 1000, lsb: 50, contours: [] },
      enumerable: true,
      configurable: true,
    });

    const report = validateStoredFontProjectWithReport(malicious);
    expect(report).not.toBeNull();
    expect(report!.project.kerning?.['65,66']).toBe(-10);
    expect(Object.prototype.hasOwnProperty.call(report!.project.kerning || {}, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(report!.project.internalGlyphs || {}, '__proto__')).toBe(false);
    expect((Object.prototype as Record<string, unknown>).evilMeta).toBeUndefined();
  });
});
