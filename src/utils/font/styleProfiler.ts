import { GlyphData, PathContour, PixelFontProjectSettings, Point } from '../../types';
import { isGlyphCompleted, resolveSourceContours } from '../glyphCompletion';
import {
  getContoursBoundingBox,
  sampleContourPoints,
  normalizeGlyphContoursWinding,
} from '../path';

export interface ExtractedFontStyleProfile {
  analyzedGlyphCount: number;
  kanaGlyphCount: number;
  kanjiGlyphCount: number;
  /** Effective median face ratio (% of UPM across all completed glyphs) */
  overallFaceRatioPct: number;
  /** Effective median Kana face ratio (% of UPM), or null when no Kana glyphs exist */
  kanaFaceRatioPct: number | null;
  /** Effective median Kanji face ratio (% of UPM), or null when no Kanji glyphs exist */
  kanjiFaceRatioPct: number | null;
  /** Approximate median stroke width (px/UPM units) via W ≈ 2A / L */
  avgStrokeWidthPx: number;
  /** Clamped brush width suggestion (6..150 px) */
  recommendedBrushWidth: number;
  /** Recommended Kana frame ratio (0.65..0.90) or null */
  recommendedKanaFrameRatio: number | null;
  /** Recommended Kanji frame ratio (0.70..0.95) or null */
  recommendedKanjiFrameRatio: number | null;
  /** Average contour ink fill density (% of EM square) */
  avgInkDensityPct: number;
}

function isKanaCode(code: number): boolean {
  return (
    (code >= 0x3041 && code <= 0x3096) ||
    (code >= 0x30a1 && code <= 0x30fa) ||
    code === 0x30fc
  );
}

function isKanjiCode(code: number): boolean {
  return (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computePolygonAreaAndPerimeter(pts: Point[]): { signedArea: number; perimeter: number } {
  const n = pts.length;
  if (n < 3) return { signedArea: 0, perimeter: 0 };
  let twiceArea = 0;
  let perimeter = 0;
  for (let i = 0; i < n; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    twiceArea += p1.x * p2.y - p2.x * p1.y;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    perimeter += Math.hypot(dx, dy);
  }
  return {
    signedArea: twiceArea * 0.5,
    perimeter,
  };
}

function estimateGlyphStrokeGeometry(
  contours: PathContour[],
  upm: number
): { strokeWidth: number | null; inkArea: number } {
  const closed = contours.filter((c) => c.closed && c.nodes && c.nodes.length >= 3);
  if (closed.length === 0) {
    return { strokeWidth: null, inkArea: 0 };
  }

  const normalized = normalizeGlyphContoursWinding(closed);
  let netSignedArea = 0;
  let totalPerimeter = 0;

  for (const contour of normalized) {
    const poly = sampleContourPoints(contour, 12);
    if (poly.length < 3) continue;
    const { signedArea, perimeter } = computePolygonAreaAndPerimeter(poly);
    netSignedArea += signedArea;
    totalPerimeter += perimeter;
  }

  const absArea = Math.abs(netSignedArea);
  if (absArea <= 1 || totalPerimeter <= 1) {
    return { strokeWidth: null, inkArea: 0 };
  }

  const rawWidth = (2 * absArea) / totalPerimeter;
  const minW = Math.max(4, upm * 0.008);
  const maxW = Math.round(upm * 0.25);
  return {
    strokeWidth: clamp(rawWidth, minW, maxW),
    inkArea: absArea,
  };
}

/**
 * Analyze completed glyphs in a font project to extract characteristic
 * stroke width (blackness/weight) and effective Kana/Kanji face ratios.
 */
export function analyzeProjectWritingStyle(
  glyphs: Record<number, GlyphData>,
  unitsPerEm: number = 1000,
  ascender?: number,
  descender?: number,
  pixelFontSettings?: PixelFontProjectSettings
): ExtractedFontStyleProfile | null {
  const upm = unitsPerEm > 0 ? unitsPerEm : 1000;
  const overallFaceRatios: number[] = [];
  const kanaFaceRatios: number[] = [];
  const kanjiFaceRatios: number[] = [];
  const strokeWidths: number[] = [];
  const inkDensities: number[] = [];

  let analyzedGlyphCount = 0;

  for (const glyph of Object.values(glyphs || {})) {
    if (!isGlyphCompleted(glyph)) continue;
    // Skip standalone marks or spaces from style ratios
    if (glyph.unicode <= 0x20 || glyph.unicode === 0x309b || glyph.unicode === 0x309c) continue;

    const contours = resolveSourceContours(glyph, upm, ascender, descender, pixelFontSettings);
    if (contours.length === 0) continue;

    const bbox = getContoursBoundingBox(contours);
    const maxSpan = Math.max(bbox.width, bbox.height);
    if (maxSpan <= 0) continue;

    analyzedGlyphCount++;
    const facePct = clamp((maxSpan / upm) * 100, 10, 125);
    overallFaceRatios.push(facePct);

    if (isKanaCode(glyph.unicode)) {
      kanaFaceRatios.push(facePct);
    } else if (isKanjiCode(glyph.unicode)) {
      kanjiFaceRatios.push(facePct);
    }

    const { strokeWidth, inkArea } = estimateGlyphStrokeGeometry(contours, upm);
    if (strokeWidth !== null) {
      strokeWidths.push(strokeWidth);
    }
    if (inkArea > 0) {
      inkDensities.push(clamp((inkArea / (upm * upm)) * 100, 0.5, 95));
    }
  }

  if (analyzedGlyphCount === 0) return null;

  const medianOverall = median(overallFaceRatios) ?? 80;
  const medianKana = median(kanaFaceRatios);
  const medianKanji = median(kanjiFaceRatios);
  const medianStroke = median(strokeWidths) ?? Math.round(upm * 0.036);
  const medianDensity = median(inkDensities) ?? 0;

  const avgStrokeWidthPx = Math.max(1, Math.round(medianStroke));
  const recommendedBrushWidth = Math.round(clamp(avgStrokeWidthPx, 6, 150));

  const kanaFaceRatioPct = medianKana !== null ? Math.round(medianKana) : null;
  const kanjiFaceRatioPct = medianKanji !== null ? Math.round(medianKanji) : null;

  const recommendedKanaFrameRatio =
    kanaFaceRatioPct !== null
      ? Math.round(clamp(kanaFaceRatioPct / 100, 0.65, 0.9) * 100) / 100
      : null;

  const recommendedKanjiFrameRatio =
    kanjiFaceRatioPct !== null
      ? Math.round(clamp(kanjiFaceRatioPct / 100, 0.7, 0.95) * 100) / 100
      : null;

  return {
    analyzedGlyphCount,
    kanaGlyphCount: kanaFaceRatios.length,
    kanjiGlyphCount: kanjiFaceRatios.length,
    overallFaceRatioPct: Math.round(medianOverall),
    kanaFaceRatioPct,
    kanjiFaceRatioPct,
    avgStrokeWidthPx,
    recommendedBrushWidth,
    recommendedKanaFrameRatio,
    recommendedKanjiFrameRatio,
    avgInkDensityPct: Math.round(medianDensity * 10) / 10,
  };
}
