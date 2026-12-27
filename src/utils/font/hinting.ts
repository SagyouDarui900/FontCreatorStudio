import { FontProject, PathContour } from '../../types';
import { HintGaspEntry, HintSettingsConfig } from '../../types/mojikumi';
import { extractSfntTableBytes } from './cmapTable';
import { resolveCanvasMetrics } from './constants';
import { injectSfntTables } from './kernTable';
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

export interface CffHintInjectionOptions {
  blueValues?: number[];
  otherBlues?: number[];
  blueScale?: number;
  blueShift?: number;
  blueFuzz?: number;
  stdHW?: number;
  stdVW?: number;
  stemSnapH?: number[];
  stemSnapV?: number[];
  glyphStems?: (GlyphStemHintProfile | null)[];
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

export interface AnalyzeHintingOptions {
  scaleFactor?: number;
  compiledGlyphStems?: GlyphStemHintProfile[];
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

// ============================================================================
// Binary CFF (PostScript) Private DICT & CharString Hint Injection
// ============================================================================

function encodeCffInt(val: number): number[] {
  const n = Math.round(val);
  if (n >= -107 && n <= 107) {
    return [n + 139];
  }
  if (n >= 108 && n <= 1131) {
    const v = n - 108;
    return [247 + (v >> 8), v & 0xff];
  }
  if (n >= -1131 && n <= -108) {
    const v = -n - 108;
    return [251 + (v >> 8), v & 0xff];
  }
  if (n >= -32768 && n <= 32767) {
    return [28, (n >> 8) & 0xff, n & 0xff];
  }
  return [29, (n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function encodeCffDictInt4(val: number): number[] {
  const n = Math.round(val);
  return [29, (n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function encodeCffReal(val: number): number[] {
  let str = Number.isFinite(val) ? val.toString() : '0';
  if (str.includes('e')) {
    str = val.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
  }
  const nibbles: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch >= '0' && ch <= '9') nibbles.push(ch.charCodeAt(0) - 48);
    else if (ch === '.') nibbles.push(0x0a);
    else if (ch === '-') nibbles.push(0x0e);
  }
  nibbles.push(0x0f);
  if (nibbles.length % 2 !== 0) nibbles.push(0x0f);
  const out = [30];
  for (let i = 0; i < nibbles.length; i += 2) {
    out.push((nibbles[i] << 4) | nibbles[i + 1]);
  }
  return out;
}

function encodeCffDeltaArray(values: number[]): number[] {
  if (values.length === 0) return [];
  const out: number[] = [];
  let prev = 0;
  for (const raw of values) {
    const v = Math.round(raw);
    out.push(...encodeCffInt(v - prev));
    prev = v;
  }
  return out;
}

function encodeCffOp(op: number): number[] {
  if (op >= 1200) {
    return [12, op - 1200];
  }
  return [op];
}

interface ParsedCffIndex {
  items: Uint8Array[];
  endOffset: number;
}

function parseCffIndex(bytes: Uint8Array, start: number): ParsedCffIndex {
  const count = (bytes[start] << 8) | bytes[start + 1];
  if (count === 0) {
    return { items: [], endOffset: start + 2 };
  }
  const offSize = bytes[start + 2];
  const offsetArrayStart = start + 3;
  const readOffset = (idx: number): number => {
    let v = 0;
    const p = offsetArrayStart + idx * offSize;
    for (let k = 0; k < offSize; k++) {
      v = (v << 8) | bytes[p + k];
    }
    return v;
  };
  const offsets: number[] = [];
  for (let i = 0; i <= count; i++) {
    offsets.push(readOffset(i));
  }
  const dataStart = offsetArrayStart + (count + 1) * offSize - 1;
  const items: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    const s = dataStart + offsets[i];
    const e = dataStart + offsets[i + 1];
    items.push(bytes.subarray(s, e));
  }
  return {
    items,
    endOffset: dataStart + offsets[count],
  };
}

function buildCffIndex(items: Uint8Array[]): Uint8Array {
  if (items.length === 0) {
    return new Uint8Array([0, 0]);
  }
  let totalDataSize = 0;
  for (const item of items) totalDataSize += item.length;
  const maxOffset = 1 + totalDataSize;
  const offSize =
    maxOffset <= 0xff ? 1 : maxOffset <= 0xffff ? 2 : maxOffset <= 0xffffff ? 3 : 4;

  const headerSize = 3 + (items.length + 1) * offSize;
  const out = new Uint8Array(headerSize + totalDataSize);
  out[0] = (items.length >> 8) & 0xff;
  out[1] = items.length & 0xff;
  out[2] = offSize;

  const writeOffset = (idx: number, val: number) => {
    const base = 3 + idx * offSize;
    for (let k = offSize - 1; k >= 0; k--) {
      out[base + (offSize - 1 - k)] = (val >>> (k * 8)) & 0xff;
    }
  };

  let curOffset = 1;
  let dataCursor = headerSize;
  for (let i = 0; i < items.length; i++) {
    writeOffset(i, curOffset);
    out.set(items[i], dataCursor);
    curOffset += items[i].length;
    dataCursor += items[i].length;
  }
  writeOffset(items.length, curOffset);
  return out;
}

interface RawDictEntry {
  op: number;
  operandBytes: Uint8Array;
  numbers: number[];
}

function parseRawCffDict(bytes: Uint8Array): RawDictEntry[] {
  const entries: RawDictEntry[] = [];
  let i = 0;
  let operandStart = 0;
  let numbers: number[] = [];
  while (i < bytes.length) {
    const b0 = bytes[i];
    if (b0 <= 21) {
      const opBytesLen = b0 === 12 ? 2 : 1;
      const op = b0 === 12 ? 1200 + bytes[i + 1] : b0;
      entries.push({
        op,
        operandBytes: bytes.slice(operandStart, i),
        numbers,
      });
      i += opBytesLen;
      operandStart = i;
      numbers = [];
    } else if (b0 === 28) {
      const raw = (bytes[i + 1] << 8) | bytes[i + 2];
      numbers.push(raw >= 0x8000 ? raw - 0x10000 : raw);
      i += 3;
    } else if (b0 === 29) {
      const raw =
        (bytes[i + 1] << 24) | (bytes[i + 2] << 16) | (bytes[i + 3] << 8) | bytes[i + 4];
      numbers.push(raw | 0);
      i += 5;
    } else if (b0 === 30) {
      i += 1;
      while (i < bytes.length) {
        const b = bytes[i++];
        if ((b >> 4) === 0x0f || (b & 0x0f) === 0x0f) break;
      }
    } else if (b0 >= 32 && b0 <= 246) {
      numbers.push(b0 - 139);
      i += 1;
    } else if (b0 >= 247 && b0 <= 250) {
      numbers.push((b0 - 247) * 256 + bytes[i + 1] + 108);
      i += 2;
    } else if (b0 >= 251 && b0 <= 254) {
      numbers.push(-(b0 - 251) * 256 - bytes[i + 1] - 108);
      i += 2;
    } else {
      i += 1;
    }
  }
  return entries;
}

/**
 * Safely prepend CFF Type 2 `hstem` / `vstem` stem hints into a raw CharString.
 * Preserves the glyph's advance width delta when `opentype.js` encoded `width`
 * as the first operand before `rmoveto`/`hmoveto`/`vmoveto`/`endchar`.
 */
function injectStemsIntoType2CharString(
  charString: Uint8Array,
  profile: GlyphStemHintProfile
): Uint8Array {
  if (!profile || (profile.hStems.length === 0 && profile.vStems.length === 0)) {
    return charString;
  }
  if (charString.length === 0) return charString;

  // Read leading operands until the first operator byte
  let i = 0;
  const operandSpans: { start: number; end: number }[] = [];
  let firstOp = -1;

  while (i < charString.length) {
    const b0 = charString[i];
    if (b0 <= 27 || b0 === 29 || b0 === 30 || b0 === 31) {
      firstOp = b0;
      break;
    }
    const start = i;
    if (b0 === 28) {
      i += 3;
    } else if (b0 >= 32 && b0 <= 246) {
      i += 1;
    } else if (b0 >= 247 && b0 <= 254) {
      i += 2;
    } else if (b0 === 255) {
      i += 5;
    } else {
      break;
    }
    if (i <= charString.length) {
      operandSpans.push({ start, end: i });
    }
  }

  // Skip if charstring already contains stem or mask hints
  if (
    firstOp === 1 ||
    firstOp === 3 ||
    firstOp === 18 ||
    firstOp === 19 ||
    firstOp === 20 ||
    firstOp === 23
  ) {
    return charString;
  }

  // Determine whether the first operand is the advanceWidth delta
  let hasExplicitWidth = false;
  if (firstOp === 21 && operandSpans.length >= 3 && (operandSpans.length & 1) === 1) {
    // rmoveto: [width, dx, dy]
    hasExplicitWidth = true;
  } else if ((firstOp === 4 || firstOp === 22) && operandSpans.length >= 2 && (operandSpans.length & 1) === 0) {
    // vmoveto / hmoveto: [width, d]
    hasExplicitWidth = true;
  } else if (firstOp === 14 && operandSpans.length === 1) {
    // endchar: [width]
    hasExplicitWidth = true;
  }

  const stemBytes: number[] = [];
  if (hasExplicitWidth && operandSpans.length > 0) {
    const wSpan = operandSpans[0];
    for (let k = wSpan.start; k < wSpan.end; k++) {
      stemBytes.push(charString[k]);
    }
  }

  const hStems = profile.hStems.slice(0, 12);
  const vStems = profile.vStems.slice(0, 12);

  if (hStems.length > 0) {
    let cursor = 0;
    for (const s of hStems) {
      stemBytes.push(...encodeCffInt(s.origin - cursor));
      stemBytes.push(...encodeCffInt(s.width));
      cursor = s.origin + s.width;
    }
    stemBytes.push(1); // hstem
  }

  if (vStems.length > 0) {
    let cursor = 0;
    for (const s of vStems) {
      stemBytes.push(...encodeCffInt(s.origin - cursor));
      stemBytes.push(...encodeCffInt(s.width));
      cursor = s.origin + s.width;
    }
    stemBytes.push(3); // vstem
  }

  const bodyStart = hasExplicitWidth ? operandSpans[0].end : 0;
  const body = charString.subarray(bodyStart);
  const out = new Uint8Array(stemBytes.length + body.length);
  out.set(stemBytes, 0);
  out.set(body, stemBytes.length);
  return out;
}

/**
 * Rebuild the `CFF ` table inside a compiled OTF buffer to include
 * Private DICT stem/alignment hinting (`BlueValues`, `OtherBlues`, `BlueScale`,
 * `BlueShift`, `BlueFuzz`, `StdHW`, `StdVW`, `StemSnapH`, `StemSnapV`) and
 * optional per-glyph Type 2 `hstem`/`vstem` instructions.
 */
export function injectCffHintingIntoOtfBuffer(
  otfBuffer: ArrayBuffer,
  options: CffHintInjectionOptions
): ArrayBuffer {
  const cff = extractSfntTableBytes(otfBuffer, 'CFF ');
  if (!cff || cff.length < 16) return otfBuffer;

  const major = cff[0];
  if (major !== 1) return otfBuffer; // CFF v1 only

  const hdrSize = cff[2];
  const headerBytes = cff.subarray(0, hdrSize);
  const nameIndex = parseCffIndex(cff, hdrSize);
  const topDictIndex = parseCffIndex(cff, nameIndex.endOffset);
  const stringIndex = parseCffIndex(cff, topDictIndex.endOffset);
  const gsubrIndex = parseCffIndex(cff, stringIndex.endOffset);

  if (topDictIndex.items.length !== 1) return otfBuffer;
  const rawTopEntries = parseRawCffDict(topDictIndex.items[0]);

  // Skip CID-keyed CFF fonts if present (not produced by compilerCore)
  if (rawTopEntries.some((e) => e.op === 1230)) {
    return otfBuffer;
  }

  const getOffsetEntry = (op: number): number[] | null =>
    rawTopEntries.find((e) => e.op === op)?.numbers ?? null;

  const charsetOffset = getOffsetEntry(15)?.[0] ?? 0;
  const encodingOffset = getOffsetEntry(16)?.[0] ?? 0;
  const charStringsOffset = getOffsetEntry(17)?.[0] ?? 0;
  const privatePair = getOffsetEntry(18) ?? [0, 0];
  const oldPrivateSize = privatePair[0] ?? 0;
  const oldPrivateOffset = privatePair[1] ?? 0;

  if (charStringsOffset <= 0) return otfBuffer;

  const charStringsIndex = parseCffIndex(cff, charStringsOffset);
  const numGlyphs = charStringsIndex.items.length;

  // Charset runs from charsetOffset to next major block (encoding or charStrings)
  let charsetBytes: Uint8Array = new Uint8Array(0);
  if (charsetOffset > 2) {
    const charsetEnd =
      encodingOffset > charsetOffset && encodingOffset < charStringsOffset
        ? encodingOffset
        : charStringsOffset;
    charsetBytes = cff.subarray(charsetOffset, charsetEnd);
  }

  let encodingBytes: Uint8Array = new Uint8Array(0);
  if (encodingOffset > 1 && encodingOffset < charStringsOffset) {
    encodingBytes = cff.subarray(encodingOffset, charStringsOffset);
  }

  // Parse existing Private DICT + optional local Subrs
  let existingDefaultWidthX = 0;
  let existingNominalWidthX = 0;
  let localSubrBytes: Uint8Array = new Uint8Array(0);
  if (oldPrivateSize > 0 && oldPrivateOffset > 0 && oldPrivateOffset + oldPrivateSize <= cff.length) {
    const oldPrivateEntries = parseRawCffDict(
      cff.subarray(oldPrivateOffset, oldPrivateOffset + oldPrivateSize)
    );
    const dw = oldPrivateEntries.find((e) => e.op === 20)?.numbers[0];
    const nw = oldPrivateEntries.find((e) => e.op === 21)?.numbers[0];
    if (typeof dw === 'number') existingDefaultWidthX = dw;
    if (typeof nw === 'number') existingNominalWidthX = nw;
    const subrsRel = oldPrivateEntries.find((e) => e.op === 19)?.numbers[0];
    if (typeof subrsRel === 'number' && subrsRel > 0) {
      const subrIndex = parseCffIndex(cff, oldPrivateOffset + subrsRel);
      localSubrBytes = cff.subarray(oldPrivateOffset + subrsRel, subrIndex.endOffset);
    }
  }

  // Inject per-glyph Type 2 stem hints when provided
  const patchedCharStrings = charStringsIndex.items.map((cs, gid) => {
    const profile = options.glyphStems?.[gid];
    if (!profile) return cs;
    return injectStemsIntoType2CharString(cs, profile);
  });
  const newCharStringsIndexBytes = buildCffIndex(patchedCharStrings);

  // Build enhanced Private DICT
  const privateBytesList: number[] = [];
  if (options.blueValues && options.blueValues.length >= 2) {
    const pairs = options.blueValues.slice(0, 14);
    if (pairs.length % 2 !== 0) pairs.pop();
    if (pairs.length >= 2) {
      privateBytesList.push(...encodeCffDeltaArray(pairs), ...encodeCffOp(6));
    }
  }
  if (options.otherBlues && options.otherBlues.length >= 2) {
    const pairs = options.otherBlues.slice(0, 10);
    if (pairs.length % 2 !== 0) pairs.pop();
    if (pairs.length >= 2) {
      privateBytesList.push(...encodeCffDeltaArray(pairs), ...encodeCffOp(7));
    }
  }
  if (typeof options.blueScale === 'number' && Number.isFinite(options.blueScale)) {
    privateBytesList.push(...encodeCffReal(options.blueScale), ...encodeCffOp(1209));
  }
  if (typeof options.blueShift === 'number' && Number.isFinite(options.blueShift)) {
    privateBytesList.push(...encodeCffInt(options.blueShift), ...encodeCffOp(1210));
  }
  if (typeof options.blueFuzz === 'number' && Number.isFinite(options.blueFuzz)) {
    privateBytesList.push(...encodeCffInt(options.blueFuzz), ...encodeCffOp(1211));
  }
  if (typeof options.stdHW === 'number' && options.stdHW > 0) {
    privateBytesList.push(...encodeCffInt(options.stdHW), ...encodeCffOp(10));
  }
  if (typeof options.stdVW === 'number' && options.stdVW > 0) {
    privateBytesList.push(...encodeCffInt(options.stdVW), ...encodeCffOp(11));
  }
  if (options.stemSnapH && options.stemSnapH.length > 0) {
    privateBytesList.push(...encodeCffDeltaArray(options.stemSnapH.slice(0, 12)), ...encodeCffOp(1212));
  }
  if (options.stemSnapV && options.stemSnapV.length > 0) {
    privateBytesList.push(...encodeCffDeltaArray(options.stemSnapV.slice(0, 12)), ...encodeCffOp(1213));
  }
  if (existingDefaultWidthX !== 0) {
    privateBytesList.push(...encodeCffInt(existingDefaultWidthX), ...encodeCffOp(20));
  }
  if (existingNominalWidthX !== 0) {
    privateBytesList.push(...encodeCffInt(existingNominalWidthX), ...encodeCffOp(21));
  }
  if (localSubrBytes.length > 0) {
    // Subrs offset is relative to start of Private DICT; use fixed 5-byte int so length is invariant
    const subrOffsetPos = privateBytesList.length;
    privateBytesList.push(...encodeCffDictInt4(0), ...encodeCffOp(19));
    const privLen = privateBytesList.length;
    const subrPtrBytes = encodeCffDictInt4(privLen);
    for (let k = 0; k < 5; k++) {
      privateBytesList[subrOffsetPos + k] = subrPtrBytes[k];
    }
  }
  const newPrivateBytes = new Uint8Array(privateBytesList);

  const nameIdxBytes = cff.subarray(hdrSize, nameIndex.endOffset);
  const stringIdxBytes = cff.subarray(topDictIndex.endOffset, stringIndex.endOffset);
  const gsubrIdxBytes = cff.subarray(stringIndex.endOffset, gsubrIndex.endOffset);

  // Use fixed 5-byte int29 encoding for updated offsets in Top DICT so Top DICT size stays constant
  const buildTopDictBytes = (
    nextCharsetOffset: number,
    nextEncodingOffset: number,
    nextCharStringsOffset: number,
    nextPrivateSize: number,
    nextPrivateOffset: number
  ): Uint8Array => {
    const parts: number[] = [];
    for (const entry of rawTopEntries) {
      if (entry.op === 15 || entry.op === 16 || entry.op === 17 || entry.op === 18) continue;
      for (const b of entry.operandBytes) parts.push(b);
      parts.push(...encodeCffOp(entry.op));
    }
    parts.push(...encodeCffDictInt4(nextCharsetOffset), ...encodeCffOp(15));
    if (encodingOffset > 1 && encodingBytes.length > 0) {
      parts.push(...encodeCffDictInt4(nextEncodingOffset), ...encodeCffOp(16));
    } else if (encodingOffset === 0 || encodingOffset === 1) {
      parts.push(...encodeCffInt(encodingOffset), ...encodeCffOp(16));
    }
    parts.push(...encodeCffDictInt4(nextCharStringsOffset), ...encodeCffOp(17));
    parts.push(
      ...encodeCffDictInt4(nextPrivateSize),
      ...encodeCffDictInt4(nextPrivateOffset),
      ...encodeCffOp(18)
    );
    return new Uint8Array(parts);
  };

  // Two passes guarantees exact Top DICT INDEX offset size convergence
  let topDictBytes = buildTopDictBytes(0, 0, 0, newPrivateBytes.length, 0);
  let topDictIdxBytes = buildCffIndex([topDictBytes]);
  for (let pass = 0; pass < 2; pass++) {
    const startAfterTop =
      headerBytes.length +
      nameIdxBytes.length +
      topDictIdxBytes.length +
      stringIdxBytes.length +
      gsubrIdxBytes.length;

    const nextCharsetOff = charsetOffset > 2 ? startAfterTop : charsetOffset;
    const afterCharset = startAfterTop + charsetBytes.length;
    const nextEncodingOff = encodingBytes.length > 0 ? afterCharset : encodingOffset;
    const nextCharStringsOff = afterCharset + encodingBytes.length;
    const nextPrivateOff = nextCharStringsOff + newCharStringsIndexBytes.length;

    topDictBytes = buildTopDictBytes(
      nextCharsetOff,
      nextEncodingOff,
      nextCharStringsOff,
      newPrivateBytes.length,
      nextPrivateOff
    );
    topDictIdxBytes = buildCffIndex([topDictBytes]);
  }

  const totalSize =
    headerBytes.length +
    nameIdxBytes.length +
    topDictIdxBytes.length +
    stringIdxBytes.length +
    gsubrIdxBytes.length +
    charsetBytes.length +
    encodingBytes.length +
    newCharStringsIndexBytes.length +
    newPrivateBytes.length +
    localSubrBytes.length;

  const newCff = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of [
    headerBytes,
    nameIdxBytes,
    topDictIdxBytes,
    stringIdxBytes,
    gsubrIdxBytes,
    charsetBytes,
    encodingBytes,
    newCharStringsIndexBytes,
    newPrivateBytes,
    localSubrBytes,
  ]) {
    if (chunk.length > 0) {
      newCff.set(chunk, pos);
      pos += chunk.length;
    }
  }

  if (numGlyphs <= 0) return otfBuffer;
  return injectSfntTables(otfBuffer, [{ tag: 'CFF ', data: newCff }]);
}

// ============================================================================
// Binary TrueType Hinting Builders (`gasp`, `cvt `, `prep`, `glyf` instructions)
// ============================================================================

/**
 * Build OpenType `gasp` (Grid-fitting and Scan-conversion Procedure) table (version 1).
 */
export function buildGaspTableBytes(entries: HintGaspEntry[]): Uint8Array {
  const map = new Map<number, number>();
  for (const item of entries) {
    const ppem = Math.max(0, Math.min(0xffff, Math.round(item.ppem)));
    const flags = Math.max(0, Math.min(0x000f, Math.round(item.flags)));
    map.set(ppem, flags);
  }
  if (!map.has(0xffff)) {
    map.set(0xffff, 0x000f);
  }
  const sorted = Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  const out = new Uint8Array(4 + sorted.length * 4);
  const view = new DataView(out.buffer);
  view.setUint16(0, 1, false); // version 1
  view.setUint16(2, sorted.length, false); // numRanges
  let off = 4;
  for (const [ppem, flags] of sorted) {
    view.setUint16(off, ppem, false);
    view.setUint16(off + 2, flags, false);
    off += 4;
  }
  return out;
}

/**
 * Build TrueType `cvt ` (Control Value Table) as big-endian FWORD (int16) array.
 */
export function buildCvtTableBytes(values: number[]): Uint8Array {
  const safeVals = values.length > 0 ? values : [0];
  const out = new Uint8Array(safeVals.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < safeVals.length; i++) {
    const clamped = Math.max(-32768, Math.min(32767, Math.round(safeVals[i])));
    view.setInt16(i * 2, clamped, false);
  }
  return out;
}

/**
 * Build TrueType `prep` (CVT Program) instructions configuring rasterizer dropout
 * control (`SCANCTRL` + `SCANTYPE`) across rendering modes.
 */
export function buildPrepTableBytes(dropoutMode: number = 4): Uint8Array {
  const clampedMode = [0, 1, 2, 4, 5].includes(dropoutMode) ? dropoutMode : 4;
  return new Uint8Array([
    0xb8, // PUSHW[1]
    0x01,
    0xff, // Enable dropout control for all ppem <= 255 & rotated/stretched glyphs
    0x85, // SCANCTRL
    0xb0, // PUSHB[1]
    clampedMode & 0xff,
    0x8d, // SCANTYPE
  ]);
}

function encodeTtPushInt(out: number[], value: number) {
  const v = Math.round(value);
  if (v >= 0 && v <= 255) {
    out.push(0xb0, v); // PUSHB[1]
  } else {
    const clamped = Math.max(-32768, Math.min(32767, v));
    out.push(0xb8, (clamped >> 8) & 0xff, clamped & 0xff); // PUSHW[1]
  }
}

/**
 * Generate compact TrueType grid-snapping instructions (`SVTCA[0/1]`, `MDAP[rnd]`)
 * for extremal on-curve points of a simple `glyf` contour set.
 */
export function generateSimpleGlyphHintInstructions(
  contours: { x: number; y: number; onCurve: boolean }[][]
): Uint8Array {
  let flatIdx = 0;
  let minYIdx = -1;
  let maxYIdx = -1;
  let minXIdx = -1;
  let maxXIdx = -1;
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;

  for (const contour of contours) {
    for (const pt of contour) {
      if (pt.onCurve) {
        if (pt.y < minY) {
          minY = pt.y;
          minYIdx = flatIdx;
        }
        if (pt.y > maxY) {
          maxY = pt.y;
          maxYIdx = flatIdx;
        }
        if (pt.x < minX) {
          minX = pt.x;
          minXIdx = flatIdx;
        }
        if (pt.x > maxX) {
          maxX = pt.x;
          maxXIdx = flatIdx;
        }
      }
      flatIdx++;
    }
  }

  if (flatIdx === 0 || minYIdx < 0) {
    return new Uint8Array(0);
  }

  const ops: number[] = [];
  // Y-axis grid rounding on baseline / top extremes
  ops.push(0x00); // SVTCA[0] (y-axis)
  encodeTtPushInt(ops, minYIdx);
  ops.push(0x2f); // MDAP[1] (round point to grid)
  if (maxYIdx >= 0 && maxYIdx !== minYIdx) {
    encodeTtPushInt(ops, maxYIdx);
    ops.push(0x2f); // MDAP[1]
  }

  // X-axis grid rounding on left / right side extremes
  if (minXIdx >= 0) {
    ops.push(0x01); // SVTCA[1] (x-axis)
    encodeTtPushInt(ops, minXIdx);
    ops.push(0x2f); // MDAP[1]
    if (maxXIdx >= 0 && maxXIdx !== minXIdx) {
      encodeTtPushInt(ops, maxXIdx);
      ops.push(0x2f); // MDAP[1]
    }
  }

  ops.push(0x31); // IUP[0] (interpolate untouched Y points)
  ops.push(0x30); // IUP[1] (interpolate untouched X points)
  return new Uint8Array(ops);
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
