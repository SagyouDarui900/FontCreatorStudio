import * as opentype from 'opentype.js';
import type { FontProject, PaltGlyphMetric, VpalGlyphMetric } from '../../types';
import { DEFAULT_UPM, resolveBaselineY } from './constants';
import { validateFontProject, stripInvalidPixelData } from './validation';
import { deriveProjectPaltMetrics, deriveProjectVpalMetrics, computeGlyphSafeScale, scaleStoredProportionalMetric } from './metrics';
import { injectKernTable } from './kernTable';
import {
  resolveFontNamesAndFlags,
  applyOs2TableConfig,
} from './compilerOs2Metadata';
import { populateFontNameTable } from './compilerNameTable';
import { finalizeCompiledFontBuffer } from './compilerFinalize';
import {
  asMutableOpenTypeFont,
  formatFontCompileError,
  type CompileFontOptions,
  inferWeightClassFromStyleName,
} from './compilerHelpers';
import {
  buildCompiledKerningPairs,
  registerGsubFeaturesAndCollectCalt,
} from './compilerLayout';
import {
  buildNotdefGlyph,
  compileIvsAndInternalGlyphs,
  compilePrimaryGlyphsAndSpaces,
  compileVerticalDerivedGlyphs,
  computeOutlineMetricsAndSetLsb,
  mergeCustomKerningIntoMap,
} from './compilerGlyphBuilders';
import { buildAndInjectCompilerExtraTables } from './compilerExtraTables';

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

  // Post table metadata (opentype.js writes `post.italicAngle` from `font.italicAngle`,
  // which is already set by applyOs2TableConfig).
  const postTable = asMutableOpenTypeFont(font).tables.post ?? (asMutableOpenTypeFont(font).tables.post = {});
  if (typeof project.metadata.isFixedPitch === 'boolean') {
    postTable.isFixedPitch = project.metadata.isFixedPitch ? 1 : 0;
  }
  const clampedAngle = Math.max(-85, Math.min(85, safeItalicAngle));
  const hheaCaretSlopeRise = Math.abs(clampedAngle) > 0.01 ? 1000 : 1;
  const hheaCaretSlopeRun =
    Math.abs(clampedAngle) > 0.01
      ? Math.round(1000 * Math.tan((-clampedAngle * Math.PI) / 180))
      : 0;
  // hhea metrics from the actual outlines (computed above). The same
  // values are also injected as raw `hhea` bytes after serialization,
  // because opentype.js recomputes hhea when writing and ignores this
  // object (see the extraTables injection below).
  font.tables.hhea.advanceWidthMax = hheaAdvanceWidthMax;
  font.tables.hhea.minLeftSideBearing = hheaMinLeftSideBearing;
  font.tables.hhea.minRightSideBearing = hheaMinRightSideBearing;
  font.tables.hhea.xMaxExtent = hheaXMaxExtent;
  font.tables.hhea.caretSlopeRise = hheaCaretSlopeRise;
  font.tables.hhea.caretSlopeRun = hheaCaretSlopeRun;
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

  buffer = buildAndInjectCompilerExtraTables({
    font,
    buffer,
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
  });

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
