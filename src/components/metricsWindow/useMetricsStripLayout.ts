import React, { useEffect, useMemo, useRef } from 'react';
import { FontProject, GlyphData, PathContour } from '../../types';
import { resolveCanvasMetrics } from '../../utils/font/constants';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { buildEffectiveKerningByCodePair, codePairKey } from '../../utils/kerningPairs';
import { contoursToSvgPath, getContoursBoundingBox } from '../../utils/path';
import { formatKerningPairKey } from '../kerning/kerningModalHelpers';
import type { StripGlyphLayout } from './MetricsNumericalTable';
import type {
  BaseStripGlyphVisual,
  CachedGlyphGeometry,
  MetricsDragPreview,
  WritingMode,
} from './types';

interface UseMetricsStripLayoutParams {
  project: FontProject;
  sampleText: string;
  selectedIndex: number;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  writingMode: WritingMode;
  displayPx: number;
  dragPreview: MetricsDragPreview | null;
}

export function useMetricsStripLayout({
  project,
  sampleText,
  selectedIndex,
  setSelectedIndex,
  writingMode,
  displayPx,
  dragPreview,
}: UseMetricsStripLayoutParams) {
  const glyphGeometryCacheRef = useRef<WeakMap<GlyphData, CachedGlyphGeometry>>(new WeakMap());

  const canvasMetrics = useMemo(
    () => resolveCanvasMetrics(project.metadata, project.metadata?.unitsPerEm || 1000),
    [project.metadata]
  );
  const upm = canvasMetrics.upm;
  const scale = displayPx / upm;

  const kerningLookup = useMemo(
    () =>
      buildEffectiveKerningByCodePair(
        project.kerning,
        project.openTypeFeatures?.customKerningPairs,
        project.openTypeFeatures?.enabled !== false,
        project.kerningGroups,
        project.kerningClassPairs
      ),
    [
      project.kerning,
      project.openTypeFeatures?.customKerningPairs,
      project.openTypeFeatures?.enabled,
      project.kerningGroups,
      project.kerningClassPairs,
    ]
  );

  const sampleChars = useMemo(() => {
    const arr = Array.from(sampleText);
    return arr.length > 0 ? arr : ['あ'];
  }, [sampleText]);

  useEffect(() => {
    if (selectedIndex >= sampleChars.length) {
      setSelectedIndex(Math.max(0, sampleChars.length - 1));
    }
  }, [sampleChars.length, selectedIndex, setSelectedIndex]);

  const baseGlyphVisuals: BaseStripGlyphVisual[] = useMemo(() => {
    const defaultVertAdv =
      project.openTypeFeatures?.verticalWriting?.defaultVertAdvance || upm;
    const cache = glyphGeometryCacheRef.current;
    const result: BaseStripGlyphVisual[] = [];

    for (let i = 0; i < sampleChars.length; i++) {
      const char = sampleChars[i];
      const unicode = char.codePointAt(0) ?? 0x3042;
      const glyph = project.glyphs?.[unicode];

      let contours: PathContour[] = [];
      let hasVector = false;
      let svgPath = '';
      let bbox: CachedGlyphGeometry['bbox'];

      if (glyph) {
        const cached = cache.get(glyph);
        if (
          cached &&
          cached.metadata === project.metadata &&
          cached.pixelFontSettings === project.pixelFontSettings
        ) {
          contours = cached.contours;
          hasVector = cached.hasVector;
          svgPath = cached.svgPath;
          bbox = cached.bbox;
        } else {
          contours = resolveGlyphContoursForTools(glyph, project.metadata, project.pixelFontSettings);
          hasVector = contours.length > 0;
          svgPath = hasVector ? contoursToSvgPath(contours) : '';
          bbox = hasVector
            ? getContoursBoundingBox(contours)
            : { minX: glyph.lsb ?? 50, minY: 0, maxX: glyph.lsb ?? 50, maxY: 0, width: 0, height: 0 };
          cache.set(glyph, {
            metadata: project.metadata,
            pixelFontSettings: project.pixelFontSettings,
            contours,
            hasVector,
            svgPath,
            bbox,
          });
        }
      } else {
        bbox = { minX: 50, minY: 0, maxX: 50, maxY: 0, width: 0, height: 0 };
      }

      const defaultAdv = unicode > 255 ? upm : Math.round(upm * 0.55);
      const baseAdvanceWidth =
        glyph && typeof glyph.advanceWidth === 'number' && Number.isFinite(glyph.advanceWidth)
          ? Math.round(glyph.advanceWidth)
          : defaultAdv;
      const baseEffectiveLsb = hasVector
        ? Math.round(bbox.minX)
        : Math.round(glyph?.lsb ?? Math.round(upm * 0.05));
      const baseVertAdvance =
        glyph &&
        typeof glyph.vertAdvanceHeight === 'number' &&
        Number.isFinite(glyph.vertAdvanceHeight) &&
        glyph.vertAdvanceHeight > 0
          ? Math.round(glyph.vertAdvanceHeight)
          : defaultVertAdv;

      const prevChar = i > 0 ? sampleChars[i - 1] : '';
      const prevUnicode = i > 0 ? (prevChar.codePointAt(0) ?? 0) : 0;
      const baseKernWithPrev =
        i > 0 && prevUnicode > 0 ? Math.round(kerningLookup.get(codePairKey(prevUnicode, unicode)) ?? 0) : 0;

      result.push({
        index: i,
        char,
        unicode,
        glyph,
        contours,
        svgPath,
        bbox,
        baseEffectiveLsb,
        baseAdvanceWidth,
        baseVertAdvance,
        baseKernWithPrev,
        prevChar,
        hasVector,
      });
    }

    return result;
  }, [
    sampleChars,
    project.glyphs,
    project.metadata,
    project.pixelFontSettings,
    project.openTypeFeatures?.verticalWriting?.defaultVertAdvance,
    upm,
    kerningLookup,
  ]);

  const layouts: StripGlyphLayout[] = useMemo(() => {
    let cursorX = 80;
    let cursorY = 60;
    const result: StripGlyphLayout[] = [];

    for (let i = 0; i < baseGlyphVisuals.length; i++) {
      const base = baseGlyphVisuals[i];
      const effectiveLsb =
        dragPreview?.kind === 'lsb' && dragPreview.unicode === base.unicode
          ? dragPreview.value
          : base.baseEffectiveLsb;
      const advanceWidth =
        dragPreview?.kind === 'advance' && dragPreview.unicode === base.unicode
          ? dragPreview.value
          : base.baseAdvanceWidth;
      const vertAdvance =
        dragPreview?.kind === 'vertAdvance' && dragPreview.unicode === base.unicode
          ? dragPreview.value
          : base.baseVertAdvance;
      const kernWithPrev =
        i > 0 &&
        dragPreview?.kind === 'kern' &&
        dragPreview.pairKey === formatKerningPairKey(base.prevChar, base.char)
          ? dragPreview.value
          : base.baseKernWithPrev;

      const lsbShiftX = base.hasVector ? effectiveLsb - base.baseEffectiveLsb : 0;
      const rsb = Math.round(advanceWidth - (effectiveLsb + base.bbox.width));

      if (writingMode === 'horizontal') {
        const xStart = cursorX + kernWithPrev;
        result.push({
          index: base.index,
          char: base.char,
          unicode: base.unicode,
          glyph: base.glyph,
          contours: base.contours,
          svgPath: base.svgPath,
          lsbShiftX,
          bbox: base.bbox,
          effectiveLsb,
          advanceWidth,
          rsb,
          vertAdvance,
          kernWithPrev,
          xStart,
          yStart: 0,
          hasVector: base.hasVector,
        });
        cursorX = xStart + advanceWidth;
      } else {
        result.push({
          index: base.index,
          char: base.char,
          unicode: base.unicode,
          glyph: base.glyph,
          contours: base.contours,
          svgPath: base.svgPath,
          lsbShiftX,
          bbox: base.bbox,
          effectiveLsb,
          advanceWidth,
          rsb,
          vertAdvance,
          kernWithPrev,
          xStart: 80,
          yStart: cursorY,
          hasVector: base.hasVector,
        });
        cursorY += vertAdvance;
      }
    }

    return result;
  }, [baseGlyphVisuals, dragPreview, writingMode]);

  const activeLayout = layouts[selectedIndex] ?? layouts[0];

  const stripTotalWidthFont =
    writingMode === 'horizontal'
      ? Math.max(
          upm * 1.5,
          (layouts[layouts.length - 1]?.xStart ?? 0) +
            (layouts[layouts.length - 1]?.advanceWidth ?? upm) +
            140
        )
      : upm + 240;

  const stripTotalHeightFont =
    writingMode === 'horizontal'
      ? Math.max(upm, canvasMetrics.descenderY - Math.min(0, canvasMetrics.ascenderY)) + 160
      : Math.max(
          upm * 1.5,
          (layouts[layouts.length - 1]?.yStart ?? 0) +
            (layouts[layouts.length - 1]?.vertAdvance ?? upm) +
            120
        );

  const svgWidthPx = Math.max(520, Math.round(stripTotalWidthFont * scale));
  const svgHeightPx = Math.max(160, Math.round(stripTotalHeightFont * scale));
  const topOriginOffset = Math.max(40, -Math.min(0, canvasMetrics.ascenderY) + 40);

  return {
    canvasMetrics,
    upm,
    scale,
    layouts,
    activeLayout,
    stripTotalWidthFont,
    stripTotalHeightFont,
    svgWidthPx,
    svgHeightPx,
    topOriginOffset,
  };
}
