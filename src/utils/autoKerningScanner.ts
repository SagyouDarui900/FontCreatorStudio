import { GlyphData, PathContour, PixelFontProjectSettings, Point } from '../types';
import { isGlyphCompleted, resolveSourceContours } from './glyphCompletion';
import { KERNING_PRESET_GROUPS } from './metricsHelper';
import { getContourPrecompute, getContoursBoundingBox } from './path/bounds';
import { parseKerningPairKey } from './font/validation';
import { codePairKey } from './kerningPairs';

export type KerningScanIssueType = 'collision' | 'too_tight' | 'too_wide';

export interface KerningScanCandidate {
  leftCode: number;
  rightCode: number;
  leftChar: string;
  rightChar: string;
  pairKey: string;
  /** Minimum horizontal gap across scanlines before kerning (px/units) */
  rawMinGap: number;
  /** Average horizontal gap across scanlines before kerning (px/units) */
  rawAvgGap: number;
  /** Current effective kerning already active on this pair */
  existingKern: number;
  /** Minimum horizontal gap after applying existingKern */
  currentMinGap: number;
  /** Suggested kerning amount (relative to 0-kern baseline) */
  suggestedKern: number;
  /** Absolute change from existingKern */
  deltaFromCurrent: number;
  issue: KerningScanIssueType;
  isRegistered: boolean;
}

export interface AutoKerningScanOptions {
  /** Target minimum optical gap as a fraction of UPM (default 0.06 -> 60 units at 1000 UPM) */
  targetMinGapRatio?: number;
  /** Minimum absolute delta (in units, scaled by UPM/1000 when minKernUnits not set) to include */
  minSuggestedAbsUnits?: number;
  /** Include pairs that already have kerning values if their delta from suggested exceeds threshold */
  includeAlreadyRegistered?: boolean;
  /** Maximum number of prioritized pairs to inspect (default 450) */
  maxPairs?: number;
  /** Number of horizontal scanline bands across vertical overlap (default 20) */
  scanBands?: number;
  ascender?: number;
  descender?: number;
  pixelFontSettings?: PixelFontProjectSettings;
}

const LATIN_LEFT_PRIORITY = [
  'A', 'V', 'W', 'T', 'Y', 'P', 'F', 'L', 'K', 'O', 'C', 'D', 'G', 'Q', 'R', '7', '1',
  'f', 'r', 'v', 'w', 'y', 'k', 't',
];

const LATIN_RIGHT_PRIORITY = [
  'A', 'V', 'W', 'T', 'Y', 'O', 'C', 'G', 'Q', 'J', '1',
  'a', 'c', 'd', 'e', 'g', 'o', 'q', 'u', 'v', 'w', 'y', 'i', 'l',
  '.', ',', '-', ':', ';',
];

const KANA_LEFT_PUNCT = ['「', '『', '（', '【', '〈', '《', '〔', '、', '。', '・'];
const KANA_RIGHT_PUNCT = ['」', '』', '）', '】', '〉', '》', '〕', '、', '。', '・'];

const KANA_PRIORITY_CHARS = [
  'あ', 'い', 'う', 'え', 'お', 'か', 'く', 'こ', 'し', 'て', 'と', 'の', 'り', 'る', 'ん',
  'ア', 'イ', 'ウ', 'エ', 'オ', 'カ', 'ク', 'コ', 'シ', 'タ', 'ツ', 'テ', 'ト', 'ノ', 'ハ', 'ラ', 'リ', 'ル', 'レ', 'ワ', 'ー',
];

const KANA_COMMON_PAIRS: [string, string][] = [
  ['ト', 'オ'],
  ['ワ', 'オ'],
  ['ラ', 'オ'],
  ['テ', 'オ'],
  ['リ', 'ン'],
  ['レ', 'ー'],
  ['ル', 'ー'],
  ['ー', 'ド'],
  ['と', 'い'],
  ['て', 'い'],
  ['こ', 'こ'],
  ['く', 'る'],
  ['り', 'ん'],
  ['、', '。'],
  ['。', '「'],
  ['、', '「'],
  ['」', '、'],
  ['」', '。'],
];

function formatPairKeySafe(leftChar: string, rightChar: string): string {
  if (leftChar === ',' || rightChar === ',') {
    const lc = leftChar.codePointAt(0);
    const rc = rightChar.codePointAt(0);
    if (lc && rc) {
      return `U+${lc.toString(16).toUpperCase().padStart(4, '0')},U+${rc.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return `${leftChar},${rightChar}`;
}

export function buildPriorityKerningPairs(
  glyphs: Record<number, GlyphData>,
  maxPairs: number = 450
): Array<{ leftCode: number; rightCode: number; leftChar: string; rightChar: string }> {
  const seen = new Set<string>();
  const result: Array<{ leftCode: number; rightCode: number; leftChar: string; rightChar: string }> = [];

  const tryAddChars = (leftChar: string, rightChar: string): boolean => {
    if (result.length >= maxPairs) return false;
    const lc = leftChar.codePointAt(0);
    const rc = rightChar.codePointAt(0);
    if (!lc || !rc) return true;
    const key = `${lc}:${rc}`;
    if (seen.has(key)) return true;
    if (!isGlyphCompleted(glyphs[lc]) || !isGlyphCompleted(glyphs[rc])) return true;
    seen.add(key);
    result.push({ leftCode: lc, rightCode: rc, leftChar, rightChar });
    return result.length < maxPairs;
  };

  // 1. Preset groups (always highest priority)
  for (const group of KERNING_PRESET_GROUPS) {
    for (const pair of group.pairs) {
      if (!tryAddChars(pair.left, pair.right)) return result;
    }
  }

  // 2. Kana / punctuation signature pairs
  for (const [leftChar, rightChar] of KANA_COMMON_PAIRS) {
    if (!tryAddChars(leftChar, rightChar)) return result;
  }

  // 3. Prioritized Latin pairs
  for (const l of LATIN_LEFT_PRIORITY) {
    const lc = l.codePointAt(0);
    if (!lc || !isGlyphCompleted(glyphs[lc])) continue;
    for (const r of LATIN_RIGHT_PRIORITY) {
      if (l === r && !/[AVWTYO1]/.test(l)) continue;
      if (!tryAddChars(l, r)) return result;
    }
  }

  // 4. Kana & Japanese punctuation combinations
  for (const lp of KANA_LEFT_PUNCT) {
    const lpc = lp.codePointAt(0);
    if (!lpc || !isGlyphCompleted(glyphs[lpc])) continue;
    for (const kc of KANA_PRIORITY_CHARS) {
      if (!tryAddChars(lp, kc)) return result;
    }
  }
  for (const kc of KANA_PRIORITY_CHARS) {
    const kcc = kc.codePointAt(0);
    if (!kcc || !isGlyphCompleted(glyphs[kcc])) continue;
    for (const rp of KANA_RIGHT_PUNCT) {
      if (!tryAddChars(kc, rp)) return result;
    }
  }

  // 5. Fallback: if font only has completed glyphs outside the priority lists (e.g. kanji-only or numeric subset),
  // scan top completed pairs up to a reasonable ceiling so the user still gets diagnostics.
  if (result.length < 32) {
    const completed = Object.values(glyphs)
      .filter((g) => isGlyphCompleted(g) && g.unicode > 0x20)
      .slice(0, 18);
    for (let i = 0; i < completed.length; i++) {
      for (let j = 0; j < completed.length; j++) {
        const lc = completed[i].char || String.fromCodePoint(completed[i].unicode);
        const rc = completed[j].char || String.fromCodePoint(completed[j].unicode);
        if (!tryAddChars(lc, rc)) return result;
      }
    }
  }

  return result;
}

function getScanlineExtremaFromPrecomputed(
  polys: Array<{ pts: Point[]; closed: boolean }>,
  sampleY: number,
  bandTolerance: number,
  mode: 'max' | 'min',
  xOffset: number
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

  for (const { pts, closed } of polys) {
    const len = pts.length;
    if (len === 0) continue;
    const segCount = closed ? len : len - 1;
    for (let i = 0; i < segCount; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % len];
      const y1 = p1.y;
      const y2 = p2.y;
      if ((y1 <= sampleY && y2 >= sampleY) || (y2 <= sampleY && y1 >= sampleY)) {
        const dy = y2 - y1;
        if (Math.abs(dy) < 1e-6) {
          record(p1.x);
          record(p2.x);
        } else {
          const t = (sampleY - y1) / dy;
          record(p1.x + (p2.x - p1.x) * t);
        }
      } else if (Math.abs(y1 - sampleY) <= bandTolerance) {
        record(p1.x);
      }
    }
    if (!closed) {
      const last = pts[len - 1];
      if (Math.abs(last.y - sampleY) <= bandTolerance) {
        record(last.x);
      }
    }
  }

  return Number.isFinite(best) ? best : null;
}

export function measureOpticalPairGap(
  leftContours: PathContour[],
  rightContours: PathContour[],
  leftAdvanceWidth: number,
  scanBands: number = 20
): { minGap: number; avgGap: number } | null {
  if (leftContours.length === 0 || rightContours.length === 0) return null;

  const leftBbox = getContoursBoundingBox(leftContours);
  const rightBbox = getContoursBoundingBox(rightContours);
  if (leftBbox.width <= 0 || rightBbox.width <= 0) return null;

  const minY = Math.max(leftBbox.minY, rightBbox.minY);
  const maxY = Math.min(leftBbox.maxY, rightBbox.maxY);

  if (maxY <= minY) {
    // No vertical overlap (e.g., apostrophe vs comma): use horizontal bbox separation
    const bboxGap = leftAdvanceWidth + rightBbox.minX - leftBbox.maxX;
    return { minGap: bboxGap, avgGap: bboxGap };
  }

  const leftPolys = leftContours
    .filter((c) => c.nodes && c.nodes.length > 0)
    .map((c) => ({ pts: getContourPrecompute(c).sampledPoly, closed: c.closed }));
  const rightPolys = rightContours
    .filter((c) => c.nodes && c.nodes.length > 0)
    .map((c) => ({ pts: getContourPrecompute(c).sampledPoly, closed: c.closed }));

  const steps = Math.max(8, Math.min(32, Math.round(scanBands)));
  const stepY = (maxY - minY) / steps;
  const bandTolerance = stepY * 0.75;

  let minGap = Infinity;
  let totalGap = 0;
  let validSamples = 0;

  for (let i = 0; i <= steps; i++) {
    const sampleY = minY + i * stepY;
    const leftMax = getScanlineExtremaFromPrecomputed(leftPolys, sampleY, bandTolerance, 'max', 0);
    const rightMin = getScanlineExtremaFromPrecomputed(
      rightPolys,
      sampleY,
      bandTolerance,
      'min',
      leftAdvanceWidth
    );
    if (leftMax !== null && rightMin !== null) {
      const gap = rightMin - leftMax;
      if (gap < minGap) minGap = gap;
      totalGap += gap;
      validSamples++;
    }
  }

  if (validSamples === 0 || !Number.isFinite(minGap)) {
    const bboxGap = leftAdvanceWidth + rightBbox.minX - leftBbox.maxX;
    return { minGap: bboxGap, avgGap: bboxGap };
  }

  return {
    minGap,
    avgGap: totalGap / validSamples,
  };
}

export function scanAutoKerningCandidates(
  glyphs: Record<number, GlyphData>,
  unitsPerEm: number = 1000,
  effectiveKerningByCodePair?: Map<string, number>,
  registeredPairKeys?: Record<string, number>,
  options?: AutoKerningScanOptions
): KerningScanCandidate[] {
  const upm = unitsPerEm > 0 ? unitsPerEm : 1000;
  const emScale = upm / 1000;
  const targetMinGapRatio = options?.targetMinGapRatio ?? 0.06;
  const targetMinGap = Math.round(upm * targetMinGapRatio);
  const threshold = Math.max(
    1,
    Math.round(options?.minSuggestedAbsUnits ?? 20 * emScale)
  );
  const includeAlreadyRegistered = options?.includeAlreadyRegistered ?? true;
  const scanBands = options?.scanBands ?? 20;
  const maxPairs = options?.maxPairs ?? 450;

  // Resolve contours once per unicode used in priority candidates
  const contourCache = new Map<number, PathContour[]>();
  const getContours = (code: number): PathContour[] => {
    const cached = contourCache.get(code);
    if (cached !== undefined) return cached;
    const glyph = glyphs[code];
    const resolved = glyph
      ? resolveSourceContours(
          glyph,
          upm,
          options?.ascender,
          options?.descender,
          options?.pixelFontSettings
        )
      : [];
    contourCache.set(code, resolved);
    return resolved;
  };

  // Build map of existing registered code pairs -> canonical pair key
  const existingKeyByCodePair = new Map<string, string>();
  if (registeredPairKeys) {
    for (const key of Object.keys(registeredPairKeys)) {
      const parsed = parseKerningPairKey(key);
      if (parsed.left !== null && parsed.right !== null) {
        existingKeyByCodePair.set(codePairKey(parsed.left, parsed.right), key);
      }
    }
  }

  const pairs = buildPriorityKerningPairs(glyphs, maxPairs);
  const minKernBound = Math.round(-350 * emScale);
  const maxKernBound = Math.round(200 * emScale);

  const results: KerningScanCandidate[] = [];

  for (const { leftCode, rightCode, leftChar, rightChar } of pairs) {
    const leftGlyph = glyphs[leftCode];
    const rightGlyph = glyphs[rightCode];
    if (!leftGlyph || !rightGlyph) continue;

    const cpKey = codePairKey(leftCode, rightCode);
    const existingKern = effectiveKerningByCodePair?.get(cpKey) ?? 0;
    const isRegistered =
      existingKeyByCodePair.has(cpKey) || (effectiveKerningByCodePair?.has(cpKey) ?? false);

    if (!includeAlreadyRegistered && isRegistered) continue;

    const leftContours = getContours(leftCode);
    const rightContours = getContours(rightCode);
    const leftAdvance =
      leftGlyph.advanceWidth && leftGlyph.advanceWidth > 0 ? leftGlyph.advanceWidth : upm;

    const measured = measureOpticalPairGap(leftContours, rightContours, leftAdvance, scanBands);
    if (!measured) continue;

    const rawMinGap = Math.round(measured.minGap);
    const rawAvgGap = Math.round(measured.avgGap);
    const currentMinGap = rawMinGap + existingKern;

    // Difference from target minimum gap (positive pushes apart, negative tightens)
    const rawSuggested = Math.round(targetMinGap - measured.minGap);
    const suggestedKern = Math.max(minKernBound, Math.min(maxKernBound, rawSuggested));
    const deltaFromCurrent = suggestedKern - existingKern;

    const relevantAbs = isRegistered ? Math.abs(deltaFromCurrent) : Math.abs(suggestedKern);
    if (relevantAbs < threshold && currentMinGap > 0) continue;

    let issue: KerningScanIssueType;
    if (currentMinGap <= 0) {
      issue = 'collision';
    } else if (deltaFromCurrent > 0) {
      issue = 'too_tight';
    } else if (deltaFromCurrent < 0) {
      issue = 'too_wide';
    } else {
      issue = rawMinGap <= 0 ? 'collision' : suggestedKern > 0 ? 'too_tight' : 'too_wide';
    }

    const pairKey = existingKeyByCodePair.get(cpKey) || formatPairKeySafe(leftChar, rightChar);
    results.push({
      leftCode,
      rightCode,
      leftChar,
      rightChar,
      pairKey,
      rawMinGap,
      rawAvgGap,
      existingKern,
      currentMinGap,
      suggestedKern,
      deltaFromCurrent,
      issue,
      isRegistered,
    });
  }

  // Sort: active collisions first, then largest corrective delta
  const issuePriority: Record<KerningScanIssueType, number> = {
    collision: 0,
    too_tight: 1,
    too_wide: 2,
  };
  results.sort((a, b) => {
    const pa = a.currentMinGap <= 0 ? 0 : issuePriority[a.issue];
    const pb = b.currentMinGap <= 0 ? 0 : issuePriority[b.issue];
    if (pa !== pb) return pa - pb;
    return Math.abs(b.deltaFromCurrent) - Math.abs(a.deltaFromCurrent);
  });

  return results;
}
