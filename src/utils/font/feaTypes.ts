import { FontProject } from '../../types';

export interface FeaDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface FeaGlyphRef {
  token: string;
  unicode?: number;
  internalGlyphId?: string;
}

export interface FeaSingleSubRule {
  featureTag: string;
  sub: FeaGlyphRef;
  by: FeaGlyphRef;
}

export interface FeaLigatureSubRule {
  featureTag: string;
  inputs: FeaGlyphRef[];
  by: FeaGlyphRef;
}

export interface FeaPairPosRule {
  featureTag: string;
  left: FeaGlyphRef[];
  right: FeaGlyphRef[];
  xAdvance: number;
}

export interface FeaSinglePosRule {
  featureTag: string;
  target: FeaGlyphRef;
  xPlacement?: number;
  yPlacement?: number;
  xAdvance?: number;
  yAdvance?: number;
}

export interface FeaMarkAttachRule {
  featureTag: 'mark' | 'mkmk';
  baseOrPrevMark: FeaGlyphRef;
  mark: FeaGlyphRef;
  baseAnchor: { x: number; y: number };
  markAnchor: { x: number; y: number };
  anchorClass: string;
}

export interface ParsedFeaResult {
  ok: boolean;
  diagnostics: FeaDiagnostic[];
  languageSystems: Array<{ script: string; language: string }>;
  features: string[];
  classes: Record<string, string[]>;
  singleSubs: FeaSingleSubRule[];
  ligatureSubs: FeaLigatureSubRule[];
  pairPos: FeaPairPosRule[];
  singlePos: FeaSinglePosRule[];
  markRules: FeaMarkAttachRule[];
}

export function formatBareGlyphNameForFea(unicode: number): string {
  if (unicode >= 0x41 && unicode <= 0x5a) return String.fromCharCode(unicode);
  if (unicode >= 0x61 && unicode <= 0x7a) return String.fromCharCode(unicode);
  if (unicode >= 0x30 && unicode <= 0x39) {
    const digits = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    return digits[unicode - 0x30];
  }
  if (unicode === 0x20) return 'space';
  const hex = unicode.toString(16).toUpperCase().padStart(4, '0');
  return unicode <= 0xffff ? `uni${hex}` : `u${hex}`;
}

const ASCII_GLYPH_NAME_TO_UNICODE: Record<string, number> = {
  space: 0x20,
  exclam: 0x21,
  quotedbl: 0x22,
  numbersign: 0x23,
  dollar: 0x24,
  percent: 0x25,
  ampersand: 0x26,
  quotesingle: 0x27,
  parenleft: 0x28,
  parenright: 0x29,
  asterisk: 0x2a,
  plus: 0x2b,
  comma: 0x2c,
  hyphen: 0x2d,
  period: 0x2e,
  slash: 0x2f,
  zero: 0x30,
  one: 0x31,
  two: 0x32,
  three: 0x33,
  four: 0x34,
  five: 0x35,
  six: 0x36,
  seven: 0x37,
  eight: 0x38,
  nine: 0x39,
  colon: 0x3a,
  semicolon: 0x3b,
  less: 0x3c,
  equal: 0x3d,
  greater: 0x3e,
  question: 0x3f,
  at: 0x40,
  bracketleft: 0x5b,
  backslash: 0x5c,
  bracketright: 0x5d,
  underscore: 0x5f,
  braceleft: 0x7b,
  bar: 0x7c,
  braceright: 0x7d,
  asciitilde: 0x7e,
};

export function buildGlyphResolver(project: FontProject) {
  const byName = new Map<string, FeaGlyphRef>();
  const byChar = new Map<string, FeaGlyphRef>();
  const validUnicodes = new Set<number>();

  for (const g of Object.values(project.glyphs || {})) {
    if (!g) continue;
    validUnicodes.add(g.unicode);
    const bare = formatBareGlyphNameForFea(g.unicode);
    const ref: FeaGlyphRef = { token: g.name || bare, unicode: g.unicode };
    byName.set(bare, ref);
    if (g.name) byName.set(g.name, ref);
    const hex4 = g.unicode.toString(16).toUpperCase().padStart(4, '0');
    byName.set(`uni${hex4}`, ref);
    byName.set(`u${hex4}`, ref);
    if (g.char) {
      byChar.set(g.char, ref);
    }
  }

  for (const [id, ig] of Object.entries(project.internalGlyphs || {})) {
    if (!ig) continue;
    const ref: FeaGlyphRef = { token: ig.name || id, internalGlyphId: id };
    byName.set(id, ref);
    if (ig.name) byName.set(ig.name, ref);
  }

  const resolveToken = (rawToken: string): FeaGlyphRef | null => {
    const token = rawToken.trim().replace(/^['"]|['"]$/g, '');
    if (!token) return null;

    const named = byName.get(token);
    if (named) return named;

    const chRef = byChar.get(token);
    if (chRef) return chRef;

    if (token in ASCII_GLYPH_NAME_TO_UNICODE) {
      const cp = ASCII_GLYPH_NAME_TO_UNICODE[token];
      return { token, unicode: cp };
    }

    const uniMatch = token.match(/^(?:uni|U\+|\\u?)([0-9A-Fa-f]{4,6})$/);
    if (uniMatch) {
      const cp = parseInt(uniMatch[1], 16);
      if (Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff) {
        return { token, unicode: cp };
      }
    }

    if (token.length === 1) {
      const cp = token.codePointAt(0);
      if (cp !== undefined) return { token, unicode: cp };
    }

    const chars = Array.from(token);
    if (chars.length === 1) {
      const cp = chars[0].codePointAt(0);
      if (cp !== undefined) return { token, unicode: cp };
    }

    return null;
  };

  return { resolveToken, validUnicodes };
}
