import type { Point, StrokePoint } from '../../types';

/**
 * Maps a user-facing stabilizer strength (0..100) to the lazy-string length
 * in canvas units, keeping the feel consistent across zoom levels.
 */
export function getStabilizerRadiusCanvas(stabilizerStrength: number, zoom: number): number {
  if (!Number.isFinite(stabilizerStrength) || stabilizerStrength <= 0) return 0;
  const clamped = Math.max(0, Math.min(100, stabilizerStrength));
  const safeZoom = Math.max(0.1, Number.isFinite(zoom) ? zoom : 1);
  // 0% -> 0px, 50% -> 21px, 100% -> 42px on screen
  const screenRadiusPx = (clamped / 100) * 42;
  return screenRadiusPx / safeZoom;
}

/**
 * Advances a pulled-string (lazy-string) stabilizer anchor toward `target`.
 * While `target` remains within `stringLength` of `anchor`, the anchor stays
 * stationary to filter out micro-jitter; once the string pulls taut, the anchor
 * follows along the vector maintaining exactly `stringLength` slack.
 */
export function stepLazyStringStabilizer(
  anchor: Point,
  target: Point,
  stringLength: number
): Point {
  if (!Number.isFinite(stringLength) || stringLength <= 0) {
    return target;
  }
  const dx = target.x - anchor.x;
  const dy = target.y - anchor.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= stringLength || dist <= 1e-6) {
    return anchor;
  }
  const scale = (dist - stringLength) / dist;
  return {
    x: anchor.x + dx * scale,
    y: anchor.y + dy * scale,
  };
}

/**
 * Generates smooth catch-up stroke points from the lagging stabilizer anchor to
 * the actual pointer release position (`targetPoint`) so strokes terminate where
 * the user lifted the stylus/mouse instead of stopping up to `stringLength` short.
 */
export function computeStabilizerCatchUpPoints(
  lastPoint: StrokePoint,
  targetPoint: Point,
  prevAnchorPoint?: Point | null,
  stepDistCanvas: number = 4,
  endPressure?: number
): StrokePoint[] {
  const dx = targetPoint.x - lastPoint.x;
  const dy = targetPoint.y - lastPoint.y;
  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist) || dist <= 1e-3) {
    return [];
  }

  const ux = dx / dist;
  const uy = dy / dist;

  // Tangent-preserving quadratic Bézier control point when continuing along a stroke
  let ctrlX = (lastPoint.x + targetPoint.x) * 0.5;
  let ctrlY = (lastPoint.y + targetPoint.y) * 0.5;
  if (prevAnchorPoint) {
    const vx = lastPoint.x - prevAnchorPoint.x;
    const vy = lastPoint.y - prevAnchorPoint.y;
    const vLen = Math.hypot(vx, vy);
    if (vLen > 1e-3) {
      const ivx = vx / vLen;
      const ivy = vy / vLen;
      const dot = ivx * ux + ivy * uy;
      if (dot > -0.2) {
        const ctrlLen = Math.min(dist * 0.45, Math.max(dist * 0.25, vLen * 1.5));
        ctrlX = lastPoint.x + ivx * ctrlLen;
        ctrlY = lastPoint.y + ivy * ctrlLen;
      }
    }
  }

  const steps = Math.max(1, Math.min(16, Math.ceil(dist / Math.max(1.5, stepDistCanvas))));
  const startP = typeof lastPoint.pressure === 'number' ? lastPoint.pressure : 0.5;
  const finalP = typeof endPressure === 'number' && Number.isFinite(endPressure) ? endPressure : startP;
  const baseTime = typeof lastPoint.time === 'number' ? lastPoint.time : 0;

  const out: StrokePoint[] = [];
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const omt = 1 - t;
    const x = omt * omt * lastPoint.x + 2 * omt * t * ctrlX + t * t * targetPoint.x;
    const y = omt * omt * lastPoint.y + 2 * omt * t * ctrlY + t * t * targetPoint.y;
    out.push({
      x,
      y,
      pressure: startP + (finalP - startP) * t,
      time: typeof lastPoint.time === 'number' ? baseTime + s * 4 : undefined,
      pointerType: lastPoint.pointerType,
    });
  }
  return out;
}
