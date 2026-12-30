import { useMemo } from 'react';
import { FontProject, GlyphData, IvsGlyphVariant, PathContour } from '../../types';
import {
  adjustContoursWeight,
  getSafeGlyphViewBox,
  interpolateContours,
  groupContoursForRendering,
  analyzeMasterCompatibility,
} from '../../utils/path';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';
import { WeightScope, isUnicodeInWeightScope } from './weightPresets';

export function useWeightInterpDerived(params: {
  project: FontProject;
  allGlyphs: GlyphData[];
  nonEmptyGlyphs: GlyphData[];
  selectedUnicode: number;
  previewUnicode: number;
  scope: WeightScope;
  includePixelGlyphs: boolean;
  weightDelta: number;
  scaledWeightDelta: number;
  previewSampleText: string;
  adjustAdvanceWidth: boolean;
  upm: number;
  masterAUnicode: number;
  masterBUnicode: number;
  interpFactor: number;
  resolveGlyphContours: (g?: GlyphData | null) => PathContour[];
}) {
  const {
    project,
    allGlyphs,
    nonEmptyGlyphs,
    selectedUnicode,
    previewUnicode,
    scope,
    includePixelGlyphs,
    weightDelta,
    scaledWeightDelta,
    previewSampleText,
    adjustAdvanceWidth,
    upm,
    masterAUnicode,
    masterBUnicode,
    interpFactor,
    resolveGlyphContours,
  } = params;

  const currentGlyph = useMemo(() => {
    return project.glyphs[previewUnicode] || project.glyphs[selectedUnicode] || allGlyphs[0] || null;
  }, [project.glyphs, allGlyphs, previewUnicode, selectedUnicode]);

  const {
    targetGlyphs,
    targetIvsVariants,
    lockedTargetCount,
    openContourCount,
    pixelTargetCount,
  } = useMemo(() => {
    const list: GlyphData[] = [];
    const ivsList: Array<[string, IvsGlyphVariant]> = [];
    let lockedCount = 0;
    let openCount = 0;
    let pixelCount = 0;

    for (const g of allGlyphs) {
      if (!g) continue;
      const resolved = resolveGlyphContours(g);
      if (resolved.length === 0) continue;
      if (!isUnicodeInWeightScope(g.unicode, scope, selectedUnicode)) continue;

      const pixelOnly = isPixelOnlyGlyph(g);
      if (pixelOnly) {
        pixelCount++;
        if (!includePixelGlyphs) continue;
      }

      if (g.locked) {
        lockedCount++;
      } else {
        list.push(g);
        openCount += resolved.filter((c) => !c.closed).length;
      }
    }

    for (const [ivsKey, variant] of Object.entries(project.ivsVariants || {})) {
      if (!variant?.glyph) continue;
      const resolved = resolveGlyphContours(variant.glyph);
      if (resolved.length === 0) continue;
      if (!isUnicodeInWeightScope(variant.baseUnicode, scope, selectedUnicode)) continue;

      const pixelOnly = isPixelOnlyGlyph(variant.glyph);
      if (pixelOnly) {
        pixelCount++;
        if (!includePixelGlyphs) continue;
      }

      if (variant.glyph.locked) {
        lockedCount++;
      } else {
        ivsList.push([ivsKey, variant]);
        openCount += resolved.filter((c) => !c.closed).length;
      }
    }

    return {
      targetGlyphs: list,
      targetIvsVariants: ivsList,
      lockedTargetCount: lockedCount,
      openContourCount: openCount,
      pixelTargetCount: pixelCount,
    };
  }, [allGlyphs, project.ivsVariants, scope, selectedUnicode, resolveGlyphContours, includePixelGlyphs]);

  const quickGlyphs = useMemo(() => {
    const result: GlyphData[] = [];
    const seen = new Set<string>();

    if (currentGlyph && resolveGlyphContours(currentGlyph).length > 0) {
      result.push(currentGlyph);
      seen.add(currentGlyph.char);
    }
    for (const g of nonEmptyGlyphs) {
      if (result.length >= 8) break;
      if (!seen.has(g.char)) {
        result.push(g);
        seen.add(g.char);
      }
    }
    return result;
  }, [nonEmptyGlyphs, currentGlyph, resolveGlyphContours]);

  const previewOriginalContours = useMemo(() => {
    return resolveGlyphContours(currentGlyph);
  }, [currentGlyph, resolveGlyphContours]);

  const previewModifiedContours = useMemo(() => {
    if (!previewOriginalContours || previewOriginalContours.length === 0) return [];
    if (weightDelta === 0) return previewOriginalContours;
    return adjustContoursWeight(previewOriginalContours, scaledWeightDelta);
  }, [previewOriginalContours, weightDelta, scaledWeightDelta]);

  const sampleTextGlyphPaths = useMemo(() => {
    const chars = Array.from(previewSampleText);
    return chars.map((ch) => {
      const u = ch.codePointAt(0);
      if (!u) return { char: ch, unicode: undefined, groups: [], hasGlyph: false, advanceWidth: upm };
      const g = project.glyphs[u];
      const baseContours = resolveGlyphContours(g);
      if (!g || baseContours.length === 0) {
        return { char: ch, unicode: u, groups: [], hasGlyph: false, advanceWidth: upm };
      }
      const adjusted =
        weightDelta === 0 ? baseContours : adjustContoursWeight(baseContours, scaledWeightDelta);
      const baseAdv = g.advanceWidth && g.advanceWidth > 0 ? g.advanceWidth : upm;
      const effectiveAdv =
        adjustAdvanceWidth && weightDelta !== 0
          ? Math.max(1, Math.round(baseAdv + scaledWeightDelta * 2))
          : baseAdv;
      return {
        char: ch,
        unicode: u,
        groups: groupContoursForRendering(adjusted),
        viewBox: getSafeGlyphViewBox(adjusted, upm),
        hasGlyph: true,
        advanceWidth: effectiveAdv,
      };
    });
  }, [previewSampleText, project.glyphs, weightDelta, scaledWeightDelta, adjustAdvanceWidth, resolveGlyphContours, upm]);

  const glyphA = project.glyphs[masterAUnicode];
  const glyphB = project.glyphs[masterBUnicode];
  const glyphAContours = useMemo(() => resolveGlyphContours(glyphA), [glyphA, resolveGlyphContours]);
  const glyphBContours = useMemo(() => resolveGlyphContours(glyphB), [glyphB, resolveGlyphContours]);

  const masterCompatReport = useMemo(() => {
    if (masterAUnicode === masterBUnicode && glyphAContours.length > 0 && glyphBContours.length > 0) {
      return null;
    }
    return analyzeMasterCompatibility(glyphAContours, glyphBContours);
  }, [glyphAContours, glyphBContours, masterAUnicode, masterBUnicode]);

  const masterCompatStatus = useMemo(() => {
    if (glyphAContours.length === 0 || glyphBContours.length === 0) {
      return { kind: 'empty' as const, label: '両方のマスターに輪郭のある文字を選択してください' };
    }
    if (masterAUnicode === masterBUnicode) {
      return {
        kind: 'same' as const,
        label: 'マスター A と B に同じ文字が選択されています（異なる2文字を選択してください）',
      };
    }
    if (!masterCompatReport) {
      return { kind: 'empty' as const, label: '両方のマスターに輪郭のある文字を選択してください' };
    }
    if (
      masterCompatReport.status === 'contour_count_mismatch' ||
      masterCompatReport.status === 'closed_mismatch'
    ) {
      return { kind: 'mismatch' as const, label: masterCompatReport.summary };
    }
    if (masterCompatReport.status === 'node_count_mismatch') {
      return { kind: 'resampled' as const, label: masterCompatReport.summary };
    }
    if (masterCompatReport.status === 'alignable') {
      return { kind: 'alignable' as const, label: masterCompatReport.summary };
    }
    return { kind: 'exact' as const, label: masterCompatReport.summary };
  }, [glyphAContours.length, glyphBContours.length, masterAUnicode, masterBUnicode, masterCompatReport]);

  const masterInterpContours = useMemo(() => {
    if (!glyphAContours.length || !glyphBContours.length) return [];
    return interpolateContours(glyphAContours, glyphBContours, interpFactor);
  }, [glyphAContours, glyphBContours, interpFactor]);

  return {
    currentGlyph,
    targetGlyphs,
    targetIvsVariants,
    lockedTargetCount,
    openContourCount,
    pixelTargetCount,
    quickGlyphs,
    previewOriginalContours,
    previewModifiedContours,
    sampleTextGlyphPaths,
    glyphA,
    glyphB,
    glyphAContours,
    glyphBContours,
    masterCompatReport,
    masterCompatStatus,
    masterInterpContours,
  };
}
