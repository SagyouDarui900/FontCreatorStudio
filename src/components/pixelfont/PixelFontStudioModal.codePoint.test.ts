// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { isValidCodePoint, charFromCodePoint, codePointFallbackLabel } from './PixelFontStudioModal';

describe('code-point guard (2-6b)', () => {
  it('accepts valid code points', () => {
    expect(isValidCodePoint(0x3042)).toBe(true);
    expect(isValidCodePoint(0)).toBe(true);
    expect(isValidCodePoint(0x10ffff)).toBe(true);
    expect(charFromCodePoint(0x3042)).toBe('あ');
  });

  it('rejects out-of-range and non-integer code points without throwing', () => {
    expect(isValidCodePoint(0x110000)).toBe(false);
    expect(isValidCodePoint(-1)).toBe(false);
    expect(isValidCodePoint(NaN)).toBe(false);
    expect(isValidCodePoint(65.5)).toBe(false);
    expect(() => charFromCodePoint(0x110000)).not.toThrow();
    expect(charFromCodePoint(0x110000)).toBe('');
    expect(charFromCodePoint(NaN)).toBe('');
  });

  it('falls back to a U_XXXX label for invalid code points', () => {
    expect(codePointFallbackLabel(0x110000)).toBe('U_110000');
    expect(codePointFallbackLabel(NaN)).toBe('U_INVALID');
    expect(codePointFallbackLabel(-1)).toBe('U_INVALID');
  });
});
