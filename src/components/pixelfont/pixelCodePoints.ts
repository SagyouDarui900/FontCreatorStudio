/**
 * Code-point guard (2-6b). Project glyph keys come from loaded project
 * data, so an invalid key (NaN, negative, or above U+10FFFF) must not
 * throw RangeError out of String.fromCodePoint and abort an export.
 */
export function isValidCodePoint(u: number): boolean {
  return Number.isInteger(u) && u >= 0 && u <= 0x10ffff;
}

/** String.fromCodePoint that returns '' for an invalid code point instead of throwing. */
export function charFromCodePoint(u: number): string {
  return isValidCodePoint(u) ? String.fromCodePoint(u) : '';
}

/** Fallback atlas/file label for an invalid code point, e.g. `U_110000` or `U_INVALID`. */
export function codePointFallbackLabel(u: number): string {
  if (Number.isInteger(u) && u >= 0) {
    return `U_${u.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return 'U_INVALID';
}
