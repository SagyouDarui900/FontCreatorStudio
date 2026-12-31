import * as opentype from 'opentype.js';
import type { FontProject } from '../../types';
import {
  transformContours,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
  unionContours,
} from '../path';
import { pixelGridToContours, normalizePixelGrid } from '../pixelFontUtils';
import { isAsymmetricOrPunctuationGlyph } from './constants';
import { contoursToOpenTypePath } from './paths';
import { computeGlyphSafeScale } from './metrics';
import type { CmapFormat14Mapping } from './cmapTable';
import {
  type CompileFontOptions,
  safeFromCodePoint,
  sanitizeNonFiniteContourHandles,
  sanitizePostScriptGlyphName,
  uniqueGlyphName,
} from './compilerHelpers';

export interface CompileIvsAndInternalParams {
  project: FontProject;
  options?: CompileFontOptions;
  upm: number;
  safeAscender: number;
  safeDescender: number;
  baselineY: number;
  exportScaleFactor: number;
  verticalWritingEnabled: boolean;
  substitutions?: NonNullable<NonNullable<FontProject['openTypeFeatures']>['verticalWriting']>['substitutions'];
  glyphsList: opentype.Glyph[];
  usedGlyphNames: Set<string>;
  compileWarnings: string[];
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  vertTsbOverrideByGlyphIndex: Map<number, number>;
  vertOriginYOverrideByGlyphIndex: Map<number, number>;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
}

export function compileIvsAndInternalGlyphs({
  project,
  options,
  upm,
  safeAscender,
  safeDescender,
  baselineY,
  exportScaleFactor,
  verticalWritingEnabled,
  substitutions,
  glyphsList,
  usedGlyphNames,
  compileWarnings,
  vertAdvanceOverrideByGlyphIndex,
  vertTsbOverrideByGlyphIndex,
  vertOriginYOverrideByGlyphIndex,
  totalAdvanceWidth,
  countedAdvanceGlyphs,
}: CompileIvsAndInternalParams): {
  ivsCmapMappings: CmapFormat14Mapping[];
  internalGlyphIndexById: Map<string, number>;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
} {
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
      } catch (e) {
        console.warn('Auto unionContours fallback for internal glyph', internalId, e);
      }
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
    for (const sub of substitutions || []) {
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

  return {
    ivsCmapMappings,
    internalGlyphIndexById,
    totalAdvanceWidth,
    countedAdvanceGlyphs,
  };
}
