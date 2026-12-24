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
import { injectKernTable, injectSfntTables, type KernPair } from './kernTable';
import {
  buildGposTableBytes,
  buildHheaTableBytes,
  buildVheaTableBytes,
  buildVmtxTableBytes,
  buildVorgTableBytes,
  type GposClassKernRule,
  type GposKernPair,
  type GposMarkAttachmentPair,
  type GposSinglePosEntry,
  type GposVpalEntry,
  type VmtxEntry,
  type VorgEntry,
} from './gposTable';
import {
  extractSfntTableBytes,
  spliceCmapWithFormat14,
  type CmapFormat14Mapping,
} from './cmapTable';
import {
  injectCaltLookupIntoGsub,
  injectCustomGsubFeatures,
  type CompiledCaltRule,
  type CustomGsubFeatureSpec,
} from './gsubTable';
import {
  parseAndValidateFea,
  transformGlyphAnchorToFontSpace,
  type FeaGlyphRef,
  type ParsedFeaResult,
} from './feaParser';
import { convertOtfBufferToTtf } from './ttfWriter';
import {
  extractOpenTypePathStemBands,
  injectCffHintingIntoOtfBuffer,
  resolveHintSettingsForProject,
} from './hinting';
import type { GlyphAnchorRole, PaltGlyphMetric, VpalGlyphMetric } from '../../types';
import {
  formatFontCompileError,
  CompileFontOptions,
  safeFromCodePoint,
  sanitizeNonFiniteContourHandles,
  sanitizePostScriptGlyphName,
  uniqueGlyphName,
  fnv1aHex,
  getOpenTypePathXBounds,
  getOpenTypePathYBounds,
  inferWeightClassFromStyleName,
} from './compilerHelpers';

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

  // Generate safe display names and PostScript name (<= 63 ASCII chars, no spaces)
  const rawFamily = (project.metadata.familyName || '').trim() || 'CustomFont';
  const rawStyle = (project.metadata.styleName || '').trim() || 'Regular';
  const englishDisplayFamily =
    rawFamily.replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim() || 'CustomJapaneseFont';
  const englishDisplayStyle =
    rawStyle.replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim() || 'Regular';
  const safeAsciiFamily = rawFamily.replace(/[^a-zA-Z0-9]/g, '') || 'CustomJapaneseFont';
  const safeAsciiStyle = rawStyle.replace(/[^a-zA-Z0-9]/g, '') || 'Regular';
  const psStyle = safeAsciiStyle.slice(0, 20);
  const psFamilyMax = Math.max(1, 63 - psStyle.length - 1);
  const postScriptName = `${safeAsciiFamily.slice(0, psFamilyMax)}-${psStyle}`;

  const rawWeight = project.metadata.usWeightClass;
  const inferredWeightClass = inferWeightClassFromStyleName(rawStyle);
  let safeWeightClass =
    typeof rawWeight === 'number' && Number.isFinite(rawWeight)
      ? Math.max(1, Math.min(1000, Math.round(rawWeight)))
      : inferredWeightClass;

  const styleLower = rawStyle.toLowerCase();
  const isItalic =
    styleLower.includes('italic') ||
    styleLower.includes('oblique') ||
    (typeof project.metadata.italicAngle === 'number' &&
      Number.isFinite(project.metadata.italicAngle) &&
      Math.abs(project.metadata.italicAngle) > 0.01);
  // In OpenType fsSelection, bit 5 (BOLD = 0x0020) marks Bold+ weights (>= 700) or explicit Bold,
  // excluding SemiBold/DemiBold (600) so Windows DirectWrite & CSS weight matching stays accurate.
  const isBold =
    safeWeightClass >= 700 ||
    (/\bbold\b/i.test(rawStyle) && !/(semi|demi|extra|ultra)/i.test(rawStyle));
  // The style name and the weight class must agree: a style named Bold
  // with usWeightClass still at 400 would set the BOLD bit while
  // reporting weight 400. Raise the weight to 700 in that case.
  if (isBold && safeWeightClass < 700) {
    safeWeightClass = 700;
  }
  // REGULAR (0x0040) is only set for a true regular weight (400) that is
  // neither bold nor italic. Medium (500) and SemiBold (600) must not
  // carry it, or they would be reported as both Regular and weight 500/600.
  const isRegularSelection = safeWeightClass === 400 && !isBold && !isItalic;

  const avgWidth =
    countedAdvanceGlyphs > 0
      ? Math.round(totalAdvanceWidth / countedAdvanceGlyphs)
      : Math.round(upm * 0.5);

  const safeItalicAngle =
    typeof project.metadata.italicAngle === 'number' && Number.isFinite(project.metadata.italicAngle)
      ? project.metadata.italicAngle
      : 0;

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
  // opentype.js derives head.macStyle bit 0 (BOLD) from font.weightClass >= 600,
  // whereas OS/2.usWeightClass is taken from font.tables.os2.usWeightClass below.
  // Align font.weightClass with isBold so SemiBold (600) does not falsely set head.macStyle BOLD.
  (font as any).weightClass = isBold ? 700 : 400;
  (font as any).italicAngle = safeItalicAngle;

  // Windows 11, macOS & Japanese OS/2 Compatibility Configuration
  if (!font.tables) {
    (font as any).tables = {};
  }
  if (!font.tables.os2) {
    font.tables.os2 = {} as any;
  }

  const rawWidth = project.metadata.usWidthClass;
  const safeWidthClass =
    typeof rawWidth === 'number' && Number.isFinite(rawWidth)
      ? Math.max(1, Math.min(9, Math.round(rawWidth)))
      : 5;

  font.tables.os2.version = 4;
  font.tables.os2.xAvgCharWidth = avgWidth;
  font.tables.os2.usWeightClass = safeWeightClass;
  font.tables.os2.usWidthClass = safeWidthClass; // Medium (normal)
  font.tables.os2.fsType = 0x0000; // Installable embedding (no DRM restrictions)
  font.tables.os2.sFamilyClass = 0;
  font.tables.os2.panose = [2, 0, 5, 3, 0, 0, 0, 0, 0, 0];

  // OpenType OS/2 ulUnicodeRange bit assignments (OpenType spec 1.9.1):
  // bit -> Unicode ranges that set it. Each bit is set only when a
  // glyph in one of its ranges is actually present; nothing is forced
  // on. Bit numbers confirmed against the spec: Hiragana 49, Katakana
  // 50, CJK Unified Ideographs (incl. Ext A / Ext B) 59, Halfwidth and
  // Fullwidth Forms 68.
  const UNICODE_RANGE_BITS: { bit: number; ranges: [number, number][] }[] = [
    { bit: 0, ranges: [[0x0000, 0x007f]] }, // Basic Latin
    { bit: 1, ranges: [[0x0080, 0x00ff]] }, // Latin-1 Supplement
    { bit: 2, ranges: [[0x0100, 0x017f]] }, // Latin Extended-A
    { bit: 3, ranges: [[0x0180, 0x024f]] }, // Latin Extended-B
    { bit: 4, ranges: [[0x0250, 0x02af], [0x1d00, 0x1d7f], [0x1d80, 0x1dbf]] }, // IPA Extensions
    { bit: 5, ranges: [[0x02b0, 0x02ff], [0xa700, 0xa71f]] }, // Spacing Modifier Letters
    { bit: 6, ranges: [[0x0300, 0x036f], [0x1dc0, 0x1dff]] }, // Combining Diacritical Marks
    { bit: 7, ranges: [[0x0370, 0x03ff]] }, // Greek and Coptic
    { bit: 8, ranges: [[0x2c80, 0x2cff]] }, // Coptic
    { bit: 9, ranges: [[0x0400, 0x04ff], [0x0500, 0x052f], [0x2de0, 0x2dff], [0xa640, 0xa69f]] }, // Cyrillic
    { bit: 10, ranges: [[0x0530, 0x058f]] }, // Armenian
    { bit: 11, ranges: [[0x0590, 0x05ff]] }, // Hebrew
    { bit: 12, ranges: [[0xa500, 0xa63f]] }, // Vai
    { bit: 13, ranges: [[0x0600, 0x06ff], [0x0750, 0x077f]] }, // Arabic
    { bit: 14, ranges: [[0x07c0, 0x07ff]] }, // NKo
    { bit: 15, ranges: [[0x0900, 0x097f]] }, // Devanagari
    { bit: 16, ranges: [[0x0980, 0x09ff]] }, // Bangla
    { bit: 17, ranges: [[0x0a00, 0x0a7f]] }, // Gurmukhi
    { bit: 18, ranges: [[0x0a80, 0x0aff]] }, // Gujarati
    { bit: 19, ranges: [[0x0b00, 0x0b7f]] }, // Odia
    { bit: 20, ranges: [[0x0b80, 0x0bff]] }, // Tamil
    { bit: 21, ranges: [[0x0c00, 0x0c7f]] }, // Telugu
    { bit: 22, ranges: [[0x0c80, 0x0cff]] }, // Kannada
    { bit: 23, ranges: [[0x0d00, 0x0d7f]] }, // Malayalam
    { bit: 24, ranges: [[0x0e00, 0x0e7f]] }, // Thai
    { bit: 25, ranges: [[0x0e80, 0x0eff]] }, // Lao
    { bit: 26, ranges: [[0x10a0, 0x10ff], [0x2d00, 0x2d2f]] }, // Georgian
    { bit: 27, ranges: [[0x1b00, 0x1b7f]] }, // Balinese
    { bit: 28, ranges: [[0x1100, 0x11ff]] }, // Hangul Jamo
    { bit: 29, ranges: [[0x1e00, 0x1eff], [0x2c60, 0x2c7f], [0xa720, 0xa7ff]] }, // Latin Extended Additional
    { bit: 30, ranges: [[0x1f00, 0x1fff]] }, // Greek Extended
    { bit: 31, ranges: [[0x2000, 0x206f], [0x2e00, 0x2e7f]] }, // General Punctuation
    { bit: 32, ranges: [[0x2070, 0x209f]] }, // Superscripts and Subscripts
    { bit: 33, ranges: [[0x20a0, 0x20cf]] }, // Currency Symbols
    { bit: 34, ranges: [[0x20d0, 0x20ff]] }, // Combining Diacritical Marks for Symbols
    { bit: 35, ranges: [[0x2100, 0x214f]] }, // Letterlike Symbols
    { bit: 36, ranges: [[0x2150, 0x218f]] }, // Number Forms
    { bit: 37, ranges: [[0x2190, 0x21ff], [0x27f0, 0x27ff], [0x2900, 0x297f], [0x2b00, 0x2bff]] }, // Arrows
    { bit: 38, ranges: [[0x2200, 0x22ff], [0x2a00, 0x2aff], [0x27c0, 0x27ef], [0x2980, 0x29ff]] }, // Mathematical Operators
    { bit: 39, ranges: [[0x2300, 0x23ff]] }, // Miscellaneous Technical
    { bit: 40, ranges: [[0x2400, 0x243f]] }, // Control Pictures
    { bit: 41, ranges: [[0x2440, 0x245f]] }, // Optical Character Recognition
    { bit: 42, ranges: [[0x2460, 0x24ff]] }, // Enclosed Alphanumerics
    { bit: 43, ranges: [[0x2500, 0x257f]] }, // Box Drawing
    { bit: 44, ranges: [[0x2580, 0x259f]] }, // Block Elements
    { bit: 45, ranges: [[0x25a0, 0x25ff]] }, // Geometric Shapes
    { bit: 46, ranges: [[0x2600, 0x26ff]] }, // Miscellaneous Symbols
    { bit: 47, ranges: [[0x2700, 0x27bf]] }, // Dingbats
    { bit: 48, ranges: [[0x3000, 0x303f]] }, // CJK Symbols and Punctuation
    { bit: 49, ranges: [[0x3040, 0x309f]] }, // Hiragana
    { bit: 50, ranges: [[0x30a0, 0x30ff], [0x31f0, 0x31ff]] }, // Katakana
    { bit: 51, ranges: [[0x3100, 0x312f], [0x31a0, 0x31bf]] }, // Bopomofo
    { bit: 52, ranges: [[0x3130, 0x318f]] }, // Hangul Compatibility Jamo
    { bit: 53, ranges: [[0xa840, 0xa87f]] }, // Phags-pa
    { bit: 54, ranges: [[0x3200, 0x32ff]] }, // Enclosed CJK Letters and Months
    { bit: 55, ranges: [[0x3300, 0x33ff]] }, // CJK Compatibility
    { bit: 56, ranges: [[0xac00, 0xd7af]] }, // Hangul Syllables
    { bit: 57, ranges: [[0x10000, 0x10ffff]] }, // Non-Plane 0
    { bit: 58, ranges: [[0x10900, 0x1091f]] }, // Phoenician
    { bit: 59, ranges: [[0x4e00, 0x9fff], [0x2e80, 0x2eff], [0x2f00, 0x2fdf], [0x2ff0, 0x2fff], [0x3400, 0x4dbf], [0x20000, 0x2a6df], [0x3190, 0x319f]] }, // CJK Unified Ideographs
    { bit: 60, ranges: [[0xe000, 0xf8ff]] }, // Private Use Area (plane 0)
    { bit: 61, ranges: [[0x31c0, 0x31ef], [0xf900, 0xfaff], [0x2f800, 0x2fa1f]] }, // CJK Strokes / Compatibility Ideographs
    { bit: 62, ranges: [[0xfb00, 0xfb4f]] }, // Alphabetic Presentation Forms
    { bit: 63, ranges: [[0xfb50, 0xfdff]] }, // Arabic Presentation Forms-A
    { bit: 64, ranges: [[0xfe20, 0xfe2f]] }, // Combining Half Marks
    { bit: 65, ranges: [[0xfe10, 0xfe1f], [0xfe30, 0xfe4f]] }, // Vertical Forms / CJK Compatibility Forms
    { bit: 66, ranges: [[0xfe50, 0xfe6f]] }, // Small Form Variants
    { bit: 67, ranges: [[0xfe70, 0xfeff]] }, // Arabic Presentation Forms-B
    { bit: 68, ranges: [[0xff00, 0xffef]] }, // Halfwidth and Fullwidth Forms
    { bit: 69, ranges: [[0xfff0, 0xffff]] }, // Specials
    { bit: 70, ranges: [[0x0f00, 0x0fff]] }, // Tibetan
    { bit: 71, ranges: [[0x0700, 0x074f]] }, // Syriac
    { bit: 72, ranges: [[0x0780, 0x07bf]] }, // Thaana
    { bit: 73, ranges: [[0x0d80, 0x0dff]] }, // Sinhala
    { bit: 74, ranges: [[0x1000, 0x109f]] }, // Myanmar
    { bit: 75, ranges: [[0x1200, 0x137f], [0x1380, 0x139f], [0x2d80, 0x2ddf]] }, // Ethiopic
    { bit: 76, ranges: [[0x13a0, 0x13ff]] }, // Cherokee
    { bit: 77, ranges: [[0x1400, 0x167f]] }, // Unified Canadian Aboriginal Syllabics
    { bit: 78, ranges: [[0x1680, 0x169f]] }, // Ogham
    { bit: 79, ranges: [[0x16a0, 0x16ff]] }, // Runic
    { bit: 80, ranges: [[0x1780, 0x17ff], [0x19e0, 0x19ff]] }, // Khmer
    { bit: 81, ranges: [[0x1800, 0x18af]] }, // Mongolian
    { bit: 82, ranges: [[0x2800, 0x28ff]] }, // Braille Patterns
    { bit: 83, ranges: [[0xa000, 0xa48f], [0xa490, 0xa4cf]] }, // Yi Syllables / Yi Radicals
    { bit: 84, ranges: [[0x1700, 0x171f], [0x1720, 0x173f], [0x1740, 0x175f], [0x1760, 0x177f]] }, // Tagalog / Hanunoo / Buhid / Tagbanwa
    { bit: 85, ranges: [[0x10300, 0x1032f]] }, // Old Italic
    { bit: 86, ranges: [[0x10330, 0x1034f]] }, // Gothic
    { bit: 87, ranges: [[0x10400, 0x1044f]] }, // Deseret
    { bit: 88, ranges: [[0x1d000, 0x1d0ff], [0x1d100, 0x1d1ff], [0x1d200, 0x1d24f]] }, // Musical Symbols
    { bit: 89, ranges: [[0x1d400, 0x1d7ff]] }, // Mathematical Alphanumeric Symbols
    { bit: 90, ranges: [[0xf0000, 0xffffd], [0x100000, 0x10fffd]] }, // Private Use (planes 15-16)
    { bit: 91, ranges: [[0xfe00, 0xfe0f], [0xe0100, 0xe01ef]] }, // Variation Selectors
    { bit: 92, ranges: [[0xe0000, 0xe007f]] }, // Tags
    { bit: 93, ranges: [[0x1900, 0x194f]] }, // Limbu
    { bit: 94, ranges: [[0x1950, 0x197f]] }, // Tai Le
    { bit: 95, ranges: [[0x1980, 0x19df]] }, // New Tai Lue
    { bit: 96, ranges: [[0x1a00, 0x1a1f]] }, // Buginese
    { bit: 97, ranges: [[0x2c00, 0x2c5f]] }, // Glagolitic
    { bit: 98, ranges: [[0x2d30, 0x2d7f]] }, // Tifinagh
    { bit: 99, ranges: [[0x4dc0, 0x4dff]] }, // Yijing Hexagram Symbols
    { bit: 100, ranges: [[0xa800, 0xa82f]] }, // Syloti Nagri
    { bit: 101, ranges: [[0x10000, 0x1007f], [0x10080, 0x100ff], [0x10100, 0x1013f]] }, // Linear B
    { bit: 102, ranges: [[0x10140, 0x1018f]] }, // Ancient Greek Numbers
    { bit: 103, ranges: [[0x10380, 0x1039f]] }, // Ugaritic
    { bit: 104, ranges: [[0x103a0, 0x103df]] }, // Old Persian
    { bit: 105, ranges: [[0x10450, 0x1047f]] }, // Shavian
    { bit: 106, ranges: [[0x10480, 0x104af]] }, // Osmanya
    { bit: 107, ranges: [[0x10800, 0x1083f]] }, // Cypriot Syllabary
    { bit: 108, ranges: [[0x10a00, 0x10a5f]] }, // Kharoshthi
    { bit: 109, ranges: [[0x1d300, 0x1d35f]] }, // Tai Xuan Jing Symbols
    { bit: 110, ranges: [[0x12000, 0x123ff], [0x12400, 0x1247f]] }, // Cuneiform
    { bit: 111, ranges: [[0x1d360, 0x1d37f]] }, // Counting Rod Numerals
    { bit: 112, ranges: [[0x1b80, 0x1bbf]] }, // Sundanese
    { bit: 113, ranges: [[0x1c00, 0x1c4f]] }, // Lepcha
    { bit: 114, ranges: [[0x1c50, 0x1c7f]] }, // Ol Chiki
    { bit: 115, ranges: [[0xa880, 0xa8df]] }, // Saurashtra
    { bit: 116, ranges: [[0xa900, 0xa92f]] }, // Kayah Li
    { bit: 117, ranges: [[0xa930, 0xa95f]] }, // Rejang
    { bit: 118, ranges: [[0xaa00, 0xaa5f]] }, // Cham
    { bit: 119, ranges: [[0x10190, 0x101cf]] }, // Ancient Symbols
    { bit: 120, ranges: [[0x101d0, 0x101ff]] }, // Phaistos Disc
    { bit: 121, ranges: [[0x102a0, 0x102df], [0x10280, 0x1029f], [0x10920, 0x1093f]] }, // Carian / Lycian / Lydian
    { bit: 122, ranges: [[0x1f030, 0x1f09f], [0x1f000, 0x1f02f]] }, // Domino / Mahjong Tiles
  ];

  // Calculate accurate OpenType OS/2 ulUnicodeRange flags from glyphs in project
  const unicodeRangeBits = new Set<number>();
  for (const glyph of glyphsList) {
    const u = typeof glyph.unicode === 'number' ? glyph.unicode : 0;
    if (u <= 0) continue; // .notdef (unicode 0) is not a real character
    for (const { bit, ranges } of UNICODE_RANGE_BITS) {
      if (unicodeRangeBits.has(bit)) continue;
      for (const [start, end] of ranges) {
        if (u >= start && u <= end) {
          unicodeRangeBits.add(bit);
          break;
        }
      }
    }
  }
  for (const mapping of ivsCmapMappings) {
    for (const u of [mapping.selectorCode, mapping.baseUnicode]) {
      for (const { bit, ranges } of UNICODE_RANGE_BITS) {
        if (unicodeRangeBits.has(bit)) continue;
        for (const [start, end] of ranges) {
          if (u >= start && u <= end) {
            unicodeRangeBits.add(bit);
            break;
          }
        }
      }
    }
  }
  let uRange1 = 0;
  let uRange2 = 0;
  let uRange3 = 0;
  let uRange4 = 0;
  for (const bit of unicodeRangeBits) {
    if (bit < 32) uRange1 |= 1 << bit;
    else if (bit < 64) uRange2 |= 1 << (bit - 32);
    else if (bit < 96) uRange3 |= 1 << (bit - 64);
    else uRange4 |= 1 << (bit - 96);
  }
  // Bitwise OR keeps the sign bit as a negative number (e.g. bit 31);
  // normalize to unsigned 32-bit values for the ULONG fields.
  uRange1 >>>= 0;
  uRange2 >>>= 0;
  uRange3 >>>= 0;
  uRange4 >>>= 0;

  // OS/2 Table: Code Page Ranges (OpenType spec). Each bit is set only
  // when glyphs encodable in that code page are present. In particular
  // Shift-JIS (932, bit 17) is set only for Japanese glyphs (kana,
  // kanji, vertical forms, halfwidth/fullwidth forms), never
  // unconditionally.
  const hasUnicodeBit = (...bits: number[]): boolean => bits.some((b) => unicodeRangeBits.has(b));
  let ulCodePageRange1 = 0;
  if (hasUnicodeBit(0)) ulCodePageRange1 |= 1 << 0; // 1252 Latin 1
  if (hasUnicodeBit(2, 3)) ulCodePageRange1 |= 1 << 1; // 1250 Latin 2
  if (hasUnicodeBit(9)) ulCodePageRange1 |= 1 << 2; // 1251 Cyrillic
  if (hasUnicodeBit(7)) ulCodePageRange1 |= 1 << 3; // 1253 Greek
  if (hasUnicodeBit(11)) ulCodePageRange1 |= 1 << 5; // 1255 Hebrew
  if (hasUnicodeBit(13)) ulCodePageRange1 |= 1 << 6; // 1256 Arabic
  if (hasUnicodeBit(24)) ulCodePageRange1 |= 1 << 16; // 874 Thai
  // Bit 48 (CJK Symbols and Punctuation) is deliberately not enough on
  // its own: the synthetic fullwidth space (U+3000) always sets it, so
  // it would claim Shift-JIS for every font. Kana, kanji, vertical
  // forms and halfwidth/fullwidth forms are the Japanese signal.
  if (hasUnicodeBit(49, 50, 59, 61, 65, 68)) ulCodePageRange1 |= 1 << 17; // 932 JIS/Japan
  if (hasUnicodeBit(59, 61)) ulCodePageRange1 |= 1 << 18; // 936 Chinese Simplified
  if (hasUnicodeBit(28, 52, 56)) ulCodePageRange1 |= 1 << 19; // 949 Korean Wansung
  if (hasUnicodeBit(59, 61)) ulCodePageRange1 |= 1 << 20; // 950 Chinese Traditional
  const ulCodePageRange2 = 0; // No OEM code pages are claimed.
  font.tables.os2.ulCodePageRange1 = ulCodePageRange1;
  font.tables.os2.ulCodePageRange2 = ulCodePageRange2;

  // OS/2 Table: Unicode Ranges
  font.tables.os2.ulUnicodeRange1 = uRange1;
  font.tables.os2.ulUnicodeRange2 = uRange2;
  font.tables.os2.ulUnicodeRange3 = uRange3;
  font.tables.os2.ulUnicodeRange4 = uRange4;
  const safeVendorId = (project.metadata.vendorId || 'OTED')
    .replace(/[^\x20-\x7e]/g, ' ')
    .padEnd(4, ' ')
    .slice(0, 4);
  font.tables.os2.achVendID = safeVendorId;

  // OS/2 Table: Windows & Typographic Line Metrics
  const asc = safeAscender;
  const desc = safeDescender;
  const lineGap =
    typeof project.metadata.lineGap === 'number' &&
    Number.isFinite(project.metadata.lineGap) &&
    project.metadata.lineGap >= 0
      ? Math.round(project.metadata.lineGap)
      : 0;

  const rawWinAscent = project.metadata.winAscent;
  const rawWinDescent = project.metadata.winDescent;
  // Unset winAscent / winDescent fall back to the outlines actually
  // written (after scaling), not to fixed 1000-UPM numbers: the ascent
  // must cover the highest outline point and the descent the lowest,
  // or Windows clips the glyphs. An explicitly set value still wins.
  font.tables.os2.usWinAscent = Math.max(
    0,
    Math.min(
      0xffff,
      Math.round(
        typeof rawWinAscent === 'number' && Number.isFinite(rawWinAscent)
          ? rawWinAscent
          : Math.max(asc, outlineYMax ?? asc)
      )
    )
  );
  font.tables.os2.usWinDescent = Math.max(
    0,
    Math.min(
      0xffff,
      Math.round(
        typeof rawWinDescent === 'number' && Number.isFinite(rawWinDescent)
          ? rawWinDescent
          : Math.max(Math.abs(desc), outlineYMin !== null && outlineYMin < 0 ? -outlineYMin : 0)
      )
    )
  );
  font.tables.os2.sTypoAscender =
    typeof project.metadata.typoAscender === 'number' && Number.isFinite(project.metadata.typoAscender)
      ? Math.round(project.metadata.typoAscender)
      : asc;
  font.tables.os2.sTypoDescender =
    typeof project.metadata.typoDescender === 'number' && Number.isFinite(project.metadata.typoDescender)
      ? Math.round(project.metadata.typoDescender)
      : desc;
  font.tables.os2.sTypoLineGap =
    typeof project.metadata.typoLineGap === 'number' && Number.isFinite(project.metadata.typoLineGap)
      ? Math.round(project.metadata.typoLineGap)
      : lineGap;
  // Cap height (0.7 em) and x height (0.5 em) fall back to UPM-scaled
  // values, matching resolveCanvasMetrics, instead of fixed 700 / 500.
  // Only a positive value is written as-is, as on screen: 0 or a
  // negative cap/x height would otherwise be written into OS/2 while
  // the canvas shows the fallback.
  font.tables.os2.sCapHeight =
    typeof project.metadata.capHeight === 'number' &&
    Number.isFinite(project.metadata.capHeight) &&
    project.metadata.capHeight > 0
      ? Math.round(project.metadata.capHeight)
      : Math.round(upm * 0.7);
  font.tables.os2.sxHeight =
    typeof project.metadata.xHeight === 'number' &&
    Number.isFinite(project.metadata.xHeight) &&
    project.metadata.xHeight > 0
      ? Math.round(project.metadata.xHeight)
      : Math.round(upm * 0.5);
  // bit 7 (0x0080) = USE_TYPO_METRICS (essential for Windows DirectWrite/AviUtl2/GDI consistent line metrics)
  font.tables.os2.fsSelection =
    (isBold ? 0x0020 : 0) |
    (isItalic ? 0x0001 : 0) |
    (isRegularSelection ? 0x0040 : 0) |
    0x0080;
  font.tables.os2.usFirstCharIndex = minUnicode < 0xffff ? minUnicode : 32;
  font.tables.os2.usLastCharIndex = Math.min(0xffff, maxUnicode > 0 ? maxUnicode : 32);

  // Ensure hhea table metrics match
  if (!font.tables.hhea) {
    font.tables.hhea = {} as any;
  }
  font.tables.hhea.ascender = asc;
  font.tables.hhea.descender = desc;
  font.tables.hhea.lineGap = lineGap;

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

  // Deterministic uniqueID: a content hash (version, UPM, glyph count,
  // advances, outlines, kerning) instead of Date.now(), so the same
  // project content always produces the same value and repeated exports
  // are byte-identical in the name table. Every setting that changes
  // the written font is part of the hash: the palt/vpal lists (GPOS),
  // the OS/2 / hhea / vhea metrics, the weight and width classes, the
  // vertical advance and origin, and the GSUB substitution and ligature
  // rules. Without them, two exports differing only in one of those
  // settings would share a uniqueID.
  const versionMatch = /(\d+(?:\.\d+)?)/.exec(project.metadata.version || '');
  const uniqueIdVersion = versionMatch ? versionMatch[1] : '1.000';
  const os2ForHash = font.tables.os2 as unknown as Record<string, unknown>;
  const hheaForHash = font.tables.hhea as unknown as Record<string, unknown>;
  const contentHash = fnv1aHex(
    [
      project.metadata.version || 'Version 1.000',
      postScriptName,
      String(upm),
      String(glyphsList.length),
      ...glyphsList.map((glyph) => {
        const commands = (glyph.path?.commands || [])
          .map((cmd) => {
            const c = cmd as { type: string; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number };
            return [c.type, c.x, c.y, c.x1, c.y1, c.x2, c.y2].join(',');
          })
          .join(';');
        return `${glyph.unicode ?? glyph.name}:${glyph.advanceWidth}:${commands}`;
      }),
      ...Object.entries(configuredKerning)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, value]) => `${key}=${value}`),
      ...[...(project.kerningGroups || [])]
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((g) => `kg:${g.id}:${g.side}:${[...g.glyphUnicodes].sort((a, b) => a - b).join(',')}`),
      ...[...(project.kerningClassPairs || [])]
        .filter((r) => r.enabled)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((r) => `kcp:${r.id}:${r.leftGroupId}:${r.rightGroupId}:${r.amount}`),
      // palt / vpal lists (GPOS SinglePos values).
      ...[...paltItems]
        .sort((a, b) => a.unicode - b.unicode)
        .map(
          (p) =>
            `palt:${p.unicode}:${p.proportionalAdvance}:${p.xPlacement}:${p.enabled ? 1 : 0}`
        ),
      ...[...vpalItems]
        .sort((a, b) => a.unicode - b.unicode)
        .map(
          (v) =>
            `vpal:${v.unicode}:${v.proportionalAdvance}:${v.yPlacement}:${v.enabled ? 1 : 0}`
        ),
      // OS/2, hhea and vertical metrics that the tables carry.
      [
        'metrics',
        String(os2ForHash.sTypoAscender),
        String(os2ForHash.sTypoDescender),
        String(os2ForHash.sTypoLineGap),
        String(os2ForHash.sCapHeight),
        String(os2ForHash.sxHeight),
        String(os2ForHash.usWinAscent),
        String(os2ForHash.usWinDescent),
        String(os2ForHash.usWeightClass),
        String(os2ForHash.usWidthClass),
        String(hheaForHash.ascender),
        String(hheaForHash.descender),
        String(hheaForHash.lineGap),
        String(defaultVertAdvance),
        String(vertOriginY),
      ].join(':'),
      // GSUB rules: enabled ligatures and vertical substitutions.
      ...[...(featureConfig?.ligatures || [])]
        .filter((ligature) => ligature.enabled && ligature.inputChars.length >= 2)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(
          (ligature) =>
            `liga:${ligature.type}:${ligature.inputChars.join('+')}:${ligature.substituteUnicode}`
        ),
      ...[...(featureConfig?.verticalWriting?.substitutions || [])]
        .filter((sub) => sub.enabled)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(
          (sub) =>
            `vert:${sub.sourceUnicode}:${sub.vertUnicode}:${sub.xOffset ?? 0}:${sub.yOffset ?? 0}:${sub.vertAdvanceHeight ?? 0}`
        ),
      ...[...(featureConfig?.contextualAlternates || [])]
        .filter((rule) => rule.enabled)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(
          (rule) =>
            `calt:${rule.targetChar}:${rule.trigger}:${(rule.contextChars || []).join(',')}:${rule.alternateUnicode}:${rule.alternateInternalGlyphId ?? ''}:${rule.secondAlternateUnicode ?? 0}:${rule.secondAlternateInternalGlyphId ?? ''}`
        ),
      ...[...(featureConfig?.stylisticSets || [])]
        .filter((rule) => rule.enabled)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(
          (rule) =>
            `ss:${rule.tag}:${rule.sourceUnicode}:${rule.substituteUnicode}:${rule.substituteInternalGlyphId ?? ''}`
        ),
      ...[...vertAdvanceOverrideByUnicode.entries()]
        .sort(([a], [b]) => a - b)
        .map(([u, v]) => `vadv:${u}:${v}`),
      ...[...vertTsbOverrideByUnicode.entries()]
        .sort(([a], [b]) => a - b)
        .map(([u, v]) => `vtsb:${u}:${v}`),
      ...[...vertOriginYOverrideByUnicode.entries()]
        .sort(([a], [b]) => a - b)
        .map(([u, v]) => `vorg:${u}:${v}`),
    ].join('|')
  );

  // Name table: bilingual support for Windows, Mac, and Unicode
  if (!font.names) {
    (font as any).names = {};
  }
  const allowedPlatforms = ['windows', 'macintosh', 'unicode'] as const;
  for (const key of Object.keys(font.names)) {
    if (!allowedPlatforms.includes(key as any)) {
      delete (font.names as any)[key];
    }
  }

  for (const plat of allowedPlatforms) {
    if (!(font.names as any)[plat]) {
      (font.names as any)[plat] = {};
    }
    const platNames = (font.names as any)[plat];
    platNames.fontFamily = { en: englishDisplayFamily, ...(rawFamily ? { ja: rawFamily } : {}) };
    platNames.fontSubfamily = { en: englishDisplayStyle, ...(rawStyle ? { ja: rawStyle } : {}) };
    platNames.fullName = {
      en: `${englishDisplayFamily} ${englishDisplayStyle}`,
      ...(rawFamily ? { ja: `${rawFamily} ${rawStyle}` } : {}),
    };
    platNames.postScriptName = { en: postScriptName };
    platNames.preferredFamily = { en: englishDisplayFamily, ...(rawFamily ? { ja: rawFamily } : {}) };
    platNames.preferredSubfamily = { en: englishDisplayStyle, ...(rawStyle ? { ja: rawStyle } : {}) };
    platNames.version = { en: project.metadata.version || 'Version 1.000' };
    platNames.uniqueID = { en: `${uniqueIdVersion};${postScriptName};${contentHash}` };

    if (project.metadata.copyright) {
      platNames.copyright = { en: project.metadata.copyright, ja: project.metadata.copyright };
    }
    if (project.metadata.license) {
      platNames.license = { en: project.metadata.license, ja: project.metadata.license };
    }
    if (project.metadata.licenseUrl) {
      platNames.licenseURL = { en: project.metadata.licenseUrl };
    }
    if (project.metadata.designer) {
      platNames.designer = { en: project.metadata.designer, ja: project.metadata.designer };
    }
    if (project.metadata.description) {
      platNames.description = { en: project.metadata.description, ja: project.metadata.description };
    }

    // Name ID 19 (Sample Text): Used by Windows 11 Font Settings & macOS Font Book preview
    const sampleJaChars = Object.values(project.glyphs)
      .map((g) => g.char)
      .filter((c) => c && c.trim() && /[ぁ-んァ-ヶー\u4e00-\u9faf]/.test(c))
      .slice(0, 12)
      .join('');
    const sampleJa = sampleJaChars.length >= 3 ? sampleJaChars : 'あいうえお かきくけこ';
    platNames.sampleText = {
      ja: sampleJa,
      en: 'The quick brown fox jumps over the lazy dog',
    };
  }

  // -------------------------------------------------------------
  // Kerning Pairs Processing (TrueType / OpenType kern table)
  // -------------------------------------------------------------
  // Hoisted: the binary kern table is injected after serialization (see
  // below), because opentype.js 2.0.0 never writes one.
  let validKerningPairs: KernPair[] = [];
  let explicitKerningPairs: KernPair[] = [];
  const hasExplicitKerning = Object.keys(configuredKerning).length > 0;
  const hasClassKerning =
    Array.isArray(project.kerningGroups) &&
    project.kerningGroups.length > 0 &&
    Array.isArray(project.kerningClassPairs) &&
    project.kerningClassPairs.some((r) => r.enabled && Number.isFinite(r.amount) && Math.round(r.amount) !== 0);

  if (hasExplicitKerning || hasClassKerning) {
    if (!font.kerningPairs) {
      font.kerningPairs = {};
    }

    const kerningPairByIndex = new Map<string, KernPair>();
    const explicitPairByIndex = new Map<string, KernPair>();

    // Class kerning first (lowest precedence), expanded for legacy kern & font.kerningPairs up to a safe cap
    if (hasClassKerning) {
      const groupById = new Map((project.kerningGroups || []).map((g) => [g.id, g]));
      const MAX_LEGACY_CLASS_PAIRS = 4000;
      let expandedCount = 0;
      let droppedLegacyClassPairs = 0;
      for (const rule of project.kerningClassPairs || []) {
        if (!rule.enabled || !Number.isFinite(rule.amount) || Math.round(rule.amount) === 0) continue;
        const leftGroup = groupById.get(rule.leftGroupId);
        const rightGroup = groupById.get(rule.rightGroupId);
        if (!leftGroup || !rightGroup || leftGroup.side !== 'left' || rightGroup.side !== 'right') continue;
        const roundedAmount = Math.round(rule.amount);
        for (const leftU of leftGroup.glyphUnicodes) {
          const leftChar = safeFromCodePoint(leftU);
          if (leftChar === null) continue;
          const leftIdx = (font as any).hasChar?.(leftChar) ? (font as any).charToGlyphIndex(leftChar) : -1;
          if (leftIdx <= 0) continue;
          for (const rightU of rightGroup.glyphUnicodes) {
            const rightChar = safeFromCodePoint(rightU);
            if (rightChar === null) continue;
            const rightIdx = (font as any).hasChar?.(rightChar) ? (font as any).charToGlyphIndex(rightChar) : -1;
            if (rightIdx <= 0) continue;
            const idxKey = `${leftIdx},${rightIdx}`;
            font.kerningPairs[idxKey] = roundedAmount;
            if (expandedCount < MAX_LEGACY_CLASS_PAIRS || kerningPairByIndex.has(idxKey)) {
              if (!kerningPairByIndex.has(idxKey)) expandedCount++;
              kerningPairByIndex.set(idxKey, {
                leftIndex: leftIdx,
                rightIndex: rightIdx,
                value: roundedAmount,
              });
            } else {
              droppedLegacyClassPairs++;
            }
          }
        }
      }
      if (droppedLegacyClassPairs > 0) {
        compileWarnings.push(
          `クラスカーニングの旧 kern テーブル展開が上限 ${MAX_LEGACY_CLASS_PAIRS} 件を超えたため、` +
            `${droppedLegacyClassPairs} 件を旧 kern テーブルから除外しました。` +
            `GPOS のクラスカーニング（PairPos Format 2）にはすべて含まれます。`
        );
      }
    }

    // Explicit pairs overwrite class pairs (standard OpenType precedence).
    // Explicit 0 values remove any legacy class expansion and are forwarded
    // to explicitPairByIndex so GPOS Format 1 overrides Format 2 with 0.
    for (const [pairKey, val] of Object.entries(configuredKerning)) {
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;

      const { left, right } = parseKerningPairKey(pairKey);
      if (left === null || right === null) {
        console.warn(`カーニング「${pairKey}」の文字指定が無効なため、書き出し時に除外されます。`);
        continue;
      }
      const leftChar = safeFromCodePoint(left);
      const rightChar = safeFromCodePoint(right);
      if (leftChar === null || rightChar === null) continue;

      const leftIdx =
        (font as any).hasChar?.(leftChar) ? (font as any).charToGlyphIndex(leftChar) : -1;
      const rightIdx =
        (font as any).hasChar?.(rightChar) ? (font as any).charToGlyphIndex(rightChar) : -1;

      if (leftIdx > 0 && rightIdx > 0) {
        const roundedVal = Math.round(val);
        const idxKey = `${leftIdx},${rightIdx}`;
        const pairObj: KernPair = {
          leftIndex: leftIdx,
          rightIndex: rightIdx,
          value: roundedVal,
        };
        if (roundedVal === 0) {
          delete font.kerningPairs[idxKey];
          kerningPairByIndex.delete(idxKey);
          if (hasClassKerning) {
            explicitPairByIndex.set(idxKey, pairObj);
          } else {
            explicitPairByIndex.delete(idxKey);
          }
        } else {
          font.kerningPairs[idxKey] = roundedVal;
          kerningPairByIndex.set(idxKey, pairObj);
          explicitPairByIndex.set(idxKey, pairObj);
        }
      } else if (Math.round(val) !== 0) {
        console.warn(`カーニング「${pairKey}」の対象グリフが存在しないため、書き出し時に除外されます。`);
      }
    }
    validKerningPairs = [...kerningPairByIndex.values()];
    explicitKerningPairs = [...explicitPairByIndex.values()];
  }

  // OpenType GSUB Layout Tables: consolidated vertical writing ('vert', 'vrt2') and ligature features
  const substitutionApi = (font as unknown as {
    substitution?: {
      add?: (
        feature: string,
        substitution: { sub: number[]; by: number },
        script: string
      ) => void;
      addSingle?: (feature: string, substitution: { sub: number; by: number }, script: string) => void;
      getLangSysTable?: (
        script?: string,
        language?: string,
        create?: boolean
      ) => { featureIndexes?: number[] } | undefined;
    };
  }).substitution;

  // Configured substitutions that would be lost if the GSUB API is unavailable.
  const hasConfiguredSubstitutions =
    vertSubstPairs.length > 0 ||
    vertVariantGlyphIndexBySubId.size > 0 ||
    (openTypeFeaturesEnabled &&
      ((featureConfig?.verticalWriting?.substitutions || []).some((sub) => sub.enabled) ||
        (featureConfig?.stylisticSets || []).some((rule) => rule.enabled) ||
        (featureConfig?.ligatures || []).some(
          (ligature) => ligature.enabled && ligature.inputChars.length >= 2
        )));
  if (!substitutionApi && hasConfiguredSubstitutions) {
    throw new Error(
      'OpenType GSUB テーブルの生成に失敗しました: substitution API が利用できません'
    );
  }

  const compiledCaltRules: CompiledCaltRule[] = [];

  if (substitutionApi) {
    try {
      const unicodeToGlyphIndex = new Map<number, number>();
      for (let i = 0; i < font.glyphs.length; i++) {
        const g = font.glyphs.get(i);
        if (typeof g.unicode === 'number' && g.unicode > 0) {
          unicodeToGlyphIndex.set(g.unicode, i);
        }
        if (Array.isArray(g.unicodes)) {
          for (const u of g.unicodes) {
            if (typeof u === 'number' && u > 0) {
              unicodeToGlyphIndex.set(u, i);
            }
          }
        }
      }

      const additionalScripts = ['hani', 'kana', 'latn'];

      // Gather consolidated single substitutions for 'vert' and 'vrt2' without duplicates
      const registeredVertKeys = new Set<string>();
      const vertPairsToRegister: { srcIndex: number; vertIndex: number; features: ('vert' | 'vrt2')[] }[] = [];

      for (const pair of vertSubstPairs) {
        const srcIndex = pair.srcIndex ?? unicodeToGlyphIndex.get(pair.srcUnicode);
        const vertIndex = pair.vertIndex ?? unicodeToGlyphIndex.get(pair.targetUnicode);
        if (
          typeof srcIndex === 'number' &&
          typeof vertIndex === 'number' &&
          srcIndex >= 0 &&
          vertIndex >= 0 &&
          srcIndex !== vertIndex
        ) {
          vertPairsToRegister.push({ srcIndex, vertIndex, features: ['vert', 'vrt2'] });
        }
      }

      if (verticalWritingEnabled) {
        for (const sub of featureConfig?.verticalWriting?.substitutions || []) {
          if (!sub.enabled) continue;
          const srcIndex = unicodeToGlyphIndex.get(sub.sourceUnicode);
          const vertIndex =
            (sub.vertInternalGlyphId ? internalGlyphIndexById.get(sub.vertInternalGlyphId) : undefined) ??
            vertVariantGlyphIndexBySubId.get(sub.id) ??
            unicodeToGlyphIndex.get(sub.vertUnicode);
          if (
            typeof srcIndex === 'number' &&
            typeof vertIndex === 'number' &&
            srcIndex >= 0 &&
            vertIndex >= 0 &&
            srcIndex !== vertIndex
          ) {
            vertPairsToRegister.push({
              srcIndex,
              vertIndex,
              features:
                vertVariantGlyphIndexBySubId.has(sub.id) || Boolean(sub.vertInternalGlyphId)
                  ? ['vert', 'vrt2']
                  : ['vert'],
            });
          }
        }
      }

      // Collect Stylistic Set / Kana alternate single substitutions
      const singleSubsByTag = new Map<string, Array<{ sub: number; by: number }>>();
      const pushSingleSub = (tag: string, sub: number, by: number) => {
        if (sub <= 0 || by <= 0 || sub === by) return;
        const list = singleSubsByTag.get(tag) ?? [];
        list.push({ sub, by });
        singleSubsByTag.set(tag, list);
      };

      for (const entry of vertPairsToRegister) {
        for (const feature of entry.features) {
          const dedupeKey = `${feature}:${entry.srcIndex}:${entry.vertIndex}`;
          if (registeredVertKeys.has(dedupeKey)) continue;
          registeredVertKeys.add(dedupeKey);
          pushSingleSub(feature, entry.srcIndex, entry.vertIndex);
        }
      }

      if (openTypeFeaturesEnabled) {
        for (const ssRule of featureConfig?.stylisticSets || []) {
          if (!ssRule.enabled) continue;
          const tag = (ssRule.tag || '').trim();
          if (!/^(ss(0[1-9]|1[0-9]|20)|hkna|vkna)$/.test(tag)) continue;
          const srcIndex = unicodeToGlyphIndex.get(ssRule.sourceUnicode);
          const byIndex =
            (ssRule.substituteInternalGlyphId
              ? internalGlyphIndexById.get(ssRule.substituteInternalGlyphId)
              : undefined) ?? unicodeToGlyphIndex.get(ssRule.substituteUnicode);
          if (typeof srcIndex === 'number' && typeof byIndex === 'number') {
            pushSingleSub(tag, srcIndex, byIndex);
          }
        }

        // Collect compiled calt rules for Lookup Type 6 injection below
        for (const caltRule of featureConfig?.contextualAlternates || []) {
          if (!caltRule.enabled) continue;
          const targetCp = caltRule.targetChar.codePointAt(0);
          if (targetCp === undefined) continue;
          const targetGlyphIndex = unicodeToGlyphIndex.get(targetCp);
          const alternateGlyphIndex =
            (caltRule.alternateInternalGlyphId
              ? internalGlyphIndexById.get(caltRule.alternateInternalGlyphId)
              : undefined) ?? unicodeToGlyphIndex.get(caltRule.alternateUnicode);
          if (
            typeof targetGlyphIndex !== 'number' ||
            typeof alternateGlyphIndex !== 'number' ||
            targetGlyphIndex <= 0 ||
            alternateGlyphIndex <= 0 ||
            targetGlyphIndex === alternateGlyphIndex
          ) {
            continue;
          }
          const secondAlternateGlyphIndex =
            (caltRule.secondAlternateInternalGlyphId
              ? internalGlyphIndexById.get(caltRule.secondAlternateInternalGlyphId)
              : undefined) ??
            (typeof caltRule.secondAlternateUnicode === 'number' && caltRule.secondAlternateUnicode > 0
              ? unicodeToGlyphIndex.get(caltRule.secondAlternateUnicode)
              : undefined);
          const contextGlyphIndices = (caltRule.contextChars || [])
            .map((ch) => ch.codePointAt(0))
            .map((cp) => (cp !== undefined ? unicodeToGlyphIndex.get(cp) : undefined))
            .filter((gid): gid is number => typeof gid === 'number' && gid > 0);

          compiledCaltRules.push({
            kind:
              caltRule.trigger === 'after_chars'
                ? 'after_glyphs'
                : caltRule.trigger === 'before_chars'
                  ? 'before_glyphs'
                  : 'consecutive_repeat',
            targetGlyphIndex,
            alternateGlyphIndex,
            ...(typeof secondAlternateGlyphIndex === 'number' && secondAlternateGlyphIndex > 0
              ? { secondAlternateGlyphIndex }
              : {}),
            ...(contextGlyphIndices.length > 0 ? { contextGlyphIndices } : {}),
          });
        }
      }

      const gsubFailures: string[] = [];
      const recordGsubFailure = (what: string, script: string, err: unknown): void => {
        gsubFailures.push(
          `${what} (${script}): ${err instanceof Error ? err.message : '不明なエラー'}`
        );
      };

      const enabledLigatures = openTypeFeaturesEnabled
        ? [...(featureConfig?.ligatures || [])]
            .filter((ligature) => ligature.enabled && ligature.inputChars.length >= 2)
            .sort((a, b) => {
              if (a.type !== b.type) return a.type < b.type ? -1 : 1;
              return b.inputChars.length - a.inputChars.length;
            })
        : [];
      const ligaturesByTag = new Map<string, typeof enabledLigatures>();
      for (const lig of enabledLigatures) {
        const list = ligaturesByTag.get(lig.type) ?? [];
        list.push(lig);
        ligaturesByTag.set(lig.type, list);
      }

      // Register ALL GSUB features in strict alphabetical order of feature tag!
      // opentype.js getFeatureTable asserts `feature >= last created feature`.
      const allGsubTags = Array.from(
        new Set([...ligaturesByTag.keys(), ...singleSubsByTag.keys()])
      ).sort();

      for (const tag of allGsubTags) {
        const ligList = ligaturesByTag.get(tag);
        if (ligList && typeof substitutionApi.add === 'function') {
          for (const ligature of ligList) {
            const sourceIndices = ligature.inputChars
              .map((char) => char.codePointAt(0))
              .map((unicode) => (unicode === undefined ? undefined : unicodeToGlyphIndex.get(unicode)));
            const targetIndex =
              (ligature.substituteInternalGlyphId
                ? internalGlyphIndexById.get(ligature.substituteInternalGlyphId)
                : undefined) ?? unicodeToGlyphIndex.get(ligature.substituteUnicode);
            if (sourceIndices.some((index) => index === undefined) || targetIndex === undefined) continue;
            try {
              substitutionApi.add(
                ligature.type,
                { sub: sourceIndices as number[], by: targetIndex },
                'DFLT'
              );
            } catch (err) {
              recordGsubFailure(`合字 ${ligature.type} (${ligature.inputChars.join('')})`, 'DFLT', err);
            }
          }
        }

        const singleList = singleSubsByTag.get(tag);
        if (singleList && typeof substitutionApi.addSingle === 'function') {
          const seenSingle = new Set<string>();
          for (const entry of singleList) {
            const k = `${entry.sub}:${entry.by}`;
            if (seenSingle.has(k)) continue;
            seenSingle.add(k);
            try {
              substitutionApi.addSingle(tag, { sub: entry.sub, by: entry.by }, 'DFLT');
            } catch (err) {
              recordGsubFailure(`置換 ${tag} (${entry.sub}→${entry.by})`, 'DFLT', err);
            }
          }
        }
      }

      // Share the DFLT FeatureRecords & Lookups across hani / kana / latn scripts
      const dfltLangSys = substitutionApi.getLangSysTable?.('DFLT', undefined, false);
      if (dfltLangSys && Array.isArray(dfltLangSys.featureIndexes) && dfltLangSys.featureIndexes.length > 0) {
        for (const script of additionalScripts) {
          const langSys = substitutionApi.getLangSysTable?.(script, undefined, true);
          if (langSys) {
            langSys.featureIndexes = [...dfltLangSys.featureIndexes];
          }
        }
      }

      if (gsubFailures.length > 0) {
        throw new Error(`GSUB 登録に失敗しました: ${gsubFailures.join(' / ')}`);
      }
    } catch (gsubErr) {
      // A missing GSUB table must not be treated as success: vertical
      // writing substitutions and ligatures would silently disappear.
      throw new Error(
        `OpenType GSUB テーブルの生成に失敗しました: ${gsubErr instanceof Error ? gsubErr.message : '不明なエラー'}`
      );
    }
  }

  reportProgress?.({ percent: 72, stage: 'OpenType バイナリを生成中...' });
  let buffer: ArrayBuffer;
  try {
    buffer = font.toArrayBuffer();
  } catch (serializeErr: unknown) {
    throw new Error(formatFontCompileError(serializeErr));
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
        `カーニングテーブルの生成に失敗しました: ${kernErr instanceof Error ? kernErr.message : '不明なエラー'}`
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
  const gposEntries: GposSinglePosEntry[] = [];
  if (paltEnabled && paltItems.length > 0) {
    for (const p of paltItems) {
      if (!p.enabled) continue;
      const glyphIndex = glyphIndexByUnicode.get(p.unicode);
      if (typeof glyphIndex !== 'number') continue;
      const glyph = font.glyphs.get(glyphIndex);
      const compiledAdvance =
        typeof glyph.advanceWidth === 'number' && Number.isFinite(glyph.advanceWidth)
          ? Math.round(glyph.advanceWidth)
          : p.originalAdvance;
      // The advance change is measured against the compiled glyph's own
      // advance width (hmtx), not the stored originalAdvance, so a
      // palt list saved from different metadata still lands correctly.
      const deltaAdvance = Math.round(p.proportionalAdvance) - compiledAdvance;
      if (deltaAdvance !== 0) {
        gposEntries.push({ glyphIndex, xAdvance: deltaAdvance });
      }
    }
  }
  // Kerning pairs are also written as a GPOS `kern` PairPos lookup (in
  // addition to the legacy kern table): once any GPOS table exists,
  // opentype.js reads kerning from GPOS only, so a palt-only GPOS would
  // otherwise make getKerningValue return 0 for every pair.
  const gposKernPairs: GposKernPair[] = explicitKerningPairs.map((pair) => ({
    leftGlyph: pair.leftIndex,
    rightGlyph: pair.rightIndex,
    value: pair.value,
  }));

  const gposClassKernRules: GposClassKernRule[] = [];
  if (hasClassKerning) {
    const groupById = new Map((project.kerningGroups || []).map((g) => [g.id, g]));
    for (const rule of project.kerningClassPairs || []) {
      if (!rule.enabled || !Number.isFinite(rule.amount) || Math.round(rule.amount) === 0) continue;
      const leftGroup = groupById.get(rule.leftGroupId);
      const rightGroup = groupById.get(rule.rightGroupId);
      if (!leftGroup || !rightGroup || leftGroup.side !== 'left' || rightGroup.side !== 'right') continue;
      const leftGlyphs = leftGroup.glyphUnicodes
        .map((u) => glyphIndexByUnicode.get(u))
        .filter((gid): gid is number => typeof gid === 'number' && gid > 0);
      const rightGlyphs = rightGroup.glyphUnicodes
        .map((u) => glyphIndexByUnicode.get(u))
        .filter((gid): gid is number => typeof gid === 'number' && gid > 0);
      if (leftGlyphs.length > 0 && rightGlyphs.length > 0) {
        gposClassKernRules.push({
          leftGlyphs,
          rightGlyphs,
          value: Math.round(rule.amount),
        });
      }
    }
  }

  const vpalEntries: GposVpalEntry[] = [];
  if (verticalWritingEnabled && vpalEnabled && vpalItems.length > 0) {
    const padding = Math.round(
      upm * (Math.max(0, Math.min(25, opticalSideBearingPercent)) / 100)
    );
    // The top side bearing below comes from the scaled outline, so
    // the optical padding must be scaled by the same factor: with
    // unscaled padding the vertical position would sit one (scale-1)
    // share of the padding away from the intended margin.
    const scaledPadding = Math.round(padding * exportScaleFactor);
    const processedVpalGlyphIndices = new Set<number>();
    const vpalBySourceUnicode = new Map<number, VpalGlyphMetric>();

    for (const v of vpalItems) {
      if (!v.enabled) continue;
      vpalBySourceUnicode.set(v.unicode, v);
      const glyphIndex = glyphIndexByUnicode.get(v.unicode);
      if (typeof glyphIndex !== 'number') continue;
      processedVpalGlyphIndices.add(glyphIndex);
      const baseVertAdv =
        vertAdvanceOverrideByGlyphIndex.get(glyphIndex) ??
        vertAdvanceOverrideByUnicode.get(v.unicode) ??
        defaultVertAdvance;
      const targetAdv = Math.max(100, Math.min(baseVertAdv, Math.round(v.proportionalAdvance)));
      const yAdvance = targetAdv - baseVertAdv;
      let yPlacement = 0;
      const glyph = font.glyphs.get(glyphIndex);
      if (glyph.path && glyph.path.commands && glyph.path.commands.length > 0) {
        try {
          const bbox = glyph.getBoundingBox();
          if (Number.isFinite(bbox.y2)) {
            const topSideBearing = vertOriginY - Math.round(bbox.y2);
            yPlacement = Math.round(topSideBearing - scaledPadding);
          }
        } catch {
          // Keep yPlacement 0 if bbox fails
        }
      }
      if (yAdvance !== 0 || yPlacement !== 0) {
        vpalEntries.push({ glyphIndex, yPlacement, yAdvance });
      }
    }

    const pushDerivedVerticalVpal = (
      targetIdx: number,
      sourceMetric: VpalGlyphMetric,
      preserveSourceAdvance: boolean
    ) => {
      if (processedVpalGlyphIndices.has(targetIdx)) return;
      processedVpalGlyphIndices.add(targetIdx);
      const targetUnicode = glyphUnicodeByIndex.get(targetIdx);
      const baseVertAdv =
        vertAdvanceOverrideByGlyphIndex.get(targetIdx) ??
        (targetUnicode !== undefined ? vertAdvanceOverrideByUnicode.get(targetUnicode) : undefined) ??
        defaultVertAdvance;
      const glyph = font.glyphs.get(targetIdx);
      let bbox: { y1: number; y2: number } | null = null;
      if (glyph.path && glyph.path.commands && glyph.path.commands.length > 0) {
        try {
          const b = glyph.getBoundingBox();
          if (Number.isFinite(b.y1) && Number.isFinite(b.y2)) {
            bbox = { y1: b.y1, y2: b.y2 };
          }
        } catch {
          bbox = null;
        }
      }
      const targetAdv = preserveSourceAdvance || !bbox
        ? Math.max(100, Math.min(baseVertAdv, Math.round(sourceMetric.proportionalAdvance)))
        : Math.max(
            100,
            Math.min(baseVertAdv, Math.round(Math.max(0, bbox.y2 - bbox.y1) + scaledPadding * 2))
          );
      const yAdvance = targetAdv - baseVertAdv;
      const yPlacement = bbox ? Math.round(vertOriginY - Math.round(bbox.y2) - scaledPadding) : 0;
      if (yAdvance !== 0 || yPlacement !== 0) {
        vpalEntries.push({ glyphIndex: targetIdx, yPlacement, yAdvance });
      }
    };

    for (const sub of featureConfig?.verticalWriting?.substitutions || []) {
      if (!sub.enabled) continue;
      const sourceMetric = vpalBySourceUnicode.get(sub.sourceUnicode);
      if (!sourceMetric) continue;
      const variantIdx = vertVariantGlyphIndexBySubId.get(sub.id);
      if (typeof variantIdx === 'number') {
        pushDerivedVerticalVpal(variantIdx, sourceMetric, true);
      }
      if (sub.sourceUnicode !== sub.vertUnicode) {
        const targetIdx = glyphIndexByUnicode.get(sub.vertUnicode);
        if (typeof targetIdx === 'number') {
          pushDerivedVerticalVpal(targetIdx, sourceMetric, false);
        }
      }
    }

    for (const pair of vertSubstPairs) {
      const sourceMetric = vpalBySourceUnicode.get(pair.srcUnicode);
      if (!sourceMetric) continue;
      const targetIdx = pair.vertIndex ?? glyphIndexByUnicode.get(pair.targetUnicode);
      if (typeof targetIdx === 'number') {
        pushDerivedVerticalVpal(targetIdx, sourceMetric, pair.action === 'shiftTopRight');
      }
    }
  }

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
  const gposMarkPairs: GposMarkAttachmentPair[] = [];
  const gposMkmkPairs: GposMarkAttachmentPair[] = [];
  if (openTypeFeaturesEnabled && transformedAnchorsByUnicode.size > 0) {
    const baseAnchorsByClass = new Map<
      string,
      Array<{ glyphIndex: number; x: number; y: number }>
    >();
    const mark2AnchorsByClass = new Map<
      string,
      Array<{ glyphIndex: number; x: number; y: number }>
    >();
    const mark1AnchorsByClass = new Map<
      string,
      Array<{ glyphIndex: number; x: number; y: number }>
    >();

    for (const [unicode, anchors] of transformedAnchorsByUnicode.entries()) {
      const gid = glyphIndexByUnicode.get(unicode);
      if (typeof gid !== 'number' || gid <= 0) continue;
      const hasMarkRole = anchors.some((a) => a.role !== 'base');
      for (const a of anchors) {
        if (a.role === 'base') {
          if (hasMarkRole) {
            // A mark glyph that also exposes a 'base' attachment anchor acts as Mark2 in mkmk
            const list = mark2AnchorsByClass.get(a.name) ?? [];
            list.push({ glyphIndex: gid, x: a.x, y: a.y });
            mark2AnchorsByClass.set(a.name, list);
          } else {
            const list = baseAnchorsByClass.get(a.name) ?? [];
            list.push({ glyphIndex: gid, x: a.x, y: a.y });
            baseAnchorsByClass.set(a.name, list);
          }
        } else {
          const list = mark1AnchorsByClass.get(a.name) ?? [];
          list.push({ glyphIndex: gid, x: a.x, y: a.y });
          mark1AnchorsByClass.set(a.name, list);
        }
      }
    }

    for (const [cls, marks] of mark1AnchorsByClass.entries()) {
      const bases = baseAnchorsByClass.get(cls);
      if (bases && bases.length > 0) {
        for (const b of bases) {
          for (const m of marks) {
            gposMarkPairs.push({
              baseOrPrevMarkGlyph: b.glyphIndex,
              markGlyph: m.glyphIndex,
              baseAnchor: { x: b.x, y: b.y },
              markAnchor: { x: m.x, y: m.y },
              anchorClass: cls,
            });
          }
        }
      }
      const mark2s = mark2AnchorsByClass.get(cls);
      if (mark2s && mark2s.length > 0) {
        for (const m2 of mark2s) {
          for (const m1 of marks) {
            if (m2.glyphIndex === m1.glyphIndex) continue;
            gposMkmkPairs.push({
              baseOrPrevMarkGlyph: m2.glyphIndex,
              markGlyph: m1.glyphIndex,
              baseAnchor: { x: m2.x, y: m2.y },
              markAnchor: { x: m1.x, y: m1.y },
              anchorClass: cls,
            });
          }
        }
      }
    }
  }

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

  const customSinglePosList = Array.from(customGposSingleByTag.entries()).map(([tag, entries]) => ({
    tag,
    entries,
  }));
  const customPairPosList = Array.from(customGposPairByTag.entries()).map(([tag, pairs]) => ({
    tag,
    pairs,
  }));

  if (
    gposEntries.length > 0 ||
    gposKernPairs.length > 0 ||
    gposClassKernRules.length > 0 ||
    vpalEntries.length > 0 ||
    gposMarkPairs.length > 0 ||
    gposMkmkPairs.length > 0 ||
    customSinglePosList.length > 0 ||
    customPairPosList.length > 0
  ) {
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
      }
    );
    if (gposBytes !== null) {
      extraTables.push({ tag: 'GPOS', data: gposBytes });
    }
  }

  if (verticalWritingEnabled) {
    const numGlyphs = font.glyphs.length;
    const vmtxEntries: VmtxEntry[] = [];
    const vorgEntries: VorgEntry[] = [];
    let advanceHeightMax = 0;
    let minTopSideBearing = Number.POSITIVE_INFINITY;
    let minBottomSideBearing = Number.POSITIVE_INFINITY;
    let xMaxExtent = 0;
    for (let i = 0; i < numGlyphs; i++) {
      const glyph = font.glyphs.get(i);
      const glyphUnicode = typeof glyph.unicode === 'number' ? glyph.unicode : undefined;
      const advanceHeight =
        vertAdvanceOverrideByGlyphIndex.get(i) ??
        (glyphUnicode !== undefined ? vertAdvanceOverrideByUnicode.get(glyphUnicode) : undefined) ??
        defaultVertAdvance;
      const glyphVertOriginY =
        vertOriginYOverrideByGlyphIndex.get(i) ??
        (glyphUnicode !== undefined ? vertOriginYOverrideByUnicode.get(glyphUnicode) : undefined) ??
        vertOriginY;
      if (glyphVertOriginY !== vertOriginY) {
        vorgEntries.push({ glyphIndex: i, vertOriginY: glyphVertOriginY });
      }
      const tsbOverride =
        vertTsbOverrideByGlyphIndex.get(i) ??
        (glyphUnicode !== undefined ? vertTsbOverrideByUnicode.get(glyphUnicode) : undefined);
      let topSideBearing = tsbOverride !== undefined ? tsbOverride : 0;
      let glyphHeight = 0;
      let glyphWidth = 0;
      if (glyph.path && glyph.path.commands && glyph.path.commands.length > 0) {
        try {
          const bbox = glyph.getBoundingBox();
          if (
            Number.isFinite(bbox.y1) &&
            Number.isFinite(bbox.y2) &&
            Number.isFinite(bbox.x1) &&
            Number.isFinite(bbox.x2)
          ) {
            // Font Y grows upward from the baseline; the vertical origin
            // sits glyphVertOriginY above the baseline, so the top side
            // bearing is the origin minus the outline's top unless explicitly overridden.
            if (tsbOverride === undefined) {
              topSideBearing = glyphVertOriginY - Math.round(bbox.y2);
            }
            glyphHeight = Math.round(bbox.y2 - bbox.y1);
            glyphWidth = Math.round(bbox.x2 - bbox.x1);
          }
        } catch {
          // A glyph whose bounding box cannot be read keeps tsbOverride or 0.
        }
      }
      vmtxEntries.push({ glyphIndex: i, advanceHeight, topSideBearing });
      if (advanceHeight > advanceHeightMax) advanceHeightMax = advanceHeight;
      if (topSideBearing < minTopSideBearing) minTopSideBearing = topSideBearing;
      const bottomSideBearing = advanceHeight - topSideBearing - glyphHeight;
      if (bottomSideBearing < minBottomSideBearing) minBottomSideBearing = bottomSideBearing;
      if (glyphWidth > xMaxExtent) xMaxExtent = glyphWidth;
    }
    extraTables.push({
      tag: 'vmtx',
      data: buildVmtxTableBytes(vmtxEntries, numGlyphs, defaultVertAdvance),
    });
    const vertHalfEm = Math.round(upm / 2);
    extraTables.push({
      tag: 'vhea',
      data: buildVheaTableBytes({
        ascender: vertHalfEm,
        descender: -vertHalfEm,
        lineGap,
        advanceHeightMax,
        minTopSideBearing:
          minTopSideBearing === Number.POSITIVE_INFINITY ? 0 : minTopSideBearing,
        minBottomSideBearing:
          minBottomSideBearing === Number.POSITIVE_INFINITY ? 0 : minBottomSideBearing,
        xMaxExtent,
        numberOfVMetrics: numGlyphs,
      }),
    });
    extraTables.push({
      tag: 'VORG',
      data: buildVorgTableBytes(vertOriginY, vorgEntries),
    });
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
    let currentGsub = extractSfntTableBytes(buffer, 'GSUB');
    let gsubModified = false;

    if (compiledCaltRules.length > 0) {
      const patchedGsub = injectCaltLookupIntoGsub(currentGsub, compiledCaltRules);
      if (patchedGsub) {
        currentGsub = patchedGsub;
        gsubModified = true;
      }
    }

    if (parsedFea && (parsedFea.singleSubs.length > 0 || parsedFea.ligatureSubs.length > 0)) {
      const byTag = new Map<string, CustomGsubFeatureSpec>();
      const getOrCreate = (tag: string): CustomGsubFeatureSpec => {
        const cleanTag = tag.padEnd(4, ' ').slice(0, 4);
        let item = byTag.get(cleanTag);
        if (!item) {
          item = { tag: cleanTag, singleSubs: [], ligatures: [] };
          byTag.set(cleanTag, item);
        }
        return item;
      };
      // Avoid duplicating vertical writing rules already registered by GUI vert config
      const vertAlreadyHas = new Set<string>(
        vertSubstPairs.map((p) => {
          const s = p.srcIndex ?? glyphIndexByUnicode.get(p.srcUnicode) ?? -1;
          const t = p.vertIndex ?? glyphIndexByUnicode.get(p.targetUnicode) ?? -1;
          return `${s}:${t}`;
        })
      );
      for (const ss of parsedFea.singleSubs) {
        const subIdx = resolveFeaGlyphIndex(ss.sub);
        const byIdx = resolveFeaGlyphIndex(ss.by);
        if (typeof subIdx !== 'number' || typeof byIdx !== 'number' || subIdx <= 0 || byIdx <= 0) continue;
        if (ss.featureTag === 'vert' && vertAlreadyHas.has(`${subIdx}:${byIdx}`)) continue;
        getOrCreate(ss.featureTag).singleSubs.push({ sub: subIdx, by: byIdx });
      }
      for (const lig of parsedFea.ligatureSubs) {
        const inputIdxs = lig.inputs.map(resolveFeaGlyphIndex);
        const byIdx = resolveFeaGlyphIndex(lig.by);
        if (inputIdxs.some((g) => typeof g !== 'number' || g <= 0) || typeof byIdx !== 'number' || byIdx <= 0) {
          continue;
        }
        getOrCreate(lig.featureTag).ligatures.push({
          inputs: inputIdxs as number[],
          by: byIdx,
        });
      }
      const specs = Array.from(byTag.values()).filter(
        (s) => s.singleSubs.length > 0 || s.ligatures.length > 0
      );
      if (specs.length > 0) {
        const patchedCustom = injectCustomGsubFeatures(currentGsub, specs);
        if (patchedCustom) {
          currentGsub = patchedCustom;
          gsubModified = true;
        }
      }
    }

    if (gsubModified && currentGsub) {
      extraTables.push({ tag: 'GSUB', data: currentGsub });
    }
  }

  if (extraTables.length > 0) {
    try {
      buffer = injectSfntTables(buffer, extraTables);
    } catch (tableErr) {
      // A missing GPOS / vmtx / vhea table must not be treated as
      // success: the in-memory metrics do not reach the file.
      throw new Error(
        `GPOS / 垂直メトリクス・cmap テーブルの生成に失敗しました: ${tableErr instanceof Error ? tableErr.message : '不明なエラー'}`
      );
    }
  }

  const targetFormat: 'otf' | 'ttf' = options?.format === 'ttf' ? 'ttf' : 'otf';
  const resolvedHinting = resolveHintSettingsForProject(project);

  if (targetFormat === 'otf' && resolvedHinting.psAutoHint) {
    reportProgress?.({ percent: 84, stage: 'PostScript (CFF) ヒンティングを埋め込み中...' });
    try {
      const glyphStems = glyphsList.map((g) => extractOpenTypePathStemBands(g.path, upm));
      buffer = injectCffHintingIntoOtfBuffer(buffer, {
        blueValues: resolvedHinting.blueValues,
        otherBlues: resolvedHinting.otherBlues,
        blueScale: resolvedHinting.blueScale,
        blueShift: resolvedHinting.blueShift,
        blueFuzz: resolvedHinting.blueFuzz,
        stdHW: resolvedHinting.stdHW,
        stdVW: resolvedHinting.stdVW,
        stemSnapH: resolvedHinting.stemSnapH,
        stemSnapV: resolvedHinting.stemSnapV,
        glyphStems,
      });
    } catch (hintErr: unknown) {
      compileWarnings.push(
        `PS (CFF) ヒンティングの埋め込みをスキップしました: ${hintErr instanceof Error ? hintErr.message : '不明なエラー'}`
      );
    }
  }

  if (targetFormat === 'ttf') {
    reportProgress?.({ percent: 84, stage: 'TrueType (TTF) 輪郭へ変換中...' });
    try {
      const safeQuadraticTolerance =
        typeof options?.ttfTolerance === 'number' && Number.isFinite(options.ttfTolerance)
          ? Math.max(0.05, Math.min(5.0, options.ttfTolerance))
          : undefined;
      const ttfResult = convertOtfBufferToTtf(buffer, glyphsList, {
        ...(safeQuadraticTolerance !== undefined ? { quadraticTolerance: safeQuadraticTolerance } : {}),
        hinting: resolvedHinting.ttHint
          ? {
              enabled: true,
              gaspTable: resolvedHinting.gaspTable,
              cvtEntries: resolvedHinting.cvtStems,
              dropoutMode: resolvedHinting.ttDropoutMode,
              includeGlyphInstructions: resolvedHinting.ttGridSnapInstructions,
            }
          : undefined,
      });
      buffer = ttfResult.buffer;
      if (ttfResult.warnings.length > 0) {
        compileWarnings.push(...ttfResult.warnings);
      }
    } catch (ttfErr: unknown) {
      throw new Error(formatFontCompileError(ttfErr));
    }
  }

  // Self-Validation: Verify the compiled binary (OTF/CFF or TTF/glyf)
  // can be parsed cleanly by the OpenType parser.
  reportProgress?.({ percent: 94, stage: 'フォントバイナリを検証中...' });
  try {
    opentype.parse(buffer);
  } catch (parseErr: unknown) {
    console.error('OpenType sanity parse failed after compilation:', parseErr);
    const detail = parseErr instanceof Error && parseErr.message ? parseErr.message : '破損したOpenTypeデータです';
    throw new Error(`生成されたフォントバイナリの検証に失敗しました: ${detail}`);
  }

  let blobUrl = '';
  if (!options?.skipBlobUrl) {
    const mimeType = targetFormat === 'ttf' ? 'font/ttf' : 'font/otf';
    const blob = new Blob([buffer], { type: mimeType });
    blobUrl = URL.createObjectURL(blob);
  }

  reportProgress?.({ percent: 100, stage: '完了' });
  return { font, buffer, blobUrl, warnings: compileWarnings };
}
