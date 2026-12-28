import type opentype from 'opentype.js';
import type { FontProject } from '../../types';
import {
  buildGposTableBytes,
  type GposClassKernRule,
  type GposKernPair,
  type GposMarkAttachmentPair,
  type GposSinglePosEntry,
  type GposVpalEntry,
} from './gposTable';
import { buildJapaneseLayoutGposAdjustments } from './japaneseLayoutRules';

export interface BuildCompiledGposTableParams {
  font: opentype.Font;
  upm: number;
  openTypeFeaturesEnabled: boolean;
  verticalWritingEnabled: boolean;
  hasJapaneseInFont: boolean;
  featureConfig: FontProject['openTypeFeatures'];
  defaultVertAdvance: number;
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  vertAdvanceOverrideByUnicode: Map<number, number>;
  vertSubstPairs: Array<{ srcUnicode: number; targetUnicode: number; vertIndex?: number }>;
  vertVariantGlyphIndexBySubId: Map<string, number>;
  internalGlyphIndexById: Map<string, number>;
  glyphIndexByUnicode: Map<number, number>;
  glyphUnicodeByIndex: Map<number, number>;
  gposEntries: GposSinglePosEntry[];
  gposKernPairs: GposKernPair[];
  gposClassKernRules: GposClassKernRule[];
  vpalEntries: GposVpalEntry[];
  gposMarkPairs: GposMarkAttachmentPair[];
  gposMkmkPairs: GposMarkAttachmentPair[];
  customGposSingleByTag: Map<string, GposSinglePosEntry[]>;
  customGposPairByTag: Map<string, GposKernPair[]>;
  customVpalPosList: Array<{ tag: string; entries: GposVpalEntry[] }>;
  customVertPairPosList: Array<{ tag: string; pairs: GposKernPair[] }>;
}

/**
 * Optionally append Japanese layout GPOS adjustments (`halt`, `chws`, `vhal`, `vchw`)
 * and serialize the combined OpenType `GPOS` table bytes.
 */
export function buildCompiledGposTable(params: BuildCompiledGposTableParams): {
  gposBytes: Uint8Array | null;
  warning?: string;
} {
  const {
    font,
    upm,
    openTypeFeaturesEnabled,
    verticalWritingEnabled,
    hasJapaneseInFont,
    featureConfig,
    defaultVertAdvance,
    vertAdvanceOverrideByGlyphIndex,
    vertAdvanceOverrideByUnicode,
    vertSubstPairs,
    vertVariantGlyphIndexBySubId,
    internalGlyphIndexById,
    glyphIndexByUnicode,
    glyphUnicodeByIndex,
    gposEntries,
    gposKernPairs,
    gposClassKernRules,
    vpalEntries,
    gposMarkPairs,
    gposMkmkPairs,
    customGposSingleByTag,
    customGposPairByTag,
    customVpalPosList,
    customVertPairPosList,
  } = params;

  if (
    openTypeFeaturesEnabled &&
    hasJapaneseInFont &&
    featureConfig?.japaneseTypo?.autoHaltChws !== false
  ) {
    const vertAdvanceHeightByGid = new Map<number, number>();
    for (let i = 0; i < font.glyphs.length; i++) {
      const g = font.glyphs.get(i);
      const gu = typeof g.unicode === 'number' ? g.unicode : undefined;
      const vAdv =
        vertAdvanceOverrideByGlyphIndex.get(i) ??
        (gu !== undefined ? vertAdvanceOverrideByUnicode.get(gu) : undefined) ??
        defaultVertAdvance;
      vertAdvanceHeightByGid.set(i, vAdv);
    }
    const vertSubGidBySourceUnicode = new Map<number, number>();
    for (const pair of vertSubstPairs) {
      const vGid = pair.vertIndex ?? glyphIndexByUnicode.get(pair.targetUnicode);
      if (typeof vGid === 'number' && vGid > 0) {
        vertSubGidBySourceUnicode.set(pair.srcUnicode, vGid);
      }
    }
    for (const sub of featureConfig?.verticalWriting?.substitutions || []) {
      if (!sub.enabled) continue;
      const vGid =
        (sub.vertInternalGlyphId ? internalGlyphIndexById.get(sub.vertInternalGlyphId) : undefined) ??
        vertVariantGlyphIndexBySubId.get(sub.id) ??
        glyphIndexByUnicode.get(sub.vertUnicode);
      if (typeof vGid === 'number' && vGid > 0) {
        vertSubGidBySourceUnicode.set(sub.sourceUnicode, vGid);
      }
    }

    const jpLayout = buildJapaneseLayoutGposAdjustments({
      upm,
      glyphIndexByUnicode,
      getAdvanceWidth: (gid) => {
        const g = font.glyphs.get(gid);
        return typeof g?.advanceWidth === 'number' && Number.isFinite(g.advanceWidth)
          ? g.advanceWidth
          : upm;
      },
      mojikumi: featureConfig?.mojikumi,
      vertAdvanceHeightByGid,
      defaultVertAdvance,
      vertSubGidBySourceUnicode,
    });

    if (jpLayout.haltEntries.length > 0 && !customGposSingleByTag.has('halt')) {
      customGposSingleByTag.set('halt', jpLayout.haltEntries);
    }
    if (jpLayout.chwsPairs.length > 0 && !customGposPairByTag.has('chws')) {
      customGposPairByTag.set('chws', jpLayout.chwsPairs);
    }
    if (verticalWritingEnabled && jpLayout.vhalEntries.length > 0) {
      customVpalPosList.push({ tag: 'vhal', entries: jpLayout.vhalEntries });
    }
    if (verticalWritingEnabled && jpLayout.vchwPairs.length > 0) {
      customVertPairPosList.push({ tag: 'vchw', pairs: jpLayout.vchwPairs });
    }
  }

  const customSinglePosList = Array.from(customGposSingleByTag.entries()).map(([tag, entries]) => ({
    tag,
    entries,
  }));
  const customPairPosList = Array.from(customGposPairByTag.entries()).map(([tag, pairs]) => ({
    tag,
    pairs,
  }));

  if (
    gposEntries.length === 0 &&
    gposKernPairs.length === 0 &&
    gposClassKernRules.length === 0 &&
    vpalEntries.length === 0 &&
    gposMarkPairs.length === 0 &&
    gposMkmkPairs.length === 0 &&
    customSinglePosList.length === 0 &&
    customPairPosList.length === 0 &&
    customVpalPosList.length === 0 &&
    customVertPairPosList.length === 0
  ) {
    return { gposBytes: null };
  }

  const gposBytes = buildGposTableBytes(
    gposEntries,
    glyphUnicodeByIndex,
    gposKernPairs,
    vpalEntries,
    gposClassKernRules,
    {
      markPairs: gposMarkPairs,
      mkmkPairs: gposMkmkPairs,
      customSinglePos: customSinglePosList,
      customPairPos: customPairPosList,
      customVpalPos: customVpalPosList,
      customVertPairPos: customVertPairPosList,
    }
  );

  if (gposBytes !== null) {
    return { gposBytes };
  }
  return {
    gposBytes: null,
    warning:
      'GPOS テーブルの有効なエントリが残らなかったため、位置調整・カーニングの一部は GPOS テーブルに書き出されませんでした。',
  };
}
