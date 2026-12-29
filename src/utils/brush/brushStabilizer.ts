import type { Point } from '../../types';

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
