import type {
  BezierNode,
  BrushStyle,
  PathContour,
  Point,
  UserPenPreset,
} from '../../../types';
import { generateId } from '../id';
import { getContourSignedArea, reverseContour } from '../bounds';
import { clampHalfWidth } from './presetWidth';

/**
 * Pixel grid step for pixel_dot: about 8 steps across the stroke width,
 * so the stair-steps stay visible at any width.
 */
export function pixelGridSize(strokeWidth: number): number {
  return Math.max(2, Math.round(strokeWidth / 8));
}

/**
 * Round B: double-line and dotted pens.
 *
 * doubleLineGap / dottedSpacing are 0-100 values on the preset. They are
 * read as a percentage of the stroke width, so a gap of 30 at width 40 is
 * 12px. An explicit 0 draws a single solid line (the caller falls through
 * to the normal path). When the field is absent, the double-line / dotted
 * style itself supplies 30, so selecting the pen without a preset still
 * draws its characteristic shape; other styles default to 0.
 */
const DOUBLE_LINE_DEFAULT_GAP = 30;
const DOTTED_DEFAULT_SPACING = 30;

export function resolveDoubleLineGapPx(
  strokeWidth: number,
  style: BrushStyle,
  cp?: Partial<UserPenPreset>
): number {
  const raw = cp?.doubleLineGap ?? (style === 'double_line' ? DOUBLE_LINE_DEFAULT_GAP : 0);
  const pct = Math.max(0, Math.min(100, raw));
  // The two rails keep at least 1px each, so the gap never exceeds
  // strokeWidth - 2.
  return Math.min((pct / 100) * strokeWidth, Math.max(0, strokeWidth - 2));
}

export function resolveDottedSpacingPx(
  strokeWidth: number,
  style: BrushStyle,
  cp?: Partial<UserPenPreset>
): number {
  const raw = cp?.dottedSpacing ?? (style === 'dotted' ? DOTTED_DEFAULT_SPACING : 0);
  const pct = Math.max(0, Math.min(100, raw));
  return (pct / 100) * strokeWidth;
}

/** Keep points at least minDist apart along a polyline run, always keeping the first and last point. */
function subsampleRun(pts: Point[], minDist: number): Point[] {
  if (pts.length <= 2) return pts.slice();
  const kept: Point[] = [pts[0]];
  let last = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    if (Math.hypot(pts[i].x - last.x, pts[i].y - last.y) >= minDist) {
      kept.push(pts[i]);
      last = pts[i];
    }
  }
  kept.push(pts[pts.length - 1]);
  return kept;
}

/**
 * Double-line outline as one folded closed loop: the two rails are
 * traced in a single loop, so the filled region (nonzero rule, the rule
 * the canvas uses) is exactly the two rails and the gap between them
 * stays empty. The loop is: left outer edge forward, end cap, left inner
 * edge backward, start jump across the gap, right inner edge forward, end
 * cap, right outer edge backward, and the closing segment is the start
 * cap. The two segments across the gap are traversed in opposite
 * directions, so they cancel in the winding and enclose no area.
 */
export function buildDoubleLineLoop(
  resampled: { x: number; y: number }[],
  nxArr: Float64Array,
  nyArr: Float64Array,
  leftHalf: Float64Array,
  rightHalf: Float64Array,
  gapPx: number
): Point[] {
  const n = resampled.length;
  const gapHalf = gapPx / 2;
  const leftOuter: Point[] = new Array(n);
  const leftInner: Point[] = new Array(n);
  const rightOuter: Point[] = new Array(n);
  const rightInner: Point[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const cx = resampled[i].x;
    const cy = resampled[i].y;
    const nx = nxArr[i];
    const ny = nyArr[i];
    const oL = leftHalf[i];
    const oR = rightHalf[i];
    // Each rail keeps at least 1px, so a gap wider than the stroke
    // still leaves two thin rails instead of inverting them.
    const iL = Math.min(gapHalf, Math.max(0, oL - 1));
    const iR = Math.min(gapHalf, Math.max(0, oR - 1));
    leftOuter[i] = { x: Number((cx + nx * oL).toFixed(2)), y: Number((cy + ny * oL).toFixed(2)) };
    leftInner[i] = { x: Number((cx + nx * iL).toFixed(2)), y: Number((cy + ny * iL).toFixed(2)) };
    rightOuter[i] = { x: Number((cx - nx * oR).toFixed(2)), y: Number((cy - ny * oR).toFixed(2)) };
    rightInner[i] = { x: Number((cx - nx * iR).toFixed(2)), y: Number((cy - ny * iR).toFixed(2)) };
  }
  const loop: Point[] = [];
  const pushRun = (run: Point[]) => {
    for (const p of subsampleRun(run, 4)) loop.push(p);
  };
  pushRun(leftOuter);
  pushRun(leftInner.slice().reverse());
  pushRun(rightInner);
  pushRun(rightOuter.slice().reverse());
  return loop;
}

/**
 * Dotted outline as one folded closed loop: each dash is a small ribbon,
 * and consecutive dashes are joined by segments along the centreline. The
 * closing segment retraces the centreline backwards, so every centreline
 * segment is traversed once in each direction and encloses no area: the
 * filled region is exactly the dashes and the gaps stay empty. Dashes have
 * flat ends; the dash length is the stroke width, so each dash is about as
 * long as it is wide. The centreline jumps use the resampled centreline
 * points themselves (not a subsampled copy) so the forward and backward
 * passes go through exactly the same coordinates.
 */
export function buildDottedLoop(
  resampled: { x: number; y: number }[],
  leftOffsets: Point[],
  rightOffsets: Point[],
  dists: Float64Array,
  totalLength: number,
  dashLen: number,
  gapLen: number
): Point[] {
  const n = resampled.length;
  // Dash intervals in arc length: [0, dashLen], [dashLen+gapLen, ...].
  const dashes: Array<{ start: number; end: number }> = [];
  let s = 0;
  while (s < totalLength) {
    const e = Math.min(s + dashLen, totalLength);
    // A trailing sliver shorter than a quarter dash is dropped so the
    // stroke does not end in a speck.
    if (e - s >= Math.max(4, dashLen * 0.25) || dashes.length === 0) {
      dashes.push({ start: s, end: e });
    }
    s = e + gapLen;
  }
  // Index of the first resampled point at or after arc position pos.
  const indexAt = (pos: number): number => {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dists[mid] < pos) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const loop: Point[] = [];
  const pushRun = (run: Point[]) => {
    for (const p of subsampleRun(run, 4)) loop.push(p);
  };
  for (let k = 0; k < dashes.length; k++) {
    const d = dashes[k];
    const i0 = indexAt(d.start);
    const i1 = Math.max(i0, indexAt(d.end));
    const leftRun: Point[] = [];
    const rightRun: Point[] = [];
    for (let i = i0; i <= i1; i++) {
      leftRun.push(leftOffsets[i]);
      rightRun.push(rightOffsets[i]);
    }
    // Every dash is traced the same way round (left edge forward, end
    // cap, right edge backward), so all dash areas add instead of
    // cancelling. The jump after the dash starts from the right edge
    // start on the centreline, whatever the dash index is. (Tracing
    // alternate dashes the other way round made the signed area of the
    // whole loop cancel to near zero.)
    pushRun(leftRun);
    pushRun(rightRun.slice().reverse());
    if (k < dashes.length - 1) {
      // Centreline jump forward to the next dash start. The first
      // point is the centreline point under the current dash start
      // edge point (the radial segment from the edge point to it is
      // the dash start cap); the last is the centreline point under
      // the next dash start.
      const j1 = indexAt(dashes[k + 1].start);
      for (let i = i0; i <= j1; i++) loop.push(resampled[i]);
    }
  }
  // Closing centreline jump backwards to the stroke start. It retraces
  // every forward jump in the opposite direction, so the jumps cancel
  // in the winding. The loop then closes with the short radial segment
  // from the stroke start centreline point to the first loop point.
  const lastStart = indexAt(dashes[dashes.length - 1].start);
  for (let i = lastStart; i >= 0; i--) loop.push(resampled[i]);
  return loop;
}

/**
 * Build a tap-dot contour (single point or degenerate stroke) for pixel_dot,
 * double_line (ring), or default smooth circle styles.
 */
export function buildSinglePointDotContour(
  point: Point | undefined,
  strokeWidth: number,
  style: BrushStyle,
  cp?: Partial<UserPenPreset>
): PathContour {
  const p = point || { x: 500, y: 500 };
  const r = clampHalfWidth(Math.max(6, strokeWidth / 2), cp);
  if (style === 'pixel_dot') {
    // Pixel dot: a square on the pixel grid, not a smooth circle.
    const grid = pixelGridSize(strokeWidth);
    const cx = Math.round(p.x / grid) * grid;
    const cy = Math.round(p.y / grid) * grid;
    const rGrid = Math.max(grid, Math.round(r / grid) * grid);
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: cx - rGrid, y: cy - rGrid, type: 'corner' },
        { id: generateId(), x: cx + rGrid, y: cy - rGrid, type: 'corner' },
        { id: generateId(), x: cx + rGrid, y: cy + rGrid, type: 'corner' },
        { id: generateId(), x: cx - rGrid, y: cy + rGrid, type: 'corner' },
      ],
    };
  }
  if (style === 'double_line') {
    const gapPx = resolveDoubleLineGapPx(strokeWidth, style, cp);
    const innerR = Math.min(gapPx / 2, r - 1);
    if (innerR > 1) {
      // Tap dot as a ring: outer circle (CW) and inner circle (CCW) joined
      // as one closed loop by two coincident radial slits at the top.
      const kappa = 0.5522847498;
      const ox = r * kappa;
      const ix = innerR * kappa;
      const nodes: BezierNode[] = [
        { id: generateId(), x: p.x, y: p.y - r, handleIn: null, handleOut: { x: p.x + ox, y: p.y - r }, type: 'corner' },
        { id: generateId(), x: p.x + r, y: p.y, handleIn: { x: p.x + r, y: p.y - ox }, handleOut: { x: p.x + r, y: p.y + ox }, type: 'smooth' },
        { id: generateId(), x: p.x, y: p.y + r, handleIn: { x: p.x + ox, y: p.y + r }, handleOut: { x: p.x - ox, y: p.y + r }, type: 'smooth' },
        { id: generateId(), x: p.x - r, y: p.y, handleIn: { x: p.x - r, y: p.y + ox }, handleOut: { x: p.x - r, y: p.y - ox }, type: 'smooth' },
        { id: generateId(), x: p.x, y: p.y - r, handleIn: { x: p.x - ox, y: p.y - r }, handleOut: null, type: 'corner' },
        { id: generateId(), x: p.x, y: p.y - innerR, handleIn: null, handleOut: { x: p.x - ix, y: p.y - innerR }, type: 'corner' },
        { id: generateId(), x: p.x - innerR, y: p.y, handleIn: { x: p.x - innerR, y: p.y - ix }, handleOut: { x: p.x - innerR, y: p.y + ix }, type: 'smooth' },
        { id: generateId(), x: p.x, y: p.y + innerR, handleIn: { x: p.x - ix, y: p.y + innerR }, handleOut: { x: p.x + ix, y: p.y + innerR }, type: 'smooth' },
        { id: generateId(), x: p.x + innerR, y: p.y, handleIn: { x: p.x + innerR, y: p.y + ix }, handleOut: { x: p.x + innerR, y: p.y - ix }, type: 'smooth' },
        { id: generateId(), x: p.x, y: p.y - innerR, handleIn: { x: p.x + ix, y: p.y - innerR }, handleOut: null, type: 'corner' },
      ];
      const ring: PathContour = { id: generateId(), closed: true, nodes };
      if (getContourSignedArea(ring) < 0) return reverseContour(ring);
      return ring;
    }
  }
  const kappa = 0.5522847498;
  const ox = r * kappa;
  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: p.x, y: p.y - r, handleIn: { x: p.x - ox, y: p.y - r }, handleOut: { x: p.x + ox, y: p.y - r }, type: 'smooth' },
      { id: generateId(), x: p.x + r, y: p.y, handleIn: { x: p.x + r, y: p.y - ox }, handleOut: { x: p.x + r, y: p.y + ox }, type: 'smooth' },
      { id: generateId(), x: p.x, y: p.y + r, handleIn: { x: p.x + ox, y: p.y + r }, handleOut: { x: p.x - ox, y: p.y + r }, type: 'smooth' },
      { id: generateId(), x: p.x - r, y: p.y, handleIn: { x: p.x - r, y: p.y + ox }, handleOut: { x: p.x - r, y: p.y - ox }, type: 'smooth' },
    ],
  };
}
