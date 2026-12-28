import type { FontProject, GlyphData } from '../../../types';
import { parseKerningPairKey } from '../../../utils/font';

// Per-glyph adjust ranges, shared by the sliders, the number inputs, the
// micro-adjust buttons and auto-centering (M6, M10).
export const ADJUST_OFFSET_MIN = -200;
export const ADJUST_OFFSET_MAX = 200;
export const ADJUST_SCALE_MIN = 40;
export const ADJUST_SCALE_MAX = 200;

export function clampAdjustOffset(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(ADJUST_OFFSET_MIN, Math.min(ADJUST_OFFSET_MAX, Math.round(value)));
}

export function clampAdjustScale(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(ADJUST_SCALE_MIN, Math.min(ADJUST_SCALE_MAX, Math.round(value)));
}

// Left/right margin balance threshold, shared by the footer inspector and
// the char-box warning in PreviewCanvas (M11).
export const GLYPH_MARGIN_BALANCE_THRESHOLD = 20;

/**
 * Advance width the compiler would use for a glyph (L39): a missing,
 * non-finite or non-positive advanceWidth falls back to the default
 * (full width above U+00FF, half width otherwise).
 */
export function resolvePreviewAdvanceWidth(
  glyph: GlyphData | undefined | null,
  upm: number
): number {
  const code = glyph?.unicode ?? 0;
  if (
    glyph &&
    Number.isFinite(glyph.advanceWidth) &&
    (glyph.advanceWidth ?? 0) > 0
  ) {
    return Math.round(glyph.advanceWidth as number);
  }
  return code > 255 ? upm : Math.round(upm / 2);
}

/** Vertical-form derivations, mirroring `verticalDerivations` in compilerCore.ts. */
export const VERTICAL_DERIVATION_PAIRS: ReadonlyArray<{
  sourceUnicode: number;
  targetUnicode: number;
}> = [
  { sourceUnicode: 0x30fc, targetUnicode: 0xfe31 }, // 長音符 ー -> ︱
  { sourceUnicode: 0x2015, targetUnicode: 0xfe33 }, // ダッシュ ― -> ︳
  { sourceUnicode: 0x300c, targetUnicode: 0xfe41 }, // 鉤括弧 「 -> ﹁
  { sourceUnicode: 0x300d, targetUnicode: 0xfe42 }, // 鉤括弧 」 -> ﹂
  { sourceUnicode: 0x300e, targetUnicode: 0xfe43 }, // 二重鉤括弧 『 -> ﹃
  { sourceUnicode: 0x300f, targetUnicode: 0xfe44 }, // 二重鉤括弧 』 -> ﹄
  { sourceUnicode: 0xff08, targetUnicode: 0xfe35 }, // 丸括弧 （ -> ︵
  { sourceUnicode: 0xff09, targetUnicode: 0xfe36 }, // 丸括弧 ） -> ︶
  { sourceUnicode: 0x3010, targetUnicode: 0xfe3b }, // 隅付き括弧 【 -> ︻
  { sourceUnicode: 0x3011, targetUnicode: 0xfe3c }, // 隅付き括弧 】 -> ︼
  { sourceUnicode: 0x3014, targetUnicode: 0xfe39 }, // 亀甲括弧 〔 -> ︹
  { sourceUnicode: 0x3015, targetUnicode: 0xfe3a }, // 亀甲括弧 〕 -> ︺
  { sourceUnicode: 0x3008, targetUnicode: 0xfe3f }, // 山括弧 〈 -> ︿
  { sourceUnicode: 0x3009, targetUnicode: 0xfe40 }, // 山括弧 〉 -> ﹀
  { sourceUnicode: 0x300a, targetUnicode: 0xfe3d }, // 二重山括弧 《 -> ︽
  { sourceUnicode: 0x300b, targetUnicode: 0xfe3e }, // 二重山括弧 》 -> ︾
  { sourceUnicode: 0xff5b, targetUnicode: 0xfe37 }, // 全角波括弧 ｛ -> ︷
  { sourceUnicode: 0xff5d, targetUnicode: 0xfe38 }, // 全角波括弧 ｝ -> ︸
  { sourceUnicode: 0x007b, targetUnicode: 0xfe37 }, // 半角波括弧 { -> ︷
  { sourceUnicode: 0x007d, targetUnicode: 0xfe38 }, // 半角波括弧 } -> ︸
  { sourceUnicode: 0x3001, targetUnicode: 0xfe11 }, // 読点 、 -> ︑
  { sourceUnicode: 0x3002, targetUnicode: 0xfe12 }, // 句点 。 -> ︒
  { sourceUnicode: 0x2026, targetUnicode: 0xfe19 }, // 三点リーダー … -> ︙
  { sourceUnicode: 0x2025, targetUnicode: 0xfe30 }, // 二点リーダー ‥ -> ︰
  { sourceUnicode: 0x301c, targetUnicode: 0xfe4f }, // 波ダッシュ 〜 -> ﹏
];

/** Code points in a string, as a set (surrogate pairs count as one). */
export function extractPreviewUnicodes(text: string): Set<number> {
  const unicodes = new Set<number>();
  for (const ch of Array.from(text)) {
    const code = ch.codePointAt(0);
    if (code !== undefined) unicodes.add(code);
  }
  return unicodes;
}

/**
 * Unicodes the preview font needs: the text itself plus every glyph that
 * can change how that text is shaped (vertical derivations, configured
 * vertical substitutions, ligature substitutes).
 */
export function collectPreviewGlyphUnicodes(
  testText: string,
  project: FontProject
): Set<number> {
  const needed = extractPreviewUnicodes(testText);
  for (const { sourceUnicode, targetUnicode } of VERTICAL_DERIVATION_PAIRS) {
    if (needed.has(sourceUnicode) || needed.has(targetUnicode)) {
      needed.add(sourceUnicode);
      needed.add(targetUnicode);
    }
  }
  const features = project.openTypeFeatures;
  if (features) {
    for (const sub of features.verticalWriting?.substitutions || []) {
      if (!sub.enabled) continue;
      if (needed.has(sub.sourceUnicode) || needed.has(sub.vertUnicode)) {
        needed.add(sub.sourceUnicode);
        needed.add(sub.vertUnicode);
      }
    }
    for (const ligature of features.ligatures || []) {
      if (!ligature.enabled || ligature.inputChars.length < 2) continue;
      const inputsInText = ligature.inputChars.every((ch) => {
        const code = ch.codePointAt(0);
        return code !== undefined && needed.has(code);
      });
      if (inputsInText) needed.add(ligature.substituteUnicode);
    }
    for (const caltRule of features.contextualAlternates || []) {
      if (!caltRule.enabled) continue;
      const targetCp = caltRule.targetChar.codePointAt(0);
      if (targetCp !== undefined && needed.has(targetCp)) {
        if (Number.isInteger(caltRule.alternateUnicode) && caltRule.alternateUnicode > 0) {
          needed.add(caltRule.alternateUnicode);
        }
        if (
          typeof caltRule.secondAlternateUnicode === 'number' &&
          Number.isInteger(caltRule.secondAlternateUnicode) &&
          caltRule.secondAlternateUnicode > 0
        ) {
          needed.add(caltRule.secondAlternateUnicode);
        }
      }
    }
    for (const ssRule of features.stylisticSets || []) {
      if (!ssRule.enabled) continue;
      if (needed.has(ssRule.sourceUnicode) && ssRule.substituteUnicode > 0) {
        needed.add(ssRule.substituteUnicode);
      }
    }
  }
  return needed;
}

function parseKerningPairKeyForPreview(pairKey: string): {
  left: number | null;
  right: number | null;
} {
  return parseKerningPairKey(pairKey);
}

function isSameKerning(
  a: FontProject['kerning'],
  b: FontProject['kerning']
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => a[key] === b[key]);
}

function isSameStringArrayByRef(
  a: readonly unknown[] | undefined,
  b: readonly unknown[] | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((item, i) => item === b[i]);
}

/** Structural equality for the OpenType-features slice compileFont reads. */
export function isSameOpenTypeFeatures(
  a: FontProject['openTypeFeatures'],
  b: FontProject['openTypeFeatures']
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.enabled !== b.enabled) return false;
  if (a.palt !== b.palt || a.mojikumi !== b.mojikumi) return false;
  if (a.enableCustomFea !== b.enableCustomFea || a.customFeaSource !== b.customFeaSource) {
    return false;
  }
  if (!isSameStringArrayByRef(a.customKerningPairs, b.customKerningPairs)) return false;
  if (!isSameStringArrayByRef(a.ligatures, b.ligatures)) return false;
  if (!isSameStringArrayByRef(a.contextualAlternates, b.contextualAlternates)) return false;
  if (!isSameStringArrayByRef(a.stylisticSets, b.stylisticSets)) return false;
  const av = a.verticalWriting;
  const bv = b.verticalWriting;
  if (av === bv) return true;
  if (!av || !bv) return false;
  return (
    av.enabled === bv.enabled &&
    av.defaultVertAdvance === bv.defaultVertAdvance &&
    av.vertOriginY === bv.vertOriginY &&
    isSameStringArrayByRef(av.substitutions, bv.substitutions)
  );
}

function isSameRecordByRef<T>(
  a: Record<string, T> | undefined,
  b: Record<string, T> | undefined
): boolean {
  if (a === b) return true;
  const aKeys = Object.keys(a || {});
  const bKeys = Object.keys(b || {});
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => a?.[key] === b?.[key]);
}

/**
 * Whether two preview projects would compile to the same preview font.
 */
export function isEquivalentPreviewProject(prev: FontProject, next: FontProject): boolean {
  if (prev.metadata !== next.metadata) return false;
  if (prev.pixelFontSettings !== next.pixelFontSettings) return false;
  if (!isSameKerning(prev.kerning, next.kerning)) return false;
  if (!isSameStringArrayByRef(prev.kerningGroups, next.kerningGroups)) return false;
  if (!isSameStringArrayByRef(prev.kerningClassPairs, next.kerningClassPairs)) return false;
  if (!isSameOpenTypeFeatures(prev.openTypeFeatures, next.openTypeFeatures)) return false;
  if (!isSameRecordByRef(prev.internalGlyphs, next.internalGlyphs)) return false;
  if (!isSameRecordByRef(prev.ivsVariants, next.ivsVariants)) return false;
  const prevGlyphs = prev.glyphs || {};
  const nextGlyphs = next.glyphs || {};
  const prevKeys = Object.keys(prevGlyphs);
  const nextKeys = Object.keys(nextGlyphs);
  if (prevKeys.length !== nextKeys.length) return false;
  return prevKeys.every((key) => prevGlyphs[Number(key)] === nextGlyphs[Number(key)]);
}

/**
 * Build the project to compile for the preview: only the glyphs (and
 * kerning / feature entries) that can affect the preview text.
 */
export function buildPreviewProject(project: FontProject, testText: string): FontProject {
  const needed = collectPreviewGlyphUnicodes(testText, project);
  const glyphs: Record<number, GlyphData> = {};
  for (const unicode of needed) {
    const glyph = project.glyphs?.[unicode];
    if (glyph) glyphs[unicode] = glyph;
  }
  const totalCount = Object.keys(project.glyphs || {}).length;
  if (totalCount > 0 && Object.keys(glyphs).length * 5 >= totalCount * 4) {
    return project;
  }

  let kerning = project.kerning;
  if (project.kerning) {
    const filtered: Record<string, number> = {};
    let changed = false;
    for (const [key, value] of Object.entries(project.kerning)) {
      const { left, right } = parseKerningPairKeyForPreview(key);
      if (left !== null && right !== null && (!needed.has(left) || !needed.has(right))) {
        changed = true;
        continue;
      }
      filtered[key] = value;
    }
    kerning = changed ? filtered : project.kerning;
  }

  let openTypeFeatures = project.openTypeFeatures;
  if (project.openTypeFeatures) {
    const features = project.openTypeFeatures;
    const customKerningPairs = (features.customKerningPairs || []).filter(
      (pair) =>
        !pair.enabled ||
        (needed.has(pair.firstUnicode) && needed.has(pair.secondUnicode))
    );
    const ligatures = (features.ligatures || []).filter(
      (ligature) =>
        !ligature.enabled ||
        needed.has(ligature.substituteUnicode) ||
        ligature.inputChars.every((ch) => {
          const code = ch.codePointAt(0);
          return code !== undefined && needed.has(code);
        })
    );
    const substitutions = (features.verticalWriting?.substitutions || []).filter(
      (sub) =>
        !sub.enabled || needed.has(sub.sourceUnicode) || needed.has(sub.vertUnicode)
    );
    const contextualAlternates = features.contextualAlternates?.filter((rule) => {
      if (!rule.enabled) return true;
      const targetCp = rule.targetChar.codePointAt(0);
      return (
        (targetCp !== undefined && needed.has(targetCp)) ||
        needed.has(rule.alternateUnicode) ||
        (typeof rule.secondAlternateUnicode === 'number' && needed.has(rule.secondAlternateUnicode))
      );
    });
    const stylisticSets = features.stylisticSets?.filter(
      (rule) =>
        !rule.enabled || needed.has(rule.sourceUnicode) || needed.has(rule.substituteUnicode)
    );
    if (
      customKerningPairs.length !== (features.customKerningPairs || []).length ||
      ligatures.length !== (features.ligatures || []).length ||
      substitutions.length !== (features.verticalWriting?.substitutions || []).length ||
      (contextualAlternates && contextualAlternates.length !== (features.contextualAlternates || []).length) ||
      (stylisticSets && stylisticSets.length !== (features.stylisticSets || []).length)
    ) {
      openTypeFeatures = {
        ...features,
        customKerningPairs,
        ligatures,
        ...(contextualAlternates ? { contextualAlternates } : {}),
        ...(stylisticSets ? { stylisticSets } : {}),
        verticalWriting: features.verticalWriting
          ? { ...features.verticalWriting, substitutions }
          : features.verticalWriting,
      };
    }
  }

  return { ...project, glyphs, kerning, openTypeFeatures };
}
