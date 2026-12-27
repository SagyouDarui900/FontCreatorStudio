import type { FontProject, MojikumiConfig } from '../../types';
import type {
  GposKernPair,
  GposSinglePosEntry,
  GposVpalEntry,
} from './gposTable';

/** Opening brackets aligned to the right half of an em-box (`[半角] + [glyph]`). */
export const JP_OPENING_BRACKET_CODES = [
  0x3008, // 〈
  0x300a, // 《
  0x300c, // 「
  0x300e, // 『
  0x3010, // 【
  0x3014, // 〔
  0x3016, // 〖
  0x3018, // 〘
  0x301a, // 〚
  0x301d, // 〝
  0xff08, // （
  0xff3b, // ［
  0xff5b, // ｛
] as const;

/** Closing brackets aligned to the left half of an em-box (`[glyph] + [半角]`). */
export const JP_CLOSING_BRACKET_CODES = [
  0x3009, // 〉
  0x300b, // 》
  0x300d, // 」
  0x300f, // 』
  0x3011, // 】
  0x3015, // 〕
  0x3017, // 〗
  0x3019, // 〙
  0x301b, // 〛
  0x301e, // 〞
  0x301f, // 〟
  0xff09, // ）
  0xff3d, // ］
  0xff5d, // ｝
] as const;

/** Japanese touten/kuten punctuation positioned in the left/bottom-left corner (`。`, `、`, `，`, `．`). */
export const JP_TOUTEN_KUTEN_CODES = [
  0x3001, // 、
  0x3002, // 。
  0xff0c, // ，
  0xff0e, // ．
] as const;

/** Fullwidth middle dot / colons centered inside an em-box (`・`, `：`, `；`). */
export const JP_MIDDLE_PUNCT_CODES = [
  0x30fb, // ・
  0xff1a, // ：
  0xff1b, // ；
] as const;

export const JP_OPENING_BRACKET_VERT_CODES = [
  0xfe35, // ︵
  0xfe37, // ︷
  0xfe39, // ︹
  0xfe3b, // ︻
  0xfe3d, // ︽
  0xfe3f, // ︿
  0xfe41, // ﹁
  0xfe43, // ﹃
] as const;

export const JP_CLOSING_BRACKET_VERT_CODES = [
  0xfe11, // ︑
  0xfe12, // ︒
  0xfe36, // ︶
  0xfe38, // ︸
  0xfe3a, // ︺
  0xfe3c, // ︼
  0xfe3e, // ︾
  0xfe40, // ﹀
  0xfe42, // ﹂
  0xfe44, // ﹄
] as const;

/** Precomposed Kana -> [Base Kana, Combining Mark (U+3099 Dakuten / U+309A Handakuten)] */
export const KANA_NFD_DECOMPOSITIONS: ReadonlyArray<{
  composedUnicode: number;
  baseChar: string;
  markCode: 0x3099 | 0x309a;
  name: string;
}> = [
  // Hiragana Dakuten (U+3099)
  { composedUnicode: 0x304c, baseChar: 'か', markCode: 0x3099, name: 'NFD合成 が' },
  { composedUnicode: 0x304e, baseChar: 'き', markCode: 0x3099, name: 'NFD合成 ぎ' },
  { composedUnicode: 0x3050, baseChar: 'く', markCode: 0x3099, name: 'NFD合成 ぐ' },
  { composedUnicode: 0x3052, baseChar: 'け', markCode: 0x3099, name: 'NFD合成 げ' },
  { composedUnicode: 0x3054, baseChar: 'こ', markCode: 0x3099, name: 'NFD合成 ご' },
  { composedUnicode: 0x3056, baseChar: 'さ', markCode: 0x3099, name: 'NFD合成 ざ' },
  { composedUnicode: 0x3058, baseChar: 'し', markCode: 0x3099, name: 'NFD合成 じ' },
  { composedUnicode: 0x305a, baseChar: 'す', markCode: 0x3099, name: 'NFD合成 ず' },
  { composedUnicode: 0x305c, baseChar: 'せ', markCode: 0x3099, name: 'NFD合成 ぜ' },
  { composedUnicode: 0x305e, baseChar: 'そ', markCode: 0x3099, name: 'NFD合成 ぞ' },
  { composedUnicode: 0x3060, baseChar: 'た', markCode: 0x3099, name: 'NFD合成 だ' },
  { composedUnicode: 0x3062, baseChar: 'ち', markCode: 0x3099, name: 'NFD合成 ぢ' },
  { composedUnicode: 0x3065, baseChar: 'つ', markCode: 0x3099, name: 'NFD合成 づ' },
  { composedUnicode: 0x3067, baseChar: 'て', markCode: 0x3099, name: 'NFD合成 で' },
  { composedUnicode: 0x3069, baseChar: 'と', markCode: 0x3099, name: 'NFD合成 ど' },
  { composedUnicode: 0x3070, baseChar: 'は', markCode: 0x3099, name: 'NFD合成 ば' },
  { composedUnicode: 0x3073, baseChar: 'ひ', markCode: 0x3099, name: 'NFD合成 び' },
  { composedUnicode: 0x3076, baseChar: 'ふ', markCode: 0x3099, name: 'NFD合成 ぶ' },
  { composedUnicode: 0x3079, baseChar: 'へ', markCode: 0x3099, name: 'NFD合成 べ' },
  { composedUnicode: 0x307c, baseChar: 'ほ', markCode: 0x3099, name: 'NFD合成 ぼ' },
  { composedUnicode: 0x3094, baseChar: 'う', markCode: 0x3099, name: 'NFD合成 ゔ' },
  // Hiragana Handakuten (U+309A)
  { composedUnicode: 0x3071, baseChar: 'は', markCode: 0x309a, name: 'NFD合成 ぱ' },
  { composedUnicode: 0x3074, baseChar: 'ひ', markCode: 0x309a, name: 'NFD合成 ぴ' },
  { composedUnicode: 0x3077, baseChar: 'ふ', markCode: 0x309a, name: 'NFD合成 ぷ' },
  { composedUnicode: 0x307a, baseChar: 'へ', markCode: 0x309a, name: 'NFD合成 ぺ' },
  { composedUnicode: 0x307d, baseChar: 'ほ', markCode: 0x309a, name: 'NFD合成 ぽ' },
  // Katakana Dakuten (U+3099)
  { composedUnicode: 0x30ac, baseChar: 'カ', markCode: 0x3099, name: 'NFD合成 ガ' },
  { composedUnicode: 0x30ae, baseChar: 'キ', markCode: 0x3099, name: 'NFD合成 ギ' },
  { composedUnicode: 0x30b0, baseChar: 'ク', markCode: 0x3099, name: 'NFD合成 グ' },
  { composedUnicode: 0x30b2, baseChar: 'ケ', markCode: 0x3099, name: 'NFD合成 ゲ' },
  { composedUnicode: 0x30b4, baseChar: 'コ', markCode: 0x3099, name: 'NFD合成 ゴ' },
  { composedUnicode: 0x30b6, baseChar: 'サ', markCode: 0x3099, name: 'NFD合成 ザ' },
  { composedUnicode: 0x30b8, baseChar: 'シ', markCode: 0x3099, name: 'NFD合成 ジ' },
  { composedUnicode: 0x30ba, baseChar: 'ス', markCode: 0x3099, name: 'NFD合成 ズ' },
  { composedUnicode: 0x30bc, baseChar: 'セ', markCode: 0x3099, name: 'NFD合成 ゼ' },
  { composedUnicode: 0x30be, baseChar: 'ソ', markCode: 0x3099, name: 'NFD合成 ゾ' },
  { composedUnicode: 0x30c0, baseChar: 'タ', markCode: 0x3099, name: 'NFD合成 ダ' },
  { composedUnicode: 0x30c2, baseChar: 'チ', markCode: 0x3099, name: 'NFD合成 ヂ' },
  { composedUnicode: 0x30c5, baseChar: 'ツ', markCode: 0x3099, name: 'NFD合成 ヅ' },
  { composedUnicode: 0x30c7, baseChar: 'テ', markCode: 0x3099, name: 'NFD合成 デ' },
  { composedUnicode: 0x30c9, baseChar: 'ト', markCode: 0x3099, name: 'NFD合成 ド' },
  { composedUnicode: 0x30d0, baseChar: 'ハ', markCode: 0x3099, name: 'NFD合成 バ' },
  { composedUnicode: 0x30d3, baseChar: 'ヒ', markCode: 0x3099, name: 'NFD合成 ビ' },
  { composedUnicode: 0x30d6, baseChar: 'フ', markCode: 0x3099, name: 'NFD合成 ブ' },
  { composedUnicode: 0x30d9, baseChar: 'ヘ', markCode: 0x3099, name: 'NFD合成 ベ' },
  { composedUnicode: 0x30dc, baseChar: 'ホ', markCode: 0x3099, name: 'NFD合成 ボ' },
  { composedUnicode: 0x30f4, baseChar: 'ウ', markCode: 0x3099, name: 'NFD合成 ヴ' },
  // Katakana Handakuten (U+309A)
  { composedUnicode: 0x30d1, baseChar: 'ハ', markCode: 0x309a, name: 'NFD合成 パ' },
  { composedUnicode: 0x30d4, baseChar: 'ヒ', markCode: 0x309a, name: 'NFD合成 ピ' },
  { composedUnicode: 0x30d7, baseChar: 'フ', markCode: 0x309a, name: 'NFD合成 プ' },
  { composedUnicode: 0x30da, baseChar: 'ヘ', markCode: 0x309a, name: 'NFD合成 ペ' },
  { composedUnicode: 0x30dd, baseChar: 'ホ', markCode: 0x309a, name: 'NFD合成 ポ' },
  // Archaic Katakana & Iteration Mark Dakuten (U+3099)
  { composedUnicode: 0x30f7, baseChar: 'ワ', markCode: 0x3099, name: 'NFD合成 ヷ' },
  { composedUnicode: 0x30f8, baseChar: 'ヰ', markCode: 0x3099, name: 'NFD合成 ヸ' },
  { composedUnicode: 0x30f9, baseChar: 'ヱ', markCode: 0x3099, name: 'NFD合成 ヹ' },
  { composedUnicode: 0x30fa, baseChar: 'ヲ', markCode: 0x3099, name: 'NFD合成 ヺ' },
  { composedUnicode: 0x309e, baseChar: 'ゝ', markCode: 0x3099, name: 'NFD合成 ゞ' },
  { composedUnicode: 0x30fe, baseChar: 'ヽ', markCode: 0x3099, name: 'NFD合成 ヾ' },
];

/**
 * JIS X 0213 half-voiced (半濁点 U+309A) kana that have NO single precomposed Unicode codepoint
 * and are represented canonically as 2-codepoint combining sequences (ccmp/liga ligature targets).
 */
export const JIS0213_HANDAKUTEN_KANA_SEQUENCES: ReadonlyArray<{
  sequence: string;
  baseChar: string;
  baseUnicode: number;
  markCode: 0x309a;
  name: string;
}> = [
  { sequence: 'か\u309A', baseChar: 'か', baseUnicode: 0x304b, markCode: 0x309a, name: '半濁音 か゚ (鼻濁音)' },
  { sequence: 'き\u309A', baseChar: 'き', baseUnicode: 0x304d, markCode: 0x309a, name: '半濁音 き゚ (鼻濁音)' },
  { sequence: 'く\u309A', baseChar: 'く', baseUnicode: 0x304f, markCode: 0x309a, name: '半濁音 く゚ (鼻濁音)' },
  { sequence: 'け\u309A', baseChar: 'け', baseUnicode: 0x3051, markCode: 0x309a, name: '半濁音 け゚ (鼻濁音)' },
  { sequence: 'こ\u309A', baseChar: 'こ', baseUnicode: 0x3053, markCode: 0x309a, name: '半濁音 こ゚ (鼻濁音)' },
  { sequence: 'カ\u309A', baseChar: 'カ', baseUnicode: 0x30ab, markCode: 0x309a, name: '半濁音 カ゚ (鼻濁音)' },
  { sequence: 'キ\u309A', baseChar: 'キ', baseUnicode: 0x30ad, markCode: 0x309a, name: '半濁音 キ゚ (鼻濁音)' },
  { sequence: 'ク\u309A', baseChar: 'ク', baseUnicode: 0x30af, markCode: 0x309a, name: '半濁音 ク゚ (鼻濁音)' },
  { sequence: 'ケ\u309A', baseChar: 'ケ', baseUnicode: 0x30b1, markCode: 0x309a, name: '半濁音 ケ゚ (鼻濁音)' },
  { sequence: 'コ\u309A', baseChar: 'コ', baseUnicode: 0x30b3, markCode: 0x309a, name: '半濁音 コ゚ (鼻濁音)' },
  { sequence: 'セ\u309A', baseChar: 'セ', baseUnicode: 0x30bb, markCode: 0x309a, name: '半濁音 セ゚ (アイヌ語)' },
  { sequence: 'ツ\u309A', baseChar: 'ツ', baseUnicode: 0x30c4, markCode: 0x309a, name: '半濁音 ツ゚ (アイヌ語)' },
  { sequence: 'ト\u309A', baseChar: 'ト', baseUnicode: 0x30c8, markCode: 0x309a, name: '半濁音 ト゚ (アイヌ語)' },
];

export function isJapaneseUnicode(code: number): boolean {
  return (
    (code >= 0x3000 && code <= 0x30ff) ||
    (code >= 0x31f0 && code <= 0x31ff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe4f) ||
    (code >= 0xff01 && code <= 0xff9f) ||
    (code >= 0x1b000 && code <= 0x1b16f) ||
    (code >= 0x20000 && code <= 0x2ebef)
  );
}

export function hasJapaneseGlyphs(project: FontProject): boolean {
  for (const [k, g] of Object.entries(project.glyphs || {})) {
    const code = Number(k);
    if (!g || !Number.isFinite(code)) continue;
    if (code !== 0x3000 && isJapaneseUnicode(code)) return true;
  }
  return false;
}

export interface AutoCcmpLigatureCandidate {
  id: string;
  inputChars: [string, string];
  substituteUnicode: number;
  name: string;
}

/**
 * Derive OpenType `ccmp` ligature compositions for macOS/Unix NFD combining dakuten (`U+3099`)
 * and handakuten (`U+309A`) when the base kana, combining mark, and composed kana glyphs all exist.
 */
export function buildJapaneseCcmpCandidates(
  glyphIndexByUnicode: Map<number, number>
): AutoCcmpLigatureCandidate[] {
  const hasDakuten = glyphIndexByUnicode.has(0x3099);
  const hasHandakuten = glyphIndexByUnicode.has(0x309a);
  if (!hasDakuten && !hasHandakuten) return [];

  const result: AutoCcmpLigatureCandidate[] = [];
  for (const item of KANA_NFD_DECOMPOSITIONS) {
    if (item.markCode === 0x3099 && !hasDakuten) continue;
    if (item.markCode === 0x309a && !hasHandakuten) continue;
    const baseCp = item.baseChar.codePointAt(0);
    if (!baseCp || !glyphIndexByUnicode.has(baseCp)) continue;
    if (!glyphIndexByUnicode.has(item.composedUnicode)) continue;
    result.push({
      id: `auto_ccmp_${item.composedUnicode.toString(16)}`,
      inputChars: [item.baseChar, String.fromCodePoint(item.markCode)],
      substituteUnicode: item.composedUnicode,
      name: item.name,
    });
  }
  return result;
}

export interface JapaneseLayoutGposResult {
  haltEntries: GposSinglePosEntry[];
  vhalEntries: GposVpalEntry[];
  chwsPairs: GposKernPair[];
  vchwPairs: GposKernPair[];
}

/**
 * Build Japanese OpenType positioning rules (`halt`, `vhal`, `chws`, `vchw`) from
 * compiled glyph indices, advance widths, and optional `MojikumiConfig`.
 */
export function buildJapaneseLayoutGposAdjustments(params: {
  upm: number;
  glyphIndexByUnicode: Map<number, number>;
  getAdvanceWidth: (gid: number) => number;
  mojikumi?: MojikumiConfig;
  vertAdvanceHeightByGid?: Map<number, number>;
  defaultVertAdvance?: number;
  vertSubGidBySourceUnicode?: Map<number, number>;
}): JapaneseLayoutGposResult {
  const {
    upm,
    glyphIndexByUnicode,
    getAdvanceWidth,
    mojikumi,
    vertAdvanceHeightByGid,
    defaultVertAdvance = upm,
    vertSubGidBySourceUnicode,
  } = params;

  const haltEntries: GposSinglePosEntry[] = [];
  const vhalEntries: GposVpalEntry[] = [];
  const chwsPairs: GposKernPair[] = [];
  const vchwPairs: GposKernPair[] = [];

  const halfEm = Math.round(upm * 0.5);
  const quarterEm = Math.round(upm * 0.25);

  const fullwidthOpeningGids: number[] = [];
  const fullwidthClosingGids: number[] = [];
  const fullwidthToutenKutenGids: number[] = [];
  const fullwidthMiddleGids: number[] = [];
  const fullwidthThreshold = Math.round(upm * 0.6);

  // 1. Horizontal Half Widths (`halt`)
  for (const cp of JP_OPENING_BRACKET_CODES) {
    const gid = glyphIndexByUnicode.get(cp);
    if (typeof gid !== 'number' || gid <= 0) continue;
    const adv = Math.round(getAdvanceWidth(gid));
    if (adv > fullwidthThreshold) {
      fullwidthOpeningGids.push(gid);
      const shrink = Math.min(halfEm, Math.max(1, adv - halfEm));
      // Opening bracket sits in right half -> shift left by `shrink` and narrow advance by `shrink`
      haltEntries.push({ glyphIndex: gid, xPlacement: -shrink, xAdvance: -shrink });
    }
  }

  for (const cp of JP_CLOSING_BRACKET_CODES) {
    const gid = glyphIndexByUnicode.get(cp);
    if (typeof gid !== 'number' || gid <= 0) continue;
    const adv = Math.round(getAdvanceWidth(gid));
    if (adv > fullwidthThreshold) {
      fullwidthClosingGids.push(gid);
      const shrink = Math.min(halfEm, Math.max(1, adv - halfEm));
      // Closing bracket sits in left half -> trim trailing half only
      haltEntries.push({ glyphIndex: gid, xAdvance: -shrink });
    }
  }

  for (const cp of JP_TOUTEN_KUTEN_CODES) {
    const gid = glyphIndexByUnicode.get(cp);
    if (typeof gid !== 'number' || gid <= 0) continue;
    const adv = Math.round(getAdvanceWidth(gid));
    if (adv > fullwidthThreshold) {
      fullwidthToutenKutenGids.push(gid);
      const shrink = Math.min(halfEm, Math.max(1, adv - halfEm));
      haltEntries.push({ glyphIndex: gid, xAdvance: -shrink });
    }
  }

  for (const cp of JP_MIDDLE_PUNCT_CODES) {
    const gid = glyphIndexByUnicode.get(cp);
    if (typeof gid !== 'number' || gid <= 0) continue;
    const adv = Math.round(getAdvanceWidth(gid));
    if (adv > fullwidthThreshold) {
      fullwidthMiddleGids.push(gid);
      const shrink = Math.min(halfEm, Math.max(1, adv - halfEm));
      const shift = Math.round(-shrink / 2);
      haltEntries.push({ glyphIndex: gid, xPlacement: shift, xAdvance: -shrink });
    }
  }

  // 2. Vertical Half Widths (`vhal`) for vertical punctuation & alternates
  const resolveVertGid = (srcCp: number): number | undefined =>
    vertSubGidBySourceUnicode?.get(srcCp) ?? glyphIndexByUnicode.get(srcCp);

  const vertOpeningGids: number[] = [];
  const vertClosingGids: number[] = [];
  const fullwidthVertOpeningGids: number[] = [];
  const fullwidthVertClosingGids: number[] = [];

  for (const cp of [...JP_OPENING_BRACKET_VERT_CODES, ...JP_OPENING_BRACKET_CODES]) {
    const gid = resolveVertGid(cp) ?? glyphIndexByUnicode.get(cp);
    if (typeof gid !== 'number' || gid <= 0) continue;
    if (!vertOpeningGids.includes(gid)) vertOpeningGids.push(gid);
  }
  for (const cp of [...JP_CLOSING_BRACKET_VERT_CODES, ...JP_TOUTEN_KUTEN_CODES, ...JP_CLOSING_BRACKET_CODES]) {
    const gid = resolveVertGid(cp) ?? glyphIndexByUnicode.get(cp);
    if (typeof gid !== 'number' || gid <= 0) continue;
    if (!vertClosingGids.includes(gid)) vertClosingGids.push(gid);
  }

  for (const gid of vertOpeningGids) {
    const vAdv = Math.round(vertAdvanceHeightByGid?.get(gid) ?? defaultVertAdvance);
    if (vAdv > fullwidthThreshold) {
      fullwidthVertOpeningGids.push(gid);
      const shrink = Math.min(halfEm, Math.max(1, vAdv - halfEm));
      // Vertical Y grows upward: positive yPlacement shifts outline up to eliminate top gap; negative yAdvance reduces downward advance
      vhalEntries.push({ glyphIndex: gid, yPlacement: shrink, yAdvance: -shrink });
    }
  }
  for (const gid of vertClosingGids) {
    const vAdv = Math.round(vertAdvanceHeightByGid?.get(gid) ?? defaultVertAdvance);
    if (vAdv > fullwidthThreshold) {
      fullwidthVertClosingGids.push(gid);
      const shrink = Math.min(halfEm, Math.max(1, vAdv - halfEm));
      vhalEntries.push({ glyphIndex: gid, yPlacement: 0, yAdvance: -shrink });
    }
  }

  // 3. Contextual Half-width Spacing (`chws` / `vchw`) between adjacent punctuation
  // Calculate target space fraction (default 0% for closing+opening brackets, 50% -> 0 or 50% depending on Mojikumi)
  const calcPairReduction = (
    optimalPercent: number | undefined,
    defaultTighten: number
  ): number => {
    if (typeof optimalPercent !== 'number' || !Number.isFinite(optimalPercent)) {
      return -defaultTighten;
    }
    // Mojikumi `optimal` is % of em-box desired *between* adjacent faces (0% => tighten by full 0.5em; 50% => tighten by 0 or small gap)
    const clampedPct = Math.max(0, Math.min(100, optimalPercent));
    // Fullwidth punctuation natively contributes ~100% combined trailing+leading space (50% + 50%).
    // Reducing to `clampedPct` reduces the gap by (100 - clampedPct)% of half-em when <= 50%,
    // or directly -(50% - clampedPct/2) of em.
    const desiredGap = Math.round(upm * (clampedPct / 100));
    const nativeGap = upm; // two consecutive half-empty em punctuation halves = ~upm spacing
    // In GPOS `chws`, typical reduction is 50% em when both are fullwidth (so `」「` compresses from 2.0em to 1.5em or 1.0em)
    const tighten = Math.max(0, Math.min(halfEm, Math.round((nativeGap - desiredGap) * 0.5)));
    return tighten > 0 ? -tighten : 0;
  };

  const endToStartDelta = calcPairReduction(
    mojikumi?.table?.endBracket_to_startBracket?.optimal,
    halfEm
  );
  const toutenToStartDelta = calcPairReduction(
    mojikumi?.table?.touten_to_startBracket?.optimal,
    halfEm
  );
  const kutenToStartDelta = calcPairReduction(
    mojikumi?.table?.kuten_to_startBracket?.optimal,
    halfEm
  );
  const middleDelta = calcPairReduction(
    mojikumi?.table?.middleDot_around?.optimal,
    quarterEm
  );

  if (endToStartDelta !== 0) {
    for (const l of fullwidthClosingGids) {
      for (const r of fullwidthOpeningGids) {
        chwsPairs.push({ leftGlyph: l, rightGlyph: r, value: endToStartDelta });
      }
    }
    for (const l of fullwidthClosingGids) {
      for (const r of fullwidthClosingGids) {
        chwsPairs.push({ leftGlyph: l, rightGlyph: r, value: Math.round(endToStartDelta * 0.8) });
      }
    }
    for (const l of fullwidthVertClosingGids) {
      for (const r of fullwidthVertOpeningGids) {
        vchwPairs.push({ leftGlyph: l, rightGlyph: r, value: endToStartDelta });
      }
      for (const r of fullwidthVertClosingGids) {
        vchwPairs.push({ leftGlyph: l, rightGlyph: r, value: Math.round(endToStartDelta * 0.8) });
      }
    }
  }

  const toutenDelta = toutenToStartDelta || kutenToStartDelta;
  if (toutenDelta !== 0) {
    for (const l of fullwidthToutenKutenGids) {
      for (const r of fullwidthOpeningGids) {
        chwsPairs.push({ leftGlyph: l, rightGlyph: r, value: toutenDelta });
      }
      for (const r of fullwidthClosingGids) {
        chwsPairs.push({ leftGlyph: l, rightGlyph: r, value: Math.round(toutenDelta * 0.8) });
      }
    }
  }

  if (middleDelta !== 0) {
    for (const m of fullwidthMiddleGids) {
      for (const r of fullwidthOpeningGids) {
        chwsPairs.push({ leftGlyph: m, rightGlyph: r, value: middleDelta });
      }
      for (const l of fullwidthClosingGids) {
        chwsPairs.push({ leftGlyph: l, rightGlyph: m, value: middleDelta });
      }
    }
  }

  return {
    haltEntries,
    vhalEntries,
    chwsPairs,
    vchwPairs,
  };
}
