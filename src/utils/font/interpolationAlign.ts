import { BezierNode, PathContour, Point } from '../../types';
import { getContourSignedArea, getContoursBoundingBox, reverseContour } from '../path';
import { generateId } from '../path/id';

export interface InterpolationAlignResult {
  contours: PathContour[];
  windingFlippedCount: number;
  startRotatedCount: number;
  reordered: boolean;
  resampledCount: number;
  compatible: boolean;
  reason?: string;
}

function getContourCentroid(contour: PathContour): Point {
  const nodes = contour.nodes || [];
  if (nodes.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const n of nodes) {
    sx += n.x;
    sy += n.y;
  }
  return { x: sx / nodes.length, y: sy / nodes.length };
}

function rotateClosedContourNodes(contour: PathContour, shift: number): PathContour {
  const n = contour.nodes.length;
  if (!contour.closed || n === 0) return contour;
  const k = ((shift % n) + n) % n;
  if (k === 0) return contour;
  return {
    ...contour,
    nodes: [...contour.nodes.slice(k), ...contour.nodes.slice(0, k)],
  };
}

/**
 * Resample a closed or open contour to `targetCount` evenly spaced nodes along its polyline approximation.
 * Used as an opt-in repair when master node counts differ.
 */
export function resampleContourNodeCount(
  contour: PathContour,
  targetCount: number
): PathContour {
  const nodes = contour.nodes || [];
  if (nodes.length === targetCount || targetCount < 2 || nodes.length < 2) {
    return contour;
  }

  const pts: Point[] = nodes.map((n) => ({ x: n.x, y: n.y }));
  const segCount = contour.closed ? pts.length : pts.length - 1;
  const cumLen: number[] = [0];
  let totalLen = 0;

  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    totalLen += Math.hypot(b.x - a.x, b.y - a.y);
    cumLen.push(totalLen);
  }

  if (totalLen < 1e-4) return contour;

  const sampleAt = (dist: number): Point => {
    const d = Math.max(0, Math.min(totalLen, dist));
    for (let i = 0; i < segCount; i++) {
      if (d <= cumLen[i + 1] || i === segCount - 1) {
        const segLen = cumLen[i + 1] - cumLen[i];
        const t = segLen > 1e-6 ? (d - cumLen[i]) / segLen : 0;
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        return {
          x: Math.round((a.x + (b.x - a.x) * t) * 10) / 10,
          y: Math.round((a.y + (b.y - a.y) * t) * 10) / 10,
        };
      }
    }
    return pts[0];
  };

  const newNodes: BezierNode[] = [];
  const step = contour.closed ? totalLen / targetCount : totalLen / (targetCount - 1);
  for (let i = 0; i < targetCount; i++) {
    const p = sampleAt(i * step);
    newNodes.push({
      id: generateId(),
      x: p.x,
      y: p.y,
      type: 'smooth',
      handleIn: null,
      handleOut: null,
    });
  }

  return {
    ...contour,
    nodes: newNodes,
  };
}

/**
 * Align a target master's contours to match a reference master's contour order,
 * winding direction, and closed-contour start node index for smooth interpolation.
 */
export function autoAlignContoursForInterpolation(
  referenceContours: PathContour[],
  targetContours: PathContour[],
  options: { allowResample?: boolean } = {}
): InterpolationAlignResult {
  if (referenceContours.length === 0 || targetContours.length === 0) {
    return {
      contours: targetContours,
      windingFlippedCount: 0,
      startRotatedCount: 0,
      reordered: false,
      resampledCount: 0,
      compatible: referenceContours.length === targetContours.length,
      reason: referenceContours.length !== targetContours.length ? '輪郭数が異なります' : undefined,
    };
  }

  if (referenceContours.length !== targetContours.length) {
    return {
      contours: targetContours,
      windingFlippedCount: 0,
      startRotatedCount: 0,
      reordered: false,
      resampledCount: 0,
      compatible: false,
      reason: `輪郭数不一致 (基準: ${referenceContours.length} / 対象: ${targetContours.length})`,
    };
  }

  // 1. Greedy nearest-centroid matching to align contour order
  const refBox = getContoursBoundingBox(referenceContours);
  const tgtBox = getContoursBoundingBox(targetContours);
  const scaleX = tgtBox.width > 1e-4 ? refBox.width / tgtBox.width : 1;
  const scaleY = tgtBox.height > 1e-4 ? refBox.height / tgtBox.height : 1;

  const normCentroid = (c: PathContour, box: typeof refBox, sx: number, sy: number): Point => {
    const raw = getContourCentroid(c);
    return { x: (raw.x - box.minX) * sx, y: (raw.y - box.minY) * sy };
  };

  const used = new Set<number>();
  const matchedOrder: number[] = [];
  for (let i = 0; i < referenceContours.length; i++) {
    const rc = normCentroid(referenceContours[i], refBox, 1, 1);
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let j = 0; j < targetContours.length; j++) {
      if (used.has(j)) continue;
      const tc = normCentroid(targetContours[j], tgtBox, scaleX, scaleY);
      const d = Math.hypot(rc.x - tc.x, rc.y - tc.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = j;
      }
    }
    used.add(bestIdx);
    matchedOrder.push(bestIdx);
  }

  const reordered = matchedOrder.some((idx, pos) => idx !== pos);
  let windingFlippedCount = 0;
  let startRotatedCount = 0;
  let resampledCount = 0;
  let compatible = true;
  let reason: string | undefined;

  const aligned: PathContour[] = matchedOrder.map((tgtIdx, pos) => {
    const refC = referenceContours[pos];
    let cur = targetContours[tgtIdx];

    // 2. Match winding direction on closed contours
    if (refC.closed && cur.closed && refC.nodes.length >= 3 && cur.nodes.length >= 3) {
      const refArea = getContourSignedArea(refC);
      const curArea = getContourSignedArea(cur);
      if (refArea * curArea < 0) {
        cur = reverseContour(cur);
        windingFlippedCount++;
      }
    }

    // 3. Optional resampling if node counts differ
    if (cur.nodes.length !== refC.nodes.length) {
      if (options.allowResample) {
        cur = resampleContourNodeCount(cur, refC.nodes.length);
        resampledCount++;
      } else {
        compatible = false;
        reason = reason ?? `頂点数不一致 (基準: ${refC.nodes.length} / 対象: ${cur.nodes.length})`;
      }
    }

    // 4. Minimize total squared vertex distance (in normalized bbox space) by rotating closed contour start node
    if (cur.closed && cur.nodes.length === refC.nodes.length && cur.nodes.length >= 2) {
      const n = cur.nodes.length;
      let bestShift = 0;
      let bestScore = Infinity;
      for (let shift = 0; shift < n; shift++) {
        let score = 0;
        for (let k = 0; k < n; k++) {
          const rn = refC.nodes[k];
          const tn = cur.nodes[(k + shift) % n];
          const rx = rn.x - refBox.minX;
          const ry = rn.y - refBox.minY;
          const tx = (tn.x - tgtBox.minX) * scaleX;
          const ty = (tn.y - tgtBox.minY) * scaleY;
          const dx = rx - tx;
          const dy = ry - ty;
          score += dx * dx + dy * dy;
        }
        if (score < bestScore) {
          bestScore = score;
          bestShift = shift;
        }
      }
      if (bestShift !== 0) {
        cur = rotateClosedContourNodes(cur, bestShift);
        startRotatedCount++;
      }
    }

    return cur;
  });

  return {
    contours: aligned,
    windingFlippedCount,
    startRotatedCount,
    reordered,
    resampledCount,
    compatible,
    reason,
  };
}
