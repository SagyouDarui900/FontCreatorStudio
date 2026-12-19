import { BezierNode, PathContour, SpiroControlPoint, SpiroPointType } from '../../../types';
import { generateId } from '../id';

export type { SpiroPointType, SpiroControlPoint };

const SQRT2 = Math.SQRT2;
const PHI_A = (Math.sqrt(5) - 1) / 2; // ~0.6180339887
const PHI_B = (3 - Math.sqrt(5)) / 2; // ~0.3819660113

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r <= -Math.PI) r += Math.PI * 2;
  return r;
}

function roundCoord(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * John Hobby's velocity factor for cubic Bezier curve fitting that closely
 * approximates Euler spirals (Spiro curves) and reproduces circular arcs.
 */
function hobbyVelocity(alpha: number, beta: number): number {
  const sinA = Math.sin(alpha);
  const sinB = Math.sin(beta);
  const cosA = Math.cos(alpha);
  const cosB = Math.cos(beta);
  const num =
    2 +
    SQRT2 *
      (sinA - sinB / 16) *
      (sinB - sinA / 16) *
      (cosA - cosB);
  const den = 3 * (1 + PHI_A * cosA + PHI_B * cosB);
  if (!Number.isFinite(den) || Math.abs(den) < 1e-6) return 1 / 3;
  const v = num / den;
  if (!Number.isFinite(v)) return 1 / 3;
  return Math.max(0.08, Math.min(0.62, v));
}

/**
 * Compute initial tangent angle for a point given prev and next neighbors.
 */
function estimateChordBisectorAngle(
  prev: SpiroControlPoint | null,
  curr: SpiroControlPoint,
  next: SpiroControlPoint | null
): number {
  if (prev && next) {
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const d1 = Math.hypot(dx1, dy1);
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const d2 = Math.hypot(dx2, dy2);
    if (d1 > 1e-5 && d2 > 1e-5) {
      // Inverse chord-length weighting approximates equal curvature arc circle
      const vx = (dx1 / d1) * d2 + (dx2 / d2) * d1;
      const vy = (dy1 / d1) * d2 + (dy2 / d2) * d1;
      if (Math.hypot(vx, vy) > 1e-5) {
        return Math.atan2(vy, vx);
      }
      return Math.atan2(dy2, dx2);
    }
    if (d2 > 1e-5) return Math.atan2(dy2, dx2);
    if (d1 > 1e-5) return Math.atan2(dy1, dx1);
  } else if (next) {
    return Math.atan2(next.y - curr.y, next.x - curr.x);
  } else if (prev) {
    return Math.atan2(curr.y - prev.y, curr.x - prev.x);
  }
  return 0;
}

/**
 * Approximate signed start/end curvature of a Hobby/Euler span between p0 (theta0) and p1 (theta1).
 */
function spanEndCurvatures(
  p0: SpiroControlPoint,
  theta0: number,
  p1: SpiroControlPoint,
  theta1: number
): { kStart: number; kEnd: number } {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return { kStart: 0, kEnd: 0 };
  const chordAngle = Math.atan2(dy, dx);
  const alpha = wrapAngle(theta0 - chordAngle);
  const beta = wrapAngle(chordAngle - theta1);
  // In a near-clothoid / cubic spiral, start curvature ~ (4*alpha - 2*beta)/L, end ~ (4*beta - 2*alpha)/L
  return {
    kStart: (4 * alpha - 2 * beta) / len,
    kEnd: (4 * beta - 2 * alpha) / len,
  };
}

/**
 * Solve curvature-continuous tangent angles across a single smooth Spiro chain.
 * Supports corner endpoints, G2 (curvature continuous), G4 (4th-order curvature-rate continuous),
 * left (curved incoming -> straight outgoing), and right (straight incoming -> curved outgoing).
 */
function solveChainAngles(chain: SpiroControlPoint[], isCycle: boolean): number[] {
  const n = chain.length;
  if (n === 0) return [];
  if (n === 1) return [0];
  if (n === 2) {
    const a = Math.atan2(chain[1].y - chain[0].y, chain[1].x - chain[0].x);
    return [a, a];
  }

  const angles = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const prev = isCycle ? chain[(i - 1 + n) % n] : i > 0 ? chain[i - 1] : null;
    const next = isCycle ? chain[(i + 1) % n] : i < n - 1 ? chain[i + 1] : null;
    angles[i] = estimateChordBisectorAngle(prev, chain[i], next);
  }

  // Enforce fixed tangent constraints for left/right and solve G2/G4 via relaxation
  const iterations = 16;
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < n; i++) {
      const pt = chain[i];
      const hasPrev = isCycle || i > 0;
      const hasNext = isCycle || i < n - 1;
      const prevIdx = (i - 1 + n) % n;
      const nextIdx = (i + 1) % n;

      if (pt.type === 'corner') {
        continue;
      }
      if (pt.type === 'left' && hasNext) {
        // Outgoing segment is straight line along chord i -> i+1
        angles[i] = Math.atan2(chain[nextIdx].y - pt.y, chain[nextIdx].x - pt.x);
        continue;
      }
      if (pt.type === 'right' && hasPrev) {
        // Incoming segment is straight line along chord i-1 -> i
        angles[i] = Math.atan2(pt.y - chain[prevIdx].y, pt.x - chain[prevIdx].x);
        continue;
      }

      if (!hasPrev && hasNext) {
        // Free open start: zero start curvature (alpha = beta/2 -> theta0 = phi + beta/2)
        const dx = chain[nextIdx].x - pt.x;
        const dy = chain[nextIdx].y - pt.y;
        const phi = Math.atan2(dy, dx);
        const beta = wrapAngle(phi - angles[nextIdx]);
        angles[i] = wrapAngle(phi + beta * 0.5);
        continue;
      }
      if (!hasNext && hasPrev) {
        // Free open end: zero end curvature (beta = alpha/2 -> thetaN = phi - alpha/2)
        const dx = pt.x - chain[prevIdx].x;
        const dy = pt.y - chain[prevIdx].y;
        const phi = Math.atan2(dy, dx);
        const alpha = wrapAngle(angles[prevIdx] - phi);
        angles[i] = wrapAngle(phi - alpha * 0.5);
        continue;
      }

      if (hasPrev && hasNext) {
        const pPrev = chain[prevIdx];
        const pNext = chain[nextIdx];
        const dx1 = pt.x - pPrev.x;
        const dy1 = pt.y - pPrev.y;
        const l1 = Math.hypot(dx1, dy1);
        const dx2 = pNext.x - pt.x;
        const dy2 = pNext.y - pt.y;
        const l2 = Math.hypot(dx2, dy2);
        if (l1 < 1e-4 || l2 < 1e-4) continue;

        const phi1 = Math.atan2(dy1, dx1);
        const phi2 = Math.atan2(dy2, dx2);
        const alpha1 = wrapAngle(angles[prevIdx] - phi1);
        const beta2 = wrapAngle(phi2 - angles[nextIdx]);

        // Solve for theta_i such that incoming kEnd == outgoing kStart:
        // (4*wrap(phi1 - theta) - 2*alpha1)/l1 == (4*wrap(theta - phi2) - 2*beta2)/l2
        // Linearized around current angle:
        const { kEnd: kIn } = spanEndCurvatures(pPrev, angles[prevIdx], pt, angles[i]);
        const { kStart: kOut } = spanEndCurvatures(pt, angles[i], pNext, angles[nextIdx]);
        const residual = kIn - kOut; // if kIn > kOut, increase theta (decreases kIn, increases kOut)
        const sensitivity = 4 / l1 + 4 / l2;
        let delta = residual / sensitivity;

        // G4 adds higher-order curvature-rate blending across 2-hop neighborhood
        if (pt.type === 'g4') {
          const targetTarget = estimateChordBisectorAngle(pPrev, pt, pNext);
          const g4Pull = wrapAngle(targetTarget - angles[i]) * 0.08;
          delta = delta * 0.85 + g4Pull;
          // Suppress inflection oscillations using alpha1/beta2 parity
          const idealBias = (alpha1 / l1 - beta2 / l2) / sensitivity;
          delta += idealBias * 0.04;
        }

        const step = Math.max(-0.35, Math.min(0.35, delta * 0.72));
        angles[i] = wrapAngle(angles[i] + step);
      }
    }
  }

  return angles;
}

/**
 * Check if segment i -> nextIdx should be straight (degenerate linear chord)
 */
function isStraightSegment(
  currPt: SpiroControlPoint,
  nextPt: SpiroControlPoint,
  prevPt: SpiroControlPoint | null,
  nextNextPt: SpiroControlPoint | null
): boolean {
  if (currPt.type === 'left' || nextPt.type === 'right') return true;
  if (currPt.type === 'corner' && nextPt.type === 'corner') {
    // If both endpoints are corners and have no curvature requirement, treat as straight
    return true;
  }
  void prevPt;
  void nextNextPt;
  return false;
}

/**
 * Solve a Spiro control point sequence into synchronized cubic BezierNode[].
 */
export function solveSpiroToBezierNodes(
  points: SpiroControlPoint[],
  closed: boolean = false
): BezierNode[] {
  if (!points || points.length === 0) return [];
  if (points.length === 1) {
    return [
      {
        id: points[0].id || generateId(),
        x: roundCoord(points[0].x),
        y: roundCoord(points[0].y),
        type: 'corner',
        handleIn: null,
        handleOut: null,
      },
    ];
  }

  const n = points.length;
  const outNodes: BezierNode[] = points.map((pt) => ({
    id: pt.id || generateId(),
    x: roundCoord(pt.x),
    y: roundCoord(pt.y),
    type: pt.type === 'corner' || pt.type === 'left' || pt.type === 'right' ? 'corner' : 'smooth',
    handleIn: null,
    handleOut: null,
  }));

  if (n === 2 && !closed) {
    // Two open points: if either is curved g2/g4 give slight smooth handles only if collinear fails; otherwise straight line
    return outNodes;
  }

  // Partition points into smooth sub-chains split at 'corner' points
  const cornerIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (points[i].type === 'corner') {
      cornerIndices.push(i);
    }
  }

  // Build list of segments of control indices
  interface SubChain {
    indices: number[];
    isCycle: boolean;
  }
  const chains: SubChain[] = [];

  if (closed && cornerIndices.length === 0) {
    chains.push({
      indices: points.map((_, idx) => idx),
      isCycle: true,
    });
  } else if (closed && cornerIndices.length > 0) {
    for (let c = 0; c < cornerIndices.length; c++) {
      const start = cornerIndices[c];
      const end = cornerIndices[(c + 1) % cornerIndices.length];
      const indices: number[] = [start];
      let cur = (start + 1) % n;
      while (cur !== end) {
        indices.push(cur);
        cur = (cur + 1) % n;
      }
      indices.push(end);
      chains.push({ indices, isCycle: false });
    }
  } else {
    // Open contour
    let current: number[] = [];
    for (let i = 0; i < n; i++) {
      current.push(i);
      if (points[i].type === 'corner' && i > 0 && i < n - 1) {
        chains.push({ indices: current, isCycle: false });
        current = [i];
      }
    }
    if (current.length > 0) {
      chains.push({ indices: current, isCycle: false });
    }
  }

  for (const chain of chains) {
    const subPts = chain.indices.map((idx) => points[idx]);
    const angles = solveChainAngles(subPts, chain.isCycle);
    const m = chain.indices.length;
    const segCount = chain.isCycle ? m : m - 1;

    for (let s = 0; s < segCount; s++) {
      const localA = s;
      const localB = (s + 1) % m;
      const idxA = chain.indices[localA];
      const idxB = chain.indices[localB];
      const pA = points[idxA];
      const pB = points[idxB];

      const dx = pB.x - pA.x;
      const dy = pB.y - pA.y;
      const chordLen = Math.hypot(dx, dy);
      if (chordLen < 1e-4) continue;

      if (isStraightSegment(pA, pB, null, null)) {
        outNodes[idxA].handleOut = null;
        outNodes[idxB].handleIn = null;
        continue;
      }

      const chordAngle = Math.atan2(dy, dx);
      let thetaA = angles[localA];
      let thetaB = angles[localB];

      // At corner start/end of a multi-point subchain, adjust tangent naturally toward next curve
      if (pA.type === 'corner') {
        const beta = wrapAngle(chordAngle - thetaB);
        thetaA = wrapAngle(chordAngle + beta * 0.35);
      }
      if (pB.type === 'corner') {
        const alpha = wrapAngle(thetaA - chordAngle);
        thetaB = wrapAngle(chordAngle - alpha * 0.35);
      }

      const alpha = wrapAngle(thetaA - chordAngle);
      const beta = wrapAngle(chordAngle - thetaB);

      const u = hobbyVelocity(alpha, beta) * chordLen;
      const v = hobbyVelocity(beta, alpha) * chordLen;

      outNodes[idxA].handleOut = {
        x: roundCoord(pA.x + Math.cos(thetaA) * u),
        y: roundCoord(pA.y + Math.sin(thetaA) * u),
      };
      outNodes[idxB].handleIn = {
        x: roundCoord(pB.x - Math.cos(thetaB) * v),
        y: roundCoord(pB.y - Math.sin(thetaB) * v),
      };
    }
  }

  return outNodes;
}

/**
 * Re-solve a contour's Bezier nodes from its attached `spiroMeta.points`.
 */
export function syncContourFromSpiro(contour: PathContour): PathContour {
  if (!contour.spiroMeta?.enabled || !contour.spiroMeta.points || contour.spiroMeta.points.length === 0) {
    return contour;
  }
  const solvedNodes = solveSpiroToBezierNodes(contour.spiroMeta.points, contour.closed);
  return {
    ...contour,
    nodes: solvedNodes,
  };
}

/**
 * Cycle a Spiro constraint point type in order: g4 -> g2 -> corner -> left -> right -> g4.
 */
export function cycleSpiroPointType(type: SpiroPointType): SpiroPointType {
  switch (type) {
    case 'g4':
      return 'g2';
    case 'g2':
      return 'corner';
    case 'corner':
      return 'left';
    case 'left':
      return 'right';
    case 'right':
    default:
      return 'g4';
  }
}

export function getSpiroPointTypeLabel(type: SpiroPointType): string {
  switch (type) {
    case 'g4':
      return 'G4(連続)';
    case 'g2':
      return 'G2(滑らか)';
    case 'corner':
      return '角(Corner)';
    case 'left':
      return '左接続(Left)';
    case 'right':
      return '右接続(Right)';
    default:
      return type;
  }
}

/**
 * Convert an existing PathContour to a Spiro-backed contour with synchronized cubic Beziers.
 */
export function convertToSpiroContour(
  contour: PathContour,
  _tension: number = 0.5,
  defaultType: SpiroPointType = 'g4'
): PathContour {
  if (!contour || !contour.nodes || contour.nodes.length < 2) return contour;

  const spiroPoints: SpiroControlPoint[] = contour.nodes.map((node) => ({
    id: node.id,
    x: node.x,
    y: node.y,
    type: node.type === 'corner' ? 'corner' : defaultType,
  }));

  const solvedNodes = solveSpiroToBezierNodes(spiroPoints, contour.closed);
  return {
    ...contour,
    nodes: solvedNodes,
    spiroMeta: {
      enabled: true,
      points: spiroPoints,
    },
  };
}

/**
 * Transform attached Spiro control points with the same mapping as contour nodes.
 */
export function transformSpiroMeta(
  spiroMeta: PathContour['spiroMeta'],
  transformFn: (p: { x: number; y: number }) => { x: number; y: number },
  roundFn?: (v: number) => number
): PathContour['spiroMeta'] {
  if (!spiroMeta?.enabled || !spiroMeta.points || spiroMeta.points.length === 0) {
    return spiroMeta;
  }
  const round = roundFn ?? ((v: number) => v);
  return {
    ...spiroMeta,
    points: spiroMeta.points.map((pt) => {
      const next = transformFn({ x: pt.x, y: pt.y });
      return {
        ...pt,
        x: round(next.x),
        y: round(next.y),
      };
    }),
  };
}

/**
 * Reverse attached Spiro control points to stay aligned with a reversed contour
 * and swap directional left/right constraints.
 */
export function reverseSpiroMeta(spiroMeta: PathContour['spiroMeta']): PathContour['spiroMeta'] {
  if (!spiroMeta?.enabled || !spiroMeta.points || spiroMeta.points.length === 0) {
    return spiroMeta;
  }
  return {
    ...spiroMeta,
    points: [...spiroMeta.points].reverse().map((pt) => ({
      ...pt,
      type: pt.type === 'left' ? 'right' : pt.type === 'right' ? 'left' : pt.type,
    })),
  };
}

/**
 * Clone attached Spiro control points for a duplicated contour, remapping point IDs
 * to the newly generated node IDs and applying the translation offset.
 */
export function duplicateSpiroMeta(
  spiroMeta: PathContour['spiroMeta'],
  newNodes: BezierNode[],
  offsetX: number,
  offsetY: number
): PathContour['spiroMeta'] {
  if (!spiroMeta?.enabled || !spiroMeta.points || spiroMeta.points.length === 0) {
    return spiroMeta;
  }
  return {
    ...spiroMeta,
    points: spiroMeta.points.map((pt, idx) => ({
      ...pt,
      id: newNodes[idx]?.id ?? generateId(),
      x: pt.x + offsetX,
      y: pt.y + offsetY,
    })),
  };
}

/**
 * Insert a new Spiro control point when adding a node to a Spiro-backed contour.
 */
export function insertSpiroPointAt(
  spiroMeta: PathContour['spiroMeta'],
  expectedNodeCount: number,
  insertIndex: number,
  point: SpiroControlPoint
): PathContour['spiroMeta'] {
  if (!spiroMeta?.enabled || !spiroMeta.points || spiroMeta.points.length !== expectedNodeCount) {
    return spiroMeta;
  }
  const nextPoints = [...spiroMeta.points];
  const clampedIdx = Math.max(0, Math.min(nextPoints.length, insertIndex));
  nextPoints.splice(clampedIdx, 0, point);
  return {
    ...spiroMeta,
    points: nextPoints,
  };
}

