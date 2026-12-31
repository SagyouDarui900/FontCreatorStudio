import { BezierNode, Point } from '../types';
import { generateId } from './path/id';

/**
 * Trace boundary loops from the marching-squares edge map.
 * Only loops that return to their start point are closed contours and are
 * returned. A walk that dead-ends (e.g. where two shapes touch at a single
 * point) must not be adopted as a closed contour: the later steps would
 * join its start and end with a spurious straight edge (M22).
 *
 * The edge map uses packed vertex ids (y * (canvasW + 1) + x) as keys
 * and targets; visited edges are packed the same way into a single
 * number (from * vertexCount + to), so no per-edge strings or Point
 * objects are allocated during the walk.
 */
export function traceClosedBoundaryLoops(
  edgeMap: Map<number, number[]>,
  canvasW: number,
  canvasH: number,
  minArea: number
): Point[][] {
  const loops: Point[][] = [];
  const visitedEdges = new Set<number>();
  const stride = canvasW + 1;
  const vertexCount = stride * (canvasH + 1);
  const decode = (v: number): Point => ({ x: v % stride, y: Math.floor(v / stride) });

  for (const [startKey, targets] of edgeMap.entries()) {
    while (targets.length > 0) {
      const nextP = targets.pop()!;
      const startPt: Point = decode(startKey);

      const edgeKey = startKey * vertexCount + nextP;
      if (visitedEdges.has(edgeKey)) continue;
      visitedEdges.add(edgeKey);

      const loop: Point[] = [startPt, decode(nextP)];
      let curr = nextP;
      let steps = 0;
      const maxSteps = canvasW * canvasH * 4;

      while (steps++ < maxSteps) {
        const outList = edgeMap.get(curr);

        if (!outList || outList.length === 0) break;

        const prevPt = loop[loop.length - 2];
        const currPt = loop[loop.length - 1];
        const curDx = currPt.x - prevPt.x;
        const curDy = currPt.y - prevPt.y;

        let nextIdx = -1;
        let chosen: number | null = null;
        let maxTurn = -Infinity;

        for (let i = 0; i < outList.length; i++) {
          const cand = outList[i];
          const k = curr * vertexCount + cand;
          if (visitedEdges.has(k)) continue;
          const candPt = decode(cand);
          const candDx = candPt.x - currPt.x;
          const candDy = candPt.y - currPt.y;
          // At 4-way diagonal checkerboard vertices, turn as sharply RIGHT
          // (clockwise in screen space) to hug the filled pixel and prevent figure-8 crossings.
          const cross = curDx * candDy - curDy * candDx;
          const dot = curDx * candDx + curDy * candDy;
          const angle = Math.atan2(cross, dot);
          if (chosen === null || angle > maxTurn) {
            maxTurn = angle;
            chosen = cand;
            nextIdx = i;
          }
        }

        if (chosen === null) break;

        outList.splice(nextIdx, 1);
        visitedEdges.add(curr * vertexCount + chosen);
        loop.push(decode(chosen));
        curr = chosen;

        // Check if loop closed
        if (curr === startKey) {
          break;
        }
      }

      const lastPt = loop[loop.length - 1];
      const isClosed = lastPt.x === startPt.x && lastPt.y === startPt.y;
      if (isClosed && loop.length >= minArea) {
        loops.push(loop);
      }
    }
  }

  return loops;
}

/**
 * Snap near-horizontal or near-vertical segments to perfect orthogonal lines and collapse redundant collinear points
 */
export function snapCollinearAndAxisAlignedSegments(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const n = points.length;
  const snapped: Point[] = points.map((p) => ({ x: p.x, y: p.y }));

  // 1. Snap near-horizontal and near-vertical segments
  for (let i = 0; i < n; i++) {
    const nextIdx = (i + 1) % n;
    const p1 = snapped[i];
    const p2 = snapped[nextIdx];
    const dx = Math.abs(p2.x - p1.x);
    const dy = Math.abs(p2.y - p1.y);

    // Near horizontal line (within 2px over > 12px span)
    if (dy <= 2.2 && dx >= 12) {
      const avgY = Math.round((p1.y + p2.y) / 2);
      p1.y = avgY;
      p2.y = avgY;
    }
    // Near vertical line (within 2px over > 12px span)
    else if (dx <= 2.2 && dy >= 12) {
      const avgX = Math.round((p1.x + p2.x) / 2);
      p1.x = avgX;
      p2.x = avgX;
    }
  }

  // 2. Collapse redundant collinear points (triplets on the exact same straight line)
  const result: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = snapped[(i - 1 + n) % n];
    const curr = snapped[i];
    const next = snapped[(i + 1) % n];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const cross = Math.abs(v1x * v2y - v1y * v2x);
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    // If points are perfectly collinear and in the same direction, skip intermediate point
    if (len1 > 0 && len2 > 0 && cross / (len1 * len2) < 0.02 && (v1x * v2x + v1y * v2y) > 0) {
      continue;
    }
    result.push(curr);
  }

  return result.length >= 3 ? result : snapped;
}

/**
 * Corner-preserving sub-pixel Laplacian polygon smoothing to eliminate rasterization staircases
 */
export function smoothPolygonLoop(points: Point[], passes: number = 1): Point[] {
  if (points.length < 4) return points;
  let pts = points;
  for (let p = 0; p < passes; p++) {
    const nextPts: Point[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];

      const v1x = curr.x - prev.x;
      const v1y = curr.y - prev.y;
      const len1 = Math.hypot(v1x, v1y);

      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const len2 = Math.hypot(v2x, v2y);

      if (len1 === 0 || len2 === 0) {
        nextPts.push(curr);
        continue;
      }

      // If angle is a sharp corner (> 30°), DO NOT smooth it to prevent corner rounding & distortion
      const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
      if (dot < 0.866) {
        nextPts.push(curr);
        continue;
      }

      // Gentle sub-pixel smoothing for continuous curve spans only
      nextPts.push({
        x: prev.x * 0.18 + curr.x * 0.64 + next.x * 0.18,
        y: prev.y * 0.18 + curr.y * 0.64 + next.y * 0.18,
      });
    }
    pts = nextPts;
  }
  return pts;
}

/**
 * Ramer-Douglas-Peucker line simplification algorithm
 */
export function rdpSimplify(points: Point[], epsilon: number): Point[] {
  const n = points.length;
  if (n <= 2) return points;

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start <= 1) continue;

    let maxDist = 0;
    let index = start;
    const first = points[start];
    const last = points[end];

    for (let i = start + 1; i < end; i++) {
      const dist = perpendicularDistance(points[i], first, last);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }

    if (maxDist > epsilon && index > start && index < end) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push(points[i]);
  }
  return out;
}

export function perpendicularDistance(p: Point, p1: Point, p2: Point): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - p1.x, p.y - p1.y);
  return Math.abs(dy * p.x - dx * p.y + p2.x * p1.y - p2.y * p1.x) / len;
}

/**
 * Convert polygon points into smooth cubic Bezier nodes with Catmull-Rom style handles,
 * while accurately preserving sharp corners (strokes, serifs, turns) and flat edges.
 * @param closed When false, the point list is an open contour: the first node
 * only sees the next segment and the last node only the previous one, so the
 * ends get a single handle along their one real segment instead of a
 * wrap-around handle from the opposite end (M21/L8).
 */
export function pointsToBezierContourNodes(points: Point[], closed: boolean = true): BezierNode[] {
  let cleanPoints = points;
  if (cleanPoints.length >= 2) {
    const first = cleanPoints[0];
    const last = cleanPoints[cleanPoints.length - 1];
    if (first.x === last.x && first.y === last.y) {
      cleanPoints = cleanPoints.slice(0, -1);
    }
  }

  const n = cleanPoints.length;
  if (n === 0) return [];

  const nodes: BezierNode[] = [];
  const tension = 0.28; // Controlled tension for authentic typographic curves

  for (let i = 0; i < n; i++) {
    const curr = cleanPoints[i];
    const prev = closed || i > 0 ? cleanPoints[(i - 1 + n) % n] : null;
    const next = closed || i < n - 1 ? cleanPoints[(i + 1) % n] : null;

    if (!prev || !next) {
      // Open contour endpoint (or a lone point): only one adjacent segment
      // exists, so the end gets a single handle along it instead of a
      // wrap-around handle from the opposite end.
      const neighbour = prev ?? next;
      if (!neighbour) {
        nodes.push({ id: generateId(), x: Math.round(curr.x), y: Math.round(curr.y), type: 'corner', handleIn: null, handleOut: null });
        continue;
      }
      const dx = neighbour.x - curr.x;
      const dy = neighbour.y - curr.y;
      const segLen = Math.hypot(dx, dy);
      if (segLen === 0) {
        nodes.push({ id: generateId(), x: Math.round(curr.x), y: Math.round(curr.y), type: 'corner', handleIn: null, handleOut: null });
        continue;
      }
      const hLen = Math.min(segLen * tension, Math.min(segLen * 0.35, 90));
      const ux = dx / segLen;
      const uy = dy / segLen;
      // For the first node the neighbour is ahead (handleOut); for the
      // last node it is behind (handleIn).
      const isFirst = !prev;
      const handle = {
        x: Math.round(curr.x + ux * hLen),
        y: Math.round(curr.y + uy * hLen),
      };
      nodes.push({
        id: generateId(),
        x: Math.round(curr.x),
        y: Math.round(curr.y),
        type: 'smooth',
        handleIn: isFirst ? null : handle,
        handleOut: isFirst ? handle : null,
      });
      continue;
    }

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    if (len1 === 0 || len2 === 0) {
      nodes.push({ id: generateId(), x: Math.round(curr.x), y: Math.round(curr.y), type: 'corner', handleIn: null, handleOut: null });
      continue;
    }

    // Angle of deflection between incoming and outgoing segment
    const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
    const clampedDot = Math.max(-1, Math.min(1, dot));

    // Sharp corners (angle > 28° or dot < 0.88): MUST be crisp corner nodes without handles
    // This perfectly protects serifs, stroke turns, and orthogonal junctions (90°)
    if (clampedDot < 0.88) {
      nodes.push({
        id: generateId(),
        x: Math.round(curr.x),
        y: Math.round(curr.y),
        type: 'corner',
        handleIn: null,
        handleOut: null,
      });
      continue;
    }

    // Check if both segments are nearly collinear (straight line span)
    if (clampedDot > 0.998) {
      nodes.push({
        id: generateId(),
        x: Math.round(curr.x),
        y: Math.round(curr.y),
        type: 'corner',
        handleIn: null,
        handleOut: null,
      });
      continue;
    }

    // Tangent calculation with harmonic bisector weighting for curved spans
    const u1x = v1x / len1;
    const u1y = v1y / len1;
    const u2x = v2x / len2;
    const u2y = v2y / len2;

    let tanX = u1x + u2x;
    let tanY = u1y + u2y;
    const tanLen = Math.hypot(tanX, tanY);

    if (tanLen < 0.001) {
      tanX = -u1y;
      tanY = u1x;
    } else {
      tanX /= tanLen;
      tanY /= tanLen;
    }

    // Curvature damping for smooth, natural cubic transitions
    const cornerDamping = Math.max(0.1, (1 + clampedDot) * 0.5);
    const handleRatio = tension * cornerDamping;

    const maxInLen = Math.min(len1 * 0.35, 90);
    const maxOutLen = Math.min(len2 * 0.35, 90);
    const hInLen = Math.min(len1 * handleRatio, maxInLen);
    const hOutLen = Math.min(len2 * handleRatio, maxOutLen);

    nodes.push({
      id: generateId(),
      x: Math.round(curr.x),
      y: Math.round(curr.y),
      type: 'smooth',
      handleIn: {
        x: Math.round(curr.x - tanX * hInLen),
        y: Math.round(curr.y - tanY * hInLen),
      },
      handleOut: {
        x: Math.round(curr.x + tanX * hOutLen),
        y: Math.round(curr.y + tanY * hOutLen),
      },
    });
  }

  return nodes;
}
