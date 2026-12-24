import { FontProject } from '../../types';
import {
  equalizeContoursStrokeWidth,
  StrokeEqualizationOptions,
} from '../path/stroke_modules/strokeAnalysis';
import {
  BatchStrokeEqualizationDetail,
  BatchStrokeEqualizationResult,
} from './types';
import { computeLsbFromContours, isPixelOnlyGlyph } from '../glyphCompletion';

export function batchEqualizeProjectStrokes(
  project: FontProject,
  targetUnicodes?: number[],
  options?: StrokeEqualizationOptions,
  targetIvsKeys?: string[]
): BatchStrokeEqualizationResult {
  const glyphs = project.glyphs || {};
  const ivsVariants = project.ivsVariants || {};
  if (!project.glyphs && !project.ivsVariants) {
    return {
      updatedProject: project,
      processedGlyphsCount: 0,
      equalizedGlyphsCount: 0,
      lockedSkippedCount: 0,
      pixelSkippedCount: 0,
      totalThinFixed: 0,
      totalThickFixed: 0,
      details: [],
    };
  }

  const updatedGlyphs = { ...glyphs };
  const updatedIvs = { ...ivsVariants };
  let hasIvsUpdates = false;
  let processedCount = 0;
  let equalizedCount = 0;
  let lockedSkippedCount = 0;
  let pixelSkippedCount = 0;
  let totalThin = 0;
  let totalThick = 0;
  const details: BatchStrokeEqualizationDetail[] = [];

  const targetSet =
    targetUnicodes !== undefined && (targetUnicodes.length > 0 || targetIvsKeys !== undefined)
      ? new Set(targetUnicodes)
      : targetUnicodes !== undefined
      ? new Set(targetUnicodes)
      : null;

  const projectUpm =
    typeof project.metadata?.unitsPerEm === 'number' &&
    Number.isFinite(project.metadata.unitsPerEm) &&
    project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : 1000;
  const resolvedOptions: StrokeEqualizationOptions = {
    ...options,
    upm: options?.upm ?? projectUpm,
  };

  Object.entries(glyphs).forEach(([key, glyph]) => {
    const unicode = Number(key);
    if (targetSet && !targetSet.has(unicode)) return;
    if (!glyph) return;
    if (glyph.locked) {
      lockedSkippedCount++;
      return;
    }
    if (!glyph.contours || glyph.contours.length === 0) {
      if (isPixelOnlyGlyph(glyph)) pixelSkippedCount++;
      return;
    }

    processedCount++;
    const res = equalizeContoursStrokeWidth(glyph.contours, resolvedOptions);

    if (res.adjusted) {
      equalizedCount++;
      totalThin += res.thinFixedCount;
      totalThick += res.thickFixedCount;
      updatedGlyphs[unicode] = {
        ...glyph,
        contours: res.contours,
        lsb: computeLsbFromContours(res.contours, glyph.lsb ?? 0),
        modified: true,
      };

      details.push({
        unicode,
        char: glyph.char || String.fromCodePoint(unicode),
        originalMin: res.originalAnalysis.minWidth,
        originalMax: res.originalAnalysis.maxWidth,
        newMin: res.newAnalysis.minWidth,
        newMax: res.newAnalysis.maxWidth,
        thinFixed: res.thinFixedCount,
        thickFixed: res.thickFixedCount,
      });
    }
  });

  const ivsKeysToProcess =
    targetIvsKeys !== undefined
      ? targetIvsKeys
      : targetUnicodes === undefined
      ? Object.keys(ivsVariants)
      : [];

  for (const ivsKey of ivsKeysToProcess) {
    const variant = ivsVariants[ivsKey];
    if (!variant?.glyph) continue;
    const vGlyph = variant.glyph;
    if (vGlyph.locked) {
      lockedSkippedCount++;
      continue;
    }
    if (!vGlyph.contours || vGlyph.contours.length === 0) {
      if (isPixelOnlyGlyph(vGlyph)) pixelSkippedCount++;
      continue;
    }

    processedCount++;
    const res = equalizeContoursStrokeWidth(vGlyph.contours, resolvedOptions);

    if (res.adjusted) {
      equalizedCount++;
      hasIvsUpdates = true;
      totalThin += res.thinFixedCount;
      totalThick += res.thickFixedCount;
      updatedIvs[ivsKey] = {
        ...variant,
        glyph: {
          ...vGlyph,
          contours: res.contours,
          lsb: computeLsbFromContours(res.contours, vGlyph.lsb ?? 0),
          modified: true,
        },
        updatedAt: Date.now(),
      };

      const baseChar = vGlyph.char || String.fromCodePoint(variant.baseUnicode);
      details.push({
        unicode: variant.baseUnicode,
        char: `${baseChar} (IVS)`,
        originalMin: res.originalAnalysis.minWidth,
        originalMax: res.originalAnalysis.maxWidth,
        newMin: res.newAnalysis.minWidth,
        newMax: res.newAnalysis.maxWidth,
        thinFixed: res.thinFixedCount,
        thickFixed: res.thickFixedCount,
      });
    }
  }

  return {
    updatedProject: {
      ...project,
      glyphs: updatedGlyphs,
      ...(hasIvsUpdates ? { ivsVariants: updatedIvs } : {}),
      updatedAt: Date.now(),
    },
    processedGlyphsCount: processedCount,
    equalizedGlyphsCount: equalizedCount,
    lockedSkippedCount,
    pixelSkippedCount,
    totalThinFixed: totalThin,
    totalThickFixed: totalThick,
    details,
  };
}

/**
 * 複数・全項目の自動一括修正
 */
