import { BezierNode, PathContour, Point } from '../../types';
import { getContoursBoundingBox } from './boundsBbox';
import { reverseSpiroMeta } from './stroke_modules/spiro';

/**
 * Smooth and re-align transformed contours to eliminate jaggedness and handle kinks
 */

export function sampleCubicBezier(
  p0: Point,
  cp1: Point,
  cp2: Point,
  p3: Point,
  numSamples: number = 10
): Point[] {
  const pts: Point[] = [];
  for (let i = 1; i <= numSamples; i++) {
    const t = i / numSamples;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const mt3 = mt2 * mt;
    const t2 = t * t;
    const t3 = t2 * t;

    const x = mt3 * p0.x + 3 * mt2 * t * cp1.x + 3 * mt * t2 * cp2.x + t3 * p3.x;
    const y = mt3 * p0.y + 3 * mt2 * t * cp1.y + 3 * mt * t2 * cp2.y + t3 * p3.y;
    pts.push({ x, y });
  }
  return pts;
}

/**
 * Sample dense polyline points from any PathContour (including Bézier curves)
 */
export function sampleContourPoints(contour: PathContour, samplesPerSegment: number = 8): Point[] {
  if (!contour.nodes || contour.nodes.length === 0) return [];
  const nodes = contour.nodes;
  const densePoints: Point[] = [{ x: nodes[0].x, y: nodes[0].y }];

  for (let i = 0; i < nodes.length; i++) {
    const curr = nodes[i];
    const isLast = i === nodes.length - 1;
    const next = isLast ? (contour.closed ? nodes[0] : null) : nodes[i + 1];
    if (!next) break;

    const cp1 = curr.handleOut || { x: curr.x, y: curr.y };
    const cp2 = next.handleIn || { x: next.x, y: next.y };

    const isStraight =
      Math.abs(cp1.x - curr.x) < 1e-4 &&
      Math.abs(cp1.y - curr.y) < 1e-4 &&
      Math.abs(cp2.x - next.x) < 1e-4 &&
      Math.abs(cp2.y - next.y) < 1e-4;

    if (isStraight) {
      // Subdivide straight line if long
      const dist = Math.hypot(next.x - curr.x, next.y - curr.y);
      const steps = Math.max(2, Math.min(samplesPerSegment, Math.floor(dist / 20)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        densePoints.push({
          x: curr.x + (next.x - curr.x) * t,
          y: curr.y + (next.y - curr.y) * t,
        });
      }
    } else {
      const chordLen = Math.hypot(next.x - curr.x, next.y - curr.y);
      const ctrlNetLen =
        Math.hypot(cp1.x - curr.x, cp1.y - curr.y) +
        Math.hypot(cp2.x - cp1.x, cp2.y - cp1.y) +
        Math.hypot(next.x - cp2.x, next.y - cp2.y);
      const approxCurveLen = (chordLen + ctrlNetLen) / 2;
      const adaptiveSteps = Math.max(
        samplesPerSegment,
        Math.min(32, Math.ceil(approxCurveLen / 12))
      );
      const sampled = sampleCubicBezier(
        { x: curr.x, y: curr.y },
        cp1,
        cp2,
        { x: next.x, y: next.y },
        adaptiveSteps
      );
      densePoints.push(...sampled);
    }
  }

  return densePoints;
}

/**
 * Helper to compute distance from a point to a line segment
 */

export function distToSegment(pt: Point, p1: Point, p2: Point): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(pt.x - p1.x, pt.y - p1.y);
  const t = Math.max(0, Math.min(1, ((pt.x - p1.x) * dx + (pt.y - p1.y) * dy) / lenSq));
  const projX = p1.x + t * dx;
  const projY = p1.y + t * dy;
  return Math.hypot(pt.x - projX, pt.y - projY);
}

function ccw(a: Point, b: Point, c: Point): boolean {
  return (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
}

/**
 * Check if two line segments (p1-p2 and q1-q2) intersect
 */
function doSegmentsIntersect(p1: Point, p2: Point, q1: Point, q2: Point): boolean {
  return (
    ccw(p1, q1, q2) !== ccw(p2, q1, q2) &&
    ccw(p1, p2, q1) !== ccw(p1, p2, q2)
  );
}

/**
 * Compute the shortest distance between two 2D line segments
 */
function distSegmentToSegment(p1: Point, p2: Point, q1: Point, q2: Point): number {
  if (doSegmentsIntersect(p1, p2, q1, q2)) return 0;
  return Math.min(
    distToSegment(p1, q1, q2),
    distToSegment(p2, q1, q2),
    distToSegment(q1, p1, p2),
    distToSegment(q2, p1, p2)
  );
}

/**
 * Test whether the boundaries of two sampled polygons cross each other
 * (proper segment intersection). Mere contact does not count: shared
 * endpoints and collinear overlapping edges return false, so nested
 * contours that touch at a boundary point keep their relationship.
 * The polygons are treated as closed loops.
 */
export function doPolygonsCross(polyA: Point[], polyB: Point[]): boolean {
  if (!polyA || polyA.length < 2 || !polyB || polyB.length < 2) return false;

  // Bounding-box early-out so disjoint contours cost almost nothing.
  let aMinX = Infinity;
  let aMaxX = -Infinity;
  let aMinY = Infinity;
  let aMaxY = -Infinity;
  for (const p of polyA) {
    if (p.x < aMinX) aMinX = p.x;
    if (p.x > aMaxX) aMaxX = p.x;
    if (p.y < aMinY) aMinY = p.y;
    if (p.y > aMaxY) aMaxY = p.y;
  }
  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinY = Infinity;
  let bMaxY = -Infinity;
  for (const p of polyB) {
    if (p.x < bMinX) bMinX = p.x;
    if (p.x > bMaxX) bMaxX = p.x;
    if (p.y < bMinY) bMinY = p.y;
    if (p.y > bMaxY) bMaxY = p.y;
  }
  if (aMaxX < bMinX || bMaxX < aMinX || aMaxY < bMinY || bMaxY < aMinY) return false;

  for (let a = 0; a < polyA.length; a++) {
    const a1 = polyA[a];
    const a2 = polyA[(a + 1) % polyA.length];
    for (let b = 0; b < polyB.length; b++) {
      if (doSegmentsIntersect(a1, a2, polyB[b], polyB[(b + 1) % polyB.length])) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Point in polygon test using ray-casting
 */
export function isPointInPolygon(pt: Point, poly: Point[]): boolean {
  if (!poly || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 0.0000001) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Per-contour hit-test data for `isPointNearContour`: the bounding box
 * (with cubic extrema) and the dense 16-samples-per-segment polyline.
 * Both are pure functions of the contour object (see the note on
 * `CONTOUR_PRECOMPUTE_CACHE` below), so they are computed once per
 * contour object and reused across eraser sweeps and hit tests instead
 * of being re-sampled on every pointermove.
 */
interface ContourHitData {
  bbox: ReturnType<typeof getContoursBoundingBox>;
  samples: Point[];
}

const CONTOUR_HIT_CACHE = new WeakMap<PathContour, ContourHitData>();

function getContourHitData(contour: PathContour): ContourHitData {
  const cached = CONTOUR_HIT_CACHE.get(contour);
  if (cached !== undefined) return cached;
  const data: ContourHitData = {
    bbox: getContoursBoundingBox([contour]),
    samples: sampleContourPoints(contour, 16),
  };
  CONTOUR_HIT_CACHE.set(contour, data);
  return data;
}

/**
 * Test whether a canvas point is within a given distance of a contour (nodes or outline/segment).
 * Supports swept trajectory when prevPoint is provided.
 */
export function isPointNearContour(
  point: Point,
  contour: PathContour,
  threshold: number = 25,
  prevPoint?: Point | null
): boolean {
  if (!contour || !contour.nodes || contour.nodes.length === 0) return false;

  const p1 = prevPoint || point;
  const p2 = point;

  // Quick bounding box check with threshold margin for the swept capsule
  const capMinX = Math.min(p1.x, p2.x) - threshold;
  const capMaxX = Math.max(p1.x, p2.x) + threshold;
  const capMinY = Math.min(p1.y, p2.y) - threshold;
  const capMaxY = Math.max(p1.y, p2.y) + threshold;

  // The bbox and the dense polyline are cached per contour object, so
  // an eraser sweep over unchanged contours does not re-sample every
  // contour on every pointermove.
  const { bbox, samples } = getContourHitData(contour);
  if (
    bbox.maxX < capMinX ||
    bbox.minX > capMaxX ||
    bbox.maxY < capMinY ||
    bbox.minY > capMaxY
  ) {
    return false;
  }

  // 1. Sample dense polyline representation along the contour with high curve fidelity
  if (samples.length < 2) return false;

  // 1.5. Direct distance check from eraser points to any sample point on the contour
  for (const q of samples) {
    if (Math.hypot(p2.x - q.x, p2.y - q.y) <= threshold) return true;
    if (prevPoint && Math.hypot(p1.x - q.x, p1.y - q.y) <= threshold) return true;
  }

  // 2. If closed contour, check if either eraser point (or swept samples) is inside the filled body
  if (contour.closed) {
    if (isPointInPolygon(p2, samples)) return true;
    if (prevPoint && isPointInPolygon(p1, samples)) return true;
    if (prevPoint) {
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      if (isPointInPolygon(mid, samples)) return true;
      const q1 = { x: (p1.x * 3 + p2.x) / 4, y: (p1.y * 3 + p2.y) / 4 };
      if (isPointInPolygon(q1, samples)) return true;
      const q3 = { x: (p1.x + p2.x * 3) / 4, y: (p1.y + p2.y * 3) / 4 };
      if (isPointInPolygon(q3, samples)) return true;
    }
  }

  // 3. Check point-to-segment distance and swept segment-to-segment distance along contour boundary
  for (let i = 1; i < samples.length; i++) {
    const q1 = samples[i - 1];
    const q2 = samples[i];
    if (distToSegment(p2, q1, q2) <= threshold) {
      return true;
    }
    if (prevPoint && distToSegment(p1, q1, q2) <= threshold) {
      return true;
    }
    if (distSegmentToSegment(p1, p2, q1, q2) <= threshold) {
      return true;
    }
  }
  if (contour.closed && samples.length > 2) {
    const q1 = samples[samples.length - 1];
    const q2 = samples[0];
    if (distToSegment(p2, q1, q2) <= threshold) {
      return true;
    }
    if (prevPoint && distToSegment(p1, q1, q2) <= threshold) {
      return true;
    }
    if (distSegmentToSegment(p1, p2, q1, q2) <= threshold) {
      return true;
    }
  }

  // 4. Check anchor nodes directly
  for (const node of contour.nodes) {
    if (distToSegment(node, p1, p2) <= threshold) {
      return true;
    }
  }

  return false;
}

/**
 * Subtracts the eraser circle / capsule from one or more closed contours.
 * Uses evenodd fill rule so compound glyphs with counter-contours/holes (like O, A, 日, 国)
 * are carved cleanly without inverting inner holes into solid shapes.
 * Returns an array of remaining closed contours.
 */
/**
 * Subtracts an eraser path / stroke (or single point) from closed contours.
 * Uses high-resolution rendering with evenodd fill rule and smooth Bézier curve reconstruction.
 * Non-hit contours are guaranteed 100% untouched.
 */

export function getContourSignedArea(contour: PathContour): number {
  if (!contour || !contour.nodes || contour.nodes.length < 3) return 0;
  const hasCurves = contour.nodes.some((n) => n.handleIn != null || n.handleOut != null);
  const pts = hasCurves ? sampleContourPoints(contour, 6) : contour.nodes;
  if (!pts || pts.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    area += p1.x * p2.y - p2.x * p1.y;
  }
  return area / 2;
}

/**
 * Reverse the winding order of a contour.
 * Inverts the node sequence and swaps handleIn and handleOut.
 */
export function reverseContour(contour: PathContour): PathContour {
  if (!contour.nodes || contour.nodes.length <= 1) return contour;
  const reversedNodes: BezierNode[] = [...contour.nodes].reverse().map((n) => ({
    ...n,
    handleIn: n.handleOut ? { ...n.handleOut } : null,
    handleOut: n.handleIn ? { ...n.handleIn } : null,
  }));
  return {
    ...contour,
    nodes: reversedNodes,
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: reverseSpiroMeta(contour.spiroMeta) }
      : {}),
  };
}

/**
 * Test whether a point is inside a contour using ray-casting algorithm
 */
export function isPointInContour(pt: Point, contour: PathContour): boolean {
  if (!contour || !contour.nodes || contour.nodes.length < 3) return false;
  const hasCurves = contour.nodes.some((n) => n.handleIn != null || n.handleOut != null);
  const poly = hasCurves ? sampleContourPoints(contour, 8) : contour.nodes;
  return isPointInPolygon(pt, poly);
}

export function getContourPolygon(contour: PathContour, samplesPerSegment: number = 8): Point[] {
  if (!contour || !contour.nodes || contour.nodes.length < 3) return [];
  const hasCurves = contour.nodes.some((n) => n.handleIn != null || n.handleOut != null);
  return hasCurves ? sampleContourPoints(contour, samplesPerSegment) : contour.nodes;
}
