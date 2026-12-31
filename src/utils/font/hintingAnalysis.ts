import { FontProject, PathContour } from '../../types';
import { HintGaspEntry, HintSettingsConfig } from '../../types/mojikumi';
import { resolveCanvasMetrics } from './constants';
import { isPointInPolygon, sampleContourPoints } from '../path/bounds';

export interface StemBand {
  origin: number;
  width: number;
}

export interface GlyphStemHintProfile {
  hStems: StemBand[];
  vStems: StemBand[];
}

export interface AnalyzedHintProfile {
  blueValues: number[];
  otherBlues: number[];
  blueScale: number;
  blueShift: number;
  blueFuzz: number;
  stdHW: number;
  stdVW: number;
  stemSnapH: number[];
  stemSnapV: number[];
  cvtStems: number[];
  gaspTable: HintGaspEntry[];
  glyphStemCount: number;
}

export interface AnalyzeHintingOptions {
  scaleFactor?: number;
  compiledGlyphStems?: GlyphStemHintProfile[];
}

export const DEFAULT_GASP_TABLE: HintGaspEntry[] = [
  { ppem: 8, flags: 0x0002 }, // Small sizes: grayscale only (no gridfit)
  { ppem: 16, flags: 0x0003 }, // 9-16ppem: gridfit + doGray
  { ppem: 0xffff, flags: 0x000f }, // Larger sizes: ClearType symmetric smoothing + gridfit + doGray
];

function clusterStemWidths(widths: number[], tolerance: number, maxEntries: number): number[] {
  if (widths.length === 0) return [];
  const sorted = [...widths].sort((a, b) => a - b);
  const buckets: { sum: number; count: number }[] = [];
  for (const w of sorted) {
    const last = buckets[buckets.length - 1];
    if (last && Math.abs(w - last.sum / last.count) <= tolerance) {
      last.sum += w;
      last.count += 1;
    } else {
      buckets.push({ sum: w, count: 1 });
    }
  }
  return buckets
    .sort((a, b) => b.count - a.count)
    .slice(0, maxEntries)
    .map((b) => Math.max(1, Math.round(b.sum / b.count)))
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .sort((a, b) => a - b);
}

/**
 * Extract horizontal and vertical stem intervals (`hstem`/`vstem` in font Y-up units)
 * from normalized glyph contours.
 */
export function extractContoursStemBands(
  contours: PathContour[],
  upm: number = 1000
): GlyphStemHintProfile {
  const safeUpm = upm > 0 ? upm : 1000;
  const minStem = Math.max(8, Math.round(safeUpm * 0.015));
  const maxStem = Math.max(minStem + 1, Math.round(safeUpm * 0.25));
  const alignTol = Math.max(4, Math.round(safeUpm * 0.01));

  const points: { x: number; y: number }[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const c of contours) {
    for (const n of c.nodes || []) {
      if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) continue;
      points.push({ x: n.x, y: n.y });
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
  }

  if (points.length < 4 || !Number.isFinite(minX)) {
    return { hStems: [], vStems: [] };
  }

  const closedPolys = contours
    .filter((c) => c.closed && (c.nodes?.length ?? 0) >= 3)
    .map((c) => sampleContourPoints(c, 6))
    .filter((poly) => poly.length >= 3);

  const isFilled = (px: number, py: number): boolean => {
    if (closedPolys.length === 0) return true;
    let parity = 0;
    for (const poly of closedPolys) {
      if (isPointInPolygon({ x: px, y: py }, poly)) parity++;
    }
    return parity % 2 === 1;
  };

  // Vertical stems (X pairs)
  const xClusters: { x: number; count: number; minY: number; maxY: number }[] = [];
  for (const pt of points) {
    const found = xClusters.find((g) => Math.abs(g.x - pt.x) <= alignTol);
    if (found) {
      found.x = (found.x * found.count + pt.x) / (found.count + 1);
      found.count++;
      if (pt.y < found.minY) found.minY = pt.y;
      if (pt.y > found.maxY) found.maxY = pt.y;
    } else {
      xClusters.push({ x: pt.x, count: 1, minY: pt.y, maxY: pt.y });
    }
  }
  const sigX = xClusters.filter((g) => g.count >= 2).sort((a, b) => a.x - b.x);
  const vStems: StemBand[] = [];
  for (let i = 0; i < sigX.length - 1; i++) {
    const left = sigX[i];
    const right = sigX[i + 1];
    const width = Math.round(right.x - left.x);
    if (width < minStem || width > maxStem) continue;
    const centerX = (left.x + right.x) / 2;
    const spanLo = Math.max(left.minY, right.minY);
    const spanHi = Math.min(left.maxY, right.maxY);
    const lo = spanHi > spanLo ? spanLo : minY;
    const hi = spanHi > spanLo ? spanHi : maxY;
    if ([0.25, 0.5, 0.75].some((t) => isFilled(centerX, lo + (hi - lo) * t))) {
      const origin = Math.round(left.x);
      const prev = vStems[vStems.length - 1];
      if (!prev || origin >= prev.origin + prev.width) {
        vStems.push({ origin, width });
      }
    }
    if (vStems.length >= 12) break;
  }

  // Horizontal stems (Y pairs)
  const yClusters: { y: number; count: number; minX: number; maxX: number }[] = [];
  for (const pt of points) {
    const found = yClusters.find((g) => Math.abs(g.y - pt.y) <= alignTol);
    if (found) {
      found.y = (found.y * found.count + pt.y) / (found.count + 1);
      found.count++;
      if (pt.x < found.minX) found.minX = pt.x;
      if (pt.x > found.maxX) found.maxX = pt.x;
    } else {
      yClusters.push({ y: pt.y, count: 1, minX: pt.x, maxX: pt.x });
    }
  }
  const sigY = yClusters.filter((g) => g.count >= 2).sort((a, b) => a.y - b.y);
  const hStems: StemBand[] = [];
  for (let i = 0; i < sigY.length - 1; i++) {
    const bot = sigY[i];
    const top = sigY[i + 1];
    const width = Math.round(top.y - bot.y);
    if (width < minStem || width > maxStem) continue;
    const centerY = (bot.y + top.y) / 2;
    const spanLo = Math.max(bot.minX, top.minX);
    const spanHi = Math.min(bot.maxX, top.maxX);
    const lo = spanHi > spanLo ? spanLo : minX;
    const hi = spanHi > spanLo ? spanHi : maxX;
    if ([0.25, 0.5, 0.75].some((t) => isFilled(lo + (hi - lo) * t, centerY))) {
      const origin = Math.round(bot.y);
      const prev = hStems[hStems.length - 1];
      if (!prev || origin >= prev.origin + prev.width) {
        hStems.push({ origin, width });
      }
    }
    if (hStems.length >= 12) break;
  }

  return { hStems, vStems };
}

/**
 * Extract horizontal and vertical stem intervals directly from a compiled opentype.Path.
 */
export function extractOpenTypePathStemBands(
  path: { commands?: Array<{ type: string; x?: number; y?: number }> } | undefined,
  upm: number = 1000
): GlyphStemHintProfile {
  const cmds = path?.commands;
  if (!cmds || cmds.length === 0) return { hStems: [], vStems: [] };
  const contours: PathContour[] = [];
  let current: { x: number; y: number }[] = [];
  for (const cmd of cmds) {
    if (cmd.type === 'M') {
      if (current.length >= 3) {
        contours.push({
          id: `ot_c_${contours.length}`,
          closed: true,
          nodes: current.map((pt, idx) => ({ id: `n_${idx}`, x: pt.x, y: pt.y })),
        });
      }
      current = typeof cmd.x === 'number' && typeof cmd.y === 'number' ? [{ x: cmd.x, y: cmd.y }] : [];
    } else if ((cmd.type === 'L' || cmd.type === 'C' || cmd.type === 'Q') && typeof cmd.x === 'number' && typeof cmd.y === 'number') {
      current.push({ x: cmd.x, y: cmd.y });
    } else if (cmd.type === 'Z') {
      if (current.length >= 3) {
        contours.push({
          id: `ot_c_${contours.length}`,
          closed: true,
          nodes: current.map((pt, idx) => ({ id: `n_${idx}`, x: pt.x, y: pt.y })),
        });
      }
      current = [];
    }
  }
  if (current.length >= 3) {
    contours.push({
      id: `ot_c_${contours.length}`,
      closed: true,
      nodes: current.map((pt, idx) => ({ id: `n_${idx}`, x: pt.x, y: pt.y })),
    });
  }
  return extractContoursStemBands(contours, upm);
}

/**
 * Analyze all glyph outlines in a project to automatically derive
 * PostScript BlueValues, OtherBlues, StdHW/StdVW, StemSnapH/V, and TrueType CVT stems.
 */
export function analyzeProjectHinting(
  project: FontProject,
  options?: AnalyzeHintingOptions
): AnalyzedHintProfile {
  const upm = project.metadata?.unitsPerEm || 1000;
  const metrics = resolveCanvasMetrics(project.metadata, upm);
  const scaleFactor =
    typeof options?.scaleFactor === 'number' &&
    Number.isFinite(options.scaleFactor) &&
    options.scaleFactor > 0
      ? options.scaleFactor
      : 1;

  // Resolve font Y-up metric positions (matching compilerCore's optical scale anchor & 0.02..0.98em band)
  const toFontY = (canvasY: number) => Math.round(metrics.baselineY - canvasY);
  const anchorY = Math.round(upm * 0.45);
  const minFontBandY = Math.round(metrics.baselineY - upm * 0.98);
  const maxFontBandY = Math.round(metrics.baselineY - upm * 0.02);
  const scaleZoneY = (canvasY: number) => {
    const raw = toFontY(canvasY);
    if (Math.abs(scaleFactor - 1) <= 0.001) return raw;
    const anchorFontY = metrics.baselineY - anchorY;
    const scaled = Math.round(anchorFontY + (raw - anchorFontY) * scaleFactor);
    return Math.max(minFontBandY, Math.min(maxFontBandY, scaled));
  };
  const capTopY = Math.max(100, scaleZoneY(metrics.capHeightY));
  const xTopY = Math.max(50, scaleZoneY(metrics.xHeightY));
  const ascTopY = Math.max(capTopY, scaleZoneY(metrics.ascenderY));
  const descBotY = Math.min(-50, scaleZoneY(metrics.descenderY));

  const hWidths: number[] = [];
  const vWidths: number[] = [];
  let glyphStemCount = 0;

  if (options?.compiledGlyphStems && options.compiledGlyphStems.length > 0) {
    for (const profile of options.compiledGlyphStems) {
      if (profile.hStems.length > 0 || profile.vStems.length > 0) {
        glyphStemCount++;
      }
      for (const hs of profile.hStems) hWidths.push(hs.width);
      for (const vs of profile.vStems) vWidths.push(vs.width);
    }
  } else {
    for (const glyph of Object.values(project.glyphs || {})) {
      if (!glyph?.contours || glyph.contours.length === 0) continue;
      const mapPoint = (pt: { x: number; y: number }) => ({
        x: pt.x * scaleFactor,
        y:
          Math.abs(scaleFactor - 1) <= 0.001
            ? metrics.baselineY - pt.y
            : metrics.baselineY - (anchorY + (pt.y - anchorY) * scaleFactor),
      });
      const fontContours: PathContour[] = glyph.contours.map((c) => ({
        ...c,
        nodes: c.nodes.map((n) => {
          const anchor = mapPoint(n);
          return {
            ...n,
            x: anchor.x,
            y: anchor.y,
            handleIn: n.handleIn ? mapPoint(n.handleIn) : null,
            handleOut: n.handleOut ? mapPoint(n.handleOut) : null,
          };
        }),
      }));
      const profile = extractContoursStemBands(fontContours, upm);
      if (profile.hStems.length > 0 || profile.vStems.length > 0) {
        glyphStemCount++;
      }
      for (const hs of profile.hStems) hWidths.push(hs.width);
      for (const vs of profile.vStems) vWidths.push(vs.width);
    }
  }

  const defaultStem = Math.max(20, Math.round(upm * 0.08));
  const stemTol = Math.max(4, Math.round(upm * 0.015));

  // Frequency-sorted clusters, then ascending for Type 1/CFF StemSnap arrays
  const snapH = clusterStemWidths(hWidths, stemTol, 8);
  const snapV = clusterStemWidths(vWidths, stemTol, 8);

  const countModes = (widths: number[]): number => {
    const finiteWidths = widths.filter((w) => Number.isFinite(w));
    if (finiteWidths.length === 0) return defaultStem;
    const sorted = finiteWidths.sort((a, b) => a - b);
    let bestVal = sorted[0];
    let bestCount = 0;
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < sorted.length; i++) {
      const candidate = sorted[i];
      const minBound = candidate - stemTol;
      const maxBound = candidate + stemTol;
      while (lo < sorted.length && sorted[lo] < minBound) lo++;
      while (hi < sorted.length && sorted[hi] <= maxBound) hi++;
      const c = hi - lo;
      if (c > bestCount) {
        bestCount = c;
        bestVal = candidate;
      }
    }
    return Math.max(1, Math.round(bestVal));
  };

  const stdHW = hWidths.length > 0 ? countModes(hWidths) : defaultStem;
  const stdVW = vWidths.length > 0 ? countModes(vWidths) : defaultStem;
  const finalSnapH = snapH.includes(stdHW) ? snapH : [stdHW, ...snapH].sort((a, b) => a - b);
  const finalSnapV = snapV.includes(stdVW) ? snapV : [stdVW, ...snapV].sort((a, b) => a - b);

  // Overshoot margin proportional to UPM (typically 12-16 units for 1000 UPM)
  const overshoot = Math.max(8, Math.round(upm * 0.015));
  const rawZones: [number, number][] = [
    [-overshoot, 0], // Baseline zone
    [xTopY, xTopY + overshoot],
    [capTopY, capTopY + overshoot],
  ];
  if (ascTopY > capTopY + overshoot * 2) {
    rawZones.push([ascTopY, ascTopY + overshoot]);
  }
  // Ensure BlueValues pairs never overlap (CFF spec requires ascending order with >= 2*blueFuzz+1 separation)
  const blueValues: number[] = [];
  for (const [lo, hi] of rawZones.sort((a, b) => a[0] - b[0])) {
    const prevHi = blueValues.length > 0 ? blueValues[blueValues.length - 1] : -Infinity;
    if (lo > prevHi + 2) {
      blueValues.push(lo, hi);
    }
    if (blueValues.length >= 14) break;
  }

  const otherBlues = [descBotY - overshoot, descBotY];
  const maxZoneSpan = Math.max(overshoot, 20);
  const blueScale = Math.min(0.0625, Number((0.75 / maxZoneSpan).toFixed(6)));

  const cvtSet = new Set<number>([0, stdHW, stdVW, ...finalSnapH, ...finalSnapV]);
  const cvtStems = Array.from(cvtSet).filter((v) => Number.isFinite(v)).slice(0, 32);

  return {
    blueValues,
    otherBlues,
    blueScale,
    blueShift: 7,
    blueFuzz: 1,
    stdHW,
    stdVW,
    stemSnapH: finalSnapH.slice(0, 12),
    stemSnapV: finalSnapV.slice(0, 12),
    cvtStems,
    gaspTable: DEFAULT_GASP_TABLE.map((entry) => ({ ...entry })),
    glyphStemCount,
  };
}

/**
 * Helper resolving complete PS/TT hinting values combining user HintSettingsConfig overrides
 * with auto-analyzed values from the current font project.
 */
export function resolveHintSettingsForProject(
  project: FontProject,
  overrides?: Partial<HintSettingsConfig>,
  analyzeOptions?: AnalyzeHintingOptions
): AnalyzedHintProfile & { psAutoHint: boolean; ttHint: boolean; ttDropoutMode: number; ttGridSnapInstructions: boolean } {
  const analyzed = analyzeProjectHinting(project, analyzeOptions);
  const cfg = { ...project.openTypeFeatures?.hintSettings, ...overrides };

  return {
    psAutoHint: Boolean(cfg.psAutoHint),
    ttHint: Boolean(cfg.ttHint),
    ttDropoutMode: cfg.ttDropoutMode ?? 4,
    ttGridSnapInstructions: cfg.ttGridSnapInstructions ?? true,
    blueValues: cfg.blueValues && cfg.blueValues.length >= 2 ? cfg.blueValues : analyzed.blueValues,
    otherBlues: cfg.otherBlues && cfg.otherBlues.length >= 2 ? cfg.otherBlues : analyzed.otherBlues,
    blueScale: cfg.blueScale ?? analyzed.blueScale,
    blueShift: cfg.blueShift ?? analyzed.blueShift,
    blueFuzz: cfg.blueFuzz ?? analyzed.blueFuzz,
    stdHW: cfg.stdHW && cfg.stdHW > 0 ? cfg.stdHW : analyzed.stdHW,
    stdVW: cfg.stdVW && cfg.stdVW > 0 ? cfg.stdVW : analyzed.stdVW,
    stemSnapH: cfg.stemSnapH && cfg.stemSnapH.length > 0 ? cfg.stemSnapH : analyzed.stemSnapH,
    stemSnapV: cfg.stemSnapV && cfg.stemSnapV.length > 0 ? cfg.stemSnapV : analyzed.stemSnapV,
    cvtStems: cfg.cvtStems && cfg.cvtStems.length > 0 ? cfg.cvtStems : analyzed.cvtStems,
    gaspTable: cfg.gaspTable && cfg.gaspTable.length > 0 ? cfg.gaspTable : analyzed.gaspTable,
    glyphStemCount: analyzed.glyphStemCount,
  };
}
