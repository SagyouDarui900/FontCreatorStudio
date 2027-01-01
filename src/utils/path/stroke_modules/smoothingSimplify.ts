import { BezierNode, PathContour, Point } from "../../../types";
import { generateId } from "../id";

export function simplifyPointsRDP(points: Point[], epsilon: number = 4): Point[] {
  const n = points.length;
  if (n <= 2) return points;

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  const stack: number[] = [0, n - 1];
  const epsilonSq = epsilon * epsilon;

  while (stack.length > 0) {
    const end = stack.pop()!;
    const start = stack.pop()!;

    let maxDistSq = 0;
    let maxIdx = start;

    const pStart = points[start];
    const pEnd = points[end];
    const dx = pEnd.x - pStart.x;
    const dy = pEnd.y - pStart.y;
    const lineLenSq = dx * dx + dy * dy;

    for (let i = start + 1; i < end; i++) {
      const pt = points[i];
      let distSq: number;
      if (lineLenSq === 0) {
        const ddx = pt.x - pStart.x;
        const ddy = pt.y - pStart.y;
        distSq = ddx * ddx + ddy * ddy;
      } else {
        const t = Math.max(0, Math.min(1, ((pt.x - pStart.x) * dx + (pt.y - pStart.y) * dy) / lineLenSq));
        const projX = pStart.x + t * dx;
        const projY = pStart.y + t * dy;
        const ddx = pt.x - projX;
        const ddy = pt.y - projY;
        distSq = ddx * ddx + ddy * ddy;
      }

      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        maxIdx = i;
      }
    }

    if (maxDistSq > epsilonSq) {
      keep[maxIdx] = 1;
      if (maxIdx - start > 1) {
        stack.push(start, maxIdx);
      }
      if (end - maxIdx > 1) {
        stack.push(maxIdx, end);
      }
    }
  }

  const result: Point[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) result.push(points[i]);
  }
  return result;
}

/**
 * Simplify a PathContour's nodes using Ramer-Douglas-Peucker algorithm while preserving shape
 */
export function simplifyContour(contour: PathContour, tolerance: number = 6): PathContour {
  if (!contour.nodes || contour.nodes.length <= 3 || tolerance <= 0) return contour;

  const pts: Point[] = contour.nodes.map((n) => ({ x: n.x, y: n.y }));

  let simplifiedPts: Point[];
  if (contour.closed) {
    // For closed loops, split at farthest-pair / midpoint and simplify both halves
    const mid = Math.floor(pts.length / 2);
    const half1 = simplifyPointsRDP(pts.slice(0, mid + 1), tolerance);
    const half2 = simplifyPointsRDP([...pts.slice(mid), pts[0]], tolerance);
    simplifiedPts = [...half1.slice(0, -1), ...half2.slice(0, -1)];
  } else {
    simplifiedPts = simplifyPointsRDP(pts, tolerance);
  }

  if (contour.closed && simplifiedPts.length < 3) {
    return contour;
  }
  if (!contour.closed && simplifiedPts.length < 2) {
    return contour;
  }

  // Re-generate smooth bezier handles with corner preservation
  const newNodes: BezierNode[] = simplifiedPts.map((p) => ({
    id: generateId(),
    x: Math.round(p.x * 10) / 10,
    y: Math.round(p.y * 10) / 10,
    type: 'smooth',
  }));

  const total = newNodes.length;
  for (let i = 0; i < total; i++) {
    const curr = newNodes[i];
    if (!contour.closed && (i === 0 || i === total - 1)) {
      curr.type = 'corner';
      curr.handleIn = null;
      curr.handleOut = null;
      continue;
    }

    const prev = newNodes[(i - 1 + total) % total];
    const next = newNodes[(i + 1) % total];

    const dPrev = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const dNext = Math.hypot(next.x - curr.x, next.y - curr.y);

    if (dPrev < 0.1 || dNext < 0.1) {
      curr.handleIn = null;
      curr.handleOut = null;
      continue;
    }

    const uPrevX = (curr.x - prev.x) / dPrev;
    const uPrevY = (curr.y - prev.y) / dPrev;
    const uNextX = (next.x - curr.x) / dNext;
    const uNextY = (next.y - curr.y) / dNext;

    const dot = uPrevX * uNextX + uPrevY * uNextY;
    const cosAngle = Math.max(-1, Math.min(1, dot));

    // Corner preservation (転折・角部分の自然な直線・角ノード処理)
    if (cosAngle < 0.76) {
      curr.type = 'corner';
      const inL = Math.min(dPrev * 0.25, 30);
      const outL = Math.min(dNext * 0.25, 30);
      curr.handleIn = {
        x: Math.round(curr.x - uPrevX * inL),
        y: Math.round(curr.y - uPrevY * inL),
      };
      curr.handleOut = {
        x: Math.round(curr.x + uNextX * outL),
        y: Math.round(curr.y + uNextY * outL),
      };
      continue;
    }

    let tanX = uPrevX + uNextX;
    let tanY = uPrevY + uNextY;
    const tanLen = Math.hypot(tanX, tanY) || 1;
    tanX /= tanLen;
    tanY /= tanLen;

    const cornerDamping = Math.max(0.04, Math.pow((1 + cosAngle) * 0.5, 0.65));
    const hInLen = Math.min(dPrev * 0.35 * cornerDamping, 80);
    const hOutLen = Math.min(dNext * 0.35 * cornerDamping, 80);

    curr.handleIn = { x: Math.round(curr.x - tanX * hInLen), y: Math.round(curr.y - tanY * hInLen) };
    curr.handleOut = { x: Math.round(curr.x + tanX * hOutLen), y: Math.round(curr.y + tanY * hOutLen) };
  }

  return {
    ...contour,
    nodes: newNodes,
    spiroMeta: undefined,
  };
}

export interface SimplifyPreviewSummary {
  contours: PathContour[];
  originalNodeCount: number;
  simplifiedNodeCount: number;
  targetContourCount: number;
}

export function previewSimplifyContours(
  allContours: PathContour[],
  targetContourIds: string[],
  tolerance: number
): SimplifyPreviewSummary {
  const applyToAll = targetContourIds.length === 0;
  let originalNodeCount = 0;
  let simplifiedNodeCount = 0;
  let targetContourCount = 0;

  const contours = allContours.map((c) => {
    const isTarget = applyToAll || targetContourIds.includes(c.id);
    if (!isTarget) return c;
    targetContourCount++;
    originalNodeCount += c.nodes.length;
    const simplified = simplifyContour(c, tolerance);
    simplifiedNodeCount += simplified.nodes.length;
    return simplified;
  });

  return {
    contours,
    originalNodeCount,
    simplifiedNodeCount,
    targetContourCount,
  };
}

/**
 * Convert all nodes of a contour into sharp corner vertices (removes bezier handles)
 */
export function convertContourToCorners(contour: PathContour): PathContour {
  return {
    ...contour,
    spiroMeta: undefined,
    nodes: contour.nodes.map((node) => ({
      ...node,
      type: 'corner',
      handleIn: null,
      handleOut: null,
    })),
  };
}

/**
 * Convert all nodes of a contour into smooth bezier curves with computed tangent handles
 */
export function convertContourToSmooth(contour: PathContour): PathContour {
  const nodes = [...contour.nodes];
  const total = nodes.length;
  if (total < 2) return contour;

  const newNodes = nodes.map((n) => ({
    ...n,
    type: 'smooth' as const,
  }));

  for (let i = 0; i < total; i++) {
    const curr = newNodes[i];
    if (!contour.closed && i === 0) {
      const next = newNodes[1];
      const vx = (next.x - curr.x) * 0.28;
      const vy = (next.y - curr.y) * 0.28;
      curr.handleIn = null;
      curr.handleOut = { x: Math.round(curr.x + vx), y: Math.round(curr.y + vy) };
      continue;
    }
    if (!contour.closed && i === total - 1) {
      const prev = newNodes[total - 2];
      const vx = (curr.x - prev.x) * 0.28;
      const vy = (curr.y - prev.y) * 0.28;
      curr.handleIn = { x: Math.round(curr.x - vx), y: Math.round(curr.y - vy) };
      curr.handleOut = null;
      continue;
    }

    const prev = newNodes[(i - 1 + total) % total];
    const next = newNodes[(i + 1) % total];

    const vx = (next.x - prev.x) * 0.28;
    const vy = (next.y - prev.y) * 0.28;

    curr.handleIn = { x: Math.round(curr.x - vx), y: Math.round(curr.y - vy) };
    curr.handleOut = { x: Math.round(curr.x + vx), y: Math.round(curr.y + vy) };
  }

  return {
    ...contour,
    spiroMeta: undefined,
    nodes: newNodes,
  };
}
