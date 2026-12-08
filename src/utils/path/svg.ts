import {
  PathContour,
} from "../../types";

// Per-contour SVG path cache, keyed by contour object identity.
//
// State contours are never mutated in place: every edit replaces the
// contour object (and its node/handle objects) with a new one, so an
// unchanged object always formats to the same path string. The places
// that do write node coordinates in place (grid fitting, stroke
// modules) work on fresh clones, never on state contours. Keying on
// the object is therefore safe, and it is what makes drag frames
// cheap: a node/transform drag hands out a new contours array every
// frame, but unchanged contours keep their identity, so their path
// strings are reused instead of re-formatted. The old array-keyed
// cache below missed on every drag frame for exactly that reason
// (see also `getCachedContourSvgPath` in canvas/cursors.ts, which
// keeps its content-derived key for callers that may pass mutated
// contours, e.g. canvas hit testing).
const CONTOUR_SVG_PATH_CACHE = new WeakMap<PathContour, string>();

const SVG_PATH_CACHE = new WeakMap<PathContour[], string>();

/**
 * Format one contour to its SVG path fragment ('M ... Z', trimmed).
 * Pure function of the contour's nodes, handles and `closed` flag.
 */
function formatContourSvgPath(contour: PathContour): string {
  const nodes = contour.nodes;
  if (!nodes || nodes.length === 0) return '';

  let d = '';
  const fmt = (n: number) => Number(n.toFixed(2));

  const first = nodes[0];
  d += `M ${fmt(first.x)} ${fmt(first.y)} `;

  for (let i = 0; i < nodes.length; i++) {
    const current = nodes[i];
    const isLast = i === nodes.length - 1;
    const next = isLast ? (contour.closed ? nodes[0] : null) : nodes[i + 1];

    if (!next) break;

    const cp1 = current.handleOut || { x: current.x, y: current.y };
    const cp2 = next.handleIn || { x: next.x, y: next.y };

    const isCp1Default = cp1.x === current.x && cp1.y === current.y;
    const isCp2Default = cp2.x === next.x && cp2.y === next.y;

    if (isCp1Default && isCp2Default) {
      d += `L ${fmt(next.x)} ${fmt(next.y)} `;
    } else {
      d += `C ${fmt(cp1.x)} ${fmt(cp1.y)}, ${fmt(cp2.x)} ${fmt(cp2.y)}, ${fmt(next.x)} ${fmt(next.y)} `;
    }
  }

  if (contour.closed) {
    d += 'Z ';
  }

  return d.trim();
}

/**
 * SVG path fragment for one contour, cached by contour object identity.
 * Unchanged contours (the common case during a drag, where only the
 * dragged contour is replaced) return the cached string with no
 * number formatting at all.
 */
export function getContourSvgPath(contour: PathContour): string {
  const cached = CONTOUR_SVG_PATH_CACHE.get(contour);
  if (cached !== undefined) return cached;
  const path = formatContourSvgPath(contour);
  CONTOUR_SVG_PATH_CACHE.set(contour, path);
  return path;
}

/**
 * Convert contours to standard SVG path string 'd' with WeakMap memoization.
 * The per-contour fragments are cached by contour object (see
 * `getContourSvgPath`), so a fresh array with unchanged contour objects
 * — a drag frame — only joins already-formatted strings. The array-level
 * cache is kept as a fast path for repeated calls with the same array.
 */
export function contoursToSvgPath(contours: PathContour[]): string {
  if (!contours || contours.length === 0) return '';
  const cached = SVG_PATH_CACHE.get(contours);
  if (cached !== undefined) return cached;

  const result = contours
    .map((contour) => getContourSvgPath(contour))
    .filter((fragment) => fragment.length > 0)
    .join(' ');

  SVG_PATH_CACHE.set(contours, result);
  return result;
}

/**
 * Calculate bounding box of contours
 */
