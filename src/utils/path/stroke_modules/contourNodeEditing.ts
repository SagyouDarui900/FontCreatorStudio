import { BezierNode, PathContour, Point } from "../../../types";
import { generateId } from "../id";
import { insertSpiroPointAt, solveSpiroToBezierNodes } from "./spiro";

const round1 = (v: number) => Math.round(v * 10) / 10;

export function optimizeContourNodes(contours: PathContour[]): PathContour[] {
  if (!contours || contours.length === 0) return [];

  const cleanContours: PathContour[] = [];

  for (const contour of contours) {
    if (!contour.nodes || contour.nodes.length < 2) continue;

    // 1. Integer rounding & handle cleanup
    const rawNodes = contour.nodes.map((node) => {
      const x = Math.round(node.x);
      const y = Math.round(node.y);

      let handleIn: Point | null = null;
      if (node.handleIn) {
        const hx = Math.round(node.handleIn.x);
        const hy = Math.round(node.handleIn.y);
        if (Number.isFinite(hx) && Number.isFinite(hy) && (hx !== x || hy !== y)) {
          handleIn = { x: hx, y: hy };
        }
      }

      let handleOut: Point | null = null;
      if (node.handleOut) {
        const hx = Math.round(node.handleOut.x);
        const hy = Math.round(node.handleOut.y);
        if (Number.isFinite(hx) && Number.isFinite(hy) && (hx !== x || hy !== y)) {
          handleOut = { x: hx, y: hy };
        }
      }

      return {
        ...node,
        x,
        y,
        handleIn,
        handleOut,
      };
    });

    // 2. Merge consecutive collocated nodes
    const mergedNodes: BezierNode[] = [];
    for (let i = 0; i < rawNodes.length; i++) {
      const curr = rawNodes[i];
      if (mergedNodes.length === 0) {
        mergedNodes.push(curr);
        continue;
      }

      const prev = mergedNodes[mergedNodes.length - 1];
      const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);

      if (dist < 1.0) {
        // Merge: keep incoming handle from prev and outgoing handle from curr if present
        if (!prev.handleOut && curr.handleOut) {
          prev.handleOut = curr.handleOut;
        }
      } else {
        mergedNodes.push(curr);
      }
    }

    // Check last vs first if closed
    if (contour.closed && mergedNodes.length > 1) {
      const first = mergedNodes[0];
      const last = mergedNodes[mergedNodes.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 1.0) {
        if (!first.handleIn && last.handleIn) {
          first.handleIn = last.handleIn;
        }
        mergedNodes.pop();
      }
    }

    if (mergedNodes.length >= 2) {
      cleanContours.push({
        ...contour,
        id: contour.id || generateId(),
        spiroMeta: undefined,
        nodes: mergedNodes,
      });
    }
  }

  return cleanContours;
}


export type CubicBezierSegment = [Point, Point, Point, Point] & {
  p0: Point;
  p1: Point;
  p2: Point;
  p3: Point;
};

/**
 * Split a cubic bezier curve at parameter t in [0, 1] using de Casteljau's algorithm
 */
export function splitCubicBezier(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  t: number
): {
  left: CubicBezierSegment;
  right: CubicBezierSegment;
} {
  const p01 = { x: (1 - t) * p0.x + t * p1.x, y: (1 - t) * p0.y + t * p1.y };
  const p12 = { x: (1 - t) * p1.x + t * p2.x, y: (1 - t) * p1.y + t * p2.y };
  const p23 = { x: (1 - t) * p2.x + t * p3.x, y: (1 - t) * p2.y + t * p3.y };

  const p012 = { x: (1 - t) * p01.x + t * p12.x, y: (1 - t) * p01.y + t * p12.y };
  const p123 = { x: (1 - t) * p12.x + t * p23.x, y: (1 - t) * p12.y + t * p23.y };

  const p0123 = { x: (1 - t) * p012.x + t * p123.x, y: (1 - t) * p012.y + t * p123.y };

  const left: CubicBezierSegment = Object.assign([p0, p01, p012, p0123] as [Point, Point, Point, Point], {
    p0,
    p1: p01,
    p2: p012,
    p3: p0123,
  });

  const right: CubicBezierSegment = Object.assign([p0123, p123, p23, p3] as [Point, Point, Point, Point], {
    p0: p0123,
    p1: p123,
    p2: p23,
    p3,
  });

  return {
    left,
    right,
  };
}

/**
 * Insert a new bezier anchor node at a click position pos on a contour
 */
export function insertNodeOnContourAtPoint(
  contour: PathContour,
  pos: Point,
  threshold: number = 18
): { updatedContour: PathContour; newNodeId: string } | null {
  if (!contour || !contour.nodes || contour.nodes.length < 2) return null;

  const numSegments = contour.closed ? contour.nodes.length : contour.nodes.length - 1;
  let bestDist = threshold;
  let bestSegIndex = -1;
  let bestT = 0.5;
  let isCurve = false;

  for (let i = 0; i < numSegments; i++) {
    const nextIdx = (i + 1) % contour.nodes.length;
    const n0 = contour.nodes[i];
    const n1 = contour.nodes[nextIdx];

    const p0 = { x: n0.x, y: n0.y };
    const p1 = n0.handleOut ? { x: n0.handleOut.x, y: n0.handleOut.y } : p0;
    const p3 = { x: n1.x, y: n1.y };
    const p2 = n1.handleIn ? { x: n1.handleIn.x, y: n1.handleIn.y } : p3;

    const hasHandles = !!(n0.handleOut || n1.handleIn);

    if (hasHandles) {
      // Coarse scan (20 samples) + local refinement for accurate closest-t split
      const samples = 20;
      let segBestDist = Infinity;
      let segBestS = 1;
      const evalCubic = (t: number) => {
        const omt = 1 - t;
        const cx = omt * omt * omt * p0.x + 3 * omt * omt * t * p1.x + 3 * omt * t * t * p2.x + t * t * t * p3.x;
        const cy = omt * omt * omt * p0.y + 3 * omt * omt * t * p1.y + 3 * omt * t * t * p2.y + t * t * t * p3.y;
        return Math.hypot(cx - pos.x, cy - pos.y);
      };
      for (let s = 1; s < samples; s++) {
        const t = s / samples;
        const d = evalCubic(t);
        if (d < segBestDist) {
          segBestDist = d;
          segBestS = s;
        }
      }
      const loT = Math.max(0.005, (segBestS - 1) / samples);
      const hiT = Math.min(0.995, (segBestS + 1) / samples);
      let segBestT = segBestS / samples;
      const fineSteps = 24;
      for (let k = 0; k <= fineSteps; k++) {
        const t = loT + ((hiT - loT) * k) / fineSteps;
        const d = evalCubic(t);
        if (d < segBestDist) {
          segBestDist = d;
          segBestT = t;
        }
      }
      if (segBestDist < bestDist) {
        bestDist = segBestDist;
        bestSegIndex = i;
        bestT = segBestT;
        isCurve = true;
      }
    } else {
      // Straight line projection
      const dx = p3.x - p0.x;
      const dy = p3.y - p0.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq > 0) {
        const t = Math.max(0.05, Math.min(0.95, ((pos.x - p0.x) * dx + (pos.y - p0.y) * dy) / lenSq));
        const projX = p0.x + t * dx;
        const projY = p0.y + t * dy;
        const d = Math.hypot(projX - pos.x, projY - pos.y);
        if (d < bestDist) {
          bestDist = d;
          bestSegIndex = i;
          bestT = t;
          isCurve = false;
        }
      }
    }
  }

  if (bestSegIndex === -1) return null;

  const i = bestSegIndex;
  const nextIdx = (i + 1) % contour.nodes.length;
  const n0 = contour.nodes[i];
  const n1 = contour.nodes[nextIdx];
  const newNodeId = generateId();

  let newNode: BezierNode;
  const newNodes = [...contour.nodes];

  if (isCurve) {
    const p0 = { x: n0.x, y: n0.y };
    const p1 = n0.handleOut ? { x: n0.handleOut.x, y: n0.handleOut.y } : p0;
    const p3 = { x: n1.x, y: n1.y };
    const p2 = n1.handleIn ? { x: n1.handleIn.x, y: n1.handleIn.y } : p3;

    const split = splitCubicBezier(p0, p1, p2, p3, bestT);

    // Update n0 handleOut
    newNodes[i] = {
      ...n0,
      handleOut: { x: round1(split.left.p1.x), y: round1(split.left.p1.y) },
    };

    // Update n1 handleIn
    newNodes[nextIdx] = {
      ...n1,
      handleIn: { x: round1(split.right.p2.x), y: round1(split.right.p2.y) },
    };

    newNode = {
      id: newNodeId,
      x: round1(split.left.p3.x),
      y: round1(split.left.p3.y),
      handleIn: { x: round1(split.left.p2.x), y: round1(split.left.p2.y) },
      handleOut: { x: round1(split.right.p1.x), y: round1(split.right.p1.y) },
      type: 'smooth',
    };
  } else {
    const p0 = { x: n0.x, y: n0.y };
    const p3 = { x: n1.x, y: n1.y };
    newNode = {
      id: newNodeId,
      x: round1(p0.x + bestT * (p3.x - p0.x)),
      y: round1(p0.y + bestT * (p3.y - p0.y)),
      type: 'corner',
    };
  }

  // Insert newNode after i
  newNodes.splice(i + 1, 0, newNode);

  const nextSpiroMeta = contour.spiroMeta?.enabled
    ? insertSpiroPointAt(contour.spiroMeta, contour.nodes.length, i + 1, {
        id: newNodeId,
        x: newNode.x,
        y: newNode.y,
        type: newNode.type === 'corner' ? 'corner' : 'g4',
      })
    : undefined;

  const finalNodes =
    nextSpiroMeta?.enabled && nextSpiroMeta.points.length === newNodes.length
      ? solveSpiroToBezierNodes(nextSpiroMeta.points, contour.closed)
      : newNodes;

  return {
    updatedContour: {
      ...contour,
      nodes: finalNodes,
      ...(nextSpiroMeta ? { spiroMeta: nextSpiroMeta } : {}),
    },
    newNodeId,
  };
}

/**
 * Toggle node between smooth (symmetric handles) and corner (sharp)
 */
export function toggleNodeType(node: BezierNode): BezierNode {
  if (node.type === 'smooth' || node.type === 'symmetric') {
    return {
      ...node,
      type: 'corner',
    };
  } else {
    // Convert to smooth: if it has handles, align them; if not, generate smooth handles
    let handleIn = node.handleIn;
    let handleOut = node.handleOut;

    if (handleOut && !handleIn) {
      handleIn = {
        x: round1(node.x - (handleOut.x - node.x)),
        y: round1(node.y - (handleOut.y - node.y)),
      };
    } else if (handleIn && !handleOut) {
      handleOut = {
        x: round1(node.x - (handleIn.x - node.x)),
        y: round1(node.y - (handleIn.y - node.y)),
      };
    } else if (handleIn && handleOut) {
      // Average direction and collinearize
      const dxOut = handleOut.x - node.x;
      const dyOut = handleOut.y - node.y;
      const lenOut = Math.hypot(dxOut, dyOut) || 40;
      const dxIn = node.x - handleIn.x;
      const dyIn = node.y - handleIn.y;
      const lenIn = Math.hypot(dxIn, dyIn) || 40;

      const avgDx = (dxOut / lenOut + dxIn / lenIn) / 2;
      const avgDy = (dyOut / lenOut + dyIn / lenIn) / 2;
      const norm = Math.hypot(avgDx, avgDy) || 1;
      const dirX = avgDx / norm;
      const dirY = avgDy / norm;

      handleOut = {
        x: round1(node.x + dirX * lenOut),
        y: round1(node.y + dirY * lenOut),
      };
      handleIn = {
        x: round1(node.x - dirX * lenIn),
        y: round1(node.y - dirY * lenIn),
      };
    } else {
      // Generate default horizontal smooth handles
      const hLen = 35;
      handleIn = { x: round1(node.x - hLen), y: round1(node.y) };
      handleOut = { x: round1(node.x + hLen), y: round1(node.y) };
    }

    return {
      ...node,
      type: 'smooth',
      handleIn,
      handleOut,
    };
  }
}
