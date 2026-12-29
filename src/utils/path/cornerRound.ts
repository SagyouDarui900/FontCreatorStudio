import { BezierNode, PathContour } from '../../types';
import { generateId } from './id';

export interface CornerRoundOptions {
  /** Target corner radius in canvas units (UPM coordinates). */
  radius: number;
  /** Optional minimum bend angle in degrees required to qualify as a corner (default: 10°). */
  minBendDegrees?: number;
}

export interface CornerRoundResult {
  contours: PathContour[];
  roundedCorners: number;
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function hasSignificantHandle(node: BezierNode, which: 'in' | 'out'): boolean {
  const h = which === 'in' ? node.handleIn : node.handleOut;
  if (!h) return false;
  return dist(node.x, node.y, h.x, h.y) > 0.5;
}

/**
 * Splits a cubic Bezier segment (p0, p1, p2, p3) at parameter t in (0, 1)
 * using De Casteljau's algorithm.
 */
function splitCubic(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
) {
  const lerp = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const p01 = lerp(p0, p1);
  const p12 = lerp(p1, p2);
  const p23 = lerp(p2, p3);
  const p012 = lerp(p01, p12);
  const p123 = lerp(p12, p23);
  const mid = lerp(p012, p123);
  return {
    left: { p0, p1: p01, p2: p012, p3: mid },
    right: { p0: mid, p1: p123, p2: p23, p3 },
  };
}

/**
 * Approximate arc length of a cubic segment via uniform chord sampling.
 */
function approxCubicLength(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  steps: number = 12
): number {
  let len = 0;
  let px = p0.x;
  let py = p0.y;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
    const y = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
    len += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  return len;
}

/**
 * Finds parameter t in (0, 1) whose arc length from p0 (or p3 when fromEnd=true)
 * approximates `targetDist`.
 */
function findSplitTForDistance(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  targetDist: number,
  fromEnd: boolean
): number {
  const totalLen = approxCubicLength(p0, p1, p2, p3);
  if (totalLen <= 1e-6) return fromEnd ? 1 : 0;
  let lo = 0;
  let hi = 1;
  for (let iter = 0; iter < 12; iter++) {
    const mid = (lo + hi) * 0.5;
    const split = splitCubic(p0, p1, p2, p3, mid);
    const subLen = fromEnd
      ? approxCubicLength(split.right.p0, split.right.p1, split.right.p2, split.right.p3, 8)
      : approxCubicLength(split.left.p0, split.left.p1, split.left.p2, split.left.p3, 8);
    if (fromEnd) {
      if (subLen > targetDist) lo = mid;
      else hi = mid;
    } else {
      if (subLen < targetDist) lo = mid;
      else hi = mid;
    }
  }
  return Math.max(0.02, Math.min(0.98, (lo + hi) * 0.5));
}

function cloneNode(node: BezierNode): BezierNode {
  return {
    ...node,
    ...(node.handleIn ? { handleIn: { ...node.handleIn } } : {}),
    ...(node.handleOut ? { handleOut: { ...node.handleOut } } : {}),
  };
}

/**
 * Rounds sharp corner nodes on a single contour using circular-arc cubic Bezier
 * segments. Adjacent corners are automatically clamped so trimmed edges never
 * overlap. Curved adjacent edges are split with De Casteljau subdivision to
 * preserve original curve geometry.
 */
export function roundSingleContourCorners(
  contour: PathContour,
  radius: number,
  options?: { minBendDegrees?: number }
): { contour: PathContour; roundedCorners: number } {
  const safeRadius = Number.isFinite(radius) ? Math.max(0, radius) : 0;
  const nodes = contour.nodes;
  const len = nodes.length;
  const minNodes = contour.closed ? 3 : 3;
  if (safeRadius <= 0 || len < minNodes) {
    return { contour, roundedCorners: 0 };
  }

  const minBendRad = ((options?.minBendDegrees ?? 10) * Math.PI) / 180;
  const maxInteriorAngle = Math.PI - minBendRad;

  // First pass: compute desired trim distances at every eligible corner vertex
  const cornerMeta: Array<{
    eligible: boolean;
    offset: number;
    uIn: { x: number; y: number };
    uOut: { x: number; y: number };
    effectiveR: number;
    handleLen: number;
    inSegLen: number;
    outSegLen: number;
    inIsCurved: boolean;
    outIsCurved: boolean;
  } | null> = new Array(len).fill(null);

  for (let i = 0; i < len; i++) {
    if (!contour.closed && (i === 0 || i === len - 1)) continue;
    const prevIdx = (i - 1 + len) % len;
    const nextIdx = (i + 1) % len;
    const prev = nodes[prevIdx];
    const curr = nodes[i];
    const next = nodes[nextIdx];

    // Only round sharp corners (no substantial handles on the corner vertex itself)
    if (hasSignificantHandle(curr, 'in') || hasSignificantHandle(curr, 'out')) continue;

    const prevHasOut = hasSignificantHandle(prev, 'out');
    const nextHasIn = hasSignificantHandle(next, 'in');

    const inCtrl = prevHasOut ? prev.handleOut! : prev;
    const outCtrl = nextHasIn ? next.handleIn! : next;

    const rawInDx = inCtrl.x - curr.x;
    const rawInDy = inCtrl.y - curr.y;
    const rawOutDx = outCtrl.x - curr.x;
    const rawOutDy = outCtrl.y - curr.y;

    const rawInLen = Math.hypot(rawInDx, rawInDy);
    const rawOutLen = Math.hypot(rawOutDx, rawOutDy);
    if (rawInLen < 1e-3 || rawOutLen < 1e-3) continue;

    const uIn = { x: rawInDx / rawInLen, y: rawInDy / rawInLen };
    const uOut = { x: rawOutDx / rawOutLen, y: rawOutDy / rawOutLen };

    const cosTheta = Math.max(-1, Math.min(1, uIn.x * uOut.x + uIn.y * uOut.y));
    const theta = Math.acos(cosTheta);

    if (theta >= maxInteriorAngle || theta < 0.08) continue;

    const inSegLen = prevHasOut
      ? approxCubicLength(prev, prev.handleOut!, curr, curr)
      : dist(prev.x, prev.y, curr.x, curr.y);
    const outSegLen = nextHasIn
      ? approxCubicLength(curr, curr, next.handleIn!, next)
      : dist(curr.x, curr.y, next.x, next.y);

    if (inSegLen < 1 || outSegLen < 1) continue;

    const halfTan = Math.tan(theta / 2);
    if (halfTan <= 1e-4) continue;

    const desiredOffset = safeRadius / halfTan;
    const maxOffset = Math.min(inSegLen, outSegLen) * 0.45;
    const clampedOffset = Math.min(desiredOffset, maxOffset);
    if (clampedOffset < 0.5) continue;

    cornerMeta[i] = {
      eligible: true,
      offset: clampedOffset,
      uIn,
      uOut,
      effectiveR: clampedOffset * halfTan,
      handleLen: 0,
      inSegLen,
      outSegLen,
      inIsCurved: prevHasOut,
      outIsCurved: nextHasIn,
    };
  }

  // Second pass: ensure adjacent corner offsets sharing a segment never exceed 90% of segment length
  for (let i = 0; i < len; i++) {
    const a = cornerMeta[i];
    if (!a || !a.eligible) continue;
    const nextIdx = (i + 1) % len;
    if (!contour.closed && nextIdx === 0) continue;
    const b = cornerMeta[nextIdx];
    if (!b || !b.eligible) continue;
    const segLen = a.outSegLen;
    const maxCombined = segLen * 0.9;
    if (a.offset + b.offset > maxCombined && a.offset + b.offset > 0) {
      const ratio = maxCombined / (a.offset + b.offset);
      a.offset *= ratio;
      b.offset *= ratio;
    }
  }

  // Compute final radius & Bezier cubic handle length per rounded corner
  let roundedCorners = 0;
  for (let i = 0; i < len; i++) {
    const meta = cornerMeta[i];
    if (!meta || !meta.eligible) continue;
    if (meta.offset < 0.5) {
      meta.eligible = false;
      continue;
    }
    const cosTheta = Math.max(-1, Math.min(1, meta.uIn.x * meta.uOut.x + meta.uIn.y * meta.uOut.y));
    const theta = Math.acos(cosTheta);
    const halfTan = Math.tan(theta / 2);
    const alpha = Math.PI - theta;
    const kappa = (4 / 3) * Math.tan(alpha / 4);
    meta.effectiveR = meta.offset * halfTan;
    meta.handleLen = meta.effectiveR * kappa;
    roundedCorners++;
  }

  if (roundedCorners === 0) {
    return { contour, roundedCorners: 0 };
  }

  // Build output node array with optional curved adjacent-handle adjustments
  const workingNodes = nodes.map(cloneNode);
  const startNodeByIdx = new Map<number, BezierNode>();
  const endNodeByIdx = new Map<number, BezierNode>();

  for (let i = 0; i < len; i++) {
    const meta = cornerMeta[i];
    if (!meta || !meta.eligible) continue;
    const curr = workingNodes[i];
    const prevIdx = (i - 1 + len) % len;
    const nextIdx = (i + 1) % len;
    const prev = workingNodes[prevIdx];
    const next = workingNodes[nextIdx];

    let startPt: { x: number; y: number };
    let startHandleIn: { x: number; y: number } | undefined;
    let startTangentUnit = meta.uIn;

    if (meta.inIsCurved && prev.handleOut) {
      const t = findSplitTForDistance(prev, prev.handleOut, curr, curr, meta.offset, true);
      const split = splitCubic(prev, prev.handleOut, curr, curr, t);
      prev.handleOut = split.left.p1;
      startPt = split.left.p3;
      startHandleIn = split.left.p2;
      const dx = split.left.p2.x - split.left.p3.x;
      const dy = split.left.p2.y - split.left.p3.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-4) startTangentUnit = { x: dx / d, y: dy / d };
    } else {
      startPt = {
        x: curr.x + meta.uIn.x * meta.offset,
        y: curr.y + meta.uIn.y * meta.offset,
      };
    }

    let endPt: { x: number; y: number };
    let endHandleOut: { x: number; y: number } | undefined;
    let endTangentUnit = meta.uOut;

    if (meta.outIsCurved && next.handleIn) {
      const t = findSplitTForDistance(curr, curr, next.handleIn, next, meta.offset, false);
      const split = splitCubic(curr, curr, next.handleIn, next, t);
      next.handleIn = split.right.p2;
      endPt = split.right.p0;
      endHandleOut = split.right.p1;
      const dx = split.right.p1.x - split.right.p0.x;
      const dy = split.right.p1.y - split.right.p0.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-4) endTangentUnit = { x: dx / d, y: dy / d };
    } else {
      endPt = {
        x: curr.x + meta.uOut.x * meta.offset,
        y: curr.y + meta.uOut.y * meta.offset,
      };
    }

    startNodeByIdx.set(i, {
      id: curr.id,
      x: startPt.x,
      y: startPt.y,
      type: 'smooth',
      ...(startHandleIn ? { handleIn: startHandleIn } : {}),
      handleOut: {
        x: startPt.x - startTangentUnit.x * meta.handleLen,
        y: startPt.y - startTangentUnit.y * meta.handleLen,
      },
    });

    endNodeByIdx.set(i, {
      id: generateId(),
      x: endPt.x,
      y: endPt.y,
      type: 'smooth',
      handleIn: {
        x: endPt.x - endTangentUnit.x * meta.handleLen,
        y: endPt.y - endTangentUnit.y * meta.handleLen,
      },
      ...(endHandleOut ? { handleOut: endHandleOut } : {}),
    });
  }

  const nextNodes: BezierNode[] = [];
  for (let i = 0; i < len; i++) {
    const startNode = startNodeByIdx.get(i);
    const endNode = endNodeByIdx.get(i);
    if (startNode && endNode) {
      nextNodes.push(startNode, endNode);
    } else {
      nextNodes.push(workingNodes[i]);
    }
  }

  return {
    contour: {
      ...contour,
      nodes: nextNodes,
    },
    roundedCorners,
  };
}

/**
 * Applies corner rounding to all contours, or only those whose id is in
 * `targetContourIds` when provided and non-empty.
 */
export function roundContoursCorners(
  contours: PathContour[],
  radius: number,
  targetContourIds?: string[],
  options?: CornerRoundOptions
): CornerRoundResult {
  const targetSet =
    targetContourIds && targetContourIds.length > 0 ? new Set(targetContourIds) : null;
  let totalRounded = 0;
  const nextContours = contours.map((contour) => {
    if (targetSet && !targetSet.has(contour.id)) return contour;
    const result = roundSingleContourCorners(contour, radius, options);
    totalRounded += result.roundedCorners;
    return result.contour;
  });

  return {
    contours: totalRounded > 0 ? nextContours : contours,
    roundedCorners: totalRounded,
  };
}
