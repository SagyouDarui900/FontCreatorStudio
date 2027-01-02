import type * as opentype from 'opentype.js';
import type { FontProject, OpenTypeFeaturesConfig, PaltGlyphMetric, VpalGlyphMetric } from '../../types';
import { injectSfntTables } from './kernTable';
import { buildGposEntries } from './compilerGposEntries';
import { buildVerticalMetricTables, buildPatchedGsubTable } from './compilerVerticalAndGsub';
import {
  buildHheaTableBytes,
  type GposKernPair,
  type GposVpalEntry,
} from './gposTable';
import { buildCompiledGposTable } from './compilerGposBuild';
import { extractSfntTableBytes, spliceCmapWithFormat14 } from './cmapTable';
import { buildMarkAttachmentPairs, type TransformedGlyphAnchor } from './compilerMarkAnchors';
import { buildBaseTableBytes } from './baseTable';
import { isJapaneseUnicode } from './japaneseLayoutRules';
import { parseAndMergeFeaIntoGpos } from './compilerFeaGposMerge';
import type { KernPair } from './kernTable';
import type { CompiledCaltRule } from './gsubTable';
import type { CmapFormat14Mapping } from './cmapTable';
import type { VertSubstPairEntry } from './compilerVerticalGlyphs';

export interface BuildAndInjectCompilerExtraTablesParams {
  font: opentype.Font;
  buffer: ArrayBuffer;
  project: FontProject;
  upm: number;
  asc: number;
  desc: number;
  lineGap: number;
  hheaAdvanceWidthMax: number;
  hheaMinLeftSideBearing: number;
  hheaMinRightSideBearing: number;
  hheaXMaxExtent: number;
  hheaCaretSlopeRise?: number;
  hheaCaretSlopeRun?: number;
  isBold?: boolean;
  isItalic?: boolean;
  openTypeFeaturesEnabled: boolean;
  verticalWritingEnabled: boolean;
  featureConfig: OpenTypeFeaturesConfig | undefined;
  paltEnabled: boolean;
  paltItems: PaltGlyphMetric[];
  explicitKerningPairs: KernPair[];
  hasClassKerning: boolean;
  vpalEnabled: boolean;
  vpalItems: VpalGlyphMetric[];
  opticalSideBearingPercent: number;
  exportScaleFactor: number;
  defaultVertAdvance: number;
  vertOriginY: number;
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  vertAdvanceOverrideByUnicode: Map<number, number>;
  vertTsbOverrideByGlyphIndex: Map<number, number>;
  vertTsbOverrideByUnicode: Map<number, number>;
  vertOriginYOverrideByGlyphIndex: Map<number, number>;
  vertOriginYOverrideByUnicode: Map<number, number>;
  vertVariantGlyphIndexBySubId: Map<string, number>;
  vertSubstPairs: VertSubstPairEntry[];
  internalGlyphIndexById: Map<string, number>;
  transformedAnchorsByUnicode: Map<number, TransformedGlyphAnchor[]>;
  ivsCmapMappings: CmapFormat14Mapping[];
  compiledCaltRules: CompiledCaltRule[];
  compileWarnings: string[];
}

export function buildAndInjectCompilerExtraTables(
  params: BuildAndInjectCompilerExtraTablesParams
): ArrayBuffer {
  const {
    font,
    project,
    upm,
    asc,
    desc,
    lineGap,
    hheaAdvanceWidthMax,
    hheaMinLeftSideBearing,
    hheaMinRightSideBearing,
    hheaXMaxExtent,
    hheaCaretSlopeRise,
    hheaCaretSlopeRun,
    isBold,
    isItalic,
    openTypeFeaturesEnabled,
    verticalWritingEnabled,
    featureConfig,
    paltEnabled,
    paltItems,
    explicitKerningPairs,
    hasClassKerning,
    vpalEnabled,
    vpalItems,
    opticalSideBearingPercent,
    exportScaleFactor,
    defaultVertAdvance,
    vertOriginY,
    vertAdvanceOverrideByGlyphIndex,
    vertAdvanceOverrideByUnicode,
    vertTsbOverrideByGlyphIndex,
    vertTsbOverrideByUnicode,
    vertOriginYOverrideByGlyphIndex,
    vertOriginYOverrideByUnicode,
    vertVariantGlyphIndexBySubId,
    vertSubstPairs,
    internalGlyphIndexById,
    transformedAnchorsByUnicode,
    ivsCmapMappings,
    compiledCaltRules,
    compileWarnings,
  } = params;
  let { buffer } = params;

  // -------------------------------------------------------------
  // GPOS (palt / pkna) and vertical metrics (vmtx / vhea)
  // -------------------------------------------------------------
  // opentype.js never writes these tables, so they are built as raw
  // bytes (gposTable.ts) and injected into the serialized font with the
  // same SFNT mechanism as the kern table. The injection happens before
  // the self-validation parse below, so the parse covers these bytes too.
  const glyphIndexByUnicode = new Map<number, number>();
  const glyphUnicodeByIndex = new Map<number, number>();
  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    if (typeof g.unicode === 'number' && g.unicode > 0) {
      glyphIndexByUnicode.set(g.unicode, i);
      glyphUnicodeByIndex.set(i, g.unicode);
    }
  }

  const extraTables: { tag: string; data: Uint8Array }[] = [];
  // Corrected `hhea` (real outline metrics, computed above): opentype.js
  // recomputes hhea from glyph metrics when serializing and ignores
  // `font.tables.hhea`, so the corrected table is injected here to
  // reach the written font. It is always injected, so every compile
  // goes through injectSfntTables (and the self-validation parse below).
  extraTables.push({
    tag: 'hhea',
    data: buildHheaTableBytes({
      ascender: asc,
      descender: desc,
      lineGap,
      advanceWidthMax: hheaAdvanceWidthMax,
      minLeftSideBearing: hheaMinLeftSideBearing,
      minRightSideBearing: hheaMinRightSideBearing,
      xMaxExtent: hheaXMaxExtent,
      numberOfHMetrics: font.glyphs.length,
      caretSlopeRise: hheaCaretSlopeRise,
      caretSlopeRun: hheaCaretSlopeRun,
    }),
  });
  if (isBold || isItalic) {
    const existingHead = extractSfntTableBytes(buffer, 'head');
    if (existingHead && existingHead.length >= 46) {
      const headCopy = new Uint8Array(existingHead.length);
      headCopy.set(existingHead);
      const headView = new DataView(headCopy.buffer);
      const currentMacStyle = headView.getUint16(44, false);
      const nextMacStyle =
        currentMacStyle | (isBold ? 0x0001 : 0) | (isItalic ? 0x0002 : 0);
      if (nextMacStyle !== currentMacStyle) {
        headView.setUint16(44, nextMacStyle, false);
        extraTables.push({ tag: 'head', data: headCopy });
      }
    }
  }
  const { gposEntries, gposKernPairs, gposClassKernRules, vpalEntries } = buildGposEntries({
    font,
    project,
    glyphIndexByUnicode,
    glyphUnicodeByIndex,
    paltEnabled,
    paltItems,
    explicitKerningPairs,
    hasClassKerning,
    verticalWritingEnabled,
    vpalEnabled,
    vpalItems,
    upm,
    opticalSideBearingPercent,
    exportScaleFactor,
    defaultVertAdvance,
    vertOriginY,
    vertAdvanceOverrideByGlyphIndex,
    vertAdvanceOverrideByUnicode,
    vertVariantGlyphIndexBySubId,
    vertSubstPairs,
  });

  // Compile MarkToBase (`mark`, Type 4) and MarkToMark (`mkmk`, Type 6) from glyph anchors
  const { gposMarkPairs, gposMkmkPairs } = openTypeFeaturesEnabled
    ? buildMarkAttachmentPairs(transformedAnchorsByUnicode, glyphIndexByUnicode)
    : { gposMarkPairs: [], gposMkmkPairs: [] };

  // Parse optional custom .fea code and merge positioning & mark rules (deduped against GUI rules)
  const {
    parsedFea,
    resolveFeaGlyphIndex,
    customGposSingleByTag,
    customGposPairByTag,
  } = parseAndMergeFeaIntoGpos({
    project,
    openTypeFeaturesEnabled,
    featureConfig,
    internalGlyphIndexById,
    glyphIndexByUnicode,
    gposEntries,
    gposKernPairs,
    gposMarkPairs,
    gposMkmkPairs,
    compileWarnings,
  });

  // Merge Japanese OpenType layout GPOS tables (`halt`, `vhal`, `chws`, `vchw`)
  // Exclude synthetic U+3000 (auto-inserted fullwidth space) so pure ASCII Latin projects stay unaffected.
  const hasJapaneseInFont = Array.from(glyphIndexByUnicode.keys()).some(
    (code) => code !== 0x3000 && isJapaneseUnicode(code)
  );
  const customVpalPosList: Array<{ tag: string; entries: GposVpalEntry[] }> = [];
  const customVertPairPosList: Array<{ tag: string; pairs: GposKernPair[] }> = [];

  if (
    hasJapaneseInFont &&
    featureConfig?.japaneseTypo?.embedBaseTable !== false
  ) {
    extraTables.push({
      tag: 'BASE',
      data: buildBaseTableBytes({
        unitsPerEm: upm,
        ascender: asc,
        descender: desc,
        includeVerticalAxis: true,
      }),
    });
  }

  {
    const { gposBytes, warning } = buildCompiledGposTable({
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
    });
    if (gposBytes !== null) {
      extraTables.push({ tag: 'GPOS', data: gposBytes });
    } else if (warning) {
      compileWarnings.push(warning);
    }
  }

  if (verticalWritingEnabled) {
    extraTables.push(
      ...buildVerticalMetricTables({
        font,
        upm,
        lineGap,
        defaultVertAdvance,
        vertOriginY,
        vertAdvanceOverrideByGlyphIndex,
        vertAdvanceOverrideByUnicode,
        vertOriginYOverrideByGlyphIndex,
        vertOriginYOverrideByUnicode,
        vertTsbOverrideByGlyphIndex,
        vertTsbOverrideByUnicode,
      })
    );
  }

  if (ivsCmapMappings.length > 0) {
    const existingCmap = extractSfntTableBytes(buffer, 'cmap');
    if (!existingCmap) {
      throw new Error('IVS (cmap format 14) の生成に必要な cmap テーブルが見つかりません');
    }
    extraTables.push({
      tag: 'cmap',
      data: spliceCmapWithFormat14(existingCmap, ivsCmapMappings),
    });
  }

  {
    const { table: patchedGsub, warnings: gsubWarnings } = buildPatchedGsubTable({
      initialGsub: extractSfntTableBytes(buffer, 'GSUB'),
      compiledCaltRules,
      parsedFea,
      vertSubstPairs,
      glyphIndexByUnicode,
      resolveFeaGlyphIndex,
    });
    if (gsubWarnings.length > 0) compileWarnings.push(...gsubWarnings);
    if (patchedGsub) extraTables.push({ tag: 'GSUB', data: patchedGsub });
  }

  if (extraTables.length > 0) {
    try {
      buffer = injectSfntTables(buffer, extraTables);
    } catch (tableErr) {
      // A missing GPOS / vmtx / vhea table must not be treated as
      // success: the in-memory metrics do not reach the file.
      throw new Error(
        `GPOS / 垂直メトリクス・cmap テーブルの生成に失敗しました: ${tableErr instanceof Error ? tableErr.message : '不明なエラー'}`,
        { cause: tableErr }
      );
    }
  }

  return buffer;
}
