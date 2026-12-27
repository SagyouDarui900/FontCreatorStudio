import { FontProject } from '../../types';
import {
  optimizeContoursExtrema,
  ExtremaOptimizationOptions,
} from '../path/stroke_modules/extrema';
import {
  BatchExtremaOptimizationDetail,
  BatchExtremaOptimizationResult,
} from './types';
import { computeLsbFromContours, isPixelOnlyGlyph } from '../glyphCompletion';

export function batchOptimizeProjectExtrema(
  project: FontProject,
  targetUnicodes?: number[],
  options?: ExtremaOptimizationOptions,
  targetIvsKeys?: string[]
): BatchExtremaOptimizationResult {
  const glyphs = project.glyphs || {};
  const ivsVariants = project.ivsVariants || {};
  if (!project.glyphs && !project.ivsVariants) {
    return {
      updatedProject: project,
      processedGlyphsCount: 0,
      optimizedGlyphsCount: 0,
      lockedSkippedCount: 0,
      pixelSkippedCount: 0,
      totalNodesAdded: 0,
      details: [],
    };
  }

  const updatedGlyphs = { ...glyphs };
  const updatedIvs = { ...ivsVariants };
  let hasIvsUpdates = false;
  let processedCount = 0;
  let optimizedCount = 0;
  let lockedSkippedCount = 0;
  let pixelSkippedCount = 0;
  let totalAdded = 0;
  const details: BatchExtremaOptimizationDetail[] = [];

  const targetSet = targetUnicodes !== undefined ? new Set(targetUnicodes) : null;

  const upm =
    typeof project.metadata?.unitsPerEm === 'number' &&
    Number.isFinite(project.metadata.unitsPerEm) &&
    project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : 1000;
  const resolvedOptions: ExtremaOptimizationOptions = {
    ...options,
    minDistanceThreshold:
      options?.minDistanceThreshold ?? Math.max(2, Math.round(5 * (upm / 1000))),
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
    const res = optimizeContoursExtrema(glyph.contours, resolvedOptions);

    if (res.adjusted && res.addedNodesCount > 0) {
      optimizedCount++;
      totalAdded += res.addedNodesCount;
      updatedGlyphs[unicode] = {
        ...glyph,
        contours: res.contours,
        lsb: computeLsbFromContours(res.contours, glyph.lsb ?? 0),
        modified: true,
      };

      details.push({
        unicode,
        char: glyph.char || String.fromCodePoint(unicode),
        missingBefore: res.originalAnalysis.missingExtremaCount,
        missingAfter: res.newAnalysis.missingExtremaCount,
        nodesAdded: res.addedNodesCount,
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
    const res = optimizeContoursExtrema(vGlyph.contours, resolvedOptions);

    if (res.adjusted && res.addedNodesCount > 0) {
      optimizedCount++;
      hasIvsUpdates = true;
      totalAdded += res.addedNodesCount;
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
        missingBefore: res.originalAnalysis.missingExtremaCount,
        missingAfter: res.newAnalysis.missingExtremaCount,
        nodesAdded: res.addedNodesCount,
      });
    }
  }

  return {
    updatedProject:
      optimizedCount > 0
        ? {
            ...project,
            glyphs: updatedGlyphs,
            ...(hasIvsUpdates ? { ivsVariants: updatedIvs } : {}),
            updatedAt: Date.now(),
          }
        : project,
    processedGlyphsCount: processedCount,
    optimizedGlyphsCount: optimizedCount,
    lockedSkippedCount,
    pixelSkippedCount,
    totalNodesAdded: totalAdded,
    details,
  };
}
