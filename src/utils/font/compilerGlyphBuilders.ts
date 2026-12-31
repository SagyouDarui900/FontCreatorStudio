import * as opentype from 'opentype.js';
import type {
  FontProject,
  GlyphAnchorRole,
  PathContour,
} from '../../types';
import {
  transformContours,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
  unionContours,
} from '../path';
import { pixelGridToContours, normalizePixelGrid } from '../pixelFontUtils';
import { isAsymmetricOrPunctuationGlyph } from './constants';
import { parseKerningPairKey } from './validation';
import { contoursToOpenTypePath } from './paths';
import { computeGlyphSafeScale } from './metrics';
import { transformGlyphAnchorToFontSpace } from './feaParser';
import {
  type CompileFontOptions,
  getOpenTypePathXBounds,
  getOpenTypePathYBounds,
  safeFromCodePoint,
  sanitizeNonFiniteContourHandles,
  sanitizePostScriptGlyphName,
  uniqueGlyphName,
} from './compilerHelpers';
export {
  type VerticalDerivSpec,
  type VertSubstPairEntry,
  VERTICAL_DERIVATIONS,
  type CompileVerticalDerivedGlyphsParams,
  compileVerticalDerivedGlyphs,
} from './compilerVerticalGlyphs';
export {
  type CompileIvsAndInternalParams,
  compileIvsAndInternalGlyphs,
} from './compilerIvsGlyphs';

export interface CompiledGlyphProgressInfo {
  percent: number;
  stage: string;
}

export function buildNotdefGlyph(upm: number): opentype.Glyph {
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

  return new opentype.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: Math.round(upm * 0.6),
    path: notdefPath,
  });
}

export function mergeCustomKerningIntoMap(
  configuredKerning: Record<string, number>,
  customKerningPairs: NonNullable<FontProject['openTypeFeatures']>['customKerningPairs'] | undefined
): void {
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
  for (const pair of customKerningPairs || []) {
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
}

export interface CompilePrimaryGlyphsParams {
  project: FontProject;
  options?: CompileFontOptions;
  upm: number;
  safeAscender: number;
  safeDescender: number;
  baselineY: number;
  exportScaleFactor: number;
  glyphsList: opentype.Glyph[];
  addedUnicodes: Set<number>;
  usedGlyphNames: Set<string>;
  reportProgress?: (p: CompiledGlyphProgressInfo) => void;
}

export interface CompilePrimaryGlyphsResult {
  minUnicode: number;
  maxUnicode: number;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
  compiledGlyphDataByUnicode: Map<number, { contours: PathContour[]; advWidth: number }>;
  vertAdvanceOverrideByUnicode: Map<number, number>;
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  vertTsbOverrideByUnicode: Map<number, number>;
  vertTsbOverrideByGlyphIndex: Map<number, number>;
  vertOriginYOverrideByUnicode: Map<number, number>;
  vertOriginYOverrideByGlyphIndex: Map<number, number>;
  originalBboxByUnicode: Map<number, { minY: number; maxY: number }>;
  transformedAnchorsByUnicode: Map<
    number,
    Array<{ name: string; role: GlyphAnchorRole; x: number; y: number }>
  >;
}

export function compilePrimaryGlyphsAndSpaces({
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
}: CompilePrimaryGlyphsParams): CompilePrimaryGlyphsResult {
  let minUnicode = 0xffff;
  let maxUnicode = 0;
  let totalAdvanceWidth = 0;
  let countedAdvanceGlyphs = 0;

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
  // own safeScale after this loop.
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
    if (addedUnicodes.has(g.unicode)) continue;

    let glyphContours = g.contours || [];
    const advWidth = Math.round(
      Number.isFinite(g.advanceWidth) && (g.advanceWidth ?? 0) > 0
        ? (g.advanceWidth ?? 1000)
        : (g.unicode > 255 ? upm : Math.round(upm / 2))
    );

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
        if (Math.abs(exportScaleFactor - 1.0) > 0.001) {
          const isAsymmetric = isAsymmetricOrPunctuationGlyph(g.unicode, g.char);
          const anchorX = (shouldBalance && !isAsymmetric) ? origBbox.centerX : advWidth / 2;
          const anchorY = Math.round(upm * 0.45);
          const safeScale = computeGlyphSafeScale(origBbox, upm, exportScaleFactor);
          safeScaleForAnchor = safeScale;

          glyphContours = transformContours(glyphContours, (p) => ({
            x: Math.round(anchorX + (p.x - anchorX) * safeScale),
            y: Math.round(anchorY + (p.y - anchorY) * safeScale),
          }));
        }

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

      if (shouldMerge && glyphContours.length > 0 && !g.pixelData) {
        try {
          glyphContours = unionContours(glyphContours, 1.2, true);
        } catch (e) {
          console.warn('Auto unionContours fallback for unicode', g.unicode, e);
        }
      }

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

  return {
    minUnicode,
    maxUnicode,
    totalAdvanceWidth,
    countedAdvanceGlyphs,
    compiledGlyphDataByUnicode,
    vertAdvanceOverrideByUnicode,
    vertAdvanceOverrideByGlyphIndex,
    vertTsbOverrideByUnicode,
    vertTsbOverrideByGlyphIndex,
    vertOriginYOverrideByUnicode,
    vertOriginYOverrideByGlyphIndex,
    originalBboxByUnicode,
    transformedAnchorsByUnicode,
  };
}

export function computeOutlineMetricsAndSetLsb(glyphsList: opentype.Glyph[]): {
  hheaAdvanceWidthMax: number;
  hheaMinLeftSideBearing: number;
  hheaMinRightSideBearing: number;
  hheaXMaxExtent: number;
  outlineYMax: number | null;
  outlineYMin: number | null;
} {
  let hheaAdvanceWidthMax = 0;
  let hheaMinLeftSideBearing = Number.POSITIVE_INFINITY;
  let hheaMinRightSideBearing = Number.POSITIVE_INFINITY;
  let hheaXMaxExtent = 0;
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

  return {
    hheaAdvanceWidthMax,
    hheaMinLeftSideBearing,
    hheaMinRightSideBearing,
    hheaXMaxExtent,
    outlineYMax,
    outlineYMin,
  };
}
