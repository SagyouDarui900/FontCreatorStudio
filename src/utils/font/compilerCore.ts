import * as opentype from 'opentype.js';
import { FontProject, PathContour } from '../../types';
import {
  rotateContours,
  transformContours,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
  unionContours,
} from '../path';
import { pixelGridToContours, normalizePixelGrid } from '../pixelFontUtils';
import {
  DEFAULT_UPM,
  isAsymmetricOrPunctuationGlyph,
  resolveBaselineY,
} from './constants';
import { validateFontProject, stripInvalidPixelData, parseKerningPairKey } from './validation';
import { contoursToOpenTypePath } from './paths';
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
  type GposSinglePosEntry,
  type GposVpalEntry,
} from './gposTable';
import { buildCompiledGposTable } from './compilerGposBuild';
import {
  extractSfntTableBytes,
  spliceCmapWithFormat14,
  type CmapFormat14Mapping,
} from './cmapTable';
import { buildMarkAttachmentPairs } from './compilerMarkAnchors';
import {
  parseAndValidateFea,
  transformGlyphAnchorToFontSpace,
  type FeaGlyphRef,
  type ParsedFeaResult,
} from './feaParser';
import { finalizeCompiledFontBuffer } from './compilerFinalize';
import type { GlyphAnchorRole, PaltGlyphMetric, VpalGlyphMetric } from '../../types';
import {
  formatFontCompileError,
  CompileFontOptions,
  safeFromCodePoint,
  sanitizeNonFiniteContourHandles,
  sanitizePostScriptGlyphName,
  uniqueGlyphName,
  getOpenTypePathXBounds,
  getOpenTypePathYBounds,
  inferWeightClassFromStyleName,
} from './compilerHelpers';
import {
  buildCompiledKerningPairs,
  registerGsubFeaturesAndCollectCalt,
} from './compilerLayout';
import { buildBaseTableBytes } from './baseTable';
import { isJapaneseUnicode } from './japaneseLayoutRules';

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
  const notdefPath = new opentype.Path();
  // Draw standard rectangular box with cross for .notdef. Dimensions are
  // proportional to unitsPerEm (0.5 x 0.7 em, 0.05 em margin, 0.6 em
  // advance) instead of fixed 1000-UPM values.
  const boxWidth = Math.round(upm * 0.5);
  const boxHeight = Math.round(upm * 0.7);
  const margin = Math.round(upm * 0.05);
  const notdefInset = Math.round(upm * 0.04);
  notdefPath.moveTo(margin, 0);
  notdefPath.lineTo(boxWidth - margin, 0);
  notdefPath.lineTo(boxWidth - margin, boxHeight);
  notdefPath.lineTo(margin, boxHeight);
  notdefPath.close();
  // inner cut
  notdefPath.moveTo(margin + notdefInset, notdefInset);
  notdefPath.lineTo(margin + notdefInset, boxHeight - notdefInset);
  notdefPath.lineTo(boxWidth - margin - notdefInset, boxHeight - notdefInset);
  notdefPath.lineTo(boxWidth - margin - notdefInset, notdefInset);
  notdefPath.close();

  const notdefGlyph = new opentype.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: Math.round(upm * 0.6),
    path: notdefPath,
  });
  glyphsList.push(notdefGlyph);

  // Map to track added unicodes to avoid duplicates
  const addedUnicodes = new Set<number>();
  addedUnicodes.add(0);

  // Track unicode bounds and advance widths. totalAdvanceWidth and
  // countedAdvanceGlyphs cover exactly the same glyph set (user glyphs,
  // the two synthetic spaces and the vertical derivations); .notdef is
  // a placeholder and is excluded from both, so xAvgCharWidth is the
  // mean of the advances actually summed.
  let minUnicode = 0xffff;
  let maxUnicode = 0;
  let totalAdvanceWidth = 0;
  let countedAdvanceGlyphs = 0;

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
    const existingKeysByCodePair = new Map<string, string[]>();
    for (const existingKey of Object.keys(configuredKerning)) {
      const parsed = parseKerningPairKey(existingKey);
      if (parsed.left !== null && parsed.right !== null) {
        const cpKey = `${parsed.left}:${parsed.right}`;
        const list = existingKeysByCodePair.get(cpKey) ?? [];
        list.push(existingKey);
        existingKeysByCodePair.set(cpKey, list);
      }
    }
    for (const pair of featureConfig?.customKerningPairs || []) {
      if (!pair.enabled || !Number.isFinite(pair.amount)) continue;
      // Invalid Unicode values are rejected by validateFontProject before
      // compilation; skip them here as well so fromCodePoint never throws.
      const firstChar = safeFromCodePoint(pair.firstUnicode);
      const secondChar = safeFromCodePoint(pair.secondUnicode);
      if (firstChar === null || secondChar === null) continue;
      const cpKey = `${pair.firstUnicode}:${pair.secondUnicode}`;
      const priorKeys = existingKeysByCodePair.get(cpKey);
      if (priorKeys) {
        for (const pk of priorKeys) {
          delete configuredKerning[pk];
        }
      }
      const key =
        firstChar === ',' || secondChar === ','
          ? `U+${pair.firstUnicode.toString(16).toUpperCase().padStart(4, '0')},U+${pair.secondUnicode.toString(16).toUpperCase().padStart(4, '0')}`
          : `${firstChar},${secondChar}`;
      configuredKerning[key] = pair.amount;
      existingKeysByCodePair.set(cpKey, [key]);
    }
    // NOTE: palt is no longer simulated with kern pairs for a few
    // punctuation marks. The per-glyph advance adjustments are written
    // as a real GPOS `palt` / `pkna` table after serialization (see
    // below); the old kern pairs would have applied on top of GPOS and
    // double-counted the tightening.
  }

  // Add all user defined glyphs
  const reportProgress = options?.onProgress;
  reportProgress?.({ percent: 5, stage: 'グリフ輪郭を準備中...' });
  const glyphEntries = Object.values(project.glyphs);
  const compiledGlyphDataByUnicode = new Map<number, { contours: PathContour[]; advWidth: number }>();
  const vertAdvanceOverrideByUnicode = new Map<number, number>();
  const vertAdvanceOverrideByGlyphIndex = new Map<number, number>();
  const vertTsbOverrideByUnicode = new Map<number, number>();
  const vertTsbOverrideByGlyphIndex = new Map<number, number>();
  const vertOriginYOverrideByUnicode = new Map<number, number>();
  const vertOriginYOverrideByGlyphIndex = new Map<number, number>();
  // Unscaled bounding box per glyph, recorded before the export scale
  // is applied: stored palt/vpal lists are scaled with each glyph's
  // own safeScale after this loop (see below).
  const originalBboxByUnicode = new Map<number, { minY: number; maxY: number }>();
  const transformedAnchorsByUnicode = new Map<
    number,
    Array<{ name: string; role: GlyphAnchorRole; x: number; y: number }>
  >();
  const totalGlyphEntries = Math.max(1, glyphEntries.length);
  const progressStep = Math.max(1, Math.floor(totalGlyphEntries / 25));

  for (let glyphIdx = 0; glyphIdx < glyphEntries.length; glyphIdx++) {
    const g = glyphEntries[glyphIdx];
    if (glyphIdx % progressStep === 0) {
      const pct = 5 + Math.round((glyphIdx / totalGlyphEntries) * 55);
      reportProgress?.({ percent: pct, stage: `グリフをコンパイル中 (${glyphIdx}/${glyphEntries.length})` });
    }
    if (!g || typeof g.unicode !== 'number' || isNaN(g.unicode) || g.unicode <= 0 || g.unicode > 0x10ffff) continue;
    if (addedUnicodes.has(g.unicode)) continue; // Prevent duplicate unicodes

    let glyphContours = g.contours || [];
    const advWidth = Math.round(
      Number.isFinite(g.advanceWidth) && (g.advanceWidth ?? 0) > 0
        ? (g.advanceWidth ?? 1000)
        : (g.unicode > 255 ? upm : Math.round(upm / 2))
    );

    // Fallback: If contours are empty but pixelData exists with filled pixels, generate contours automatically
    if (glyphContours.length === 0 && g.pixelData?.data && g.pixelData.width && g.pixelData.height) {
      const pGrid = normalizePixelGrid(g.pixelData.data);
      if (pGrid.some((val) => val === 1)) {
        glyphContours = pixelGridToContours(
          pGrid,
          g.pixelData.width,
          g.pixelData.height,
          upm,
          safeAscender,
          safeDescender,
          advWidth,
          g.pixelData.shape || project.pixelFontSettings?.dotShape || 'square',
          project.pixelFontSettings?.mergeContours !== false
        );
      }
    }

    const shouldBalance = options?.balanceSideBearings !== false;
    const shouldMerge = options?.mergeOverlaps === true;

    // Filter degenerate or single-node contours that cannot form a valid polygon/path
    glyphContours = sanitizeNonFiniteContourHandles(
      glyphContours.filter((c) => Boolean(c && c.nodes && c.nodes.length >= 2))
    );

    let origBboxForAnchor:
      | { width: number; height: number; centerX: number; minX: number; minY: number; maxX: number; maxY: number }
      | undefined;
    let scaledCenterXForAnchor: number | undefined;
    let safeScaleForAnchor = exportScaleFactor;

    if (glyphContours.length > 0) {
      const origBbox = getContoursBoundingBox(glyphContours);
      origBboxForAnchor = origBbox;
      originalBboxByUnicode.set(g.unicode, origBbox);
      if (origBbox.width > 0 && origBbox.height > 0) {
        // 1. Scale around optical center (anchorX, anchorY) so Japanese glyphs expand smoothly
        if (Math.abs(exportScaleFactor - 1.0) > 0.001) {
          const isAsymmetric = isAsymmetricOrPunctuationGlyph(g.unicode, g.char);
          const anchorX = (shouldBalance && !isAsymmetric) ? origBbox.centerX : advWidth / 2;
          // Scale around the center of the Japanese virtual body, as a
          // fraction of unitsPerEm: the body spans 0.10..0.80 em, so its
          // center is 0.45 em. The scale is clamped per glyph so the
          // expanded outline stays inside a 0.02..0.98 em band (see
          // computeGlyphSafeScale); the palt/vpal derivation uses the
          // same per-glyph scale.
          const anchorY = Math.round(upm * 0.45);
          const safeScale = computeGlyphSafeScale(origBbox, upm, exportScaleFactor);
          safeScaleForAnchor = safeScale;

          glyphContours = transformContours(glyphContours, (p) => ({
            x: Math.round(anchorX + (p.x - anchorX) * safeScale),
            y: Math.round(anchorY + (p.y - anchorY) * safeScale),
          }));
        }

        // 2. Optical centering (balance LSB and RSB) for symmetric glyphs only
        if (shouldBalance && !isAsymmetricOrPunctuationGlyph(g.unicode, g.char)) {
          const scaledBbox = getContoursBoundingBox(glyphContours);
          scaledCenterXForAnchor = scaledBbox.centerX;
          if (scaledBbox.width > 0) {
            const targetCenter = advWidth / 2;
            const dx = Math.round(targetCenter - scaledBbox.centerX);
            if (Math.abs(dx) > 0) {
              glyphContours = transformContours(glyphContours, (p) => ({
                x: p.x + dx,
                y: p.y,
              }));
            }
          }
        }
      }

      // 3. Resolve overlaps & self-intersections (prevents white holes in single-stroke cursive loops & crossing strokes)
      if (shouldMerge && glyphContours.length > 0 && !g.pixelData) {
        try {
          glyphContours = unionContours(glyphContours, 1.2, true);
        } catch (e) {
          console.warn('Auto unionContours fallback for unicode', g.unicode, e);
        }
      }

      // 4. Standard TrueType Clockwise Winding normalization (pure vector math, 0 precision loss)
      if (options?.normalizeWinding !== false) {
        glyphContours = normalizeGlyphContoursWinding(glyphContours);
      }
    }

    if (Array.isArray(g.anchors) && g.anchors.length > 0) {
      const charForAnchor = g.char || safeFromCodePoint(g.unicode) || '';
      const mapped = g.anchors
        .filter((a) => a && a.name && Number.isFinite(a.x) && Number.isFinite(a.y))
        .map((a) => {
          const pt = transformGlyphAnchorToFontSpace(
            a,
            g.unicode,
            charForAnchor,
            origBboxForAnchor,
            scaledCenterXForAnchor,
            advWidth,
            upm,
            baselineY,
            exportScaleFactor,
            shouldBalance,
            safeScaleForAnchor
          );
          return {
            name: a.name.trim(),
            role: (a.role || 'base') as GlyphAnchorRole,
            x: pt.x,
            y: pt.y,
          };
        });
      if (mapped.length > 0) {
        transformedAnchorsByUnicode.set(g.unicode, mapped);
      }
    }

    compiledGlyphDataByUnicode.set(g.unicode, { contours: glyphContours, advWidth });
    if (typeof g.vertAdvanceHeight === 'number' && Number.isFinite(g.vertAdvanceHeight) && g.vertAdvanceHeight > 0) {
      vertAdvanceOverrideByUnicode.set(g.unicode, Math.round(g.vertAdvanceHeight));
    }
    if (typeof g.vertTopSideBearing === 'number' && Number.isFinite(g.vertTopSideBearing)) {
      vertTsbOverrideByUnicode.set(g.unicode, Math.round(g.vertTopSideBearing));
    }
    if (typeof g.vertOriginY === 'number' && Number.isFinite(g.vertOriginY)) {
      vertOriginYOverrideByUnicode.set(g.unicode, Math.round(g.vertOriginY));
    }

    const path = contoursToOpenTypePath(glyphContours, baselineY);

    // CFF glyph names allow only ASCII letters, digits, '.' and '_':
    // sanitize the stored name (spaces, Japanese, parentheses, ...) and
    // deduplicate, so two names that sanitize to the same string do not
    // collide in the charset.
    const rawGlyphName =
      g.name ||
      (g.char ? `uni${g.unicode.toString(16).toUpperCase().padStart(4, '0')}` : `glyph${g.unicode}`);
    const glyphName = uniqueGlyphName(
      usedGlyphNames,
      sanitizePostScriptGlyphName(rawGlyphName, `glyph${g.unicode}`)
    );

    const glyph = new opentype.Glyph({
      name: glyphName,
      unicode: g.unicode,
      advanceWidth: advWidth,
      path: path,
    });

    glyphsList.push(glyph);
    addedUnicodes.add(g.unicode);

    if (g.unicode < minUnicode) minUnicode = g.unicode;
    if (g.unicode > maxUnicode) maxUnicode = g.unicode;
    totalAdvanceWidth += advWidth;
    countedAdvanceGlyphs += 1;
  }

  // Ensure ASCII Space (U+0020 / 32) exists with valid width
  if (!addedUnicodes.has(32)) {
    const spaceWidth = Math.round(upm / 2);
    const spaceGlyph = new opentype.Glyph({
      name: uniqueGlyphName(usedGlyphNames, 'space'),
      unicode: 32,
      advanceWidth: spaceWidth,
      path: new opentype.Path(),
    });
    glyphsList.push(spaceGlyph);
    addedUnicodes.add(32);
    minUnicode = Math.min(minUnicode, 32);
    maxUnicode = Math.max(maxUnicode, 32);
    totalAdvanceWidth += spaceWidth;
    countedAdvanceGlyphs += 1;
  }

  // Ensure Fullwidth Space (U+3000 / 12288 / 全角空白) exists with full em width
  if (!addedUnicodes.has(12288)) {
    const fullSpaceWidth = upm;
    const fullSpaceGlyph = new opentype.Glyph({
      name: uniqueGlyphName(usedGlyphNames, 'space.fullwidth'),
      unicode: 12288,
      advanceWidth: fullSpaceWidth,
      path: new opentype.Path(),
    });
    glyphsList.push(fullSpaceGlyph);
    addedUnicodes.add(12288);
    minUnicode = Math.min(minUnicode, 12288);
    maxUnicode = Math.max(maxUnicode, 12288);
    totalAdvanceWidth += fullSpaceWidth;
    countedAdvanceGlyphs += 1;
  }

  // Automatic Vertical Writing Alternates (OpenType vert / Unicode Vertical Forms)
  // If user has not explicitly drawn vertical forms, derive them automatically from horizontal counterparts
  // so vertical writing (縦書き) works without missing glyphs or horizontal bar bugs.
  const verticalDerivations: {
    targetUnicode: number;
    sourceUnicode: number;
    action: 'rotate90' | 'shiftTopRight';
    targetName?: string;
  }[] = [
    { targetUnicode: 0xfe31, sourceUnicode: 0x30fc, action: 'rotate90' }, // 長音符 ー -> ︱
    { targetUnicode: 0xfe33, sourceUnicode: 0x2015, action: 'rotate90' }, // ダッシュ ― -> ︳
    { targetUnicode: 0xfe41, sourceUnicode: 0x300c, action: 'rotate90' }, // 鉤括弧 「 -> ﹁
    { targetUnicode: 0xfe42, sourceUnicode: 0x300d, action: 'rotate90' }, // 鉤括弧 」 -> ﹂
    { targetUnicode: 0xfe43, sourceUnicode: 0x300e, action: 'rotate90' }, // 二重鉤括弧 『 -> ﹃
    { targetUnicode: 0xfe44, sourceUnicode: 0x300f, action: 'rotate90' }, // 二重鉤括弧 』 -> ﹄
    { targetUnicode: 0xfe35, sourceUnicode: 0xff08, action: 'rotate90' }, // 丸括弧 （ -> ︵
    { targetUnicode: 0xfe36, sourceUnicode: 0xff09, action: 'rotate90' }, // 丸括弧 ） -> ︶
    { targetUnicode: 0xfe3b, sourceUnicode: 0x3010, action: 'rotate90' }, // 隅付き括弧 【 -> ︻
    { targetUnicode: 0xfe3c, sourceUnicode: 0x3011, action: 'rotate90' }, // 隅付き括弧 】 -> ︼
    { targetUnicode: 0xfe39, sourceUnicode: 0x3014, action: 'rotate90' }, // 亀甲括弧 〔 -> ︹
    { targetUnicode: 0xfe3a, sourceUnicode: 0x3015, action: 'rotate90' }, // 亀甲括弧 〕 -> ︺
    { targetUnicode: 0xfe3f, sourceUnicode: 0x3008, action: 'rotate90' }, // 山括弧 〈 -> ︿
    { targetUnicode: 0xfe40, sourceUnicode: 0x3009, action: 'rotate90' }, // 山括弧 〉 -> ﹀
    { targetUnicode: 0xfe3d, sourceUnicode: 0x300a, action: 'rotate90' }, // 二重山括弧 《 -> ︽
    { targetUnicode: 0xfe3e, sourceUnicode: 0x300b, action: 'rotate90' }, // 二重山括弧 》 -> ︾
    { targetUnicode: 0xfe11, sourceUnicode: 0x3001, action: 'shiftTopRight' }, // 読点 、 -> ︑
    { targetUnicode: 0xfe12, sourceUnicode: 0x3002, action: 'shiftTopRight' }, // 句点 。 -> ︒
    { targetUnicode: 0xfe19, sourceUnicode: 0x2026, action: 'rotate90' }, // 三点リーダー … -> ︙
    { targetUnicode: 0xfe4f, sourceUnicode: 0x301c, action: 'rotate90' }, // 波ダッシュ 〜 -> ﹏
    { targetUnicode: 0xfe37, sourceUnicode: 0xff5b, action: 'rotate90' }, // 全角波括弧 ｛ -> ︷
    { targetUnicode: 0xfe38, sourceUnicode: 0xff5d, action: 'rotate90' }, // 全角波括弧 ｝ -> ︸
    { targetUnicode: 0xfe37, sourceUnicode: 0x007b, action: 'rotate90' }, // 半角波括弧 { -> ︷
    { targetUnicode: 0xfe38, sourceUnicode: 0x007d, action: 'rotate90' }, // 半角波括弧 } -> ︸
    { targetUnicode: 0xfe30, sourceUnicode: 0x2025, action: 'rotate90' }, // 二点リーダー ‥ -> ︰
  ];

  // List of vertical substitution pairs: { srcUnicode, targetUnicode, action?, srcIndex?, vertIndex? }
  const vertSubstPairs: {
    srcUnicode: number;
    targetUnicode: number;
    action?: 'rotate90' | 'shiftTopRight';
    srcIndex?: number;
    vertIndex?: number;
  }[] = [];

  // A derivation stays enabled unless the user explicitly turned that
  // exact source:vert pair off in the OpenType settings. The previous
  // condition (any saved substitution list disables every derivation
  // not in the list) dropped derivations whenever the modal was saved,
  // because the preset list and this list disagreed on several pairs.
  const disabledVerticalSubstitutions = new Set(
    (featureConfig?.verticalWriting?.substitutions || [])
      .filter((sub) => !sub.enabled)
      .map((sub) => `${sub.sourceUnicode}:${sub.vertUnicode}`)
  );
  const explicitVertInternalSourceUnicodes = new Set(
    (featureConfig?.verticalWriting?.substitutions || [])
      .filter((sub) => sub.enabled && typeof sub.vertInternalGlyphId === 'string' && sub.vertInternalGlyphId.length > 0)
      .map((sub) => sub.sourceUnicode)
  );

  // Body vertical center matches the Japanese virtual body scaling anchor (0.45 em).
  const vertBodyCenterY = Math.round(upm * 0.45);

  for (const deriv of verticalDerivations) {
    if (explicitVertInternalSourceUnicodes.has(deriv.sourceUnicode)) {
      continue;
    }
    const substitutionKey = `${deriv.sourceUnicode}:${deriv.targetUnicode}`;
    const substitutionEnabled =
      verticalWritingEnabled && !disabledVerticalSubstitutions.has(substitutionKey);

    if (project.glyphs[deriv.sourceUnicode] && substitutionEnabled) {
      vertSubstPairs.push({
        srcUnicode: deriv.sourceUnicode,
        targetUnicode: deriv.targetUnicode,
        action: deriv.action,
      });
    }

    if (
      substitutionEnabled &&
      !addedUnicodes.has(deriv.targetUnicode) &&
      project.glyphs[deriv.sourceUnicode]
    ) {
      const compiledSrc = compiledGlyphDataByUnicode.get(deriv.sourceUnicode);
      if (compiledSrc && compiledSrc.contours.length > 0) {
        let derivedContours: PathContour[] = [];
        if (deriv.action === 'rotate90') {
          const srcCenterX = compiledSrc.advWidth / 2;
          derivedContours = rotateContours(
            compiledSrc.contours,
            90,
            srcCenterX,
            vertBodyCenterY
          );
          const dx = Math.round(upm / 2 - srcCenterX);
          if (dx !== 0) {
            derivedContours = transformContours(derivedContours, (p) => ({
              x: p.x + dx,
              y: p.y,
            }));
          }
        } else if (deriv.action === 'shiftTopRight') {
          const bbox = getContoursBoundingBox(compiledSrc.contours);
          const targetX = Math.round(upm * 0.75);
          const targetY = Math.round(upm * 0.25);
          const dx = targetX - bbox.centerX;
          const dy = targetY - bbox.centerY;
          derivedContours = transformContours(compiledSrc.contours, (p) => ({
            x: Math.round(p.x + dx),
            y: Math.round(p.y + dy),
          }));
        }

        if (options?.mergeOverlaps === true && derivedContours.length > 1) {
          try {
            derivedContours = unionContours(derivedContours);
          } catch (_) {}
        }
        if (options?.normalizeWinding !== false) {
          derivedContours = normalizeGlyphContoursWinding(derivedContours);
        }

        const path = contoursToOpenTypePath(derivedContours, baselineY);
        const vertGlyph = new opentype.Glyph({
          name: uniqueGlyphName(
            usedGlyphNames,
            `vert_${deriv.targetUnicode.toString(16).toUpperCase()}`
          ),
          unicode: deriv.targetUnicode,
          advanceWidth: upm,
          path: path,
        });
        glyphsList.push(vertGlyph);
        addedUnicodes.add(deriv.targetUnicode);
        maxUnicode = Math.max(maxUnicode, deriv.targetUnicode);
        totalAdvanceWidth += upm;
        countedAdvanceGlyphs += 1;
      }
    }
  }

  // Generate unencoded vertical glyph variants for same-codepoint substitutions
  // (e.g. small kana っ/ッ/ゃ/ゅ/ょ -> .vert top-right shift) or explicit xOffset/yOffset rules,
  // and collect per-glyph vertical advance overrides.
  const vertVariantGlyphIndexBySubId = new Map<string, number>();
  if (verticalWritingEnabled) {
    for (const sub of featureConfig?.verticalWriting?.substitutions || []) {
      if (!sub.enabled) continue;
      if (sub.vertInternalGlyphId) continue;
      if (
        typeof sub.vertAdvanceHeight === 'number' &&
        Number.isFinite(sub.vertAdvanceHeight) &&
        sub.vertAdvanceHeight > 0
      ) {
        vertAdvanceOverrideByUnicode.set(sub.vertUnicode, Math.round(sub.vertAdvanceHeight));
      }

      const hasExplicitOffset =
        (typeof sub.xOffset === 'number' && Number.isFinite(sub.xOffset) && sub.xOffset !== 0) ||
        (typeof sub.yOffset === 'number' && Number.isFinite(sub.yOffset) && sub.yOffset !== 0);
      const isSameUnicodeVariant = sub.sourceUnicode === sub.vertUnicode;
      if (!isSameUnicodeVariant && !hasExplicitOffset) continue;

      const compiledSrc = compiledGlyphDataByUnicode.get(sub.sourceUnicode);
      if (!compiledSrc || compiledSrc.contours.length === 0) continue;

      const dx =
        typeof sub.xOffset === 'number' && Number.isFinite(sub.xOffset)
          ? Math.round(sub.xOffset)
          : isSameUnicodeVariant
          ? Math.round(upm * 0.08)
          : 0;
      const dy =
        typeof sub.yOffset === 'number' && Number.isFinite(sub.yOffset)
          ? Math.round(sub.yOffset)
          : isSameUnicodeVariant
          ? -Math.round(upm * 0.08)
          : 0;
      if (dx === 0 && dy === 0) continue;

      let variantContours = transformContours(compiledSrc.contours, (p) => ({
        x: Math.round(p.x + dx),
        y: Math.round(p.y + dy),
      }));
      if (options?.normalizeWinding !== false) {
        variantContours = normalizeGlyphContoursWinding(variantContours);
      }

      const variantIndex = glyphsList.length;
      const hex = sub.sourceUnicode.toString(16).toUpperCase().padStart(4, '0');
      const variantGlyph = new opentype.Glyph({
        name: uniqueGlyphName(usedGlyphNames, `uni${hex}.vert`),
        advanceWidth: upm,
        path: contoursToOpenTypePath(variantContours, baselineY),
      });
      glyphsList.push(variantGlyph);
      vertVariantGlyphIndexBySubId.set(sub.id, variantIndex);
      if (
        typeof sub.vertAdvanceHeight === 'number' &&
        Number.isFinite(sub.vertAdvanceHeight) &&
        sub.vertAdvanceHeight > 0
      ) {
        vertAdvanceOverrideByGlyphIndex.set(variantIndex, Math.round(sub.vertAdvanceHeight));
      }
      totalAdvanceWidth += upm;
      countedAdvanceGlyphs += 1;
    }
  }

  // Compile IVS (Ideographic/Unicode Variation Sequence) variants as unencoded glyphs
  // and record their glyph indices for the OpenType cmap format 14 table.
  const ivsCmapMappings: CmapFormat14Mapping[] = [];
  const ivsEntries = Object.values(project.ivsVariants || {});
  const seenIvsPairs = new Set<string>();
  for (const variant of ivsEntries) {
    if (
      !variant ||
      typeof variant.baseUnicode !== 'number' ||
      !Number.isInteger(variant.baseUnicode) ||
      variant.baseUnicode <= 0 ||
      variant.baseUnicode > 0x10ffff ||
      typeof variant.selectorCode !== 'number' ||
      !Number.isInteger(variant.selectorCode) ||
      variant.selectorCode <= 0 ||
      variant.selectorCode > 0x10ffff ||
      !variant.glyph
    ) {
      continue;
    }
    const pairKey = `${variant.baseUnicode}_${variant.selectorCode}`;
    if (seenIvsPairs.has(pairKey)) continue;
    seenIvsPairs.add(pairKey);

    const vg = variant.glyph;
    let glyphContours = vg.contours || [];
    const advWidth = Math.round(
      Number.isFinite(vg.advanceWidth) && (vg.advanceWidth ?? 0) > 0
        ? (vg.advanceWidth ?? upm)
        : (variant.baseUnicode > 255 ? upm : Math.round(upm / 2))
    );

    if (glyphContours.length === 0 && vg.pixelData?.data && vg.pixelData.width && vg.pixelData.height) {
      const pGrid = normalizePixelGrid(vg.pixelData.data);
      if (pGrid.some((val) => val === 1)) {
        glyphContours = pixelGridToContours(
          pGrid,
          vg.pixelData.width,
          vg.pixelData.height,
          upm,
          safeAscender,
          safeDescender,
          advWidth,
          vg.pixelData.shape || project.pixelFontSettings?.dotShape || 'square',
          project.pixelFontSettings?.mergeContours !== false
        );
      }
    }

    glyphContours = sanitizeNonFiniteContourHandles(
      glyphContours.filter((c) => Boolean(c && c.nodes && c.nodes.length >= 2))
    );
    const baseHex = variant.baseUnicode.toString(16).toUpperCase().padStart(4, '0');
    const selHex = variant.selectorCode.toString(16).toUpperCase().padStart(4, '0');
    if (glyphContours.length === 0) {
      const baseCharLabel = safeFromCodePoint(variant.baseUnicode) || `U+${baseHex}`;
      compileWarnings.push(
        `IVS異体字「${baseCharLabel}」(+U+${selHex}) に輪郭データがないため、cmap format 14 テーブルから除外しました。`
      );
      continue;
    }

    const shouldBalance = options?.balanceSideBearings !== false;
    const shouldMerge = options?.mergeOverlaps === true;
    const baseCharForCheck = vg.char || safeFromCodePoint(variant.baseUnicode) || '';
    const origBbox = getContoursBoundingBox(glyphContours);
    if (origBbox.width > 0 && origBbox.height > 0) {
      if (Math.abs(exportScaleFactor - 1.0) > 0.001) {
        const isAsymmetric = isAsymmetricOrPunctuationGlyph(variant.baseUnicode, baseCharForCheck);
        const anchorX = shouldBalance && !isAsymmetric ? origBbox.centerX : advWidth / 2;
        const anchorY = Math.round(upm * 0.45);
        // Same per-glyph clamp as the main glyph loop (see
        // computeGlyphSafeScale).
        const safeScale = computeGlyphSafeScale(origBbox, upm, exportScaleFactor);

        glyphContours = transformContours(glyphContours, (p) => ({
          x: Math.round(anchorX + (p.x - anchorX) * safeScale),
          y: Math.round(anchorY + (p.y - anchorY) * safeScale),
        }));
      }

      if (shouldBalance && !isAsymmetricOrPunctuationGlyph(variant.baseUnicode, baseCharForCheck)) {
        const scaledBbox = getContoursBoundingBox(glyphContours);
        if (scaledBbox.width > 0) {
          const dx = Math.round(advWidth / 2 - scaledBbox.centerX);
          if (Math.abs(dx) > 0) {
            glyphContours = transformContours(glyphContours, (p) => ({
              x: p.x + dx,
              y: p.y,
            }));
          }
        }
      }
    }

    if (shouldMerge && glyphContours.length > 0 && !vg.pixelData) {
      try {
        glyphContours = unionContours(glyphContours, 1.2, true);
      } catch (e) {
        console.warn('Auto unionContours fallback for IVS', pairKey, e);
      }
    }
    if (options?.normalizeWinding !== false) {
      glyphContours = normalizeGlyphContoursWinding(glyphContours);
    }

    const ivsGlyphIndex = glyphsList.length;
    const rawIvsName = vg.name || `uni${baseHex}.u${selHex}`;
    const ivsGlyphName = uniqueGlyphName(
      usedGlyphNames,
      sanitizePostScriptGlyphName(rawIvsName, `ivs_${baseHex}_${selHex}`)
    );

    const ivsGlyph = new opentype.Glyph({
      name: ivsGlyphName,
      advanceWidth: advWidth,
      path: contoursToOpenTypePath(glyphContours, baselineY),
    });
    glyphsList.push(ivsGlyph);
    if (typeof vg.vertAdvanceHeight === 'number' && Number.isFinite(vg.vertAdvanceHeight) && vg.vertAdvanceHeight > 0) {
      vertAdvanceOverrideByGlyphIndex.set(ivsGlyphIndex, Math.round(vg.vertAdvanceHeight));
    }
    if (typeof vg.vertTopSideBearing === 'number' && Number.isFinite(vg.vertTopSideBearing)) {
      vertTsbOverrideByGlyphIndex.set(ivsGlyphIndex, Math.round(vg.vertTopSideBearing));
    }
    if (typeof vg.vertOriginY === 'number' && Number.isFinite(vg.vertOriginY)) {
      vertOriginYOverrideByGlyphIndex.set(ivsGlyphIndex, Math.round(vg.vertOriginY));
    }
    ivsCmapMappings.push({
      baseUnicode: variant.baseUnicode,
      selectorCode: variant.selectorCode,
      glyphIndex: ivsGlyphIndex,
    });
    totalAdvanceWidth += advWidth;
    countedAdvanceGlyphs += 1;
  }

  // Compile unencoded internal glyphs referenced by GSUB vertical writing or ligature rules.
  const internalGlyphIndexById = new Map<string, number>();
  for (const [internalId, ig] of Object.entries(project.internalGlyphs || {})) {
    if (!internalId || !ig) continue;
    let igContours = ig.contours || [];
    const advWidth = Math.round(
      Number.isFinite(ig.advanceWidth) && (ig.advanceWidth ?? 0) > 0 ? (ig.advanceWidth ?? upm) : upm
    );
    if (igContours.length === 0 && ig.pixelData?.data && ig.pixelData.width && ig.pixelData.height) {
      const pGrid = normalizePixelGrid(ig.pixelData.data);
      if (pGrid.some((val) => val === 1)) {
        igContours = pixelGridToContours(
          pGrid,
          ig.pixelData.width,
          ig.pixelData.height,
          upm,
          safeAscender,
          safeDescender,
          advWidth,
          ig.pixelData.shape || project.pixelFontSettings?.dotShape || 'square',
          project.pixelFontSettings?.mergeContours !== false
        );
      }
    }
    igContours = sanitizeNonFiniteContourHandles(
      igContours.filter((c) => Boolean(c && c.nodes && c.nodes.length >= 2))
    );
    if (options?.mergeOverlaps === true && igContours.length > 0 && !ig.pixelData) {
      try {
        igContours = unionContours(igContours, 1.2, true);
      } catch (_) {}
    }
    if (options?.normalizeWinding !== false) {
      igContours = normalizeGlyphContoursWinding(igContours);
    }
    const internalGlyphIndex = glyphsList.length;
    const igName = uniqueGlyphName(
      usedGlyphNames,
      sanitizePostScriptGlyphName(ig.name || internalId, `internal_${internalGlyphIndex}`)
    );
    glyphsList.push(
      new opentype.Glyph({
        name: igName,
        advanceWidth: advWidth,
        path: contoursToOpenTypePath(igContours, baselineY),
      })
    );
    internalGlyphIndexById.set(internalId, internalGlyphIndex);
    if (typeof ig.vertAdvanceHeight === 'number' && Number.isFinite(ig.vertAdvanceHeight) && ig.vertAdvanceHeight > 0) {
      vertAdvanceOverrideByGlyphIndex.set(internalGlyphIndex, Math.round(ig.vertAdvanceHeight));
    }
    if (typeof ig.vertTopSideBearing === 'number' && Number.isFinite(ig.vertTopSideBearing)) {
      vertTsbOverrideByGlyphIndex.set(internalGlyphIndex, Math.round(ig.vertTopSideBearing));
    }
    if (typeof ig.vertOriginY === 'number' && Number.isFinite(ig.vertOriginY)) {
      vertOriginYOverrideByGlyphIndex.set(internalGlyphIndex, Math.round(ig.vertOriginY));
    }
    totalAdvanceWidth += advWidth;
    countedAdvanceGlyphs += 1;
  }

  if (verticalWritingEnabled) {
    for (const sub of featureConfig?.verticalWriting?.substitutions || []) {
      if (!sub.enabled || !sub.vertInternalGlyphId) continue;
      const gIdx = internalGlyphIndexById.get(sub.vertInternalGlyphId);
      if (
        typeof gIdx === 'number' &&
        typeof sub.vertAdvanceHeight === 'number' &&
        Number.isFinite(sub.vertAdvanceHeight) &&
        sub.vertAdvanceHeight > 0
      ) {
        vertAdvanceOverrideByGlyphIndex.set(gIdx, Math.round(sub.vertAdvanceHeight));
      }
    }
  }

  // Scale a saved palt/vpal list with each glyph's own safeScale.
  // The list was derived from the unscaled outline, and the outline
  // was scaled above with computeGlyphSafeScale; using the full export
  // scale here would describe a wider outline than the one written.
  // A glyph whose original bounding box is unknown (not in this
  // project) falls back to the full export scale, as before.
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

  // Horizontal metrics from the actual outlines (OpenType spec: the
  // minLeftSideBearing / minRightSideBearing / xMaxExtent values are
  // computed using only glyphs that have contours).
  // - advanceWidthMax: maximum advance width over all glyphs.
  // - minLeftSideBearing: minimum hmtx left side bearing (outline xMin).
  // - minRightSideBearing: Min(aw - lsb - (xMax - xMin)).
  // - xMaxExtent: Max(lsb + (xMax - xMin)).
  // Each glyph's `leftSideBearing` is set here as well: opentype.js
  // leaves it undefined for constructed glyphs, which made its own
  // hmtx / hhea computation produce NaN (written as 0) for every
  // side bearing. Setting it also fixes the hmtx side bearings.
  let hheaAdvanceWidthMax = 0;
  let hheaMinLeftSideBearing = Number.POSITIVE_INFINITY;
  let hheaMinRightSideBearing = Number.POSITIVE_INFINITY;
  let hheaXMaxExtent = 0;
  // Vertical outline extremes over the same glyph set, for the OS/2
  // winAscent / winDescent fallbacks below.
  let outlineYMax: number | null = null;
  let outlineYMin: number | null = null;
  for (const glyph of glyphsList) {
    const adv = glyph.advanceWidth;
    if (typeof adv === 'number' && Number.isFinite(adv) && adv > hheaAdvanceWidthMax) {
      hheaAdvanceWidthMax = adv;
    }
    const bounds = glyph.path ? getOpenTypePathXBounds(glyph.path) : null;
    const yBounds = glyph.path ? getOpenTypePathYBounds(glyph.path) : null;
    if (yBounds) {
      if (outlineYMax === null || yBounds.yMax > outlineYMax) outlineYMax = yBounds.yMax;
      if (outlineYMin === null || yBounds.yMin < outlineYMin) outlineYMin = yBounds.yMin;
    }
    (glyph as unknown as { leftSideBearing: number }).leftSideBearing = bounds ? bounds.xMin : 0;
    if (bounds && typeof adv === 'number' && Number.isFinite(adv)) {
      const lsb = bounds.xMin;
      const extent = bounds.xMax - bounds.xMin;
      if (lsb < hheaMinLeftSideBearing) hheaMinLeftSideBearing = lsb;
      const rsb = adv - lsb - extent;
      if (rsb < hheaMinRightSideBearing) hheaMinRightSideBearing = rsb;
      const xExtent = lsb + extent;
      if (xExtent > hheaXMaxExtent) hheaXMaxExtent = xExtent;
    }
  }
  if (hheaMinLeftSideBearing === Number.POSITIVE_INFINITY) hheaMinLeftSideBearing = 0;
  if (hheaMinRightSideBearing === Number.POSITIVE_INFINITY) hheaMinRightSideBearing = 0;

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

  // Parse optional custom .fea code from OpenType features config
  let parsedFea: ParsedFeaResult | null = null;
  const rawFeaSource =
    openTypeFeaturesEnabled && featureConfig?.enableCustomFea !== false
      ? featureConfig?.customFeaSource
      : undefined;
  if (typeof rawFeaSource === 'string' && rawFeaSource.trim().length > 0) {
    parsedFea = parseAndValidateFea(rawFeaSource, project);
    const errCount = parsedFea.diagnostics.filter((d) => d.severity === 'error').length;
    if (errCount > 0) {
      compileWarnings.push(
        `カスタム .fea ルールに ${errCount} 件の構文エラーがあるため、有効なルールのみ反映しました。`
      );
    }
  }

  const resolveFeaGlyphIndex = (ref: FeaGlyphRef): number | undefined => {
    if (ref.internalGlyphId) {
      return internalGlyphIndexById.get(ref.internalGlyphId);
    }
    if (typeof ref.unicode === 'number') {
      return glyphIndexByUnicode.get(ref.unicode);
    }
    return undefined;
  };

  // Compile MarkToBase (`mark`, Type 4) and MarkToMark (`mkmk`, Type 6) from glyph anchors
  const { gposMarkPairs, gposMkmkPairs } = openTypeFeaturesEnabled
    ? buildMarkAttachmentPairs(transformedAnchorsByUnicode, glyphIndexByUnicode)
    : { gposMarkPairs: [], gposMkmkPairs: [] };

  // Merge .fea positioning & mark rules (deduped against GUI rules)
  const customGposSingleByTag = new Map<string, GposSinglePosEntry[]>();
  const customGposPairByTag = new Map<string, GposKernPair[]>();
  if (parsedFea) {
    for (const mr of parsedFea.markRules) {
      const bGid = resolveFeaGlyphIndex(mr.baseOrPrevMark);
      const mGid = resolveFeaGlyphIndex(mr.mark);
      if (typeof bGid !== 'number' || typeof mGid !== 'number' || bGid <= 0 || mGid <= 0) continue;
      const targetList = mr.featureTag === 'mkmk' ? gposMkmkPairs : gposMarkPairs;
      if (
        !targetList.some(
          (p) =>
            p.baseOrPrevMarkGlyph === bGid &&
            p.markGlyph === mGid &&
            p.anchorClass === mr.anchorClass
        )
      ) {
        targetList.push({
          baseOrPrevMarkGlyph: bGid,
          markGlyph: mGid,
          baseAnchor: mr.baseAnchor,
          markAnchor: mr.markAnchor,
          anchorClass: mr.anchorClass,
        });
      }
    }

    const existingKernKeys = new Set(gposKernPairs.map((p) => `${p.leftGlyph}:${p.rightGlyph}`));
    for (const pr of parsedFea.pairPos) {
      if (pr.xAdvance === 0) continue;
      for (const lRef of pr.left) {
        const lGid = resolveFeaGlyphIndex(lRef);
        if (typeof lGid !== 'number' || lGid <= 0) continue;
        for (const rRef of pr.right) {
          const rGid = resolveFeaGlyphIndex(rRef);
          if (typeof rGid !== 'number' || rGid <= 0) continue;
          if (pr.featureTag === 'kern') {
            const k = `${lGid}:${rGid}`;
            if (!existingKernKeys.has(k)) {
              existingKernKeys.add(k);
              gposKernPairs.push({ leftGlyph: lGid, rightGlyph: rGid, value: pr.xAdvance });
            }
          } else {
            const arr = customGposPairByTag.get(pr.featureTag) ?? [];
            arr.push({ leftGlyph: lGid, rightGlyph: rGid, value: pr.xAdvance });
            customGposPairByTag.set(pr.featureTag, arr);
          }
        }
      }
    }

    const existingPaltGids = new Set(gposEntries.map((e) => e.glyphIndex));
    for (const sp of parsedFea.singlePos) {
      const gid = resolveFeaGlyphIndex(sp.target);
      const xAdv = sp.xAdvance ?? 0;
      if (typeof gid !== 'number' || gid <= 0 || xAdv === 0) continue;
      if (sp.featureTag === 'palt' || sp.featureTag === 'pkna') {
        if (!existingPaltGids.has(gid)) {
          existingPaltGids.add(gid);
          gposEntries.push({ glyphIndex: gid, xAdvance: xAdv });
        }
      } else {
        const arr = customGposSingleByTag.get(sp.featureTag) ?? [];
        arr.push({ glyphIndex: gid, xAdvance: xAdv });
        customGposSingleByTag.set(sp.featureTag, arr);
      }
    }
  }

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
