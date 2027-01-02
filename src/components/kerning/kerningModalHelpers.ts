import { GlyphData, PathContour } from '../../types';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { parseKerningPairKey } from '../../utils/font/validation';

export interface RegisteredPairEntry {
  pairKey: string;
  baseVal?: number;
  effectiveVal: number;
  isCustomOnly: boolean;
  isOverriddenByCustom: boolean;
  classVal?: number;
}

export interface PairGlyphsInfo {
  leftCode: number | null;
  rightCode: number | null;
  leftChar: string;
  rightChar: string;
  leftGlyph: GlyphData | null;
  rightGlyph: GlyphData | null;
  leftContours: PathContour[];
  rightContours: PathContour[];
  leftDrawable: boolean;
  rightDrawable: boolean;
}

export interface PairComparisonLayout {
  leftAdvance: number;
  rightBaseX: number;
  rightKernX: number;
  vbX: number;
  vbY: number;
  vbWidth: number;
  vbHeight: number;
  viewBox: string;
}

export interface SampleLayoutItem {
  ch: string;
  idx: number;
  glyph: GlyphData | null;
  contours: PathContour[];
  currentAdvance: number;
  x: number;
}

export interface SampleLayout {
  items: SampleLayoutItem[];
  totalWidth: number;
}

export function safeCharFromCode(code: number | null): string {
  if (code === null || !Number.isInteger(code) || code <= 0 || code > 0x10ffff) {
    return '';
  }
  return String.fromCodePoint(code);
}

export function formatKerningPairKey(leftChar: string, rightChar: string): string {
  if (leftChar === ',' || rightChar === ',') {
    const leftCode = leftChar.codePointAt(0);
    const rightCode = rightChar.codePointAt(0);
    if (leftCode && rightCode) {
      return `U+${leftCode.toString(16).toUpperCase().padStart(4, '0')},U+${rightCode.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return `${leftChar},${rightChar}`;
}

export function formatPairKeyDisplay(pairKey: string): string {
  const { left, right } = parseKerningPairKey(pairKey);
  if (left !== null && right !== null) {
    return `${safeCharFromCode(left)} ${safeCharFromCode(right)}`;
  }
  return pairKey.replace(',', ' ');
}

export function findPairKeyInMap(
  map: Record<string, number>,
  leftCode: number,
  rightCode: number
): string | null {
  const leftChar = safeCharFromCode(leftCode);
  const rightChar = safeCharFromCode(rightCode);
  if (leftChar && rightChar) {
    const directKey = `${leftChar},${rightChar}`;
    if (Object.prototype.hasOwnProperty.call(map, directKey)) return directKey;
    const formattedKey = formatKerningPairKey(leftChar, rightChar);
    if (Object.prototype.hasOwnProperty.call(map, formattedKey)) return formattedKey;
  }
  for (const key of Object.keys(map)) {
    const parsed = parseKerningPairKey(key);
    if (parsed.left === leftCode && parsed.right === rightCode) {
      return key;
    }
  }
  return null;
}

/**
 * Remove all keys in `map` that resolve to `(leftCode, rightCode)` and return
 * the first matched key (preferring an already formatted/non-alias key if present).
 */
export function stripMatchingKerningPairKeys(
  map: Record<string, number>,
  leftCode: number,
  rightCode: number
): string | null {
  let matched: string | null = null;
  const leftChar = safeCharFromCode(leftCode);
  const rightChar = safeCharFromCode(rightCode);
  const formattedKey = leftChar && rightChar ? formatKerningPairKey(leftChar, rightChar) : null;
  for (const key of Object.keys(map)) {
    const parsed = parseKerningPairKey(key);
    if (parsed.left === leftCode && parsed.right === rightCode) {
      if (matched === null || (formattedKey && key === formattedKey)) {
        matched = key;
      }
      delete map[key];
    }
  }
  return matched;
}

export function hasDrawableGlyph(glyph: GlyphData | null | undefined): boolean {
  return isGlyphCompleted(glyph);
}
