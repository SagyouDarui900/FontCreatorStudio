import * as opentype from 'opentype.js';
import type { FontProject, PaltGlyphMetric, VpalGlyphMetric } from '../../types';
import { DEFAULT_UPM, resolveBaselineY } from './constants';
import { validateFontProject, stripInvalidPixelData } from './validation';
import { deriveProjectPaltMetrics, deriveProjectVpalMetrics, computeGlyphSafeScale, scaleStoredProportionalMetric } from './metrics';
import { injectKernTable, injectSfntTables } from './kernTable';
import {
  resolveFontNamesAndFlags,
  applyOs2TableConfig,
} from './compilerOs2Metadata';
import { buildGposEntries } from './compilerGposEntries';
import {
  buildVerticalMetricTables,
  buildPatchedGsubTable,
} from './compilerVerticalAndGsub';
import { populateFontNameTable } from './compilerNameTable';
import {
  buildHheaTableBytes,
  type GposKernPair,
  type GposVpalEntry,
} from './gposTable';
import { buildCompiledGposTable } from './compilerGposBuild';
import {
  extractSfntTableBytes,
  spliceCmapWithFormat14,
} from './cmapTable';
import { buildMarkAttachmentPairs } from './compilerMarkAnchors';
import { finalizeCompiledFontBuffer } from './compilerFinalize';
import {
  formatFontCompileError,
  type CompileFontOptions,
  inferWeightClassFromStyleName,
} from './compilerHelpers';
import {
  buildCompiledKerningPairs,
  registerGsubFeaturesAndCollectCalt,
} from './compilerLayout';
import { buildBaseTableBytes } from './baseTable';
import { isJapaneseUnicode } from './japaneseLayoutRules';
import {
  buildNotdefGlyph,
  compileIvsAndInternalGlyphs,
  compilePrimaryGlyphsAndSpaces,
  compileVerticalDerivedGlyphs,
  computeOutlineMetricsAndSetLsb,
  mergeCustomKerningIntoMap,
} from './compilerGlyphBuilders';
import { parseAndMergeFeaIntoGpos } from './compilerFeaGposMerge';

export { formatFontCompileError, type CompileFontOptions, inferWeightClassFromStyleName };


/**
 * Compile the FontProject into an OpenType font object and binary buffer
 */
export function compileFont(
  project: FontProject,
  options?: CompileFontOptions
): {
  font: opentype.Font;
  buffer: ArrayBuffer;
  blobUrl: string;
  /** Non-fatal problems found while compiling (e.g. dropped kern pairs). */
  warnings: string[];
} {
  // One broken pixelData entry must not stop the whole export: strip
  // invalid pixelData (and normalize values to 0/1) before validating.
  // Callers that can notify the user (ExportModal) strip first as well
  // and report the excluded glyphs.
  project = stripInvalidPixelData(project).project;

  // Run project validation check prior to compilation.
  // Validation errors stop compilation: an invalid outline must not be
  // exported as if it were a valid font.
  const validation = validateFontProject(project);
  if (!validation.valid && validation.errors.length > 0) {
    throw new Error(`フォントの検証に失敗しました: ${validation.errors.join(' / ')}`);
  }

  const glyphsList: opentype.Glyph[] = [];

  // Clamped unitsPerEm, resolved first: .notdef dimensions, advance-width
  // fallbacks and the scale anchor below all derive from it, so the raw
  // metadata value must never leak into a fallback.
  const rawUpm = project.metadata?.unitsPerEm;
  const upm =
    typeof rawUpm === 'number' && Number.isFinite(rawUpm) && rawUpm > 0
      ? Math.max(16, Math.min(16384, Math.round(rawUpm)))
      : DEFAULT_UPM;

  // .notdef glyph is required as the first glyph (index 0)
  glyphsList.push(buildNotdefGlyph(upm));

  // Map to track added unicodes to avoid duplicates
  const addedUnicodes = new Set<number>();
  addedUnicodes.add(0);

  const rawAscender = project.metadata?.ascender;
  const baselineY = resolveBaselineY(rawAscender, upm);
  // Ascender/descender fallbacks scale with unitsPerEm and use the
  // same validity conditions as the screen (resolveBaselineY /
  // resolveCanvasMetrics): ascender must be > 0, descender < 0. An
  // invalid value falls back instead of being written as-is, so the
  // hhea/OS/2 values agree with the baseline the outlines are drawn
  // on. The fallback ascender is the baseline position (80% of UPM)
  // and the fallback descender is baseline minus UPM.
  const safeAscender =
    typeof project.metadata.ascender === 'number' &&
    Number.isFinite(project.metadata.ascender) &&
    project.metadata.ascender > 0
      ? Math.round(project.metadata.ascender)
      : resolveBaselineY(project.metadata.ascender, upm);
  const safeDescender =
    typeof project.metadata.descender === 'number' &&
    Number.isFinite(project.metadata.descender) &&
    project.metadata.descender < 0
      ? Math.round(project.metadata.descender)
      : safeAscender - upm;
  // Export outline scale, resolved once: the glyph loop, the palt /
  // vpal derivation and the saved-list scaling below all use this one
  // value. An invalid scale (NaN, infinite, <= 0) falls back to the
  // default instead of mirroring or collapsing the outlines.
  const exportScaleFactor =
    typeof options?.scaleFactor === 'number' &&
    Number.isFinite(options.scaleFactor) &&
    options.scaleFactor > 0
      ? options.scaleFactor
      : 1.35;
  // Non-fatal problems collected for the caller (see `warnings`).
  const compileWarnings: string[] = [];
  // Glyph names already used in this font (seeded with .notdef): CFF
  // glyph names must be unique, so sanitized names are deduplicated
  // against this set.
  const usedGlyphNames = new Set<string>(['.notdef']);
  const featureConfig = project.openTypeFeatures;
  const openTypeFeaturesEnabled = featureConfig?.enabled !== false;
  const verticalWritingEnabled = openTypeFeaturesEnabled && featureConfig?.verticalWriting?.enabled !== false;
  const configuredKerning: Record<string, number> = { ...(project.kerning || {}) };

  // Proportional metrics (palt / vpal). The modal's default is palt
  // enabled, so a project without an openTypeFeatures config (or without
  // a palt section) behaves the same as one saved from the modal:
  // palt is enabled unless it was explicitly turned off. The percent
  // uses ?? so that an explicit 0 (no optical padding) stays 0 instead
  // of falling back to 5.
  const paltConfig = featureConfig?.palt;
  const paltEnabled = openTypeFeaturesEnabled && (paltConfig?.enabled ?? true);
  const opticalSideBearingPercent =
    typeof paltConfig?.opticalSideBearingPercent === 'number' &&
    Number.isFinite(paltConfig.opticalSideBearingPercent)
      ? paltConfig.opticalSideBearingPercent
      : 5;
  let paltItems: PaltGlyphMetric[] = [];
  // A saved list was derived from the unscaled outline. Its advances
  // are scaled after the glyph loop below, once each glyph's original
  // bounding box is known, using that glyph's own safeScale (the
  // scale actually applied to its outline). A freshly derived list is
  // computed at the export scale directly (the derivation applies the
  // per-glyph safeScale itself). Either way each advance is scaled
  // exactly once.
  let paltListWasStored = false;
  if (paltEnabled) {
    paltItems =
      paltConfig?.paltList && paltConfig.paltList.length > 0
        ? paltConfig.paltList
        : deriveProjectPaltMetrics(project, opticalSideBearingPercent, exportScaleFactor);
    paltListWasStored =
      Boolean(paltConfig?.paltList && paltConfig.paltList.length > 0);
  }
  // vpal items feed the vmtx table (built after the glyph list is final).
  // They are only used when palt is enabled and either a list was saved
  // or automatic derivation was not turned off.
  let vpalItems: VpalGlyphMetric[] = [];
  const vpalEnabled =
    paltEnabled &&
    ((paltConfig?.vpalList?.length ?? 0) > 0 || (paltConfig?.autoDeriveVpal ?? true));
  let vpalListWasStored = false;
  if (vpalEnabled) {
    vpalItems =
      paltConfig?.vpalList && paltConfig.vpalList.length > 0
        ? paltConfig.vpalList
        : deriveProjectVpalMetrics(project, opticalSideBearingPercent, exportScaleFactor);
    vpalListWasStored =
      Boolean(paltConfig?.vpalList && paltConfig.vpalList.length > 0);
  }

  if (openTypeFeaturesEnabled) {
    mergeCustomKerningIntoMap(configuredKerning, featureConfig?.customKerningPairs);
    // NOTE: palt is no longer simulated with kern pairs for a few
    // punctuation marks. The per-glyph advance adjustments are written
    // as a real GPOS `palt` / `pkna` table after serialization (see
    // below); the old kern pairs would have applied on top of GPOS and
    // double-counted the tightening.
  }

  // Add all user defined glyphs and synthetic space glyphs
  const reportProgress = options?.onProgress;
  reportProgress?.({ percent: 5, stage: 'グリフ輪郭を準備中...' });
  const {
    minUnicode,
    maxUnicode: primaryMaxUnicode,
    totalAdvanceWidth: primaryTotalAdvanceWidth,
    countedAdvanceGlyphs: primaryCountedAdvanceGlyphs,
    compiledGlyphDataByUnicode,
    vertAdvanceOverrideByUnicode,
    vertAdvanceOverrideByGlyphIndex,
    vertTsbOverrideByUnicode,
    vertTsbOverrideByGlyphIndex,
    vertOriginYOverrideByUnicode,
    vertOriginYOverrideByGlyphIndex,
    originalBboxByUnicode,
    transformedAnchorsByUnicode,
  } = compilePrimaryGlyphsAndSpaces({
    project,
    options,
    upm,
    safeAscender,
    safeDescender,
    baselineY,
    exportScaleFactor,
    glyphsList,
    addedUnicodes,
    usedGlyphNames,
    reportProgress,
  });

  // Automatic Vertical Writing Alternates & unencoded vertical variants
  const {
    vertSubstPairs,
    vertVariantGlyphIndexBySubId,
    maxUnicode,
    totalAdvanceWidth: vertTotalAdvanceWidth,
    countedAdvanceGlyphs: vertCountedAdvanceGlyphs,
  } = compileVerticalDerivedGlyphs({
    project,
    options,
    upm,
    baselineY,
    verticalWritingEnabled,
    substitutions: featureConfig?.verticalWriting?.substitutions,
    compiledGlyphDataByUnicode,
    glyphsList,
    addedUnicodes,
    usedGlyphNames,
    vertAdvanceOverrideByUnicode,
    vertAdvanceOverrideByGlyphIndex,
    maxUnicode: primaryMaxUnicode,
    totalAdvanceWidth: primaryTotalAdvanceWidth,
    countedAdvanceGlyphs: primaryCountedAdvanceGlyphs,
  });

  // Compile IVS variants & unencoded internal glyphs
  const {
    ivsCmapMappings,
    internalGlyphIndexById,
    totalAdvanceWidth,
    countedAdvanceGlyphs,
  } = compileIvsAndInternalGlyphs({
    project,
    options,
    upm,
    safeAscender,
    safeDescender,
    baselineY,
    exportScaleFactor,
    verticalWritingEnabled,
    substitutions: featureConfig?.verticalWriting?.substitutions,
    glyphsList,
    usedGlyphNames,
    compileWarnings,
    vertAdvanceOverrideByGlyphIndex,
    vertTsbOverrideByGlyphIndex,
    vertOriginYOverrideByGlyphIndex,
    totalAdvanceWidth: vertTotalAdvanceWidth,
    countedAdvanceGlyphs: vertCountedAdvanceGlyphs,
  });

  // Scale a saved palt/vpal list with each glyph's own safeScale.
  if (paltListWasStored) {
    paltItems = paltItems.map((item) => {
      const bbox = originalBboxByUnicode.get(item.unicode);
      const glyphScale = bbox
        ? computeGlyphSafeScale(bbox, upm, exportScaleFactor)
        : exportScaleFactor;
      return scaleStoredProportionalMetric(item, glyphScale);
    });
  }
  if (vpalListWasStored) {
    vpalItems = vpalItems.map((item) => {
      const bbox = originalBboxByUnicode.get(item.unicode);
      const glyphScale = bbox
        ? computeGlyphSafeScale(bbox, upm, exportScaleFactor)
        : exportScaleFactor;
      return scaleStoredProportionalMetric(item, glyphScale);
    });
  }

  const {
    hheaAdvanceWidthMax,
    hheaMinLeftSideBearing,
    hheaMinRightSideBearing,
    hheaXMaxExtent,
    outlineYMax,
    outlineYMin,
  } = computeOutlineMetricsAndSetLsb(glyphsList);

  const {
    rawFamily,
    rawStyle,
    englishDisplayFamily,
    englishDisplayStyle,
    postScriptName,
    safeWeightClass,
    isItalic,
    isBold,
    isRegularSelection,
    avgWidth,
    safeItalicAngle,
  } = resolveFontNamesAndFlags(project, totalAdvanceWidth, countedAdvanceGlyphs, upm);

  const font = new opentype.Font({
    familyName: rawFamily,
    styleName: rawStyle,
    unitsPerEm: upm,
    ascender: safeAscender,
    descender: safeDescender,
    designer: project.metadata.designer || '',
    designerURL: project.metadata.designerUrl || '',
    manufacturer: project.metadata.manufacturer || '',
    copyright: project.metadata.copyright || '',
    version: project.metadata.version || 'Version 1.000',
    description: project.metadata.description || '',
    glyphs: glyphsList,
  });
  const { asc, desc, lineGap } = applyOs2TableConfig({
    project,
    font,
    glyphsList,
    ivsCmapMappings,
    upm,
    safeAscender,
    safeDescender,
    outlineYMax,
    outlineYMin,
    avgWidth,
    safeWeightClass,
    isBold,
    isItalic,
    isRegularSelection,
    safeItalicAngle,
    minUnicode,
    maxUnicode,
  });

  // Post table metadata
  if (!font.tables.post) {
    font.tables.post = {} as any;
  }
  if (typeof project.metadata.italicAngle === 'number' && Number.isFinite(project.metadata.italicAngle)) {
    // opentype.js makePostTable writes font.tables.post.italicAngle directly as a 16.16 Fixed integer
    font.tables.post.italicAngle = Math.round(project.metadata.italicAngle * 65536);
  }
  if (typeof project.metadata.isFixedPitch === 'boolean') {
    font.tables.post.isFixedPitch = project.metadata.isFixedPitch ? 1 : 0;
  }
  // hhea metrics from the actual outlines (computed above). The same
  // values are also injected as raw `hhea` bytes after serialization,
  // because opentype.js recomputes hhea when writing and ignores this
  // object (see the extraTables injection below).
  font.tables.hhea.advanceWidthMax = hheaAdvanceWidthMax;
  font.tables.hhea.minLeftSideBearing = hheaMinLeftSideBearing;
  font.tables.hhea.minRightSideBearing = hheaMinRightSideBearing;
  font.tables.hhea.xMaxExtent = hheaXMaxExtent;
  font.tables.hhea.caretSlopeRise = 1;
  font.tables.hhea.caretSlopeRun = 0;
  font.tables.hhea.caretOffset = 0;

  // Vertical advance and origin, resolved here so the uniqueID hash
  // below (and the GPOS / vmtx section later) use the same values.
  const configuredVertAdvance = featureConfig?.verticalWriting?.defaultVertAdvance;
  const defaultVertAdvance =
    typeof configuredVertAdvance === 'number' &&
    Number.isFinite(configuredVertAdvance) &&
    configuredVertAdvance > 0
      ? Math.round(configuredVertAdvance)
      : upm;
  const configuredVertOriginY = featureConfig?.verticalWriting?.vertOriginY;
  const vertOriginY =
    typeof configuredVertOriginY === 'number' && Number.isFinite(configuredVertOriginY)
      ? Math.round(configuredVertOriginY)
      : safeAscender;

  populateFontNameTable({
    font,
    project,
    glyphsList,
    upm,
    postScriptName,
    englishDisplayFamily,
    englishDisplayStyle,
    rawFamily,
    rawStyle,
    configuredKerning,
    paltItems,
    vpalItems,
    defaultVertAdvance,
    vertOriginY,
    vertAdvanceOverrideByUnicode,
    vertTsbOverrideByUnicode,
    vertOriginYOverrideByUnicode,
  });

  // -------------------------------------------------------------
  // Kerning Pairs Processing (TrueType / OpenType kern table)
  // -------------------------------------------------------------
  const { validKerningPairs, explicitKerningPairs, hasClassKerning } = buildCompiledKerningPairs({
    font,
    project,
    configuredKerning,
    compileWarnings,
  });

  // OpenType GSUB Layout Tables: consolidated vertical writing ('vert', 'vrt2') and ligature features
  const compiledCaltRules = registerGsubFeaturesAndCollectCalt({
    font,
    vertSubstPairs,
    vertVariantGlyphIndexBySubId,
    internalGlyphIndexById,
    openTypeFeaturesEnabled,
    verticalWritingEnabled,
    featureConfig,
  });

  reportProgress?.({ percent: 72, stage: 'OpenType バイナリを生成中...' });
  let buffer: ArrayBuffer;
  try {
    buffer = font.toArrayBuffer();
  } catch (serializeErr: unknown) {
    throw new Error(formatFontCompileError(serializeErr), { cause: serializeErr });
  }

  // Insert the binary kern table into the serialized font. opentype.js
  // never writes a kern table, so it has to be injected here; the
  // self-validation parse below then covers the injected bytes too.
  if (validKerningPairs.length > 0 && options?.includeLegacyKern !== false) {
    try {
      buffer = injectKernTable(buffer, validKerningPairs, (message) => {
        compileWarnings.push(message);
      });
    } catch (kernErr) {
      // A missing binary kern table must not be treated as success:
      // the in-memory kerningPairs fallback does not reach the file.
      throw new Error(
        `カーニングテーブルの生成に失敗しました: ${kernErr instanceof Error ? kernErr.message : '不明なエラー'}`,
        { cause: kernErr }
      );
    }
  }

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
    }),
  });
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

  const finalized = finalizeCompiledFontBuffer({
    project,
    buffer,
    glyphsList,
    upm,
    exportScaleFactor,
    options,
    warnings: compileWarnings,
    reportProgress,
  });
  return { font, ...finalized };
}
