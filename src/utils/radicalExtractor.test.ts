import { describe, it, expect } from 'vitest';
import { getFirstCodePointChar } from './radicalExtractor';

describe('getFirstCodePointChar', () => {
  it('preserves full surrogate-pair characters instead of splitting UTF-16 code units', () => {
    expect(getFirstCodePointChar('𠆢花')).toBe('𠆢');
    expect(getFirstCodePointChar('  𠂉  ')).toBe('𠂉');
  });

  it('returns the first BMP character after trimming or empty string when blank', () => {
    expect(getFirstCodePointChar(' 氵海')).toBe('氵');
    expect(getFirstCodePointChar('   ')).toBe('');
    expect(getFirstCodePointChar('')).toBe('');
  });
});
