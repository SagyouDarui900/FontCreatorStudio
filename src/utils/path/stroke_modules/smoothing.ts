import { BezierNode, PathContour, Point } from "../../../types";
import { generateId } from "../id";
import { sampleContourPoints } from "../bounds";

import { simplifyPointsRDP } from "./smoothingSimplify";
export {
  simplifyPointsRDP,
  simplifyContour,
  previewSimplifyContours,
  convertContourToCorners,
  convertContourToSmooth,
  type SimplifyPreviewSummary,
} from "./smoothingSimplify";

/**
 * Options for shape-preserving stroke smoothing and anchor point reduction
 */
export interface SmoothStrokeOptions {
  /** Maximum error tolerance in units (default: 5.5). Higher = fewer anchor points, smoother curve. */
  tolerance?: number;
  /** Angle threshold in degrees above which a corner is preserved as sharp (default: 52°). */
  cornerAngleDeg?: number;
  /** Smoothing preset level */
  level?: 'mild' | 'standard' | 'strong';
  /** Whether to detect and preserve intentional sharp corners and stroke tips */
  preserveCorners?: boolean;
}

export interface SmoothStrokeResult {
  contour: PathContour;
  originalPoints: number;
  reducedPoints: number;
  reductionPercent: number;
}

/**
 * Sample dense points along a cubic Bézier curve segment
 */

export function smoothStrokeContour(
  contour: PathContour,
  options: SmoothStrokeOptions = {}
): SmoothStrokeResult {
  const originalPoints = contour.nodes?.length || 0;
  if (!contour.nodes || originalPoints <= 3) {
    return {
      contour,
      originalPoints,
      reducedPoints: originalPoints,
      reductionPercent: 0,
    };
  }

  let tol = options.tolerance ?? 2.4;
  if (options.level === 'mild') tol = 1.2;
  else if (options.level === 'standard') tol = 2.4;
  else if (options.level === 'strong') tol = 4.8;

  const cornerAngleDeg = options.cornerAngleDeg ?? 52;
  const cornerRadThreshold = (cornerAngleDeg * Math.PI) / 180;
  const preserveCorners = options.preserveCorners ?? true;

  // 1. Sample dense polyline representation along the original contour
  const densePts = sampleContourPoints(contour, 10);
  if (densePts.length < 4) {
    return {
      contour,
      originalPoints,
      reducedPoints: originalPoints,
      reductionPercent: 0,
    };
  }

  // 2. Detect critical corner / inflection / cusp vertices that define the silhouette
  const numPts = densePts.length;
  const isCorner: boolean[] = new Array(numPts).fill(false);

  if (preserveCorners && numPts >= 8) {
    // Adaptive stride: ensure sampling arm length is at least ~6px in canvas space so micro-noise is not mistaken for a corner
    const stride = Math.max(3, Math.min(8, Math.floor(numPts / 20)));
    for (let i = 0; i < numPts; i++) {
      if (!contour.closed && (i < stride || i >= numPts - stride)) {
        if (i === 0 || i === numPts - 1) isCorner[i] = true;
        continue;
      }

      const prevIdx = (i - stride + numPts) % numPts;
      const nextIdx = (i + stride) % numPts;

      const pPrev = densePts[prevIdx];
      const pCurr = densePts[i];
      const pNext = densePts[nextIdx];

      const v1x = pCurr.x - pPrev.x;
      const v1y = pCurr.y - pPrev.y;
      const v2x = pNext.x - pCurr.x;
      const v2y = pNext.y - pCurr.y;

      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);

      // Require minimum physical arm length of 4px to avoid false corner triggers on sub-pixel noise
      if (len1 >= 4.0 && len2 >= 4.0) {
        const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
        const clampedDot = Math.max(-1, Math.min(1, dot));
        const angleTurn = Math.acos(clampedDot);

        if (angleTurn >= cornerRadThreshold) {
          isCorner[i] = true;
        }
      }
    }
  }

  // 3. Segment the path into smooth sections between identified corners
  const cornerIndices: number[] = [];
  for (let i = 0; i < numPts; i++) {
    if (isCorner[i]) {
      // Suppress nearby redundant corner detections within 4 points
      if (
        cornerIndices.length === 0 ||
        i - cornerIndices[cornerIndices.length - 1] > 3
      ) {
        cornerIndices.push(i);
      }
    }
  }

  let finalSimplifiedPoints: { point: Point; isCorner: boolean }[];

  if (cornerIndices.length === 0) {
    // Single smooth closed loop or open path
    if (contour.closed) {
      const mid = Math.floor(densePts.length / 2);
      const part1 = simplifyPointsRDP(densePts.slice(0, mid + 1), tol);
      const part2 = simplifyPointsRDP([...densePts.slice(mid), densePts[0]], tol);
      const combined = [...part1.slice(0, -1), ...part2.slice(0, -1)];
      finalSimplifiedPoints = combined.map((p) => ({ point: p, isCorner: false }));
    } else {
      const simp = simplifyPointsRDP(densePts, tol);
      finalSimplifiedPoints = simp.map((p, idx) => ({
        point: p,
        isCorner: idx === 0 || idx === simp.length - 1,
      }));
    }
  } else {
    // Process section by section between corners to preserve sharp turns
    const sections: Point[][] = [];
    if (!contour.closed) {
      const allIdx = [0, ...cornerIndices.filter((idx) => idx !== 0 && idx !== numPts - 1), numPts - 1];
      for (let s = 0; s < allIdx.length - 1; s++) {
        const start = allIdx[s];
        const end = allIdx[s + 1];
        sections.push(densePts.slice(start, end + 1));
      }
    } else {
      for (let s = 0; s < cornerIndices.length; s++) {
        const start = cornerIndices[s];
        const end = cornerIndices[(s + 1) % cornerIndices.length];
        if (end > start) {
          sections.push(densePts.slice(start, end + 1));
        } else {
          sections.push([...densePts.slice(start), ...densePts.slice(0, end + 1)]);
        }
      }
    }

    const simplifiedChain: { point: Point; isCorner: boolean }[] = [];
    for (let s = 0; s < sections.length; s++) {
      const sec = sections[s];
      const simpSec = simplifyPointsRDP(sec, tol);
      for (let pIdx = 0; pIdx < simpSec.length; pIdx++) {
        const isLastOfSec = pIdx === simpSec.length - 1;
        const isFirstOfSec = pIdx === 0;
        if (isLastOfSec && s < sections.length - 1) {
          // Shared with next section start, skip duplicate
          continue;
        }
        if (isLastOfSec && s === sections.length - 1 && contour.closed) {
          // Closed loop wrap around, skip duplicate first point
          continue;
        }
        // Only mark as corner if it was genuinely identified as a sharp corner from angular detection
        const origCornerIdx = s < cornerIndices.length ? cornerIndices[s] : -1;
        const isActualCorner = (isFirstOfSec && origCornerIdx >= 0 && isCorner[origCornerIdx]);
        simplifiedChain.push({
          point: simpSec[pIdx],
          isCorner: isActualCorner,
        });
      }
    }
    finalSimplifiedPoints = simplifiedChain;
  }

  // Fallback if oversimplified
  if (finalSimplifiedPoints.length < 3 && contour.closed) {
    finalSimplifiedPoints = densePts
      .filter((_: Point, idx: number) => idx % Math.max(1, Math.floor(densePts.length / 8)) === 0)
      .map((p: Point) => ({ point: p, isCorner: false }));
  }

  // 4. Compute balanced, G1-continuous Bézier control tangents for smooth nodes
  const total = finalSimplifiedPoints.length;
  const newNodes: BezierNode[] = finalSimplifiedPoints.map(({ point, isCorner }) => ({
    id: generateId(),
    x: Math.round(point.x),
    y: Math.round(point.y),
    type: isCorner ? 'corner' : 'smooth',
  }));

  for (let i = 0; i < total; i++) {
    const curr = newNodes[i];
    if (!contour.closed && (i === 0 || i === total - 1)) {
      curr.type = 'corner';
      curr.handleIn = null;
      curr.handleOut = null;
      continue;
    }
    if (curr.type === 'corner') {
      curr.handleIn = null;
      curr.handleOut = null;
      continue;
    }

    const prev = newNodes[(i - 1 + total) % total];
    const next = newNodes[(i + 1) % total];

    // Distances
    const dPrev = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const dNext = Math.hypot(next.x - curr.x, next.y - curr.y);

    if (dPrev < 0.1 || dNext < 0.1) continue;

    // Chord-weighted unit tangent directions
    const vPrevX = (curr.x - prev.x) / dPrev;
    const vPrevY = (curr.y - prev.y) / dPrev;
    const vNextX = (next.x - curr.x) / dNext;
    const vNextY = (next.y - curr.y) / dNext;

    let tanX = vPrevX + vNextX;
    let tanY = vPrevY + vNextY;
    let tanLen = Math.hypot(tanX, tanY);

    if (tanLen < 0.001) {
      tanX = -vPrevY;
      tanY = vPrevX;
      tanLen = Math.hypot(tanX, tanY) || 1;
    }

    tanX /= tanLen;
    tanY /= tanLen;

    const dot = vPrevX * vNextX + vPrevY * vNextY;
    const cosAngle = Math.max(-1, Math.min(1, dot));
    const cornerDamping = Math.max(0.04, Math.pow((1 + cosAngle) * 0.5, 0.65));
    const handleRatio = 0.35 * cornerDamping;

    // Handle lengths scaled to segment length with curvature damping
    const hInLen = Math.min(dPrev * handleRatio, 110);
    const hOutLen = Math.min(dNext * handleRatio, 110);

    curr.handleIn = {
      x: Math.round(curr.x - tanX * hInLen),
      y: Math.round(curr.y - tanY * hInLen),
    };
    curr.handleOut = {
      x: Math.round(curr.x + tanX * hOutLen),
      y: Math.round(curr.y + tanY * hOutLen),
    };
  }

  const reducedPoints = newNodes.length;
  const reductionPercent = Math.max(
    0,
    Math.round(((originalPoints - reducedPoints) / originalPoints) * 100)
  );

  return {
    contour: {
      ...contour,
      nodes: newNodes,
    },
    originalPoints,
    reducedPoints,
    reductionPercent,
  };
}

/**
 * Smooth an array of PathContours while preserving shape and reducing anchor points
 */
export function smoothContoursPreservingShape(
  contours: PathContour[],
  options: SmoothStrokeOptions = {}
): {
  contours: PathContour[];
  totalOriginalPoints: number;
  totalReducedPoints: number;
  totalReductionPercent: number;
} {
  if (!contours || contours.length === 0) {
    return {
      contours: [],
      totalOriginalPoints: 0,
      totalReducedPoints: 0,
      totalReductionPercent: 0,
    };
  }

  let totalOrig = 0;
  let totalRed = 0;

  const smoothed = contours.map((c) => {
    const res = smoothStrokeContour(c, options);
    totalOrig += res.originalPoints;
    totalRed += res.reducedPoints;
    return res.contour;
  });

  const totalReductionPercent =
    totalOrig > 0 ? Math.max(0, Math.round(((totalOrig - totalRed) / totalOrig) * 100)) : 0;

  return {
    contours: smoothed,
    totalOriginalPoints: totalOrig,
    totalReducedPoints: totalRed,
    totalReductionPercent,
  };
}



/**
 * カクカク角筆（sharp / polygon）専用の幾何学的アウトライン生成
 * 手書きの微小なブレや不要な曲率を力強い直線セグメントに集約し、
 * マイター角（Miter Joint）とスクエアキャップで構成される鮮明な角ばり多角形輪郭を生成
 */
