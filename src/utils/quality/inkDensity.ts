import { FontProject, GlyphData, PathContour } from '../../types';
import { getContoursBoundingBox } from '../path';
import { resolveGlyphContoursForTools } from '../glyphCompletion';
import { DEFAULT_UPM } from '../font/constants';

export type InkScriptCategory =
  | 'hiragana'
  | 'katakana'
  | 'kanji'
  | 'latin'
  | 'digit'
  | 'punctuation'
  | 'other';

export type InkBalanceStatus = 'balanced' | 'tooDark' | 'tooLight';

export interface GlyphInkDensityItem {
  unicode: number;
  char: string;
  category: InkScriptCategory;
  /** Fraction (0..1) of the glyph's EM square filled by ink. */
  emInkRatio: number;
  /** Fraction (0..1) of the glyph's tight bounding box filled by ink. */
  bboxInkRatio: number;
  /** Approximate average stroke thickness in font units (area / (perimeter / 2)). */
  estimatedStrokeWidth: number;
  /** Category median EM ink ratio used as the reference baseline. */
  categoryMedian: number;
  /** Relative percent deviation from category median, e.g. +24 means 24% darker. */
  deviationPercent: number;
  status: InkBalanceStatus;
  /** Recommended `adjustContoursWeight` delta in font units (negative thins, positive thickens). */
  suggestedWeightDelta: number;
  bboxWidth: number;
  bboxHeight: number;
}

export interface CategoryInkStats {
  category: InkScriptCategory;
  label: string;
  count: number;
  medianEmRatio: number;
  minEmRatio: number;
  maxEmRatio: number;
  darkCount: number;
  lightCount: number;
}

export interface InkDensityAnalysisReport {
  items: GlyphInkDensityItem[];
  categories: CategoryInkStats[];
  totalAnalyzed: number;
  darkCount: number;
  lightCount: number;
  balancedCount: number;
  thresholdPercent: number;
}

export const INK_CATEGORY_LABELS: Record<InkScriptCategory, string> = {
  hiragana: 'ひらがな',
  katakana: 'カタカナ',
  kanji: '漢字',
  latin: '英字',
  digit: '数字',
  punctuation: '約物・記号',
  other: 'その他',
};

export function classifyInkCategory(unicode: number): InkScriptCategory {
  if (unicode >= 0x3040 && unicode <= 0x3098) {
    return 'hiragana';
  }
  if (unicode === 0x3099 || unicode === 0x309a || unicode === 0x309b || unicode === 0x309c) {
    return 'punctuation';
  }
  if ((unicode >= 0x30a0 && unicode <= 0x30ff) || (unicode >= 0x31f0 && unicode <= 0x31ff)) {
    return 'katakana';
  }
  if (
    (unicode >= 0x4e00 && unicode <= 0x9fff) ||
    (unicode >= 0x3400 && unicode <= 0x4dbf) ||
    (unicode >= 0xf900 && unicode <= 0xfaff) ||
    (unicode >= 0x20000 && unicode <= 0x2ebef)
  ) {
    return 'kanji';
  }
  if ((unicode >= 0x41 && unicode <= 0x5a) || (unicode >= 0x61 && unicode <= 0x7a)) {
    return 'latin';
  }
  if ((unicode >= 0x30 && unicode <= 0x39) || (unicode >= 0xff10 && unicode <= 0xff19)) {
    return 'digit';
  }
  if (
    (unicode >= 0x21 && unicode <= 0x2f) ||
    (unicode >= 0x3a && unicode <= 0x40) ||
    (unicode >= 0x5b && unicode <= 0x60) ||
    (unicode >= 0x7b && unicode <= 0x7e) ||
    (unicode >= 0x3000 && unicode <= 0x303f) ||
    (unicode >= 0xff01 && unicode <= 0xff0f) ||
    (unicode >= 0xff1a && unicode <= 0xff20) ||
    (unicode >= 0xff3b && unicode <= 0xff40) ||
    (unicode >= 0xff5b && unicode <= 0xff65)
  ) {
    return 'punctuation';
  }
  return 'other';
}

interface PolyEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function flattenContoursToPolylines(
  contours: PathContour[],
  segmentsPerCurve = 6
): { polygons: Array<Array<{ x: number; y: number }>>; perimeter: number } {
  const polygons: Array<Array<{ x: number; y: number }>> = [];
  let perimeter = 0;

  for (const contour of contours) {
    const nodes = contour.nodes;
    if (!nodes || nodes.length < 2) continue;
    const pts: Array<{ x: number; y: number }> = [];
    const segCount = contour.closed ? nodes.length : nodes.length - 1;

    for (let i = 0; i < segCount; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % nodes.length];
      const p0 = { x: a.x, y: a.y };
      const p3 = { x: b.x, y: b.y };
      const c1 = a.handleOut ?? p0;
      const c2 = b.handleIn ?? p3;
      const isLine =
        Math.abs(c1.x - p0.x) < 0.05 &&
        Math.abs(c1.y - p0.y) < 0.05 &&
        Math.abs(c2.x - p3.x) < 0.05 &&
        Math.abs(c2.y - p3.y) < 0.05;

      const steps = isLine ? 1 : segmentsPerCurve;
      if (i === 0) pts.push(p0);
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const mt = 1 - t;
        const x =
          mt * mt * mt * p0.x +
          3 * mt * mt * t * c1.x +
          3 * mt * t * t * c2.x +
          t * t * t * p3.x;
        const y =
          mt * mt * mt * p0.y +
          3 * mt * mt * t * c1.y +
          3 * mt * t * t * c2.y +
          t * t * t * p3.y;
        const prev = pts[pts.length - 1];
        if (prev) perimeter += Math.hypot(x - prev.x, y - prev.y);
        pts.push({ x, y });
      }
    }

    if (contour.closed && pts.length >= 3) {
      const last = pts[pts.length - 1];
      const first = pts[0];
      if (Math.hypot(last.x - first.x, last.y - first.y) > 0.01) {
        perimeter += Math.hypot(first.x - last.x, first.y - last.y);
      }
      polygons.push(pts);
    }
  }

  return { polygons, perimeter };
}

/**
 * Measure exact nonzero-winding filled ink coverage of a glyph's contours
 * using a fast deterministic scanline grid (works identically in browser & Node/Vitest).
 */
export function measureContoursInkDensity(
  contours: PathContour[],
  upm: number = DEFAULT_UPM,
  gridSize: number = 48
): {
  emInkRatio: number;
  bboxInkRatio: number;
  estimatedStrokeWidth: number;
  bboxWidth: number;
  bboxHeight: number;
} {
  if (!contours || contours.length === 0) {
    return { emInkRatio: 0, bboxInkRatio: 0, estimatedStrokeWidth: 0, bboxWidth: 0, bboxHeight: 0 };
  }
  const bbox = getContoursBoundingBox(contours);
  if (!Number.isFinite(bbox.width) || !Number.isFinite(bbox.height) || bbox.width <= 0 || bbox.height <= 0) {
    return { emInkRatio: 0, bboxInkRatio: 0, estimatedStrokeWidth: 0, bboxWidth: 0, bboxHeight: 0 };
  }

  const { polygons, perimeter } = flattenContoursToPolylines(contours, 6);
  if (polygons.length === 0) {
    return {
      emInkRatio: 0,
      bboxInkRatio: 0,
      estimatedStrokeWidth: 0,
      bboxWidth: Math.round(bbox.width),
      bboxHeight: Math.round(bbox.height),
    };
  }

  const edges: PolyEdge[] = [];
  for (const poly of polygons) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (a.y === b.y) continue;
      edges.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
  }

  const n = Math.max(16, Math.min(96, gridSize));
  const stepX = bbox.width / n;
  const stepY = bbox.height / n;
  let filledCells = 0;

  for (let row = 0; row < n; row++) {
    const sy = bbox.minY + (row + 0.5) * stepY;
    // Nonzero winding intersections along horizontal scanline y = sy
    const crossings: Array<{ x: number; dir: number }> = [];
    for (let e = 0; e < edges.length; e++) {
      const edge = edges[e];
      if (edge.y1 <= sy && edge.y2 > sy) {
        const x = edge.x1 + ((sy - edge.y1) / (edge.y2 - edge.y1)) * (edge.x2 - edge.x1);
        crossings.push({ x, dir: 1 });
      } else if (edge.y2 <= sy && edge.y1 > sy) {
        const x = edge.x1 + ((sy - edge.y1) / (edge.y2 - edge.y1)) * (edge.x2 - edge.x1);
        crossings.push({ x, dir: -1 });
      }
    }
    if (crossings.length === 0) continue;
    crossings.sort((a, b) => a.x - b.x);

    let winding = 0;
    let cIdx = 0;
    for (let col = 0; col < n; col++) {
      const sx = bbox.minX + (col + 0.5) * stepX;
      while (cIdx < crossings.length && crossings[cIdx].x <= sx) {
        winding += crossings[cIdx].dir;
        cIdx++;
      }
      if (winding !== 0) {
        filledCells++;
      }
    }
  }

  const bboxInkRatio = filledCells / (n * n);
  const inkArea = bboxInkRatio * bbox.width * bbox.height;
  const emArea = Math.max(1, upm * upm);
  const emInkRatio = Math.min(1, inkArea / emArea);
  // Thin stroke approximation: area ~= strokeWidth * (perimeter / 2)
  const estimatedStrokeWidth =
    perimeter > 1 ? Math.round((inkArea / (perimeter * 0.5)) * 10) / 10 : 0;

  return {
    emInkRatio,
    bboxInkRatio,
    estimatedStrokeWidth,
    bboxWidth: Math.round(bbox.width),
    bboxHeight: Math.round(bbox.height),
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export interface RawGlyphInkMeasurement {
  glyph: GlyphData;
  category: InkScriptCategory;
  emInkRatio: number;
  bboxInkRatio: number;
  estimatedStrokeWidth: number;
  bboxWidth: number;
  bboxHeight: number;
}

/**
 * Expensive scanline pass separated from threshold classification so UI sliders
 * can re-classify glyphs instantaneously without re-rasterizing contours.
 */
export function measureProjectInkDensities(
  project: FontProject,
  options?: { gridSize?: number; targetGlyphUnicodes?: number[] }
): { upm: number; measurements: RawGlyphInkMeasurement[] } {
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const gridSize = options?.gridSize ?? 44;
  const filterSet = options?.targetGlyphUnicodes ? new Set(options.targetGlyphUnicodes) : null;

  const measurements: RawGlyphInkMeasurement[] = [];
  for (const g of Object.values(project.glyphs || {})) {
    if (!g) continue;
    if (filterSet && !filterSet.has(g.unicode)) continue;
    const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
    if (!contours || contours.length === 0) continue;
    const m = measureContoursInkDensity(contours, upm, gridSize);
    if (m.emInkRatio <= 0.002) continue;
    measurements.push({
      glyph: g,
      category: classifyInkCategory(g.unicode),
      ...m,
    });
  }

  return { upm, measurements };
}

/**
 * Classify pre-measured ink densities against each script category's median using `thresholdPercent`.
 */
export function buildInkDensityReportFromMeasurements(
  measurements: RawGlyphInkMeasurement[],
  upm: number,
  thresholdPercentInput: number = 28
): InkDensityAnalysisReport {
  const emScale = upm / 1000;
  const thresholdPercent = Math.max(10, Math.min(60, thresholdPercentInput));
  const rawMeasured = measurements;

  const byCat = new Map<InkScriptCategory, RawGlyphInkMeasurement[]>();
  for (const item of rawMeasured) {
    const arr = byCat.get(item.category) ?? [];
    arr.push(item);
    byCat.set(item.category, arr);
  }

  const catMedianMap = new Map<InkScriptCategory, number>();
  for (const [cat, arr] of byCat.entries()) {
    catMedianMap.set(
      cat,
      median(arr.map((a) => a.emInkRatio))
    );
  }

  const items: GlyphInkDensityItem[] = [];
  let darkCount = 0;
  let lightCount = 0;
  let balancedCount = 0;

  for (const r of rawMeasured) {
    const catMed = catMedianMap.get(r.category) ?? r.emInkRatio;
    const deviationPercent =
      catMed > 0 ? Math.round(((r.emInkRatio - catMed) / catMed) * 100) : 0;

    let status: InkBalanceStatus = 'balanced';
    // Only flag outliers when the category has at least 3 glyphs for meaningful comparison
    const catSize = byCat.get(r.category)?.length ?? 0;
    if (catSize >= 3) {
      if (deviationPercent > thresholdPercent) {
        status = 'tooDark';
        darkCount++;
      } else if (deviationPercent < -thresholdPercent) {
        status = 'tooLight';
        lightCount++;
      } else {
        balancedCount++;
      }
    } else {
      balancedCount++;
    }

    // Approximate stroke-offset delta to pull the glyph halfway back toward the category median
    const maxDelta = 42 * emScale;
    let suggestedWeightDelta = 0;
    if (status !== 'balanced' && catMed > 0) {
      const ratio = catMed / Math.max(0.005, r.emInkRatio);
      const halfStep = (ratio - 1) * 0.5;
      const baseRef = Math.max(12 * emScale, r.estimatedStrokeWidth * 0.5 || 20 * emScale);
      suggestedWeightDelta = Math.round(
        Math.max(-maxDelta, Math.min(maxDelta, baseRef * halfStep))
      );
      if (status === 'tooDark' && suggestedWeightDelta >= 0) {
        suggestedWeightDelta = -Math.max(4, Math.round(6 * emScale));
      } else if (status === 'tooLight' && suggestedWeightDelta <= 0) {
        suggestedWeightDelta = Math.max(4, Math.round(6 * emScale));
      }
    }

    items.push({
      unicode: r.glyph.unicode,
      char: r.glyph.char || String.fromCodePoint(r.glyph.unicode),
      category: r.category,
      emInkRatio: r.emInkRatio,
      bboxInkRatio: r.bboxInkRatio,
      estimatedStrokeWidth: r.estimatedStrokeWidth,
      categoryMedian: catMed,
      deviationPercent,
      status,
      suggestedWeightDelta,
      bboxWidth: r.bboxWidth,
      bboxHeight: r.bboxHeight,
    });
  }

  // Sort most imbalanced first for immediate actionability
  items.sort((a, b) => Math.abs(b.deviationPercent) - Math.abs(a.deviationPercent));

  const categoryOrder: InkScriptCategory[] = [
    'hiragana',
    'katakana',
    'kanji',
    'latin',
    'digit',
    'punctuation',
    'other',
  ];
  const categories: CategoryInkStats[] = [];
  for (const cat of categoryOrder) {
    const arr = byCat.get(cat);
    if (!arr || arr.length === 0) continue;
    const ratios = arr.map((a) => a.emInkRatio);
    const catItems = items.filter((it) => it.category === cat);
    categories.push({
      category: cat,
      label: INK_CATEGORY_LABELS[cat],
      count: arr.length,
      medianEmRatio: catMedianMap.get(cat) ?? 0,
      minEmRatio: Math.min(...ratios),
      maxEmRatio: Math.max(...ratios),
      darkCount: catItems.filter((it) => it.status === 'tooDark').length,
      lightCount: catItems.filter((it) => it.status === 'tooLight').length,
    });
  }

  return {
    items,
    categories,
    totalAnalyzed: items.length,
    darkCount,
    lightCount,
    balancedCount,
    thresholdPercent,
  };
}

/**
 * Analyze visual ink density ("黒み") balance across all drawn glyphs in a project,
 * grouping by script category so narrow kana, dense kanji, and punctuation are judged fairly.
 */
export function analyzeProjectInkDensity(
  project: FontProject,
  options?: { thresholdPercent?: number; gridSize?: number; targetGlyphUnicodes?: number[] }
): InkDensityAnalysisReport {
  const { upm, measurements } = measureProjectInkDensities(project, options);
  return buildInkDensityReportFromMeasurements(measurements, upm, options?.thresholdPercent ?? 28);
}
