import { FontProject, GlyphData, PathContour } from '../../types';
import { JOUYOU_KANJI_2136 } from '../../data/jisKanjiSets';
import { JIS_LEVEL_1_KANJI } from '../../data/jisLevel1';
import { JIS_LEVEL_2_KANJI } from '../../data/jisLevel2';
import { resolveGlyphContoursForTools } from '../glyphCompletion';
import { cloneContours } from '../customParts';
import { getContoursBoundingBox, transformContours } from '../path';
import { DEFAULT_UPM, resolveBaselineY } from './constants';
import { parseKerningPairKey } from './validation';

export type MergeRangeKey =
  | 'hiragana'
  | 'katakana'
  | 'latin'
  | 'digits'
  | 'punctuation'
  | 'joyo'
  | 'jis1'
  | 'jis2'
  | 'otherKanji'
  | 'other';

export type MergeConflictMode = 'preferBase' | 'preferSecondary';

export interface FontMergeOptions {
  conflictMode: MergeConflictMode;
  selectedRanges: Record<MergeRangeKey, boolean>;
  /** Scale multiplier applied to secondary font glyphs (1.0 = match UPM ratio). */
  secondaryScale: number;
  /** Vertical offset in base UPM units (positive shifts down in canvas coords, negative shifts up). */
  secondaryOffsetY: number;
  /** Scale secondary advanceWidth by secondaryScale (recommended for proportional fonts). */
  scaleAdvanceWidth: boolean;
  /** Also merge kerning pairs from secondary font where permitted by conflictMode. */
  mergeKerning: boolean;
  /** Override base output family name when exporting a standalone composite font. */
  outputFamilyName?: string;
}

export interface FontMergeRangeMeta {
  key: MergeRangeKey;
  label: string;
  description: string;
}

export const MERGE_RANGE_META: FontMergeRangeMeta[] = [
  { key: 'hiragana', label: 'ひらがな', description: 'U+3040–309F' },
  { key: 'katakana', label: 'カタカナ', description: 'U+30A0–30FF' },
  { key: 'latin', label: '英字 (A–Z / a–z)', description: '基本ラテン' },
  { key: 'digits', label: '数字 (0–9)', description: '半角・全角数字' },
  { key: 'punctuation', label: '約物・記号', description: '句読点・括弧・一般記号' },
  { key: 'joyo', label: '常用漢字', description: '2,136字' },
  { key: 'jis1', label: 'JIS 第1水準漢字', description: '常用以外含む' },
  { key: 'jis2', label: 'JIS 第2水準漢字', description: '拡張漢字' },
  { key: 'otherKanji', label: 'その他の漢字', description: '第3・第4水準 / 拡張' },
  { key: 'other', label: 'その他', description: 'ギリシャ・キリル・補助文字等' },
];

export const DEFAULT_MERGE_RANGES: Record<MergeRangeKey, boolean> = {
  hiragana: false,
  katakana: false,
  latin: false,
  digits: false,
  punctuation: true,
  joyo: true,
  jis1: true,
  jis2: true,
  otherKanji: false,
  other: false,
};

export interface FontMergePreviewSummary {
  keptBaseCount: number;
  addedFromSecondaryCount: number;
  replacedBySecondaryCount: number;
  skippedSecondaryCount: number;
  totalOutputCount: number;
  rangeCounts: Record<MergeRangeKey, { base: number; secondary: number; willAdd: number; willReplace: number }>;
  sourceByUnicode: Map<number, 'base' | 'secondary'>;
}

const joyoSet = new Set<number>(Array.from(JOUYOU_KANJI_2136, (ch) => ch.codePointAt(0) ?? 0));
const jis1Set = new Set<number>(Array.from(JIS_LEVEL_1_KANJI, (ch) => ch.codePointAt(0) ?? 0));
const jis2Set = new Set<number>(Array.from(JIS_LEVEL_2_KANJI, (ch) => ch.codePointAt(0) ?? 0));

export function classifyMergeRange(unicode: number): MergeRangeKey {
  if ((unicode >= 0x3040 && unicode <= 0x309f) || unicode === 0x309b || unicode === 0x309c) {
    return 'hiragana';
  }
  if ((unicode >= 0x30a0 && unicode <= 0x30ff) || (unicode >= 0x31f0 && unicode <= 0x31ff)) {
    return 'katakana';
  }
  if ((unicode >= 0x41 && unicode <= 0x5a) || (unicode >= 0x61 && unicode <= 0x7a)) {
    return 'latin';
  }
  if ((unicode >= 0x30 && unicode <= 0x39) || (unicode >= 0xff10 && unicode <= 0xff19)) {
    return 'digits';
  }
  if (
    (unicode >= 0x20 && unicode <= 0x2f) ||
    (unicode >= 0x3a && unicode <= 0x40) ||
    (unicode >= 0x5b && unicode <= 0x60) ||
    (unicode >= 0x7b && unicode <= 0x7e) ||
    (unicode >= 0x2000 && unicode <= 0x206f) ||
    (unicode >= 0x2190 && unicode <= 0x27bf) ||
    (unicode >= 0x3000 && unicode <= 0x303f) ||
    (unicode >= 0xff01 && unicode <= 0xff0f) ||
    (unicode >= 0xff1a && unicode <= 0xff20) ||
    (unicode >= 0xff3b && unicode <= 0xff40) ||
    (unicode >= 0xff5b && unicode <= 0xff65)
  ) {
    return 'punctuation';
  }
  if (joyoSet.has(unicode)) return 'joyo';
  if (jis1Set.has(unicode)) return 'jis1';
  if (jis2Set.has(unicode)) return 'jis2';
  if (
    (unicode >= 0x4e00 && unicode <= 0x9fff) ||
    (unicode >= 0x3400 && unicode <= 0x4dbf) ||
    (unicode >= 0xf900 && unicode <= 0xfaff) ||
    (unicode >= 0x20000 && unicode <= 0x2ebef)
  ) {
    return 'otherKanji';
  }
  return 'other';
}

function hasUsableGlyphData(g: GlyphData | undefined, project: FontProject): boolean {
  if (!g) return false;
  if ((g.contours?.length ?? 0) > 0) return true;
  const resolved = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
  return resolved.length > 0;
}

/**
 * Transform a secondary font glyph into the base project's UPM, baseline, scale, and Y offset.
 */
export function adaptSecondaryGlyphToBase(
  glyph: GlyphData,
  secondaryProject: FontProject,
  baseProject: FontProject,
  options: Pick<FontMergeOptions, 'secondaryScale' | 'secondaryOffsetY' | 'scaleAdvanceWidth'>
): GlyphData {
  const baseUpm =
    baseProject.metadata?.unitsPerEm && baseProject.metadata.unitsPerEm > 0
      ? baseProject.metadata.unitsPerEm
      : DEFAULT_UPM;
  const secUpm =
    secondaryProject.metadata?.unitsPerEm && secondaryProject.metadata.unitsPerEm > 0
      ? secondaryProject.metadata.unitsPerEm
      : DEFAULT_UPM;

  const baseBaselineY = resolveBaselineY(baseProject.metadata?.ascender, baseUpm);
  const secBaselineY = resolveBaselineY(secondaryProject.metadata?.ascender, secUpm);
  const upmRatio = baseUpm / secUpm;
  const userScale = Number.isFinite(options.secondaryScale)
    ? Math.max(0.25, Math.min(2.5, options.secondaryScale))
    : 1.0;
  const totalScale = upmRatio * userScale;
  const offsetY = Number.isFinite(options.secondaryOffsetY) ? options.secondaryOffsetY : 0;

  const resolvedContours = resolveGlyphContoursForTools(
    glyph,
    secondaryProject.metadata,
    secondaryProject.pixelFontSettings
  );
  const cloned: PathContour[] = cloneContours(resolvedContours);
  const secCenterX = secUpm * 0.5;
  const baseCenterX = baseUpm * 0.5;
  const transformed = transformContours(cloned, (p) => ({
    x: Math.round(baseCenterX + (p.x - secCenterX) * totalScale),
    y: Math.round(baseBaselineY + (p.y - secBaselineY) * totalScale + offsetY),
  }));

  const rawAdv = glyph.advanceWidth && glyph.advanceWidth > 0 ? glyph.advanceWidth : secUpm;
  const nextAdv = options.scaleAdvanceWidth
    ? Math.max(50, Math.round(rawAdv * totalScale))
    : Math.max(50, Math.round(rawAdv * upmRatio));

  const nextBbox = getContoursBoundingBox(transformed);
  const nextLsb = Number.isFinite(nextBbox.minX) ? Math.round(nextBbox.minX) : 0;

  return {
    ...glyph,
    contours: transformed,
    advanceWidth: nextAdv,
    lsb: nextLsb,
    pixelData: undefined,
    vectorContoursBackup: undefined,
    componentRefs: undefined,
    modified: true,
    updatedAt: Date.now(),
  };
}

/**
 * Compute merge coverage statistics without mutating either project.
 */
export function computeFontMergePreview(
  baseProject: FontProject,
  secondaryProject: FontProject | null,
  options: Pick<FontMergeOptions, 'conflictMode' | 'selectedRanges'>
): FontMergePreviewSummary {
  const rangeCounts: FontMergePreviewSummary['rangeCounts'] = {
    hiragana: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    katakana: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    latin: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    digits: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    punctuation: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    joyo: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    jis1: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    jis2: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    otherKanji: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
    other: { base: 0, secondary: 0, willAdd: 0, willReplace: 0 },
  };

  const sourceByUnicode = new Map<number, 'base' | 'secondary'>();
  let keptBaseCount = 0;
  let addedFromSecondaryCount = 0;
  let replacedBySecondaryCount = 0;
  let skippedSecondaryCount = 0;

  for (const [k, g] of Object.entries(baseProject.glyphs || {})) {
    const u = Number(k);
    if (!Number.isFinite(u) || !hasUsableGlyphData(g, baseProject)) continue;
    const range = classifyMergeRange(u);
    rangeCounts[range].base++;
    sourceByUnicode.set(u, 'base');
    keptBaseCount++;
  }

  if (secondaryProject) {
    for (const [k, g] of Object.entries(secondaryProject.glyphs || {})) {
      const u = Number(k);
      if (!Number.isFinite(u) || !hasUsableGlyphData(g, secondaryProject)) continue;
      const range = classifyMergeRange(u);
      rangeCounts[range].secondary++;

      if (!options.selectedRanges[range]) {
        skippedSecondaryCount++;
        continue;
      }

      const existsInBase = sourceByUnicode.get(u) === 'base';
      if (existsInBase) {
        if (options.conflictMode === 'preferSecondary' && !baseProject.glyphs?.[u]?.locked) {
          rangeCounts[range].willReplace++;
          replacedBySecondaryCount++;
          keptBaseCount--;
          sourceByUnicode.set(u, 'secondary');
        } else {
          skippedSecondaryCount++;
        }
      } else {
        rangeCounts[range].willAdd++;
        addedFromSecondaryCount++;
        sourceByUnicode.set(u, 'secondary');
      }
    }
  }

  return {
    keptBaseCount,
    addedFromSecondaryCount,
    replacedBySecondaryCount,
    skippedSecondaryCount,
    totalOutputCount: sourceByUnicode.size,
    rangeCounts,
    sourceByUnicode,
  };
}

/**
 * Produce a new merged FontProject combining the base project with selected ranges
 * from the secondary font project. Does not mutate either input project.
 */
export function buildMergedFontProject(
  baseProject: FontProject,
  secondaryProject: FontProject,
  options: FontMergeOptions
): { project: FontProject; mergedUnicodes: number[]; summary: FontMergePreviewSummary } {
  const summary = computeFontMergePreview(baseProject, secondaryProject, options);
  const nextGlyphs: Record<number, GlyphData> = { ...(baseProject.glyphs || {}) };
  const mergedUnicodes: number[] = [];

  for (const [k, g] of Object.entries(secondaryProject.glyphs || {})) {
    const u = Number(k);
    if (!Number.isFinite(u) || !hasUsableGlyphData(g, secondaryProject)) continue;
    const range = classifyMergeRange(u);
    if (!options.selectedRanges[range]) continue;
    const existsInBase = hasUsableGlyphData(baseProject.glyphs?.[u], baseProject);
    if (existsInBase && (options.conflictMode !== 'preferSecondary' || baseProject.glyphs?.[u]?.locked)) {
      continue;
    }

    nextGlyphs[u] = adaptSecondaryGlyphToBase(g, secondaryProject, baseProject, options);
    mergedUnicodes.push(u);
  }

  const nextKerning = baseProject.kerning ? { ...baseProject.kerning } : {};
  if (options.mergeKerning && secondaryProject.kerning) {
    const baseUpm = baseProject.metadata?.unitsPerEm || DEFAULT_UPM;
    const secUpm = secondaryProject.metadata?.unitsPerEm || DEFAULT_UPM;
    const kernScale = (baseUpm / secUpm) * (options.scaleAdvanceWidth ? options.secondaryScale : 1);
    const mergedUnicodeSet = new Set(mergedUnicodes);
    for (const [pairKey, val] of Object.entries(secondaryProject.kerning)) {
      if (!Number.isFinite(val) || val === 0) continue;
      if (pairKey in nextKerning && options.conflictMode !== 'preferSecondary') continue;
      const parsed = parseKerningPairKey(pairKey);
      if (parsed.left === null || parsed.right === null) continue;
      const leftU = parsed.left;
      const rightU = parsed.right;
      // Skip pairs referencing characters without usable contour data or untouched base-only pairs
      if (
        !hasUsableGlyphData(nextGlyphs[leftU], baseProject) ||
        !hasUsableGlyphData(nextGlyphs[rightU], baseProject)
      ) {
        continue;
      }
      if (!mergedUnicodeSet.has(leftU) && !mergedUnicodeSet.has(rightU)) continue;
      nextKerning[pairKey] = Math.round(val * kernScale);
    }
  }

  const outputFamilyName = options.outputFamilyName?.trim();
  const mergedProject: FontProject = {
    ...baseProject,
    metadata: {
      ...baseProject.metadata,
      ...(outputFamilyName ? { familyName: outputFamilyName } : {}),
    },
    glyphs: nextGlyphs,
    kerning: nextKerning,
    updatedAt: Date.now(),
  };

  return { project: mergedProject, mergedUnicodes, summary };
}
