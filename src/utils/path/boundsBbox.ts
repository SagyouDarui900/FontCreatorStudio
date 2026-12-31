import { PathContour } from '../../types';

function evalCubicAt(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const mt = 1 - t;
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
}

function getCubicExtremaValues(p0: number, p1: number, p2: number, p3: number): number[] {
  const results: number[] = [];
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;

  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-9) {
      const t = -c / b;
      if (t > 0 && t < 1) results.push(evalCubicAt(p0, p1, p2, p3, t));
    }
    return results;
  }

  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return results;

  const sqrtDisc = Math.sqrt(discriminant);
  const t1 = (-b + sqrtDisc) / (2 * a);
  const t2 = (-b - sqrtDisc) / (2 * a);
  if (t1 > 0 && t1 < 1) results.push(evalCubicAt(p0, p1, p2, p3, t1));
  if (t2 > 0 && t2 < 1 && Math.abs(t2 - t1) > 1e-9) results.push(evalCubicAt(p0, p1, p2, p3, t2));
  return results;
}

export function getContoursBoundingBox(contours: PathContour[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
} {
  return scanContoursBounds(contours).bbox;
}

/**
 * One traversal that returns both the bounding box and the total node
 * count. Callers that need both (e.g. the detailed status bar, which
 * re-computes on every drag frame) use this instead of walking all
 * nodes twice — once for the count and once for the box.
 */
export function getContoursBoundingBoxAndNodeCount(contours: PathContour[]): {
  bbox: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
  };
  totalNodes: number;
} {
  return scanContoursBounds(contours);
}

function scanContoursBounds(contours: PathContour[]): {
  bbox: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
  };
  totalNodes: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  let hasPoints = false;
  let totalNodes = 0;

  const expandPoint = (x: number, y: number) => {
    // Ignore non-finite coordinates so one invalid node cannot poison
    // the whole bounding box with NaN.
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    hasPoints = true;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const contour of contours) {
    const nodes = contour.nodes;
    const len = nodes.length;
    if (len === 0) continue;
    totalNodes += len;

    for (let i = 0; i < len; i++) {
      const p0 = nodes[i];
      expandPoint(p0.x, p0.y);

      const hasNext = i < len - 1 || contour.closed;
      if (!hasNext || len < 2) continue;

      const p3 = nodes[(i + 1) % len];
      if (!p0.handleOut && !p3.handleIn) continue;

      const p1 = p0.handleOut || p0;
      const p2 = p3.handleIn || p3;

      for (const ex of getCubicExtremaValues(p0.x, p1.x, p2.x, p3.x)) {
        if (!Number.isFinite(ex)) continue;
        if (ex < minX) minX = ex;
        if (ex > maxX) maxX = ex;
      }
      for (const ey of getCubicExtremaValues(p0.y, p1.y, p2.y, p3.y)) {
        if (!Number.isFinite(ey)) continue;
        if (ey < minY) minY = ey;
        if (ey > maxY) maxY = ey;
      }
    }
  }

  if (!hasPoints) {
    return {
      bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, centerX: 0, centerY: 0 },
      totalNodes,
    };
  }

  const width = Math.max(0, maxX - minX);
  const height = Math.max(0, maxY - minY);
  return {
    bbox: {
      minX,
      minY,
      maxX,
      maxY,
      width,
      height,
      centerX: minX + width / 2,
      centerY: minY + height / 2,
    },
    totalNodes,
  };
}

export function getContourBoundingBox(contour: PathContour) {
  return getContoursBoundingBox([contour]);
}

/**
 * Check that every node coordinate and every Bézier handle coordinate in
 * the given contours is a finite number. Returns false when any contour
 * is missing a node list, any node coordinate is not finite, or any
 * handle coordinate is not finite. Use before inserting contours into a
 * glyph so invalid data never reaches the canvas.
 */
export function contoursHaveFiniteCoordinates(
  contours: PathContour[] | null | undefined
): boolean {
  if (!contours || contours.length === 0) return false;
  for (const contour of contours) {
    if (!contour || !Array.isArray(contour.nodes)) return false;
    for (const node of contour.nodes) {
      if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) {
        return false;
      }
      for (const handle of [node.handleIn, node.handleOut]) {
        if (handle && (!Number.isFinite(handle.x) || !Number.isFinite(handle.y))) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Compute an SVG viewBox string that covers `[0, 0, unitsPerEm, unitsPerEm]` and
 * dynamically expands if any glyph contours extend beyond the EM box boundaries.
 */
export function getSafeGlyphViewBox(
  contours: PathContour[] | undefined | null,
  unitsPerEm: number = 1000,
  padding: number = 24
): string {
  const upm = unitsPerEm > 0 ? unitsPerEm : 1000;
  if (!contours || contours.length === 0) {
    return `0 0 ${upm} ${upm}`;
  }
  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 && bbox.height <= 0) {
    return `0 0 ${upm} ${upm}`;
  }
  if (bbox.minX >= 0 && bbox.minY >= 0 && bbox.maxX <= upm && bbox.maxY <= upm) {
    return `0 0 ${upm} ${upm}`;
  }
  const minX = Math.floor(Math.min(0, bbox.minX - padding));
  const minY = Math.floor(Math.min(0, bbox.minY - padding));
  const maxX = Math.ceil(Math.max(upm, bbox.maxX + padding));
  const maxY = Math.ceil(Math.max(upm, bbox.maxY + padding));
  return `${minX} ${minY} ${maxX - minX} ${maxY - minY}`;
}
