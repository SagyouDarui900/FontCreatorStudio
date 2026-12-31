import { PathContour, Point, SnapGuideLine, GridSettings } from '../../types';
import { MetricsTargets, CustomGuideTarget, SnapMovementResult } from './types';
import {
  buildContourBBoxCache,
  getHorizontalSnapTargets,
  getVerticalSnapTargets,
} from './targets';
import {
  SnapTarget,
  SnapTargetCache,
  DiagonalCandidate,
  getNearestCenterAlignedGrid,
  isGuideSnapEnabled,
  isGridSnapEnabled,
  targetScore,
  gridBeatsGuide,
  findBestDiagonalGuide,
  diagonalSnapGuide,
} from './snapOperationsHelpers';

export type { SnapTargetCache } from './snapOperationsHelpers';
export { createSnapTargetCache, getSnapThreshold } from './snapOperationsHelpers';
export { snapSinglePoint } from './snapSinglePoint';

/**
 * Snap contour movement (dragging entire path) to Baseline, LSB, Metrics, and other contours
 */
export function snapContourMovement(
  initialBBox: { minX: number; minY: number; maxX: number; maxY: number; centerX: number; centerY: number },
  rawDx: number,
  rawDy: number,
  otherContours: PathContour[],
  metrics: MetricsTargets,
  customGuides: CustomGuideTarget[] = [],
  threshold: number,
  activeContourNodes?: { x: number; y: number }[],
  gridSettings?: GridSettings,
  snapTargetCache?: SnapTargetCache
): SnapMovementResult {
  const allowGuideSnap = isGuideSnapEnabled(gridSettings);
  const allowGridSnap = isGridSnapEnabled(gridSettings);

  // If both guide snap and grid snap are disabled, return raw movement with zero snapping
  if (!allowGuideSnap && !allowGridSnap) {
    return { dx: rawDx, dy: rawDy, activeGuides: [] };
  }

  let hTargets: SnapTarget[];
  let vTargets: SnapTarget[];
  if (snapTargetCache && allowGuideSnap) {
    // Session cache: the target list is identical for the whole drag
    // (other contours, metrics, guides and settings do not change).
    const base = snapTargetCache.getBaseTargets(otherContours, metrics, customGuides, gridSettings);
    hTargets = base.hTargets;
    vTargets = base.vTargets;
  } else {
    const bboxCache = buildContourBBoxCache(otherContours);
    hTargets = allowGuideSnap
      ? getHorizontalSnapTargets(metrics, otherContours, customGuides, gridSettings, undefined, undefined, bboxCache)
      : [];
    vTargets = allowGuideSnap
      ? getVerticalSnapTargets(metrics, otherContours, customGuides, gridSettings, undefined, undefined, bboxCache)
      : [];
  }

  // Current tentative positions with raw delta
  const curMinX = initialBBox.minX + rawDx;
  const curCenterX = initialBBox.centerX + rawDx;
  const curMaxX = initialBBox.maxX + rawDx;

  const curMinY = initialBBox.minY + rawDy;
  const curCenterY = initialBBox.centerY + rawDy;
  const curMaxY = initialBBox.maxY + rawDy;

  // --- Horizontal Snapping (Y-axis: Baseline, etc.) ---
  const ySources = [
    { pos: curMaxY, name: '下端', priority: 3 }, // Bottom edge (especially for baseline)
    { pos: curMinY, name: '上端', priority: 2 },
    { pos: curCenterY, name: '中央', priority: 1 },
  ];

  const sampledContourNodes =
    activeContourNodes && activeContourNodes.length > 120
      ? (() => {
          const stride = Math.ceil(activeContourNodes.length / 64);
          const sampled: { x: number; y: number }[] = [];
          for (let i = 0; i < activeContourNodes.length; i += stride) {
            sampled.push(activeContourNodes[i]);
          }
          return sampled;
        })()
      : activeContourNodes;

  // L15: all nodes of the moved contour are snap sources (evenly sampled on very dense paths).
  if (sampledContourNodes && sampledContourNodes.length > 0) {
    for (const node of sampledContourNodes) {
      ySources.push({ pos: node.y + rawDy, name: 'アンカー', priority: 2 });
    }
  }

  let bestSnapY: { delta: number; target: SnapTarget; source: typeof ySources[0]; score: number; diff: number } | null = null;

  for (const src of ySources) {
    for (const target of hTargets) {
      const diff = Math.abs(src.pos - target.position);
      if (diff <= threshold) {
        // Boost priority for baseline with bottom edge
        const isBaselineBottom = target.type === 'baseline' && src.name === '下端';
        const score = targetScore(diff, target.priority, src.priority, isBaselineBottom ? 4 : 0);

        if (bestSnapY === null || score < bestSnapY.score) {
          bestSnapY = {
            delta: target.position - src.pos,
            target,
            source: src,
            score,
            diff,
          };
        }
      }
    }
  }

  // Check magnetic grid snap candidate
  const gridCenterOrigin = (metrics.upm ?? 1000) / 2;
  let bestGridSnapY: { delta: number; nearestGridY: number; source: typeof ySources[0]; diff: number } | null = null;
  if (allowGridSnap && (gridSettings?.gridSize ?? 0) > 1) {
    const step = gridSettings!.gridSize;
    for (const src of ySources) {
      const nearestGridY = getNearestCenterAlignedGrid(src.pos, step, gridCenterOrigin);
      const diff = Math.abs(src.pos - nearestGridY);
      if (diff <= threshold) {
        if (bestGridSnapY === null || diff < bestGridSnapY.diff) {
          bestGridSnapY = {
            delta: nearestGridY - src.pos,
            nearestGridY,
            source: src,
            diff,
          };
        }
      }
    }
  }

  // Determine whether guide snap or grid snap wins for Y (M10: grid wins
  // only when strictly closer; on a tie the guide wins).
  const useGridY = gridBeatsGuide(bestGridSnapY?.diff ?? null, bestSnapY?.diff ?? null);

  let finalDy = rawDy;
  if (useGridY && bestGridSnapY) {
    finalDy = rawDy + bestGridSnapY.delta;
  } else if (bestSnapY) {
    finalDy = rawDy + bestSnapY.delta;
  }

  // --- Vertical Snapping (X-axis: LSB, etc.) ---
  const xSources = [
    { pos: curMinX, name: '左端', priority: 3 }, // Left edge (especially for LSB)
    { pos: curCenterX, name: '中央', priority: 1 },
    { pos: curMaxX, name: '右端', priority: 2 },
  ];

  if (sampledContourNodes && sampledContourNodes.length > 0) {
    for (const node of sampledContourNodes) {
      xSources.push({ pos: node.x + rawDx, name: 'アンカー', priority: 2 });
    }
  }

  let bestSnapX: { delta: number; target: SnapTarget; source: typeof xSources[0]; score: number; diff: number } | null = null;

  for (const src of xSources) {
    for (const target of vTargets) {
      const diff = Math.abs(src.pos - target.position);
      if (diff <= threshold) {
        const isLsbLeft = target.type === 'lsb' && src.name === '左端';
        const score = targetScore(diff, target.priority, src.priority, isLsbLeft ? 4 : 0);

        if (bestSnapX === null || score < bestSnapX.score) {
          bestSnapX = {
            delta: target.position - src.pos,
            target,
            source: src,
            score,
            diff,
          };
        }
      }
    }
  }

  // Check magnetic grid snap candidate for X
  let bestGridSnapX: { delta: number; nearestGridX: number; source: typeof xSources[0]; diff: number } | null = null;
  if (allowGridSnap && (gridSettings?.gridSize ?? 0) > 1) {
    const step = gridSettings!.gridSize;
    for (const src of xSources) {
      const nearestGridX = getNearestCenterAlignedGrid(src.pos, step, gridCenterOrigin);
      const diff = Math.abs(src.pos - nearestGridX);
      if (diff <= threshold) {
        if (bestGridSnapX === null || diff < bestGridSnapX.diff) {
          bestGridSnapX = {
            delta: nearestGridX - src.pos,
            nearestGridX,
            source: src,
            diff,
          };
        }
      }
    }
  }

  const useGridX = gridBeatsGuide(bestGridSnapX?.diff ?? null, bestSnapX?.diff ?? null);

  let finalDx = rawDx;
  if (useGridX && bestGridSnapX) {
    finalDx = rawDx + bestGridSnapX.delta;
  } else if (bestSnapX) {
    finalDx = rawDx + bestSnapX.delta;
  }

  // --- Diagonal Guidelines (M9) ---
  // Like snapSinglePoint's projection snap, but applied as a movement
  // delta: each moved source point (bbox corners/center and every node)
  // is projected onto each diagonal guide, and the closest projection
  // within the threshold is a candidate delta adjustment.
  let diagonalCandidate: DiagonalCandidate | null = null;
  let diagonalSource: Point | null = null;
  if (allowGuideSnap) {
    const movedPoints: Point[] = [
      { x: curMinX, y: curMinY },
      { x: curMaxX, y: curMaxY },
      { x: curCenterX, y: curCenterY },
    ];
    if (sampledContourNodes) {
      for (const node of sampledContourNodes) {
        movedPoints.push({ x: node.x + rawDx, y: node.y + rawDy });
      }
    }
    for (const point of movedPoints) {
      const candidate = findBestDiagonalGuide(point, customGuides, threshold);
      if (candidate && (diagonalCandidate === null || candidate.distance < diagonalCandidate.distance)) {
        diagonalCandidate = candidate;
        diagonalSource = point;
      }
    }
  }

  // H2/L7 (same rule as snapSinglePoint): the diagonal wins only when
  // it is strictly closer than the snap distance actually applied on
  // either axis (guide or grid winner). An axis that did not snap
  // counts as threshold + 1, so an unopposed diagonal still wins.
  const appliedDiffY = useGridY && bestGridSnapY
    ? bestGridSnapY.diff
    : bestSnapY
      ? bestSnapY.diff
      : threshold + 1;
  const appliedDiffX = useGridX && bestGridSnapX
    ? bestGridSnapX.diff
    : bestSnapX
      ? bestSnapX.diff
      : threshold + 1;

  const activeGuides: SnapGuideLine[] = [];
  if (diagonalCandidate && diagonalSource && diagonalCandidate.distance < Math.min(appliedDiffX, appliedDiffY)) {
    finalDx = rawDx + (diagonalCandidate.projected.x - diagonalSource.x);
    finalDy = rawDy + (diagonalCandidate.projected.y - diagonalSource.y);
    activeGuides.push(diagonalSnapGuide(diagonalCandidate));
  } else {
    if (useGridY && bestGridSnapY) {
      activeGuides.push({
        id: `snap-grid-h-${bestGridSnapY.nearestGridY}`,
        type: 'h',
        position: bestGridSnapY.nearestGridY,
        targetName: `グリッド線 (Y: ${bestGridSnapY.nearestGridY}) [${bestGridSnapY.source.name}吸着]`,
        targetType: 'grid',
        color: '#10b981',
        matchedSource: bestGridSnapY.source.name,
        // L14: the marker X is the snapped center X, not the pre-snap one.
        snapPoint: { x: curCenterX + (finalDx - rawDx), y: bestGridSnapY.nearestGridY },
      });
    } else if (bestSnapY) {
      activeGuides.push({
        id: `snap-h-${bestSnapY.target.type}-${bestSnapY.target.position}`,
        type: 'h',
        position: bestSnapY.target.position,
        targetName: `${bestSnapY.target.name} [${bestSnapY.source.name}吸着]`,
        targetType: bestSnapY.target.type,
        color: bestSnapY.target.color,
        matchedSource: bestSnapY.source.name,
        // L14: the marker X is the snapped center X, not the pre-snap one.
        snapPoint: {
          x: curCenterX + (finalDx - rawDx),
          y: bestSnapY.target.position,
        },
      });
    }

    if (useGridX && bestGridSnapX) {
      activeGuides.push({
        id: `snap-grid-v-${bestGridSnapX.nearestGridX}`,
        type: 'v',
        position: bestGridSnapX.nearestGridX,
        targetName: `グリッド線 (X: ${bestGridSnapX.nearestGridX}) [${bestGridSnapX.source.name}吸着]`,
        targetType: 'grid',
        color: '#10b981',
        matchedSource: bestGridSnapX.source.name,
        snapPoint: { x: bestGridSnapX.nearestGridX, y: curCenterY + (finalDy - rawDy) },
      });
    } else if (bestSnapX) {
      activeGuides.push({
        id: `snap-v-${bestSnapX.target.type}-${bestSnapX.target.position}`,
        type: 'v',
        position: bestSnapX.target.position,
        targetName: `${bestSnapX.target.name} [${bestSnapX.source.name}吸着]`,
        targetType: bestSnapX.target.type,
        color: bestSnapX.target.color,
        matchedSource: bestSnapX.source.name,
        snapPoint: {
          x: bestSnapX.target.position,
          y: curCenterY + (finalDy - rawDy),
        },
      });
    }
  }

  return {
    dx: Math.round(finalDx),
    dy: Math.round(finalDy),
    activeGuides,
  };
}
