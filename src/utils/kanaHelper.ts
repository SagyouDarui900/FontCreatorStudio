import { GlyphData, PixelFontProjectSettings } from '../types';
import { KANA_PAIRS } from '../data/unicodeTables';
import { createSmallKanaContours, getContoursBoundingBox, SmallKanaOptions } from './pathUtils';
import { computeLsbFromContours, isGlyphCompleted, resolveSourceContours } from './glyphCompletion';

export interface BatchSmallKanaOptions extends SmallKanaOptions {
  overwriteExisting?: boolean;
  scope?: 'all' | 'hiragana' | 'katakana';
  descender?: number;
  /** True で縮小倍率に応じて小書き文字の送り幅 (advanceWidth) も連動して詰める */
  shrinkAdvanceWidth?: boolean;
  /** M16: project pixel-font settings, so pixel-only source glyphs
   * convert with the same dot shape and merge setting as the
   * compiler. Without it the conversion falls back to square dots
   * with merging on. */
  pixelFontSettings?: PixelFontProjectSettings;
}



/**
 * 生成先グリフから補助データを除く。contours を置き換えるときに古い
 * pixelData、vectorContoursBackup、componentRefs が残らないようにする。
 */
function withoutAuxData(
  existing: GlyphData | undefined
): Omit<GlyphData, 'pixelData' | 'vectorContoursBackup' | 'componentRefs'> {
  const rest = { ...(existing || {}) } as Partial<GlyphData>;
  delete rest.pixelData;
  delete rest.vectorContoursBackup;
  delete rest.componentRefs;
  return rest as Omit<GlyphData, 'pixelData' | 'vectorContoursBackup' | 'componentRefs'>;
}

/**
 * プロジェクト内のすべての親文字から対応する小書き文字を一括自動生成
 */
export function batchGenerateSmallKana(
  glyphs: Record<number, GlyphData>,
  options?: BatchSmallKanaOptions
): {
  updatedGlyphs: Record<number, GlyphData>;
  generatedCount: number;
  details: { sourceChar: string; targetChar: string; targetUnicode: number }[];
} {
  const updatedGlyphs = { ...glyphs };
  let generatedCount = 0;
  const details: { sourceChar: string; targetChar: string; targetUnicode: number }[] = [];

  const overwrite = options?.overwriteExisting ?? false;
  const scope = options?.scope ?? 'all';
  const upm = options?.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  const shrinkAdvanceWidth = Boolean(options?.shrinkAdvanceWidth);
  const scale = options?.scale && options.scale > 0 ? options.scale : 0.72;

  for (const [sourceChar, pair] of Object.entries(KANA_PAIRS)) {
    const sourceUnicode = sourceChar.codePointAt(0);
    if (!sourceUnicode) continue;

    const isHiragana = sourceUnicode >= 0x3041 && sourceUnicode <= 0x3096;
    const isKatakana = sourceUnicode >= 0x30a1 && sourceUnicode <= 0x30fa;

    if (scope === 'hiragana' && !isHiragana) continue;
    if (scope === 'katakana' && !isKatakana) continue;

    const sourceGlyph = glyphs[sourceUnicode];
    if (!sourceGlyph) continue;
    // contours が空でも pixelData がある親文字は対象に含める。
    const sourceContours = resolveSourceContours(
      sourceGlyph,
      upm,
      options?.ascender,
      options?.descender,
      options?.pixelFontSettings
    );
    if (sourceContours.length === 0) {
      // 親文字が未作図ならスキップ
      continue;
    }

    const targetUnicode = pair.smallUnicode;
    const existing = glyphs[targetUnicode];
    if (existing?.locked) continue;

    if (!isGlyphCompleted(existing) || overwrite) {
      const smallContours = createSmallKanaContours(sourceContours, options);
      const lsb = computeLsbFromContours(smallContours, 0);
      const baseAdv = sourceGlyph.advanceWidth || existing?.advanceWidth || upm;
      let advanceWidth = baseAdv;
      if (shrinkAdvanceWidth) {
        const smallBbox = getContoursBoundingBox(smallContours);
        const minAdvFromBounds = Math.round(smallBbox.maxX + Math.max(0, lsb));
        const proportionalAdv = Math.round(baseAdv * Math.min(1, Math.max(0.55, scale + 0.1)));
        advanceWidth = Math.max(
          Math.round(upm * 0.25),
          minAdvFromBounds,
          Math.min(baseAdv, proportionalAdv)
        );
      }

      updatedGlyphs[targetUnicode] = {
        ...withoutAuxData(existing),
        unicode: targetUnicode,
        char: pair.smallChar,
        name: `uni${targetUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
        advanceWidth,
        lsb,
        contours: smallContours,
        modified: true,
      };

      generatedCount++;
      details.push({
        sourceChar,
        targetChar: pair.smallChar,
        targetUnicode,
      });
    }
  }

  return { updatedGlyphs, generatedCount, details };
}
