import type { FontProject } from '../../types';

export const DEFAULT_LINE_GAP = 100;

/** 検証や復元で除外・置き換えた件数。 */
export interface RemovedValidationCounts {
  glyphs: number;
  nodes: number;
  contours: number;
  replacedAdvanceWidth: number;
  replacedLsb: number;
  removedPixelData: number;
  replacedMetadata: number;
  droppedKerning: number;
}

export function createEmptyRemovedCounts(): RemovedValidationCounts {
  return {
    glyphs: 0,
    nodes: 0,
    contours: 0,
    replacedAdvanceWidth: 0,
    replacedLsb: 0,
    removedPixelData: 0,
    replacedMetadata: 0,
    droppedKerning: 0,
  };
}

export interface FontValidationResult {
  valid: boolean;
  glyphCount: number;
  warnings: string[];
  errors: string[];
  removed: RemovedValidationCounts;
}

export interface StoredValidationReport {
  project: FontProject;
  removed: RemovedValidationCounts;
  warnings: string[];
  /** Labels (char or U+XXXX) of the glyphs dropped during sanitization, in file order. */
  removedGlyphLabels: string[];
}

export function isValidUnicode(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 0x10ffff
  );
}

/**
 * カーニングペアのキーから左右の Unicode 値を取り出す。キーの形式は
 * `"char1,char2"`（1文字ずつ）、`"U+XXXX,0xXXXX"`（16進数）、
 * `"44,65"`（10進数コードポイント）のいずれか。カンマ区切りでない
 * 場合は2文字の並びとして読む。
 *
 * 10進数形式の判定：区切りで分けた各辺が1文字でなければならないため、
 * 2文字以上の数字だけのトークンは1文字にはならず、10進数コードポイント
 * として読む。1桁の数字（例："4"）は文字 `4` として読む。
 * 左字・右字が `,` 自体の場合（キー `,,X` や `A,,`）は、区切りと文字の
 * カンマを区別できないため無効とし、null を返す。呼び出し側は警告を
 * 出してそのペアを除外する。
 */
export function parseKerningPairKey(pairKey: string): { left: number | null; right: number | null } {
  const parseToken = (token: string | undefined): number | null => {
    if (!token) return null;
    if (token.startsWith('U+') || token.startsWith('0x')) {
      const code = parseInt(token.replace(/^U\+|^0x/, ''), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? code : null;
    }
    if (/^\d+$/.test(token) && token.length > 1) {
      const code = parseInt(token, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? code : null;
    }
    const code = token.codePointAt(0);
    return code === undefined ? null : code;
  };
  if (pairKey.includes(',')) {
    const parts = pairKey.split(',');
    // Exactly one separator comma: `,,X` or `A,,` split into 3 parts,
    // so the comma character itself cannot be told apart from the
    // separator and the key is rejected as invalid.
    if (parts.length !== 2) return { left: null, right: null };
    return { left: parseToken(parts[0]), right: parseToken(parts[1]) };
  }
  const underscoreMatch = /^(\d+)_(\d+)$/.exec(pairKey);
  if (underscoreMatch) {
    const left = parseInt(underscoreMatch[1], 10);
    const right = parseInt(underscoreMatch[2], 10);
    if (
      Number.isInteger(left) && left > 0 && left <= 0x10ffff &&
      Number.isInteger(right) && right > 0 && right <= 0x10ffff
    ) {
      return { left, right };
    }
    return { left: null, right: null };
  }
  const chars = [...pairKey];
  if (chars.length === 2) {
    return { left: parseToken(chars[0]), right: parseToken(chars[1]) };
  }
  return { left: null, right: null };
}
