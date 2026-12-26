import { GlyphData, IvsGlyphVariant, PathContour, PixelFontProjectSettings, Point, parseIvsVariantKey } from '../types';
import { getContoursBoundingBox, sampleContourPoints } from './path/bounds';
import { transformContours } from './path/transform';
import { isGlyphCompleted, resolveSourceContours } from './glyphCompletion';

/**
 * よく使われるカーニングペアプリセット
 */
export interface KerningPresetGroup {
  id: string;
  name: string;
  description: string;
  pairs: { left: string; right: string; defaultVal: number }[];
}

export const KERNING_PRESET_GROUPS: KerningPresetGroup[] = [
  {
    id: 'japanese_punct',
    name: '和文約物（句読点・括弧・長音符）',
    description: 'カギ括弧や句読点、音引きなどの空きすぎを自然に詰めます',
    pairs: [
      { left: '「', right: '「', defaultVal: -180 },
      { left: '」', right: '」', defaultVal: -180 },
      { left: '」', right: '、', defaultVal: -200 },
      { left: '」', right: '。', defaultVal: -200 },
      { left: '、', right: '」', defaultVal: -200 },
      { left: '。', right: '」', defaultVal: -200 },
      { left: '（', right: '（', defaultVal: -160 },
      { left: '）', right: '）', defaultVal: -160 },
      { left: 'ー', right: 'ー', defaultVal: -60 },
      { left: '・', right: '・', defaultVal: -100 },
      { left: '「', right: 'あ', defaultVal: -120 },
      { left: '「', right: 'い', defaultVal: -120 },
      { left: 'あ', right: '」', defaultVal: -120 },
      { left: 'い', right: '」', defaultVal: -120 },
    ],
  },
  {
    id: 'latin_standard',
    name: '英数字定番ペア (AV, To, WA, etc.)',
    description: '斜め線やT字などの字間衝突やすきまを調整します',
    pairs: [
      { left: 'A', right: 'V', defaultVal: -110 },
      { left: 'V', right: 'A', defaultVal: -110 },
      { left: 'A', right: 'W', defaultVal: -90 },
      { left: 'W', right: 'A', defaultVal: -90 },
      { left: 'A', right: 'T', defaultVal: -90 },
      { left: 'T', right: 'A', defaultVal: -90 },
      { left: 'A', right: 'Y', defaultVal: -100 },
      { left: 'Y', right: 'A', defaultVal: -100 },
      { left: 'T', right: 'o', defaultVal: -90 },
      { left: 'T', right: 'a', defaultVal: -80 },
      { left: 'T', right: 'e', defaultVal: -80 },
      { left: 'P', right: 'A', defaultVal: -90 },
      { left: 'L', right: 'T', defaultVal: -90 },
      { left: 'W', right: 'a', defaultVal: -60 },
      { left: 'V', right: 'o', defaultVal: -70 },
      { left: '1', right: '1', defaultVal: -50 },
    ],
  },
  {
    id: 'kana_common',
    name: 'かな特選ペア',
    description: '字面の横幅が狭いかな同士の字間バランスを整えます',
    pairs: [
      { left: 'と', right: 'い', defaultVal: -70 },
      { left: 'て', right: 'い', defaultVal: -60 },
      { left: 'こ', right: 'こ', defaultVal: -50 },
      { left: 'く', right: 'る', defaultVal: -50 },
      { left: 'り', right: 'ん', defaultVal: -50 },
      { left: 'ト', right: 'イ', defaultVal: -70 },
      { left: 'テ', right: 'イ', defaultVal: -60 },
      { left: 'コ', right: 'コ', defaultVal: -50 },
      { left: 'ル', right: 'ー', defaultVal: -60 },
      { left: 'ー', right: 'ド', defaultVal: -50 },
    ],
  },
];

/**
 * オートスペーシング（サイドベアリング自動設定）のプリセット種別
 */
export type AutoSpacingPreset =
  | 'smart' // スマート自動（和文は全角中央揃え、欧文はプロポーショナル光学マージン）
  | 'japanese-fullwidth' // 和文全角 (送り幅1000EM, 左右余白均等センタリング)
  | 'proportional-balanced' // 欧文標準プロポーショナル (光学余白)
  | 'proportional-tight' // 欧文タイト (詰まり気味)
  | 'proportional-loose'; // 欧文ルーズ (ゆったり)

export interface AutoSpacingOptions {
  /** Multiplier applied to optical proportional LSB/RSB margins (default: 1.0) */
  marginScale?: number;
}

/**
 * 単一文字に対する最適なサイドベアリングと送り幅の自動計算
 */
export function calculateOptimalSpacing(
  unicode: number,
  contours: PathContour[],
  preset: AutoSpacingPreset = 'smart',
  unitsPerEm: number = 1000,
  options?: AutoSpacingOptions
): {
  advanceWidth: number;
  lsb: number;
  contours: PathContour[];
} {
  const upm = unitsPerEm || 1000;
  const marginScale =
    typeof options?.marginScale === 'number' && Number.isFinite(options.marginScale)
      ? Math.max(0.4, Math.min(2.0, options.marginScale))
      : 1.0;

  if (!contours || contours.length === 0) {
    return {
      advanceWidth: unicode >= 0x0020 && unicode <= 0x007f ? Math.round(upm / 2) : upm,
      lsb: Math.round(upm * 0.05),
      contours: [],
    };
  }

  const bbox = getContoursBoundingBox(contours);
  // Fullwidth CJK ranges (excludes halfwidth katakana/jamo U+FF61..U+FFDC)
  // Includes Compatibility Ideographs (U+F900..U+FAFF) and CJK Ext B+ (U+20000..U+323AF)
  const isCjk =
    (unicode >= 0x3000 && unicode <= 0x9fff) ||
    (unicode >= 0xf900 && unicode <= 0xfaff) ||
    (unicode >= 0xff00 && unicode <= 0xff60) ||
    (unicode >= 0xffe0 && unicode <= 0xffef) ||
    (unicode >= 0x20000 && unicode <= 0x323af);

  if (preset === 'japanese-fullwidth' || (preset === 'smart' && isCjk)) {
    // 和文全角 (unitsPerEm 均等センタリング)
    const targetAdvance = upm;
    const targetCenter = targetAdvance / 2;
    const dx = Math.round(targetCenter - bbox.centerX);
    const newContours = dx !== 0 ? transformContours(contours, (p) => ({ x: p.x + dx, y: p.y })) : contours;
    const newBbox = getContoursBoundingBox(newContours);
    return {
      advanceWidth: targetAdvance,
      lsb: Math.round(newBbox.minX),
      contours: newContours,
    };
  }

  // 欧文・プロポーショナル光学スペーシング (UPM比率 × marginScale でスケーリング)
  const upmScale = upm / 1000;
  let targetLsb = 60;
  let targetRsb = 60;

  const char = String.fromCodePoint(unicode);
  // 丸みのある文字や斜め線の文字に対して光学補正
  const isRoundLeft = /^[CcGgOoQq0689\(\{\[]/.test(char);
  const isRoundRight = /^[CcDGgOoQq03689\)\}\]]/.test(char);
  const isSlanted = /^[AvVwWxXyY\/\\]/.test(char);
  const isStraightLeft = /^[BDEFHIJKLMNPRTU1]/.test(char);
  const isStraightRight = /^[HIJMNU]/.test(char);

  if (preset === 'proportional-tight') {
    targetLsb = isRoundLeft ? 30 : isSlanted ? 20 : isStraightLeft ? 45 : 35;
    targetRsb = isRoundRight ? 30 : isSlanted ? 20 : isStraightRight ? 45 : 35;
  } else if (preset === 'proportional-loose') {
    targetLsb = isRoundLeft ? 85 : isSlanted ? 70 : isStraightLeft ? 110 : 90;
    targetRsb = isRoundRight ? 85 : isSlanted ? 70 : isStraightRight ? 110 : 90;
  } else {
    // Balanced (標準)
    targetLsb = isRoundLeft ? 50 : isSlanted ? 40 : isStraightLeft ? 75 : 60;
    targetRsb = isRoundRight ? 50 : isSlanted ? 40 : isStraightRight ? 75 : 60;
  }

  targetLsb = Math.round(targetLsb * upmScale * marginScale);
  targetRsb = Math.round(targetRsb * upmScale * marginScale);

  const dx = Math.round(targetLsb - bbox.minX);
  const newContours = dx !== 0 ? transformContours(contours, (p) => ({ x: p.x + dx, y: p.y })) : contours;
  const minAdvance = Math.round(150 * upmScale);
  const newAdvance = Math.max(minAdvance, Math.round(targetLsb + bbox.width + targetRsb));

  return {
    advanceWidth: newAdvance,
    lsb: targetLsb,
    contours: newContours,
  };
}

/**
 * サイドベアリング一括調整のオプション
 */
export interface SidebearingBatchOptions {
  scope: 'all' | 'hiragana' | 'katakana' | 'kanji' | 'latin' | 'symbols';
  mode: 'smart-auto' | 'center' | 'proportional' | 'offset-lsb' | 'offset-rsb' | 'uniform-advance';
  lsb?: number; // target LSB or offset
  rsb?: number; // target RSB or offset
  targetAdvance?: number; // uniform advance width (e.g. 1000 for fullwidth, 500 for halfwidth)
  offsetDelta?: number; // +/- delta for offsets
  unitsPerEm?: number; // project UPM; passed to calculateOptimalSpacing so results match the project
  pixelOptions?: {
    ascender?: number;
    descender?: number;
    pixelFontSettings?: PixelFontProjectSettings;
  };
}

/**
 * 文字カテゴリの判定
 */
export function isCharInScope(
  code: number,
  scope: SidebearingBatchOptions['scope']
): boolean {
  if (scope === 'all') return true;

  const isHiragana = code >= 0x3040 && code <= 0x309f;
  const isKatakana = code >= 0x30a0 && code <= 0x30ff;
  const isKanji =
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0x20000 && code <= 0x323af);
  const isLatin = (code >= 0x0020 && code <= 0x007f) || (code >= 0x00a0 && code <= 0x024f);
  const isSymbols =
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0xff00 && code <= 0xffef) ||
    (code >= 0x2000 && code <= 0x206f);

  switch (scope) {
    case 'hiragana':
      return isHiragana;
    case 'katakana':
      return isKatakana;
    case 'kanji':
      return isKanji;
    case 'latin':
      return isLatin;
    case 'symbols':
      return isSymbols;
    default:
      return true;
  }
}

/**
 * サイドベアリング（左右余白・送り幅）の一括調整
 */
export interface SidebearingChangeDetail {
  unicode: number;
  char: string;
  prevLsb: number;
  newLsb: number;
  prevAdvance: number;
  newAdvance: number;
  ivsKey?: string;
}

function adjustSingleGlyphSidebearing<T extends GlyphData>(
  code: number,
  glyph: T,
  options: SidebearingBatchOptions,
  upm: number
): { nextGlyph?: T; locked?: boolean; detail?: SidebearingChangeDetail } {
  if (!isCharInScope(code, options.scope)) return {};
  if (!isGlyphCompleted(glyph)) return {};

  const rawContours = glyph.contours || [];
  const hadVectorContours = rawContours.some((c) => c.nodes && c.nodes.length > 0);
  const contours = hadVectorContours
    ? rawContours
    : resolveSourceContours(
        glyph,
        upm,
        options.pixelOptions?.ascender,
        options.pixelOptions?.descender,
        options.pixelOptions?.pixelFontSettings
      );
  if (!contours.some((c) => c.nodes && c.nodes.length > 0)) return {};

  if (glyph.locked) {
    return { locked: true };
  }

  const bbox = getContoursBoundingBox(contours);
  const prevAdvance = glyph.advanceWidth && glyph.advanceWidth > 0 ? glyph.advanceWidth : upm;
  const prevLsb = glyph.lsb ?? Math.round(bbox.minX);

  let newAdvance = prevAdvance;
  let newLsb = prevLsb;
  let newContours = contours;

  if (options.mode === 'smart-auto') {
    const res = calculateOptimalSpacing(code, contours, 'smart', upm);
    newAdvance = Math.max(1, res.advanceWidth);
    newLsb = res.lsb;
    newContours = res.contours;
  } else if (options.mode === 'center') {
    const targetCenter = newAdvance / 2;
    const currentCenter = bbox.centerX;
    const dx = Math.round(targetCenter - currentCenter);
    if (dx !== 0) {
      newContours = transformContours(contours, (p) => ({ x: p.x + dx, y: p.y }));
      const newBbox = getContoursBoundingBox(newContours);
      newLsb = Math.round(newBbox.minX);
    } else {
      newLsb = Math.round(bbox.minX);
    }
  } else if (options.mode === 'proportional') {
    const defaultMargin = Math.round(60 * (upm / 1000));
    const targetLsb = options.lsb ?? defaultMargin;
    const targetRsb = options.rsb ?? defaultMargin;
    const dx = Math.round(targetLsb - bbox.minX);
    if (dx !== 0) {
      newContours = transformContours(contours, (p) => ({ x: p.x + dx, y: p.y }));
    }
    newLsb = targetLsb;
    newAdvance = Math.max(1, Math.round(targetLsb + bbox.width + targetRsb));
  } else if (options.mode === 'uniform-advance') {
    newAdvance = Math.max(1, Math.round(options.targetAdvance ?? upm));
    const targetCenter = newAdvance / 2;
    const dx = Math.round(targetCenter - bbox.centerX);
    if (dx !== 0) {
      newContours = transformContours(contours, (p) => ({ x: p.x + dx, y: p.y }));
      const newBbox = getContoursBoundingBox(newContours);
      newLsb = Math.round(newBbox.minX);
    } else {
      newLsb = Math.round(bbox.minX);
    }
  } else if (options.mode === 'offset-lsb') {
    const delta = Math.round(options.offsetDelta ?? 0);
    if (delta !== 0) {
      newContours = transformContours(contours, (p) => ({ x: p.x + delta, y: p.y }));
      const newBbox = getContoursBoundingBox(newContours);
      newLsb = Math.round(newBbox.minX);
    }
  } else if (options.mode === 'offset-rsb') {
    const delta = Math.round(options.offsetDelta ?? 0);
    if (delta !== 0) {
      newAdvance = Math.max(1, newAdvance + delta);
    }
  }

  const contoursShifted = newContours !== contours;
  const metricsChanged = newAdvance !== glyph.advanceWidth || newLsb !== glyph.lsb;
  // A pixel-only glyph has no vector contours of its own: the contours
  // above were derived from pixelData on demand. Moving them into the
  // glyph and dropping pixelData would vectorize the glyph and lose the
  // dot data, so for such glyphs only advanceWidth / lsb change and the
  // pixel data is kept. Whether anything changed is therefore decided
  // by the metrics alone for them.
  const changed = hadVectorContours ? contoursShifted || metricsChanged : metricsChanged;
  if (!changed) {
    return {};
  }

  const nextGlyph: T = hadVectorContours
    ? {
        ...glyph,
        advanceWidth: newAdvance,
        lsb: newLsb,
        contours: newContours,
        ...(contoursShifted && glyph.componentRefs ? { componentRefs: undefined } : {}),
        modified: true,
      }
    : {
        ...glyph,
        advanceWidth: newAdvance,
        lsb: newLsb,
        modified: true,
      };

  return {
    nextGlyph,
    detail: {
      unicode: code,
      char: glyph.char || String.fromCodePoint(code),
      prevLsb: glyph.lsb ?? prevLsb,
      newLsb,
      prevAdvance: glyph.advanceWidth ?? prevAdvance,
      newAdvance,
    },
  };
}

export function batchAdjustSidebearings(
  glyphs: Record<number, GlyphData>,
  options: SidebearingBatchOptions
): {
  updatedGlyphs: Record<number, GlyphData>;
  modifiedCount: number;
  lockedSkippedCount: number;
  pixelOnlyModifiedCount: number;
  changedDetails: SidebearingChangeDetail[];
} {
  const updatedGlyphs: Record<number, GlyphData> = { ...glyphs };
  const upm = options.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  let modifiedCount = 0;
  let lockedSkippedCount = 0;
  let pixelOnlyModifiedCount = 0;
  const changedDetails: SidebearingChangeDetail[] = [];

  for (const [codeStr, glyph] of Object.entries(glyphs)) {
    if (!glyph) continue;
    const code = Number(codeStr);
    const res = adjustSingleGlyphSidebearing(code, glyph, options, upm);
    if (res.locked) {
      lockedSkippedCount++;
      continue;
    }
    if (res.nextGlyph && res.detail) {
      updatedGlyphs[code] = res.nextGlyph;
      changedDetails.push(res.detail);
      modifiedCount++;
      const hasVector = (res.nextGlyph.contours || []).some((c) => c.nodes && c.nodes.length > 0);
      if (!hasVector) {
        pixelOnlyModifiedCount++;
      }
    }
  }

  return { updatedGlyphs, modifiedCount, lockedSkippedCount, pixelOnlyModifiedCount, changedDetails };
}

export function batchAdjustIvsSidebearings(
  ivsVariants: Record<string, IvsGlyphVariant> | undefined,
  options: SidebearingBatchOptions
): {
  updatedIvsVariants: Record<string, IvsGlyphVariant>;
  changedIvsKeys: string[];
  modifiedCount: number;
  lockedSkippedCount: number;
  changedDetails: SidebearingChangeDetail[];
} {
  if (!ivsVariants) {
    return {
      updatedIvsVariants: {},
      changedIvsKeys: [],
      modifiedCount: 0,
      lockedSkippedCount: 0,
      changedDetails: [],
    };
  }
  const updatedIvsVariants: Record<string, IvsGlyphVariant> = { ...ivsVariants };
  const upm = options.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  const changedIvsKeys: string[] = [];
  let modifiedCount = 0;
  let lockedSkippedCount = 0;
  const changedDetails: SidebearingChangeDetail[] = [];

  for (const [ivsKey, variant] of Object.entries(ivsVariants)) {
    if (!variant?.glyph) continue;
    const parsed = parseIvsVariantKey(ivsKey);
    const baseCode = parsed?.baseUnicode ?? variant.baseUnicode ?? variant.glyph.unicode;
    const res = adjustSingleGlyphSidebearing(baseCode, variant.glyph, options, upm);
    if (res.locked) {
      lockedSkippedCount++;
      continue;
    }
    if (res.nextGlyph && res.detail) {
      updatedIvsVariants[ivsKey] = {
        ...variant,
        glyph: res.nextGlyph,
        updatedAt: Date.now(),
      };
      changedIvsKeys.push(ivsKey);
      changedDetails.push({ ...res.detail, ivsKey, char: `${res.detail.char} (IVS)` });
      modifiedCount++;
    }
  }

  return { updatedIvsVariants, changedIvsKeys, modifiedCount, lockedSkippedCount, changedDetails };
}

function getScanlineExtremumX(
  polylines: { pts: Point[]; closed: boolean }[],
  sampleY: number,
  bandTolerance: number,
  mode: 'max' | 'min',
  xOffset: number = 0
): number | null {
  let best = mode === 'max' ? -Infinity : Infinity;
  const record = (x: number) => {
    const shifted = x + xOffset;
    if (mode === 'max') {
      if (shifted > best) best = shifted;
    } else if (shifted < best) {
      best = shifted;
    }
  };

  for (const { pts, closed } of polylines) {
    if (pts.length === 0) continue;
    const segCount = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      const y1 = p1.y;
      const y2 = p2.y;
      if ((y1 <= sampleY && y2 >= sampleY) || (y2 <= sampleY && y1 >= sampleY)) {
        if (Math.abs(y2 - y1) < 1e-6) {
          record(p1.x);
          record(p2.x);
        } else {
          const t = (sampleY - y1) / (y2 - y1);
          record(p1.x + (p2.x - p1.x) * t);
        }
      } else if (Math.abs(y1 - sampleY) <= bandTolerance) {
        record(p1.x);
      }
    }
    if (!closed) {
      const last = pts[pts.length - 1];
      if (Math.abs(last.y - sampleY) <= bandTolerance) {
        record(last.x);
      }
    }
  }

  return Number.isFinite(best) ? best : null;
}

/**
 * Calculate optical kerning offset between two glyphs (FontForge AutoKern Algorithm)
 */
export function calculateAutoKernOffset(
  leftGlyph: GlyphData,
  rightGlyph: GlyphData,
  targetGap?: number,
  unitsPerEm: number = 1000,
  pixelOptions?: {
    ascender?: number;
    descender?: number;
    pixelFontSettings?: PixelFontProjectSettings;
  }
): number {
  if (!leftGlyph || !rightGlyph) return 0;

  const upm = unitsPerEm > 0 ? unitsPerEm : 1000;
  const leftContours = resolveSourceContours(
    leftGlyph,
    upm,
    pixelOptions?.ascender,
    pixelOptions?.descender,
    pixelOptions?.pixelFontSettings
  );
  const rightContours = resolveSourceContours(
    rightGlyph,
    upm,
    pixelOptions?.ascender,
    pixelOptions?.descender,
    pixelOptions?.pixelFontSettings
  );

  if (leftContours.length === 0 || rightContours.length === 0) {
    return 0;
  }

  const emScale = upm / 1000;
  const resolvedTargetGap = targetGap !== undefined ? targetGap : Math.round(40 * emScale);
  const advanceX = leftGlyph.advanceWidth > 0 ? leftGlyph.advanceWidth : upm;

  const leftBbox = getContoursBoundingBox(leftContours);
  const rightBbox = getContoursBoundingBox(rightContours);

  if (leftBbox.width <= 0 || rightBbox.width <= 0) return 0;

  const minY = Math.max(leftBbox.minY, rightBbox.minY);
  const maxY = Math.min(leftBbox.maxY, rightBbox.maxY);

  const minBound = Math.round(-350 * emScale);
  const maxBound = Math.round(200 * emScale);

  if (maxY <= minY) {
    const bboxGap = advanceX + rightBbox.minX - leftBbox.maxX;
    const kerningDelta = Math.round(resolvedTargetGap - bboxGap);
    return Math.max(minBound, Math.min(maxBound, kerningDelta));
  }

  const leftPolylines = leftContours
    .filter((c) => c.nodes && c.nodes.length > 0)
    .map((c) => ({ pts: sampleContourPoints(c, 16), closed: c.closed }));
  const rightPolylines = rightContours
    .filter((c) => c.nodes && c.nodes.length > 0)
    .map((c) => ({ pts: sampleContourPoints(c, 16), closed: c.closed }));

  const steps = 16;
  const stepY = (maxY - minY) / steps;
  const bandTolerance = stepY * 0.75;

  let minGap = Infinity;
  let totalGap = 0;
  let validSamples = 0;

  for (let i = 0; i <= steps; i++) {
    const sampleY = minY + i * stepY;

    const maxLeftX = getScanlineExtremumX(leftPolylines, sampleY, bandTolerance, 'max', 0);
    const minRightX = getScanlineExtremumX(rightPolylines, sampleY, bandTolerance, 'min', advanceX);

    if (maxLeftX !== null && minRightX !== null) {
      const gap = minRightX - maxLeftX;
      if (gap < minGap) minGap = gap;
      totalGap += gap;
      validSamples++;
    }
  }

  if (validSamples === 0 || !Number.isFinite(minGap)) {
    const bboxGap = advanceX + rightBbox.minX - leftBbox.maxX;
    const kerningDelta = Math.round(resolvedTargetGap - bboxGap);
    return Math.max(minBound, Math.min(maxBound, kerningDelta));
  }

  const avgGap = totalGap / validSamples;
  const opticalGap = minGap * 0.6 + avgGap * 0.4;
  const kerningDelta = Math.round(resolvedTargetGap - opticalGap);

  return Math.max(minBound, Math.min(maxBound, kerningDelta));
}

