import { FontProject, PathContour } from '../types';
import { isGlyphCompleted, resolveGlyphContoursForTools } from './glyphCompletion';
import {
  getContourPolygon,
  getContourSignedArea,
  getContoursBoundingBox,
  groupContoursForRendering,
  isPrecomputedContourContained,
  sampleContourPoints,
} from './path';

export type GlyphScriptCategory = 'kanji' | 'hiragana' | 'katakana' | 'latin' | 'symbol';

export type BalanceDeviationFlag = 'heavy' | 'light' | 'oversize_kana' | null;

export interface GlyphBalanceMetrics {
  char: string;
  unicode: number;
  script: GlyphScriptCategory;
  scriptLabel: string;
  hasGlyph: boolean;
  contours: PathContour[];
  groups: ReturnType<typeof groupContoursForRendering>;
  advanceWidth: number;
  jizuraRatioPercent: number;
  widthPercent: number;
  heightPercent: number;
  inkDensityPercent: number;
  centerOfGravityYPercent: number;
  bbox: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
    centerY: number;
  } | null;
}

export function classifyGlyphScript(char: string): {
  category: GlyphScriptCategory;
  label: string;
} {
  const cp = char.codePointAt(0) ?? 0;
  if (
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x20000 && cp <= 0x2ffff)
  ) {
    return { category: 'kanji', label: '漢字' };
  }
  if (cp >= 0x3040 && cp <= 0x309f) {
    return { category: 'hiragana', label: 'ひら' };
  }
  if (
    (cp >= 0x30a0 && cp <= 0x30ff) ||
    (cp >= 0x31f0 && cp <= 0x31ff) ||
    (cp >= 0xff65 && cp <= 0xff9f)
  ) {
    return { category: 'katakana', label: 'カナ' };
  }
  if (
    (cp >= 0x0030 && cp <= 0x0039) ||
    (cp >= 0x0041 && cp <= 0x005a) ||
    (cp >= 0x0061 && cp <= 0x007a) ||
    (cp >= 0xff10 && cp <= 0xff19) ||
    (cp >= 0xff21 && cp <= 0xff3a) ||
    (cp >= 0xff41 && cp <= 0xff5a)
  ) {
    return { category: 'latin', label: '欧文' };
  }
  return { category: 'symbol', label: '記号' };
}

export function computeGlyphBalanceMetrics(
  char: string,
  project: FontProject,
  upm: number
): GlyphBalanceMetrics {
  const unicode = char.codePointAt(0) ?? 0;
  const { category: script, label: scriptLabel } = classifyGlyphScript(char);
  const glyph = unicode > 0 ? project.glyphs?.[unicode] : undefined;
  const hasGlyph = Boolean(glyph && isGlyphCompleted(glyph));
  const contours = glyph
    ? resolveGlyphContoursForTools(glyph, project.metadata, project.pixelFontSettings)
    : [];
  const advanceWidth =
    glyph && typeof glyph.advanceWidth === 'number' && glyph.advanceWidth > 0
      ? glyph.advanceWidth
      : script === 'latin'
      ? Math.round(upm * 0.6)
      : upm;

  if (contours.length === 0) {
    return {
      char,
      unicode,
      script,
      scriptLabel,
      hasGlyph,
      contours: [],
      groups: [],
      advanceWidth,
      jizuraRatioPercent: 0,
      widthPercent: 0,
      heightPercent: 0,
      inkDensityPercent: 0,
      centerOfGravityYPercent: 50,
      bbox: null,
    };
  }

  const bbox = getContoursBoundingBox(contours);
  const emArea = Math.max(1, upm * upm);
  const widthPercent = Math.round((bbox.width / upm) * 1000) / 10;
  const heightPercent = Math.round((bbox.height / upm) * 1000) / 10;
  const jizuraRatioPercent = Math.round(((bbox.width * bbox.height) / emArea) * 1000) / 10;

  // Estimate net positive ink area (accounting for nested hole parity) & area-weighted vertical center of gravity
  const closedCount = contours.length;
  const cBoxes = contours.map((c) =>
    c.closed && c.nodes.length >= 3 ? getContoursBoundingBox([c]) : null
  );
  const absAreas = contours.map((c) =>
    c.closed && c.nodes.length >= 3 ? Math.abs(getContourSignedArea(c)) : 0
  );
  const sampledPolys = contours.map((c) =>
    c.closed && c.nodes.length >= 3 ? sampleContourPoints(c, 6) : []
  );
  const hitPolys = contours.map((c) =>
    c.closed && c.nodes.length >= 3 ? getContourPolygon(c, 6) : []
  );

  let netInkArea = 0;
  let weightedCenterY = 0;
  for (let i = 0; i < closedCount; i++) {
    const cBox = cBoxes[i];
    const absArea = absAreas[i];
    if (!cBox || absArea <= 0) continue;

    let enclosing = 0;
    const sampled = sampledPolys[i];
    if (sampled.length > 0) {
      for (let j = 0; j < closedCount; j++) {
        if (i === j) continue;
        const outerBox = cBoxes[j];
        const outerPoly = hitPolys[j];
        if (!outerBox || outerPoly.length < 3) continue;
        if (isPrecomputedContourContained(cBox, absArea, sampled, outerBox, absAreas[j], outerPoly)) {
          enclosing++;
        }
      }
    }

    const isHole = enclosing % 2 === 1;
    const signedContribution = isHole ? -absArea : absArea;
    netInkArea += signedContribution;
    weightedCenterY += signedContribution * cBox.centerY;
  }

  const clampedInkArea = Math.max(0, netInkArea);
  const inkDensityPercent = Math.round((clampedInkArea / emArea) * 1000) / 10;
  const rawCenterY = clampedInkArea > 1e-3 ? weightedCenterY / clampedInkArea : bbox.centerY;
  const centerOfGravityYPercent =
    Math.round(Math.max(0, Math.min(100, (rawCenterY / upm) * 100)) * 10) / 10;

  return {
    char,
    unicode,
    script,
    scriptLabel,
    hasGlyph,
    contours,
    groups: groupContoursForRendering(contours),
    advanceWidth,
    jizuraRatioPercent,
    widthPercent,
    heightPercent,
    inkDensityPercent,
    centerOfGravityYPercent,
    bbox,
  };
}

export interface GlyphAreaCentroid {
  x: number;
  y: number;
  area: number;
  centerX: number;
  centerY: number;
  dx: number;
  dy: number;
}

/**
 * Computes the hole-aware 2D area centroid (visual center of gravity) of a
 * glyph's closed contours via the polygon shoelace formula, returning its
 * offset relative to the EM-box center `(upm / 2, upm / 2)`.
 */
export function computeGlyphAreaCentroid(
  contours: PathContour[],
  upm: number = 1000
): GlyphAreaCentroid | null {
  if (!contours || contours.length === 0) return null;

  const safeUpm = Number.isFinite(upm) && upm > 0 ? upm : 1000;
  const centerX = safeUpm * 0.5;
  const centerY = safeUpm * 0.5;

  const count = contours.length;
  const cBoxes = contours.map((c) =>
    c.closed && c.nodes.length >= 3 ? getContoursBoundingBox([c]) : null
  );
  const absAreas = contours.map((c) =>
    c.closed && c.nodes.length >= 3 ? Math.abs(getContourSignedArea(c)) : 0
  );
  const sampledPolys = contours.map((c) =>
    c.closed && c.nodes.length >= 3 ? sampleContourPoints(c, 6) : []
  );
  const hitPolys = contours.map((c) =>
    c.closed && c.nodes.length >= 3 ? getContourPolygon(c, 8) : []
  );

  let sumArea = 0;
  let sumX = 0;
  let sumY = 0;

  for (let i = 0; i < count; i++) {
    const cBox = cBoxes[i];
    const absArea = absAreas[i];
    const poly = hitPolys[i];
    if (!cBox || absArea <= 0 || poly.length < 3) continue;

    // Shoelace centroid of this polygon
    let twiceArea = 0;
    let cxAcc = 0;
    let cyAcc = 0;
    const n = poly.length;
    for (let k = 0; k < n; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % n];
      const cross = a.x * b.y - b.x * a.y;
      twiceArea += cross;
      cxAcc += (a.x + b.x) * cross;
      cyAcc += (a.y + b.y) * cross;
    }
    if (Math.abs(twiceArea) < 1e-6) continue;
    const polyCx = cxAcc / (3 * twiceArea);
    const polyCy = cyAcc / (3 * twiceArea);
    const polyArea = Math.abs(twiceArea) * 0.5;

    let enclosing = 0;
    const sampled = sampledPolys[i];
    if (sampled.length > 0) {
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const outerBox = cBoxes[j];
        const outerPoly = hitPolys[j];
        if (!outerBox || outerPoly.length < 3) continue;
        if (isPrecomputedContourContained(cBox, absArea, sampled, outerBox, absAreas[j], outerPoly)) {
          enclosing++;
        }
      }
    }

    const isHole = enclosing % 2 === 1;
    const signedArea = isHole ? -polyArea : polyArea;
    sumArea += signedArea;
    sumX += signedArea * polyCx;
    sumY += signedArea * polyCy;
  }

  if (sumArea > 1e-3 && Number.isFinite(sumX) && Number.isFinite(sumY)) {
    const x = sumX / sumArea;
    const y = sumY / sumArea;
    return {
      x,
      y,
      area: sumArea,
      centerX,
      centerY,
      dx: x - centerX,
      dy: y - centerY,
    };
  }

  // Fallback for open-only strokes: bounding-box center
  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 && bbox.height <= 0) return null;
  return {
    x: bbox.centerX,
    y: bbox.centerY,
    area: 0,
    centerX,
    centerY,
    dx: bbox.centerX - centerX,
    dy: bbox.centerY - centerY,
  };
}

export interface SequenceBalanceAnalysis {
  avgJapaneseInkPercent: number | null;
  maxKanjiJizuraPercent: number | null;
  flagsByIndex: Record<number, BalanceDeviationFlag>;
}

export function analyzeSequenceBalance(items: GlyphBalanceMetrics[]): SequenceBalanceAnalysis {
  const japaneseDrawn = items.filter(
    (item) =>
      item.contours.length > 0 &&
      (item.script === 'kanji' || item.script === 'hiragana' || item.script === 'katakana')
  );
  const kanjiDrawn = items.filter(
    (item) => item.contours.length > 0 && item.script === 'kanji'
  );

  const avgJapaneseInkPercent =
    japaneseDrawn.length > 0
      ? Math.round(
          (japaneseDrawn.reduce((sum, item) => sum + item.inkDensityPercent, 0) /
            japaneseDrawn.length) *
            10
        ) / 10
      : null;

  const maxKanjiJizuraPercent =
    kanjiDrawn.length > 0
      ? Math.max(...kanjiDrawn.map((k) => k.jizuraRatioPercent))
      : null;

  const flagsByIndex: Record<number, BalanceDeviationFlag> = {};
  items.forEach((item, idx) => {
    if (item.contours.length === 0) {
      flagsByIndex[idx] = null;
      return;
    }
    if (avgJapaneseInkPercent !== null && avgJapaneseInkPercent > 1 && japaneseDrawn.length >= 2) {
      if (item.inkDensityPercent > avgJapaneseInkPercent * 1.45) {
        flagsByIndex[idx] = 'heavy';
        return;
      }
      if (item.inkDensityPercent < avgJapaneseInkPercent * 0.55 && item.script !== 'latin') {
        flagsByIndex[idx] = 'light';
        return;
      }
    }
    if (
      maxKanjiJizuraPercent !== null &&
      maxKanjiJizuraPercent > 0 &&
      (item.script === 'hiragana' || item.script === 'katakana') &&
      item.jizuraRatioPercent > maxKanjiJizuraPercent * 1.03
    ) {
      flagsByIndex[idx] = 'oversize_kana';
      return;
    }
    flagsByIndex[idx] = null;
  });

  return {
    avgJapaneseInkPercent,
    maxKanjiJizuraPercent,
    flagsByIndex,
  };
}
